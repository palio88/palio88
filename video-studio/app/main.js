// Rough Cut: desktop window over studio.py. Everything runs on this computer; no server is opened.
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { pathToFileURL } = require('url');

const isMac = process.platform === 'darwin', isWin = process.platform === 'win32';
const engineFile = path.join(__dirname, 'engine.json'); // written by the installer
const ENGINE = fs.existsSync(engineFile) ? JSON.parse(fs.readFileSync(engineFile, 'utf8')).engine : path.join(__dirname, '..');
const PY = path.join(ENGINE, isWin ? '.venv/Scripts/python.exe' : '.venv/bin/python');
const NAME = /^[a-z0-9][a-z0-9-]*$/;
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let win, job = null;

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
function writeJson(f, data) { fs.writeFileSync(f + '.tmp', JSON.stringify(data, null, 2) + '\n'); fs.renameSync(f + '.tmp', f); }
const library = () => readJson(settingsFile(), {}).library || null;
function dir(name) {
  if (!NAME.test(name)) throw new Error('Bad project name');
  return path.join(library(), 'Projects', name);
}
const url = f => { try { return pathToFileURL(f).href + '?v=' + Math.round(fs.statSync(f).mtimeMs); } catch { return null; } };

function env() {
  const bins = [path.dirname(PY)];
  const engine = readJson(path.join(ENGINE, 'paths.json'), []); // node, ffmpeg and ffprobe folders
  const extra = isWin ? [path.join(os.homedir(), '.local', 'bin')]
    : [path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin'];
  const key = Object.keys(process.env).find(k => k.toUpperCase() === 'PATH') || 'PATH';
  return { ...process.env, [key]: [...bins, ...engine, ...extra, process.env[key]].join(path.delimiter),
    STUDIO_LIBRARY: library(), PYTHONUTF8: '1', PYTHONUNBUFFERED: '1' };
}

function studio(label, args) {
  if (job) throw new Error('Something is already running. Wait for it to finish.');
  if (!library() || !fs.existsSync(library())) throw new Error("Can't reach your video folder. Check that your drive is connected.");
  return new Promise((resolve, reject) => {
    const p = spawn(PY, [path.join(ENGINE, 'studio.py'), ...args], { env: env(), cwd: ENGINE, detached: !isWin, windowsHide: true });
    job = { p, label, cancelled: false };
    let err = '', buf = '', result = true;
    const send = (done, total, what) => win && !win.isDestroyed() && win.webContents.send('progress', { label, done, total, what });
    send(0, 1, label);
    p.stdout.on('data', d => {
      buf += d; const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) { const m = l.match(/^@progress (\d+)\/(\d+) (.*)/); if (m) send(+m[1], +m[2], m[3].trim()); if (l.startsWith('@result ')) result = JSON.parse(l.slice(8)); }
    });
    p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    p.on('error', e => { job = null; reject(new Error('The video engine did not start: ' + e.message)); });
    p.on('close', code => {
      const cancelled = job && job.cancelled; job = null;
      unlock(args);
      if (win && !win.isDestroyed()) win.webContents.send('progress', null);
      if (code === 0) resolve(result);
      else reject(new Error(cancelled ? 'Stopped.' : (err.trim().replace(/^error: /, '') || 'Something went wrong.')));
    });
  });
}
// If the engine was killed, release this computer's hold on the project (the engine normally does it).
function unlock(args) {
  const name = args.find((x, i) => i > 0 && NAME.test(x));
  if (!name || args[0] === 'new') return;
  const f = path.join(dir(name), 'work', 'busy.json');
  if ((readJson(f, {}).host || '') === os.hostname()) fs.rmSync(f, { force: true });
}
function stop() {
  if (!job) return;
  job.cancelled = true;
  if (isWin) spawn('taskkill', ['/pid', String(job.p.pid), '/t', '/f'], { windowsHide: true });
  else try { process.kill(-job.p.pid, 'SIGTERM'); } catch { /* already gone */ }
}

function cutouts(d) {
  if (!fs.existsSync(d)) return {};
  return Object.fromEntries(fs.readdirSync(d).filter(n => n.endsWith('.json')).map(n => [n.slice(0, -5), { pieces: readJson(path.join(d, n), []), url: url(path.join(d, n.slice(0, -5) + '.webm')) }]));
}
// ---------- the drop folder: one folder per video, filled by anyone who can reach the drive ----------
const DROP = 'Drop here', dropRoot = () => path.join(library(), DROP), seen = new Map();
const KINDS = [['video', /\.(mp4|mov|m4v|mkv|webm|avi|mts)$/i], ['picture', /\.(jpe?g|png|webp|heic|heif|gif|tiff?)$/i], ['music', /\.(mp3|m4a|wav|aac|flac|ogg)$/i], ['notes', /\.(txt|md|rtf|docx)$/i]];
const kindOf = f => (KINDS.find(([, re]) => re.test(f)) || ['other'])[0];
async function walk(root, rel = '', depth = 0) {
  const out = [];
  for (const e of await fs.promises.readdir(path.join(root, rel), { withFileTypes: true })) {
    if (/^[.~@]|^(Thumbs\.db|desktop\.ini)$|\.(tmp|part|crdownload|download)$/i.test(e.name)) continue; // system files and unfinished downloads
    const r = path.join(rel, e.name);
    if (e.isDirectory()) { if (depth < 4) out.push(...await walk(root, r, depth + 1)); }
    else if (e.isFile()) out.push({ rel: r, kind: kindOf(r), size: (await fs.promises.stat(path.join(root, r))).size });
  }
  return out;
}
// What each project already took from the drop folder, so nothing is offered twice.
function taken() {
  const root = path.join(library(), 'Projects'), out = {};
  for (const n of fs.existsSync(root) ? fs.readdirSync(root).filter(x => NAME.test(x)) : []) {
    const d = readJson(path.join(root, n, 'drop.json'), null); if (d) out[d.folder] = { project: n, files: new Set(d.files) };
  }
  return out;
}
const stamp = f => f.rel + '|' + f.size;
async function drops() {
  if (!library() || !fs.existsSync(library())) return [];
  const root = dropRoot(), had = taken(), out = [];
  let list; try { fs.mkdirSync(root, { recursive: true }); list = await fs.promises.readdir(root, { withFileTypes: true }); } catch { return []; }
  for (const e of list) {
    if (/^[.~@]/.test(e.name)) continue;
    let files; const whole = e.isDirectory();
    try { files = whole ? await walk(path.join(root, e.name)) : kindOf(e.name) === 'video' ? [{ rel: '', kind: 'video', size: fs.statSync(path.join(root, e.name)).size }] : []; } catch { continue; } // moved while looking
    const old = had[e.name], fresh = files.filter(f => !old || !old.files.has(stamp(f)));
    if (!fresh.length) continue;
    // A copy over the network can take minutes. Wait until nothing has grown for a few seconds.
    const sig = files.map(stamp).join('\n'), was = seen.get(e.name), now = Date.now();
    if (!was || was.sig !== sig) seen.set(e.name, { sig, at: now });
    out.push({ folder: e.name, title: whole ? e.name : e.name.replace(/\.[^.]+$/, ''), project: old?.project || null, files: fresh,
      settled: files.every(f => f.size > 0) && now - seen.get(e.name).at >= 4000 });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}
function dropFile(folder, rel) {
  const root = path.resolve(dropRoot()), f = path.resolve(root, folder, rel);
  if (!f.startsWith(root + path.sep)) throw new Error('That file is outside the drop folder.');
  return f;
}
const readNotes = files => files.length ? studio('Reading the notes', ['notes', '--', ...files]) : '';
const api = {
  drops,
  dropNotes({ folder, files }) { return readNotes(files.map(f => dropFile(folder, f))); },
  openDrop() { fs.mkdirSync(dropRoot(), { recursive: true }); return shell.openPath(dropRoot()); },
  // Copies one dropped folder into a new project, or its new files into the project made from it. Her files are only read.
  async bring({ folder, project, title, format, recording, extras, music, notes }) {
    const entry = (await drops()).find(d => d.folder === folder); if (!entry) throw new Error('That folder is no longer there.');
    if (!entry.settled) throw new Error('Files are still being copied in. Try again in a moment.');
    const name = project || await api.create({ file: dropFile(folder, recording), title, format }), f = x => path.join(dir(name), x), skipped = [], pool = [];
    let song = null;
    const mark = files => writeJson(f('drop.json'), { folder, files: [...new Set([...readJson(f('drop.json'), { files: [] }).files, ...files.map(stamp)])] });
    if (!project) mark(entry.files.filter(x => x.rel === recording)); // if this is stopped now, the rest is offered as new files
    for (const rel of extras) try { pool.push(...await studio('Bringing in ' + path.basename(rel), ['asset', '--', name, dropFile(folder, rel)])); } catch (e) { if (e.message === 'Stopped.') throw e; skipped.push(path.basename(rel)); }
    if (music) try { [song] = await studio('Bringing in ' + path.basename(music), ['asset', '--music', '--', name, dropFile(folder, music)]); } catch (e) { if (e.message === 'Stopped.') throw e; skipped.push(path.basename(music)); }
    const board = readJson(f('storyboard.json'), null); if (!board) throw new Error('This video could not be opened.');
    board.pool = [...(board.pool || []), ...pool]; if (song) board.music = song;
    writeJson(f('storyboard.json'), board);
    if (notes?.trim()) fs.writeFileSync(f('notes.txt'), notes.trim().slice(0, 8000) + '\n');
    mark(entry.files);
    return { name, skipped };
  },
  saveNotes({ name, text }) {
    const f = path.join(dir(name), 'notes.txt'), t = String(text).trim().slice(0, 8000);
    if (t) fs.writeFileSync(f, t + '\n'); else fs.rmSync(f, { force: true });
    return t;
  },
  home() {
    const lib = library(), ok = !!lib && fs.existsSync(lib);
    let projects = [];
    if (ok) {
      const root = path.join(lib, 'Projects');
      fs.mkdirSync(root, { recursive: true }); fs.mkdirSync(dropRoot(), { recursive: true });
      projects = fs.readdirSync(root).filter(n => NAME.test(n)).flatMap(name => {
        const d = path.join(root, name), edit = readJson(path.join(d, 'edit.json'), null);
        if (!edit) return [];
        const has = f => fs.existsSync(path.join(d, f));
        return [{ name, title: edit.title || name, duration: edit.duration, format: edit.format, thumb: url(path.join(d, 'thumb.jpg')),
          step: has('final.mp4') ? 'Finished' : has('cut.mp4') ? 'Styling' : 'Rough cut', changed: fs.statSync(d).mtimeMs }];
      }).sort((a, b) => b.changed - a.changed);
    }
    return { library: lib, ok, projects };
  },
  open(name) {
    const d = dir(name), f = x => path.join(d, x);
    return { name, base: pathToFileURL(d).href + '/', edit: readJson(f('edit.json')), board: readJson(f('storyboard.json'), null),
      words: readJson(f('words.json'), []), map: readJson(f('cut-map.json'), null), peaks: readJson(f('work/peaks.json'), []),
      proxy: url(f('work/proxy.mp4')), cutouts: cutouts(f('work/cutout')), clean: url(f('work/proxy-clean.mp4')), publish: readJson(f('publish.json'), null), notes: fs.existsSync(f('notes.txt')) ? fs.readFileSync(f('notes.txt'), 'utf8').trim() : '', final: url(f('final.mp4')) };
  },
  async pickFiles(kind) {
    const music = kind === 'music';
    const r = await dialog.showOpenDialog(win, { properties: music ? ['openFile'] : ['openFile', 'multiSelections'], filters: [music
      ? { name: 'Music', extensions: ['mp3', 'm4a', 'wav', 'aac', 'flac', 'ogg'] } : { name: 'Pictures and clips', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif', 'tif', 'tiff', 'mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'mts'] }] });
    return r.canceled ? [] : r.filePaths;
  },
  async addFiles({ name, files, music }) {
    dir(name);
    return studio('Adding files', ['asset', ...(music ? ['--music'] : []), '--', name, ...files.map(String)]);
  },
  async pickFootage() {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'mts'] }] });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickLibrary() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose your video folder', buttonLabel: 'Use this folder', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    for (const s of [DROP, 'Projects', 'Finished']) fs.mkdirSync(path.join(r.filePaths[0], s), { recursive: true });
    writeJson(settingsFile(), { library: r.filePaths[0] });
    return r.filePaths[0];
  },
  async create({ file, title, format }) {
    title = String(title).trim().slice(0, 80) || 'Untitled';
    if (!['landscape', 'portrait', 'square'].includes(format)) throw new Error('Choose a shape');
    const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'video';
    let name = base;
    for (let i = 2; fs.existsSync(dir(name)); i++) name = `${base}-${i}`;
    await studio('Importing', ['new', '--title=' + title, '--format', format, '--', name, String(file)]);
    return name;
  },
  // Saves edits. A change to kept lines or words also reworks the timing, which takes a moment but no rendering.
  async save({ name, board, keep, words }) {
    const f = x => path.join(dir(name), x);
    if (keep && !keep.length) throw new Error('Keep at least one line.');
    if (board) writeJson(f('storyboard.json'), board);
    if (words) writeJson(f('words.json'), words);
    if (keep || words) {
      const edit = readJson(f('edit.json')), on = new Set(keep || edit.segments.filter(s => s.keep).map(s => s.id));
      const w = readJson(f('words.json'), []);
      for (const s of edit.segments) {
        s.keep = on.has(s.id);
        s.text = w.filter(x => x.text && (x.start + x.end) / 2 >= s.start && (x.start + x.end) / 2 < s.end).map(x => x.text).join(' ');
      }
      writeJson(f('edit.json'), edit);
      await studio('Updating', ['cut', name, '--quiet']);
    }
    return true;
  },
  render(name) { dir(name); return studio('Making your video', ['render', name]); },
  suggest(name) { dir(name); return studio('Asking Claude', ['suggest', name]); },
  clean(name) { dir(name); return studio('Reducing noise', ['clean', name]); },
  cutout({ name, scene }) { dir(name); if (!/^[\w-]+$/.test(scene)) throw new Error('Unknown scene'); return studio('Preparing the preview', ['cutout', name, '--scene', scene]); },
  publish(name) { dir(name); return studio('Asking Claude', ['publish', name]); },
  copy(text) { clipboard.writeText(String(text)); return true; },
  // The frame and the cut-out person as data, so the canvas may be saved. With no time, returns the last ones or null.
  async still({ name, at }) {
    const f = x => path.join(dir(name), 'thumbnail', x);
    if (at != null) await studio('Preparing your thumbnail', ['still', name, '--at', String(Number(at))]);
    if (!fs.existsSync(f('frame.png')) || !fs.existsSync(f('you.png'))) return null;
    const data = x => 'data:image/png;base64,' + fs.readFileSync(f(x)).toString('base64');
    return { frame: data('frame.png'), you: data('you.png') };
  },
  saveThumb({ name, data }) {
    dir(name); const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m) throw new Error('The thumbnail could not be saved.');
    fs.mkdirSync(path.join(library(), 'Finished'), { recursive: true });
    fs.writeFileSync(path.join(library(), 'Finished', name + '-thumbnail.jpg'), Buffer.from(m[1], 'base64')); return true;
  },
  stop,
  reveal(name) { shell.showItemInFolder(path.join(library(), 'Finished', dir(name) && name + '.mp4')); },
};
for (const [k, fn] of Object.entries(api)) {
  ipcMain.handle(k, async (_e, arg) => { try { return { ok: await fn(arg) }; } catch (e) { return { error: e.message }; } });
}

app.commandLine.appendSwitch('enable-unsafe-swiftshader'); // moving backdrops without a graphics card; only our own local page is ever loaded
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  const icon = path.join(__dirname, 'icon.png');
  if (isMac && app.dock) app.dock.setIcon(icon);
  win = new BrowserWindow({ width: 1480, height: 920, minWidth: 1120, minHeight: 740, icon, title: 'Rough Cut', backgroundColor: '#0c0e12',
    autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (job && !process.env.ROUGHCUT_TEST && dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Keep working', 'Stop and quit'], defaultId: 0, cancelId: 0,
      message: 'Your video is still being made.', detail: 'Quitting now stops it.' }) === 0) e.preventDefault();
  });
  win.loadFile('index.html');
});
app.on('window-all-closed', () => { stop(); app.quit(); });
