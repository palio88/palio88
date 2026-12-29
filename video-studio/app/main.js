// Rough Cut: desktop window over studio.py. Everything runs on this computer; no server is opened.
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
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
    let err = '', buf = '';
    const send = (done, total, what) => win && !win.isDestroyed() && win.webContents.send('progress', { label, done, total, what });
    send(0, 1, label);
    p.stdout.on('data', d => {
      buf += d; const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) { const m = l.match(/^@progress (\d+)\/(\d+) (.*)/); if (m) send(+m[1], +m[2], m[3].trim()); }
    });
    p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    p.on('error', e => { job = null; reject(new Error('The video engine did not start: ' + e.message)); });
    p.on('close', code => {
      const cancelled = job && job.cancelled; job = null;
      unlock(args);
      if (win && !win.isDestroyed()) win.webContents.send('progress', null);
      if (code === 0) resolve(true);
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

const api = {
  home() {
    const lib = library(), ok = !!lib && fs.existsSync(lib);
    let projects = [];
    if (ok) {
      const root = path.join(lib, 'Projects');
      fs.mkdirSync(root, { recursive: true });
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
    const map = readJson(f('cut-map.json'), null);
    return { name, edit: readJson(f('edit.json')), board: readJson(f('storyboard.json'), null), words: readJson(f('cut-words.json'), []),
      cutIds: map && map.map(m => m.id), proxy: url(f('work/proxy.mp4')), cut: url(f('cut.mp4')), final: url(f('final.mp4')) };
  },
  async pickFootage() {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'mts'] }] });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickLibrary() {
    const r = await dialog.showOpenDialog(win, { title: 'Choose your video folder', buttonLabel: 'Use this folder', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    for (const s of ['Projects', 'Finished']) fs.mkdirSync(path.join(r.filePaths[0], s), { recursive: true });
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
  cut({ name, keep }) {
    dir(name);
    if (!keep.length) throw new Error('Keep at least one line.');
    return studio('Cutting', ['cut', name, '--keep', keep.map(Number).join(',')]);
  },
  saveBoard({ name, board }) { writeJson(path.join(dir(name), 'storyboard.json'), board); },
  render(name) { dir(name); return studio('Making your video', ['render', name]); },
  suggest(name) { dir(name); return studio('Asking Claude', ['suggest', name]); },
  stop,
  reveal(name) { shell.showItemInFolder(path.join(library(), 'Finished', dir(name) && name + '.mp4')); },
};
for (const [k, fn] of Object.entries(api)) {
  ipcMain.handle(k, async (_e, arg) => { try { return { ok: await fn(arg) }; } catch (e) { return { error: e.message }; } });
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  const icon = path.join(__dirname, 'icon.png');
  if (isMac && app.dock) app.dock.setIcon(icon);
  win = new BrowserWindow({ width: 1180, height: 820, minWidth: 760, minHeight: 560, icon, title: 'Rough Cut', backgroundColor: '#f3f4f6',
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
