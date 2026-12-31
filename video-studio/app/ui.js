const S = window.studio, $ = id => document.getElementById(id), view = $('view'), RC = window.RoughCut;
function el(tag, props = {}, ...kids) {
  const { on, ...rest } = props, n = document.createElement(tag);
  for (const [k, v] of Object.entries(rest)) if (v != null) { if (k in n && k !== 'style') n[k] = v; else n.setAttribute(k, v); }
  for (const [k, f] of Object.entries(on || {})) n.addEventListener(k, f);
  n.append(...kids.flat().filter(x => x != null && x !== false && x !== '')); return n;
}
const btn = (text, click, cls = '', props = {}) => el('button', { type: 'button', className: cls, on: { click: guard(click) }, ...props }, text);
const svg = (d, s = 14) => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); n.setAttribute('viewBox', '0 0 24 24'); n.setAttribute('width', s); n.setAttribute('height', s); const p = document.createElementNS(n.namespaceURI, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'currentColor'); n.append(p); return n; };
const PLAY = 'M7 4v16l13-8z', PAUSE = 'M6 4h4v16H6zM14 4h4v16h-4z';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), uid = () => Math.random().toString(36).slice(2, 8), clone = x => JSON.parse(JSON.stringify(x));
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const code = t => { const f = Math.round(t * 100); return `${String(Math.floor(f / 6000)).padStart(2, '0')}:${String(Math.floor(f / 100) % 60).padStart(2, '0')}.${String(f % 100).padStart(2, '0')}`; };
function toast(msg) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { $('toast').hidden = true; }, 8000); }
$('toast').onclick = () => { $('toast').hidden = true; };
const guard = f => async (...a) => { try { return await f(...a); } catch (e) { toast(e.message); } };
const dialog = (cls, ...kids) => { const d = $('dialog'); d.className = cls; d.replaceChildren(...kids.filter(Boolean)); d.showModal(); return d; };

let P = null;          // the open project
let job = null;        // what the engine is doing
S.onProgress(p => { job = p && p.label !== 'Updating' && p.label !== 'Adding files' ? p : null; drawBar(); if (P) view.firstChild.inert = !!job; });

// ---------- home ----------
async function home() {
  if (P) { await flush(); pause(); P = null; }
  drawBar();
  const h = await S.home(), pick = async () => { if (await S.pickLibrary()) await home(); };
  if (!h.library) return view.replaceChildren(el('div', { className: 'home-page' }, el('div', { className: 'empty' }, el('h1', {}, 'Choose where your videos live'),
    el('p', {}, 'Pick a folder on your shared drive. Everyone who opens Rough Cut and picks that folder works on the same videos.'), btn('Choose folder', pick, 'go'))));
  if (!h.ok) return view.replaceChildren(el('div', { className: 'home-page' }, el('div', { className: 'empty' }, el('h1', {}, 'Your video folder is offline'),
    el('p', {}, `${h.library} can't be reached. Connect to your drive, then reload.`), el('div', { className: 'row' }, btn('Reload', home, 'go'), btn('Choose another folder', pick)))));
  const start = async () => { const f = await S.pickFootage(); if (f) setup(f); };
  const ready = el('section', { className: 'ready', hidden: true });
  view.replaceChildren(el('div', { className: 'home-page' }, ready, el('div', { className: 'top' }, el('h1', {}, 'Videos'), btn('New video', start, 'go', { id: 'new' })),
    h.projects.length ? el('div', { className: 'grid' }, h.projects.map(p => el('button', { className: 'proj', on: { click: guard(() => open(p.name)) } }, el('img', { src: p.thumb || '', alt: '' }), el('b', {}, p.title), el('span', { className: 'num' }, `${mmss(p.duration)}, ${p.step === 'Finished' ? 'finished' : 'in progress'}`))))
      : el('div', { className: 'empty' }, el('h1', {}, 'Drop a recording here'), el('p', {}, 'Rough Cut takes out the pauses, writes the subtitles and lays everything on a timeline.')),
    el('div', { className: 'where' }, h.library, btn('Change', pick, 'bare'), btn('Open Drop here', () => S.openDrop(), 'bare'))));
  watchDrops(ready);
}
// ---------- ready to edit ----------
const many = (n, one, more = one + 's') => n ? `${n} ${n > 1 ? more : one}` : '';
const contents = files => { const n = k => files.filter(f => f.kind === k).length; return [many(n('video'), 'video'), many(n('picture'), 'picture'), many(n('music'), 'song'), n('notes') && 'notes'].filter(Boolean).join(', '); };
async function watchDrops(box) {
  let last = '';
  while (box.isConnected) {
    if (!job && !document.hidden) {
      const list = await S.drops().catch(() => []), key = JSON.stringify(list);
      if (key !== last && box.isConnected) {
        last = key; box.hidden = !list.length;
        box.replaceChildren(el('h1', {}, 'Ready to edit'), el('div', { className: 'drops' }, list.map(d => {
          const video = d.project || d.files.some(f => f.kind === 'video'), state = !d.settled ? 'Checking that everything has arrived' : !video ? 'No video in this folder yet' : d.project ? `New files: ${contents(d.files) || 'nothing Rough Cut can use'}` : contents(d.files);
          return el('div', { className: 'drop' }, el('div', {}, el('b', {}, d.title), el('span', {}, state)), btn(d.project ? 'Add to video' : 'Bring in', () => bringIn(d), 'go', { disabled: !d.settled || !video }));
        })));
      }
    }
    await wait(2500);
  }
}
async function bringIn(d) {
  const of = k => d.files.filter(f => f.kind === k), label = f => f.rel || d.folder, size = f => f.size > 1e9 ? `${(f.size / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(f.size / 1e6))} MB`;
  const notes = of('notes').length ? await S.dropNotes({ folder: d.folder, files: of('notes').map(f => f.rel) }).catch(e => { toast(e.message); return ''; }) : '';
  const videos = of('video').sort((a, b) => b.size - a.size), pictures = of('picture'), songs = of('music'), other = of('other'), off = new Set();
  const title = el('input', { type: 'text', value: d.title, maxLength: 80 }), note = el('textarea', { rows: 5, value: notes, maxLength: 8000, placeholder: 'Like: a Short under 45 seconds, upbeat, use the beach photos' });
  const rec = el('select', { on: { change: () => list() } }, videos.map(f => el('option', { value: f.rel }, `${label(f)} (${size(f)})`)));
  const song = el('select', {}, songs.map(f => el('option', { value: f.rel }, f.rel)), el('option', { value: '' }, 'No music')), box = el('div', { className: 'picks' });
  const usable = () => [...videos.filter(f => d.project || f.rel !== rec.value), ...pictures];
  const list = () => box.replaceChildren(...usable().map(f => check(f.rel, !off.has(f.rel), v => { v ? off.delete(f.rel) : off.add(f.rel); })));
  list();
  const short = /\b(shorts?|reels?|tiktok|vertical|portrait)\b/i.test(notes), auto = el('input', { type: 'checkbox', checked: !!notes });
  const shape = (v, name, w, h, checked) => el('label', {}, el('input', { type: 'radio', name: 'shape', value: v, checked }), el('i', { style: `width:${w}px;height:${h}px` }), name);
  const field = (name, n) => el('label', { className: 'field' }, el('span', {}, name), n);
  const dlg = dialog('bring', el('form', { on: { submit: guard(async e => {
    e.preventDefault(); const format = dlg.querySelector('[name=shape]:checked')?.value, edit = auto.checked; dlg.close(); view.firstChild.inert = true;
    try {
      const got = await S.bring({ folder: d.folder, project: d.project, title: title.value, format, recording: rec.value, extras: usable().filter(f => !off.has(f.rel)).map(f => f.rel), music: song.value, notes: note.value });
      await open(got.name); if (got.skipped.length) toast(`These couldn't be used: ${got.skipped.join(', ')}`);
    } catch (err) { await home(); throw err; } finally { if (view.firstChild) view.firstChild.inert = !!job; }
    if (edit) await suggest();
  }) } }, el('h1', {}, d.project ? `Add to ${d.title}` : 'Bring in a video'),
    !d.project && [field('Name', title), videos.length > 1 && field('Recording to edit', rec), el('fieldset', { className: 'shapes', ariaLabel: 'Shape' }, shape('landscape', 'YouTube', 72, 41, !short), shape('portrait', 'Shorts', 37, 66, short), shape('square', 'Square', 52, 52))],
    usable().length > 0 && el('div', { className: 'field' }, el('span', {}, 'Pictures and clips'), box), songs.length > 0 && field('Music', song),
    (!d.project || notes) && field('Notes', note), other.length > 0 && el('p', {}, `Rough Cut can't use: ${other.map(f => f.rel).join(', ')}`),
    el('label', { className: 'tick' }, auto, 'Let Claude edit it next'),
    el('div', { className: 'row' }, el('button', { className: 'go' }, d.project ? 'Add' : 'Bring in'), btn('Cancel', () => dlg.close()))));
}
function notesBox() {
  const t = el('textarea', { rows: 9, value: P.notes || '', maxLength: 8000, ariaLabel: 'Notes', placeholder: 'Like: under 45 seconds, upbeat, show the beach photos when I talk about the trip' });
  const keep = async () => { P.notes = await S.saveNotes({ name: P.name, text: t.value }); d.close(); };
  const d = dialog('bring', el('h1', {}, 'Notes'), el('p', {}, 'Claude follows these when you press Let Claude edit.'), t, el('div', { className: 'row' }, btn('Save and let Claude edit', async () => { await keep(); await suggest(); }, 'go'), btn('Save', keep), btn('Cancel', () => d.close())));
}
function setup(file) {
  const title = el('input', { type: 'text', value: file.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), maxLength: 80 });
  const shape = (v, name, w, h, checked) => el('label', {}, el('input', { type: 'radio', name: 'shape', value: v, checked }), el('i', { style: `width:${w}px;height:${h}px` }), name);
  const d = dialog('', el('form', { on: { submit: guard(async e => {
    e.preventDefault(); const format = d.querySelector('[name=shape]:checked').value; d.close(); view.firstChild.inert = true;
    try { await open(await S.create({ file, title: title.value, format })); } finally { if (view.firstChild) view.firstChild.inert = !!job; }
  }) } }, el('h1', {}, 'New video'), el('label', { className: 'field' }, el('span', {}, 'Name'), title),
    el('fieldset', { className: 'shapes', ariaLabel: 'Shape' }, shape('landscape', 'YouTube', 72, 41, true), shape('portrait', 'Shorts', 37, 66), shape('square', 'Square', 52, 52)),
    el('div', { className: 'row' }, el('button', { className: 'go' }, 'Create'), btn('Cancel', () => d.close()))));
  title.select();
}
let drags = 0;
addEventListener('dragenter', () => { drags++; document.body.classList.add('dropping'); });
addEventListener('dragleave', () => { if (--drags <= 0) { drags = 0; document.body.classList.remove('dropping'); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', guard(async e => {
  e.preventDefault(); drags = 0; document.body.classList.remove('dropping');
  const files = [...e.dataTransfer.files].map(f => S.pathOf(f)); if (!files.length || job) return;
  if (!P) return setup(files[0]);
  const music = files.filter(f => /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(f)), pics = files.filter(f => /\.(jpe?g|png|webp|heic|gif|tiff?|mp4|mov|m4v|webm|mkv|avi|mts)$/i.test(f));
  if (music.length) await addMusic(music.slice(0, 1)); if (pics.length) await addPhotos(pics);
  if (!music.length && !pics.length) toast('Drop pictures, clips or music here.');
}));

// ---------- project state ----------
const LOOKS = { none: 'Just you', behind: 'Behind you', prompt: 'Typing', card: 'Card', chart: 'Chart', wall: 'Photo wall', ring: 'Photo ring' };
const NEEDS = ['behind', 'prompt', 'card'];
const GRADES = { '': ['Natural', ''], golden: ['Golden', 'sepia(.28) saturate(1.3) contrast(1.05)'], moody: ['Moody', 'saturate(.72) brightness(.86) contrast(1.06)'], cool: ['Cool', 'hue-rotate(-8deg) saturate(.95) brightness(1.01) contrast(1.04)'], vivid: ['Vivid', 'saturate(1.35) contrast(1.1)'], mono: ['Mono', 'grayscale(1) contrast(1.12)'] };
const SIZES = { landscape: [1920, 1080], portrait: [1080, 1920], square: [1080, 1080] };
const CLIP = /\.mp4$/i, isClip = f => CLIP.test(f), stills = b => b.pool.filter(f => !isClip(f));
const ZOOMS = { '': 'Still', punch: 'Punch in', push: 'Slow push' }, ENTERS = { '': 'Straight cut', flash: 'Flash', dip: 'Fade from black', zoom: 'Zoom' };
const LAYOUTS = { '': 'Full screen', split: 'Split', cutout: 'Cut out' }, BACKDROPS = { night: 'Night', ember: 'Ember', paper: 'Paper', threads: 'Threads', accent: 'Highlight color' };
const CHARTS = { bars: 'Bars', line: 'Line', number: 'Big number' };
const FX = ['whoosh', 'pop', 'boom', 'beat', 'ding', 'click'];
let sel = {}, undo = [], redo = [], timer = null, chain = Promise.resolve(), zoom = 0;
const D = {};          // editor elements

async function load(name) {
  const p = await S.open(name);
  if (!p.edit || !p.board || !p.map) throw new Error('This video could not be opened.');
  const b = p.board; b.photos ||= []; b.fx ||= []; b.pool ||= []; b.motion = { ...RC.MOTION, ...b.motion }; b.levels = { voice: 100, music: 20, fx: 60, ...b.levels };
  P = p; derive();
}
function derive() {
  const last = P.map.at(-1); P.total = last.at + last.end - last.start; P.cut = [];
  for (const m of P.map) for (const w of P.words) { const mid = (w.start + w.end) / 2; if (w.text && mid >= m.start && mid < m.end) P.cut.push({ text: w.text, start: Math.max(0, w.start - m.start) + m.at, end: Math.min(m.end, w.end) - m.start + m.at }); }
}
const scenes = () => P.board.scenes, sceneEnd = i => i + 1 < scenes().length ? scenes()[i + 1].start : P.total;
const sceneAt = t => Math.max(0, scenes().findLastIndex(s => t >= s.start - .001)), wordsIn = (a, b) => P.cut.filter(w => (w.start + w.end) / 2 >= a && (w.start + w.end) / 2 < b);
const kept = () => P.edit.segments.filter(s => s.keep).map(s => s.id), snap = () => clone({ board: P.board, keep: kept(), words: P.words });
let lastKey = '', lastAt = 0;
function mark(key = '') { const now = Date.now(); if (!key || key !== lastKey || now - lastAt > 1200) { undo.push(snap()); if (undo.length > 80) undo.shift(); redo = []; } lastKey = key; lastAt = now; }
function save() { clearTimeout(timer); timer = setTimeout(guard(flush), 350); }
function flush() { if (!timer) return chain; clearTimeout(timer); timer = null; const { name, board } = P, b = clone(board); return queue(() => S.save({ name, board: b })); }
function queue(f) { const r = chain.then(f); chain = r.catch(() => {}); return r; }
// change the storyboard; key groups quick repeats (sliders, typing) into one undo step
function edit(f, key, ...draws) { mark(key); f(P.board); save(); built = null; (draws.length ? draws : [drawPanels]).forEach(d => d()); drawTracks(); frame(); drawBar(); }
async function retime(change) {
  await flush(); const { name } = P;
  await queue(() => S.save({ name, ...change })); if (P?.name !== name) return;
  const keepT = T; await load(name); built = null; seek(Math.min(keepT, P.total)); drawAll();
}
async function travel(from, to) {
  if (!from.length || job) return; await flush(); to.push(snap()); const s = from.pop(), now = to.at(-1), { name } = P;
  if (JSON.stringify([s.keep, s.words]) !== JSON.stringify([now.keep, now.words])) await queue(() => S.save({ name, keep: s.keep, words: s.words }));
  await queue(() => S.save({ name, board: s.board })); const t = T; await load(name); lastKey = ''; built = null; seek(Math.min(t, P.total)); drawAll();
}

// ---------- playback ----------
let T = 0, seg = 0, playing = false, built = null, drawScene = null, seenT = 0;
const music = new Audio(); music.loop = true;
const sounds = Object.fromEntries(FX.map(k => [k, new Audio(`sfx/${k}.wav`)]));
function ding(kind) { const a = sounds[kind].cloneNode(); a.volume = clamp(P.board.levels.fx / 100, 0, 1); a.play().catch(() => {}); }
function seek(t) {
  T = clamp(t, 0, P.total); seenT = T; seg = Math.max(0, P.map.findLastIndex(m => T >= m.at - .0005));
  D.video.currentTime = Math.min(P.map[seg].end - .02, P.map[seg].start + T - P.map[seg].at); if (playing) syncMusic(); frame();
}
function syncMusic() { if (P.board.music && music.duration) music.currentTime = T % music.duration; }
function play() {
  if (T > P.total - .05) seek(0); playing = true; D.video.volume = clamp(P.board.levels.voice / 100, 0, 1); D.video.play().catch(() => {});
  if (P.board.music) { music.volume = clamp(P.board.levels.music / 100, 0, 1); syncMusic(); music.play().catch(() => {}); }
  D.play.replaceChildren(svg(PAUSE)); D.play.ariaLabel = 'Pause'; requestAnimationFrame(tick);
}
function pause() { playing = false; D.video?.pause(); music.pause(); D.personVideo?.pause(); D.play?.replaceChildren(svg(PLAY)); if (D.play) D.play.ariaLabel = 'Play'; }
function tick() {
  if (!playing || !P) return;
  const v = D.video, m = P.map[seg];
  if (!v.seeking) {
    if (v.currentTime >= m.end - .015 || v.ended) { if (++seg >= P.map.length) { seg--; T = P.total; pause(); return frame(); } T = P.map[seg].at; if (Math.abs(P.map[seg].start - v.currentTime) > .03) v.currentTime = P.map[seg].start; if (v.paused) v.play().catch(() => {}); }
    else T = Math.max(m.at, m.at + v.currentTime - m.start);
  }
  for (const f of P.board.fx) if (f.at >= seenT && f.at < T) ding(f.kind);
  seenT = Math.max(seenT, T); frame(true); requestAnimationFrame(tick);
}
const capStyle = () => { const [W, H] = SIZES[P.edit.format], b = P.board, [px, low] = W > H ? [60, 8] : [76, 20]; return { px: Math.round(px * ({ s: .78, l: 1.3 }[b.cap_size] || 1)), bottom: b.cap_place === 'middle' ? 42 : low, pill: b.cap_style === 'pill' }; };
// The speaker cut out of a scene, if it was made for exactly this cut.
function cutout(s, end) {
  const c = P.cutouts?.[s.id], now = P.map.filter(m => m.at < end - .001 && m.at + m.end - m.start > s.start + .001).map(m => [Math.max(s.start, m.at) - m.at + m.start, Math.min(end, m.at + m.end - m.start) - m.at + m.start]);
  return c && c.pieces.length === now.length && c.pieces.every((p, i) => Math.abs(p[0] - now[i][0]) < .05 && Math.abs(p[1] - now[i][1]) < .05) ? c.url : null;
}
const needsCutout = s => !!s.layout || s.visual === 'behind';
function followPerson(t) {
  const v = D.personVideo; if (D.person.hidden) return; const want = clamp(t, 0, (v.duration || 1e9) - .05), run = playing && want === t;
  if (Math.abs(v.currentTime - want) > (run ? .15 : .04) && !v.seeking) v.currentTime = want;
  if (run && v.paused) v.play().catch(() => {}); else if (!run && !v.paused) v.pause();
}
async function makeCutout() { const id = scenes()[sceneAt(T)].id, { name } = P; pause(); await flush(); await S.cutout({ name, scene: id }); if (P?.name !== name) return; const p = await S.open(name); P.cutouts = p.cutouts; P.edit = p.edit; built = null; frame(); }
function frame(follow) {
  const b = P.board, i = sceneAt(T), s = scenes()[i], end = sceneEnd(i), [W, H] = SIZES[P.edit.format];
  if (built !== i) {
    built = i; D.graded.style.display = s.grade ? '' : 'none'; D.graded.style.backdropFilter = GRADES[s.grade || ''][1]; D.graded.style.clipPath = '';
    const person = needsCutout(s) && cutout(s, end); D.person.hidden = !person; D.person.style.filter = GRADES[s.grade || ''][1];
    if (person && D.personVideo.src !== person) D.personVideo.src = person; else if (!person) D.personVideo.pause();
    drawScene = RC.build({ frame: D.frame, bg: D.bg, box: D.box, fit: D.boxFit, person: D.person, under: D.under, over: D.over, caps: D.caps, graded: s.grade ? D.graded : null }, {
      ...s, W, H, dur: end - s.start, waiting: !person, head: P.edit.head || [.5, .29], backdrop: b.backdrop || 'night', accent: b.accent, motion: b.motion, images: (s.images || stills(b)).map(f => P.base + f), playing: () => playing, captions: b.captions !== false && s.captions !== false, cap: capStyle(),
      words: wordsIn(s.start, end).map(w => ({ text: w.text, at: Math.max(0, w.start - s.start) })),
      photos: b.photos.filter(p => p.at < end && p.at + p.dur > s.start).map(p => ({ src: P.base + p.file, clip: isClip(p.file), style: p.style || 'full', at: p.at - s.start, dur: p.dur })) });
    const missing = needsCutout(s) && !person; D.note.textContent = missing ? 'You get cut out in the finished video' : `${W} × ${H}, 30 fps`; D.show.hidden = !missing;
  }
  // the same sum as camera() in studio.py
  const f = (T - s.start) * 30, [fx, fy] = P.edit.focus || [.5, .4]; let z = s.zoom === 'punch' ? 1.18 : s.zoom === 'push' ? 1 + .12 * clamp(f / ((end - s.start) * 30), 0, 1) : 1;
  if (s.enter === 'zoom') z *= 1 + .25 * (1 - clamp(f / 12, 0, 1)) ** 3;
  D.video.style.transformOrigin = `${fx * 100}% ${fy * 100}%`; D.video.style.transform = z === 1 ? '' : `scale(${z.toFixed(5)})`; D.personVideo.style.transformOrigin = D.video.style.transformOrigin; D.personVideo.style.transform = D.video.style.transform; followPerson(T - s.start);
  drawScene(T - s.start); D.code.textContent = code(T);
  const x = T * pps(); D.head.style.left = x + 'px';
  if (follow && (x > D.lanes.scrollLeft + D.lanes.clientWidth - 40 || x < D.lanes.scrollLeft)) D.lanes.scrollLeft = x - 60;
  const id = P.map[Math.max(0, P.map.findLastIndex(m => T >= m.at - .0005))].id;
  if (id !== frame.id) { frame.id = id; for (const r of D.script.children) { const on = +r.dataset.id === id; r.classList.toggle('now', on); if (on && follow) r.scrollIntoView({ block: 'nearest' }); } }
}

// ---------- editor ----------
async function open(name) { await load(name); sel = { scene: scenes()[0].id }; undo = []; redo = []; T = 0; seg = 0; zoom = 0; layout(); drawAll(); seek(0); }
function panel(name, color, extra, cls = '') { const body = el('div', { className: cls }), n = el('section', { className: 'panel' + (cls.includes('scroll') ? ' grow' : ''), style: `--c:var(--${color})` }, el('header', {}, el('h2', {}, name), extra), body); return [n, body]; }
function layout() {
  const [W, H] = SIZES[P.edit.format], full = 'rc-full';
  D.video = el('video', { className: full, src: voice(), preload: 'auto', playsInline: true });
  D.graded = el('div', { className: full }); D.under = el('div', { className: full }); D.over = el('div', { className: full }); D.caps = el('div', { className: full + ' rc-caps' }); D.bg = el('div', { className: full });
  D.personVideo = el('video', { className: full, muted: true, preload: 'auto', playsInline: true }); D.person = el('div', { className: 'rc-person', hidden: true }, D.personVideo);
  D.boxFit = el('div', { className: 'rc-fit' }, D.video, D.graded); D.box = el('div', { className: 'rc-box' }, D.boxFit);
  D.frame = el('div', { className: full }, D.bg, D.box, D.under, D.person, D.over);
  D.canvas = el('div', { className: 'rc-canvas' + (W > H ? '' : ' rc-tall'), style: `width:${W}px;height:${H}px` }, D.frame, D.caps);
  D.holder = el('div', { className: 'holder' }, D.canvas); D.fit = el('div', { className: 'fit' }, D.holder); D.note = el('span'); D.show = btn('Show it now', makeCutout, '', { hidden: true, title: 'Takes a few seconds for each second of the scene' });
  const add = guard(async () => { const f = await S.pickFiles('photos'); if (f.length) await addPhotos(f); });
  let photos, script, motion, sound, color, sc;
  [photos, D.photos] = panel('Pictures', 'photos', btn('Add', add, 'bare', { ariaLabel: 'Add pictures or clips' }), 'scroll');
  D.kept = el('span', { className: 'num' }); [script, D.script] = panel('Script', 'script', D.kept, 'scroll'); D.capbar = el('div', { className: 'capbar' }); script.append(D.capbar);
  [motion, D.motion] = panel('Motion', 'motion'); [sound, D.sound] = panel('Sound', 'sound');
  [color, D.color] = panel('Color', 'color'); [sc, D.scenes] = panel('Scenes', 'scenes', btn('Split here', split, 'bare', { title: 'Split at the playhead (S)' }));
  D.play = btn('', () => playing ? pause() : play(), 'play', { ariaLabel: 'Play', title: 'Space' }); D.play.append(svg(PLAY));
  D.code = el('span', { style: 'font-variant-numeric:tabular-nums' }); D.total = el('span', { className: 'num' });
  D.zoom = el('input', { type: 'range', min: 0, max: 1, step: .01, value: 0, ariaLabel: 'Zoom timeline', on: { input: () => { zoom = +D.zoom.value; drawTracks(); frame(true); } } });
  D.inner = el('div', { className: 'inner' }); D.head = el('div', { className: 'head' }); D.lanes = el('div', { className: 'lanes' }, D.inner);
  const names = [['Cuts', 'ink', 1], ['Pictures', 'photos'], ['Overlay', 'overlay'], ['Subtitles', 'script'], ['Effects', 'sound'], ['Voice', 'sound'], ['Music', 'scenes']];
  view.replaceChildren(el('div', { className: 'desk' + (W > H ? '' : ' tall') },
    el('div', { className: 'panels' }, el('div', { className: 'col' }, photos), el('div', { className: 'col' }, script), el('div', { className: 'col rolls' }, motion, sound), el('div', { className: 'col rolls' }, color, sc)),
    el('div', { className: 'view' }, D.fit, el('div', { className: 'under-view' }, D.note, D.show)),
    el('div', { className: 'time' }, el('div', { className: 'tools' }, btn('Undo', () => travel(undo, redo), 'bare', { id: 'undo' }), btn('Redo', () => travel(redo, undo), 'bare', { id: 'redo' }), el('div', { className: 'mid' }, D.play, D.code, D.total), 'Zoom', D.zoom),
      el('div', { className: 'tracks' }, el('div', { className: 'names' }, names.map(([n, c, big]) => el('div', { className: big ? 'big' : '', style: `--c:var(--${c})` }, n))), D.lanes))));
  new ResizeObserver(() => { if (!P || !D.fit.isConnected) return; const k = Math.min(D.fit.clientWidth / W, D.fit.clientHeight / H); D.holder.style.width = W * k + 'px'; D.holder.style.height = H * k + 'px'; D.canvas.style.transform = `scale(${k})`; drawTracks(); frame(); }).observe(D.fit);
}
const voice = () => P.board.clean && P.clean ? P.clean : P.proxy;
function swapVoice() { const v = voice(); if (D.video.src !== v) { pause(); D.video.src = v; D.video.addEventListener('loadedmetadata', () => seek(T), { once: true }); D.video.load(); } }
async function setClean(on) {
  if (on && !P.clean) { const { name } = P; await flush(); await S.clean(name); if (P?.name !== name) return; P.clean = (await S.open(name)).clean; }
  edit(b => { if (on) b.clean = true; else delete b.clean; }, '', drawSound);
}
function drawAll() { drawPanels(); drawScript(); drawTracks(); drawBar(); frame.id = null; frame(); }
function drawPanels() { drawCaps(); drawPhotos(); drawMotion(); drawSound(); drawColor(); drawScenes(); }
function drawBar() {
  const bar = $('bar'), logo = el('button', { className: 'home', ariaLabel: 'All videos', title: 'All videos', id: 'brand', disabled: !!job, on: { click: guard(home) } }, el('img', { src: 'icon.png', alt: '' }));
  const status = job && el('div', { className: 'status', role: 'status' }, el('i'), el('span', {}, job.what), el('progress', job.total > 1 ? { max: job.total, value: job.done } : {}), btn('Stop', () => S.stop(), '', { id: 'stop' }));
  if (!P) return bar.replaceChildren(logo, el('b', {}, 'Rough Cut'), el('div', { className: 'gap' }), status || '');
  bar.replaceChildren(logo, el('b', {}, P.edit.title), el('div', { className: 'gap' }), ...(status ? [status] : [claude || '', P.final ? btn('Watch last version', () => finished(), 'bare') : '', btn('Thumbnail', thumbnail, 'bare'), btn('YouTube text', youtube, 'bare'), btn('Notes', notesBox, 'bare'), btn('Let Claude edit', suggest, '', { disabled: !!claude }), btn('Make video', make, 'go', { disabled: !!claude })]));
  if ($('undo')) { $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; }
}

function drawPhotos() {
  const b = P.board, cur = b.photos.find(p => p.id === sel.photo);
  D.photos.replaceChildren(...(cur ? [chips({ full: 'Full screen', card: 'Card', side: P.edit.format === 'landscape' ? 'Beside you' : 'Above you' }, cur.style || 'full', v => edit(() => { cur.style = v; }, '')), el('div', { className: 'chips' }, btn('Remove from video', () => remove()))] : []),
    b.pool.length ? el('p', { className: 'hint' }, 'Click one to place it at the playhead.') : el('p', { className: 'hint' }, 'Drop pictures or clips anywhere in this window to cover your cuts.'),
    el('div', { className: 'pool' }, b.pool.map(f => el('button', { className: cur?.file === f ? 'on' : '', ariaLabel: 'Place ' + f.split('/').pop(), on: { click: () => placePhoto(f) } }, isClip(f) ? el('video', { src: P.base + f + '#t=0.1', muted: true, preload: 'metadata' }) : el('img', { src: P.base + f, alt: '' })))));
}
async function addPhotos(files) { await flush(); const got = await queue(() => S.addFiles({ name: P.name, files })); edit(b => b.pool.push(...got)); }
async function addMusic(files) { await flush(); const [f] = await queue(() => S.addFiles({ name: P.name, files, music: true })); edit(b => { b.music = f; }); }
function placePhoto(file) { const long = isClip(file) && [...D.photos.querySelectorAll('video')].find(v => v.src.includes(encodeURI(file)))?.duration || 3, id = uid(), at = Math.min(T, Math.max(0, P.total - .5)); edit(b => { b.photos.push({ id, file, at: +at.toFixed(3), dur: +Math.min(long, P.total - at).toFixed(3), style: 'full' }); sel = { ...sel, photo: id, fx: null }; }); }

function drawCaps() {
  const b = P.board, on = b.captions !== false;
  D.capbar.replaceChildren(el('div', { className: 'row' }, check('Subtitles', on, v => edit(x => { x.captions = v; }, '', drawCaps)), on && el('label', { className: 'tick' }, el('input', { type: 'color', value: b.accent, on: { input: e => edit(x => { x.accent = e.target.value; }, 'accent', nothing) } }), 'Highlight')),
    ...(on ? [el('div', { className: 'row' }, chips({ s: 'S', m: 'M', l: 'L' }, b.cap_size || 'm', v => edit(x => { x.cap_size = v; }, '', drawCaps)), chips({ low: 'Low', middle: 'Middle' }, b.cap_place || 'low', v => edit(x => { x.cap_place = v; }, '', drawCaps))), check('Box around the spoken word', b.cap_style === 'pill', v => edit(x => { if (v) x.cap_style = 'pill'; else delete x.cap_style; }, '', drawCaps))] : []));
}
function drawScript() {
  D.kept.textContent = `${mmss(P.total)} of ${mmss(P.edit.duration)}`;
  D.script.replaceChildren(...P.edit.segments.map(s => {
    const text = el('textarea', { value: s.text, rows: 1, ariaLabel: 'Subtitle text', spellcheck: false, readOnly: !s.keep, on: { change: guard(() => rewrite(s, text.value)), keydown: e => { if (e.key === 'Enter') { e.preventDefault(); text.blur(); } } } });
    const box = el('input', { type: 'checkbox', checked: s.keep, ariaLabel: 'Keep this line', on: { change: guard(async () => {
      const keep = P.edit.segments.filter(x => x === s ? box.checked : x.keep).map(x => x.id); if (!keep.length) { box.checked = true; throw new Error('Keep at least one line.'); }
      mark(); await retime({ keep }); }) } });
    const go = el('button', { className: 't num', title: s.reason || 'Go to this line', on: { click: () => { const m = P.map.find(m => m.id === s.id); if (m) seek(m.at); } } }, mmss(s.start));
    const row = el('div', { className: 'line' + (s.keep ? '' : ' off') }, box, go, text); row.dataset.id = s.id; return row;
  }));
}
// Retype a line but keep each word's timing: only the part that changed is re-spread over the time it covers.
async function rewrite(s, value) {
  const idx = P.words.flatMap((w, i) => { const m = (w.start + w.end) / 2; return w.text && m >= s.start && m < s.end ? [i] : []; }), old = idx.map(i => P.words[i]), next = value.trim().split(/\s+/).filter(Boolean);
  let a = 0, z = 0; while (a < old.length && a < next.length && old[a].text === next[a]) a++;
  while (z < old.length - a && z < next.length - a && old.at(-1 - z).text === next.at(-1 - z)) z++;
  if (a === old.length && a === next.length) return;
  const gone = old.slice(a, old.length - z), fresh = next.slice(a, next.length - z), from = gone[0]?.start ?? old[a - 1]?.end ?? s.start, to = Math.max(from + .05, gone.at(-1)?.end ?? old[old.length - z]?.start ?? s.end);
  const put = fresh.map((text, i) => gone.length === fresh.length ? { ...gone[i], text } : { text, start: +(from + (to - from) * i / fresh.length).toFixed(3), end: +(from + (to - from) * (i + 1) / fresh.length).toFixed(3) });
  mark(); const words = P.words.filter(w => !gone.includes(w)).concat(put).sort((x, y) => x.start - y.start); await retime({ words });
}

const chips = (map, value, pick) => el('div', { className: 'chips' }, Object.entries(map).map(([k, t]) => el('button', { type: 'button', className: k === value ? 'on' : '', ariaPressed: String(k === value), on: { click: () => pick(k) } }, t)));
function slider(name, value, min, max, step, show, set) {
  const out = el('output', {}, show(value)), r = el('input', { type: 'range', min, max, step, value, ariaLabel: name, on: { input: () => { out.textContent = show(+r.value); set(+r.value); } } });
  return el('label', { className: 'slide' }, name, r, out);
}
const nothing = () => {};
function drawMotion() {
  const m = P.board.motion, ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'svg'), f = RC.EASES[m.ease]; g.setAttribute('viewBox', '0 0 200 78'); g.setAttribute('class', 'curve'); g.setAttribute('preserveAspectRatio', 'none');
  const pts = Array.from({ length: 61 }, (_, i) => `${4 + i * 3.2},${(70 - f(i / 60) * 56).toFixed(1)}`).join(' ');
  const p = document.createElementNS(ns, 'polyline'); for (const [k, v] of Object.entries({ points: pts, fill: 'none', stroke: 'var(--c)', 'stroke-width': 2.5, 'vector-effect': 'non-scaling-stroke' })) p.setAttribute(k, v); g.append(p);
  const set = k => v => edit(b => { b.motion[k] = v; }, 'motion' + k, nothing);
  D.motion.replaceChildren(g, chips({ soft: 'Soft', snappy: 'Snappy', smooth: 'Smooth', bouncy: 'Bouncy' }, m.ease, v => edit(b => { b.motion.ease = v; })), pickOne('Arrives', { rise: 'Rising', words: 'By word', pop: 'Popping in', wipe: 'Wiped in' }, m.enter || 'rise', v => edit(b => { b.motion.enter = v; })),
    slider('Rise', m.rise, 0, 240, 5, v => v + ' px', set('rise')), slider('Blur', m.blur, 0, 30, 1, v => v + ' px', set('blur')), slider('Speed', m.speed, .1, 1.5, .05, v => v.toFixed(2) + ' s', set('speed')));
}
function drawSound() {
  swapVoice();
  const b = P.board, cur = b.fx.find(x => x.id === sel.fx), lv = (n, k) => slider(n, b.levels[k], 0, 100, 1, v => v + '%', v => { edit(x => { x.levels[k] = v; }, 'lv' + k, nothing); if (k === 'voice') D.video.volume = v / 100; if (k === 'music') music.volume = v / 100; });
  const want = b.music ? P.base + b.music : ''; if (music.dataset.src !== want) { music.dataset.src = want; if (want) music.src = want; else { music.pause(); music.removeAttribute('src'); } }
  D.sound.replaceChildren(el('div', { className: 'chips' }, FX.map(k => btn(k[0].toUpperCase() + k.slice(1), () => { ding(k); if (cur) edit(() => { cur.kind = k; }); else { const id = uid(); edit(x => { x.fx.push({ id, kind: k, at: +T.toFixed(3) }); sel = { ...sel, fx: id, photo: null }; }); } }, cur?.kind === k ? 'on' : '', { title: cur ? 'Change the selected effect' : 'Add at the playhead' })), cur && btn('Remove', () => remove(), 'bare')),
    lv('Voice', 'voice'), lv('Music', 'music'), lv('Effects', 'fx'), check('Reduce background noise', b.clean, guard(async v => { try { await setClean(v); } finally { drawSound(); } })),
    el('div', { className: 'row', style: 'margin-top:10px' }, b.music ? [el('span', { className: 'num', style: 'overflow:hidden;text-overflow:ellipsis' }, b.music.split('/').pop().replace(/\.\w+$/, '')), btn('Remove music', () => edit(x => { delete x.music; }), 'bare')] : btn('Add music', async () => { const f = await S.pickFiles('music'); if (f.length) await addMusic(f); })));
}
let whole = false;
function drawColor() {
  const b = P.board, s = scenes().find(x => x.id === sel.scene) || scenes()[0], thumb = `url("${P.base}thumb.jpg")`;
  D.color.replaceChildren(el('div', { className: 'swatches' }, Object.entries(GRADES).map(([k, [n, f]]) => { const i = el('i'); i.style.backgroundImage = thumb; i.style.filter = f; return el('button', { type: 'button', className: (s.grade || '') === k ? 'on' : '', ariaPressed: String((s.grade || '') === k), on: { click: () => edit(() => { for (const x of whole ? scenes() : [s]) { x.grade = k || null; if (!k) delete x.reveal; } }) } }, i, n); })),
    check('Apply to the whole video', whole, v => { whole = v; }), s.grade ? check('Wipe in', s.reveal, v => edit(() => { if (v) s.reveal = true; else delete s.reveal; })) : '');
}
const check = (text, on, set) => el('label', { className: 'tick' }, el('input', { type: 'checkbox', checked: !!on, on: { change: e => set(e.target.checked) } }), text);

const pickOne = (label, map, value, set) => el('label', { className: 'pick' }, label, el('select', { on: { change: e => set(e.target.value) } }, Object.entries(map).map(([k, t]) => el('option', { value: k, selected: k === (value || '') }, t))));
// "Monday, 1,200" → label and number; lines without a number are left out until they have one
function readRows(text, kind = 'bars') {
  return text.split('\n').flatMap(l => { const m = l.match(/^(.*?)[\s,:]*(-?[$€£¥]?\d[\d,]*(?:\.\d+)?)\s*%?\s*$/); const value = m && +m[2].replace(/[^\d.-]/g, ''); return m && isFinite(value) && (kind !== 'bars' || value >= 0) ? [{ label: m[1].trim(), value }] : []; }).slice(0, { bars: 6, line: 24, number: 1 }[kind]);
}
function drawScenes() {
  const keep = D.scenes.closest('.col').scrollTop;
  D.scenes.replaceChildren(...scenes().map((s, i) => {
    const line = wordsIn(s.start, sceneEnd(i)).map(w => w.text).join(' ') || 'No words', on = s.id === sel.scene, v = s.visual || 'none';
    const n = el('div', { className: 'sc' + (on ? ' on' : '') }, el('button', { type: 'button', ariaExpanded: String(on), on: { click: () => pickScene(s.id) } }, el('span', { className: 'num' }, i + 1), el('span', {}, on ? line : line.slice(0, 60), v !== 'none' && el('small', {}, LOOKS[v]))));
    n.dataset.id = s.id; if (!on) return n;
    const type = (k, label) => el('input', { type: 'text', value: s[k] || '', placeholder: label, ariaLabel: label, maxLength: 140, on: { input: e => edit(() => { if (e.target.value) s[k] = e.target.value; else delete s[k]; }, 'text' + k + s.id, nothing) } });
    const rows = el('textarea', { rows: 4, value: (s.data || []).map(d => `${d.label}, ${d.value}`).join('\n'), placeholder: 'One per line, like:\nMonday, 12', ariaLabel: 'Chart numbers, one per line', on: { input: () => edit(() => { s.data = readRows(rows.value, s.chart); }, 'data' + s.id, nothing) } });
    n.append(el('div', { className: 'more' }, chips(LAYOUTS, s.layout || '', k => { edit(() => { if (k) s.layout = k; else delete s.layout; }); seek(Math.min(s.start + 1, (s.start + sceneEnd(i)) / 2)); }), s.layout && pickOne('Backdrop', BACKDROPS, P.board.backdrop || 'night', k => edit(b => { b.backdrop = k; })), el('div', { style: 'height:10px' }), chips(LOOKS, v, k => { if ((k === 'wall' || k === 'ring') && !stills(P.board).length) return toast('Add some pictures first.'); edit(() => { s.visual = k; if (NEEDS.includes(k) && !s.text) s.text = line.split(' ').slice(0, k === 'behind' ? 2 : 5).join(' ').replace(/[.,!?]+$/, ''); }); seek(Math.min(s.start + 1, (s.start + sceneEnd(i)) / 2)); }),
      NEEDS.includes(v) && type('text', v === 'behind' ? 'One to three big words' : 'Text'), v === 'card' && type('subtext', 'Smaller text, optional'), v === 'chart' && [type('text', 'Title'), chips(CHARTS, s.chart || 'bars', k => edit(() => { s.chart = k; s.data = readRows(rows.value, k); })), rows, type('unit', 'Unit, like $ or %')], s.layout === 'split' && (v === 'none' || v === 'wall' || v === 'ring') && type('text', 'Heading'),
      v === 'behind' && slider('Height', s.y ?? 9, 0, 70, 1, x => x + '%', x => edit(() => { s.y = x; }, 'y' + s.id, nothing)),
      pickOne('Camera', ZOOMS, s.zoom, x => edit(() => { if (x) s.zoom = x; else delete s.zoom; })), pickOne('Starts with', ENTERS, s.enter, x => { edit(() => { if (x) s.enter = x; else delete s.enter; }); seek(s.start + (x ? .1 : 0)); }),
      check('Throw off screen at the end', s.exit, x => edit(() => { if (x) s.exit = 'throw'; else delete s.exit; })), i > 0 && el('div', { style: 'margin-top:8px' }, btn('Join with previous', () => { const prev = scenes()[i - 1].id; edit(b => { b.scenes.splice(i, 1); sel = { scene: prev }; }); }, 'bare'))));
    return n;
  })); D.scenes.closest('.col').scrollTop = keep;
}
function pickScene(id, go = true) { sel = { scene: id }; const s = scenes().find(x => x.id === id); drawPanels(); drawTracks(); if (go) seek(s.start + (s.enter ? .35 : 0)); D.scenes.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
function split() {
  const i = sceneAt(T), s = scenes()[i], at = Math.round(T * 30) / 30; if (at - s.start < .3 || sceneEnd(i) - at < .3) throw new Error('Move the playhead further into a scene to split it.');
  const id = 'x' + uid(); edit(b => { b.scenes.splice(i + 1, 0, { id, start: +at.toFixed(5), visual: 'none', grade: s.grade || null }); sel = { scene: id }; });
}
function remove() { if (sel.photo) edit(b => { b.photos = b.photos.filter(p => p.id !== sel.photo); sel = { scene: sel.scene }; }); else if (sel.fx) edit(b => { b.fx = b.fx.filter(p => p.id !== sel.fx); sel = { scene: sel.scene }; }); }

// ---------- timeline ----------
// A frame from the footage for each cut, grabbed one at a time by a second hidden player and then remembered.
let grabber = null;
function still(t, block) {
  const m = P.map.findLast(m => t >= m.at - .001), at = Math.round((m.start + t - m.at + .15) * 10) / 10;
  if (!grabber || grabber.of !== P.proxy) { grabber = { of: P.proxy, v: el('video', { src: P.proxy, muted: true, preload: 'auto' }), done: new Map() }; const v = grabber.v; grabber.next = new Promise(res => { v.onloadeddata = v.onerror = res; }); }
  const g = grabber; if (!g.done.has(at)) {
    const c = el('canvas'); g.done.set(at, c);
    g.next = g.next.then(() => new Promise(res => { const end = setTimeout(res, 3000); g.v.onseeked = () => { c.height = 80; c.width = Math.round(80 * g.v.videoWidth / g.v.videoHeight); c.getContext('2d').drawImage(g.v, 0, 0, c.width, 80); clearTimeout(end); res(); }; g.v.currentTime = at; }));
  }
  block.prepend(g.done.get(at));
}
const pps = () => { const fit = Math.max(1, D.lanes.clientWidth - 24) / P.total; return fit * Math.max(1, 160 / fit) ** zoom; };
function drawTracks() {
  if (!P || !D.lanes?.isConnected) return;
  const k = pps(), w = P.total * k, b = P.board, at = (n, a, d, min = 3) => { n.style.left = a * k + 'px'; n.style.width = Math.max(min, d * k - 1) + 'px'; return n; };
  const lane = (kids, cls = '', c = 'ink') => el('div', { className: 'lane ' + cls, style: `--c:var(--${c})` }, kids);
  const step = [.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * k > 62) || 600, ruler = el('div', { className: 'ruler' });
  for (let t = 0; t < P.total; t += step) ruler.append(at(el('span', {}, step < 1 ? t.toFixed(1) + 's' : t >= 60 ? mmss(t) : t + 's'), t, step));
  const cuts = scenes().map((s, i) => at(el('button', { className: 'blk cutb' + (s.id === sel.scene ? ' on' : ''), ariaLabel: `Scene ${i + 1}`, on: { click: () => pickScene(s.id) } }, el('b', {}, i + 1)), s.start, sceneEnd(i) - s.start));
  scenes().forEach((s, i) => still(s.start, cuts[i]));
  const pics = b.photos.map(p => { const n = at(el('button', { className: 'blk drag' + (p.id === sel.photo ? ' on' : '') }, p.file.split('/').pop().replace(/\.\w+$/, ''), el('span', { className: 'grip' })), p.at, p.dur); return grab(n, p, 'photo'); });
  const over = scenes().flatMap((s, i) => (s.visual || 'none') === 'none' ? [] : [at(el('button', { className: 'blk', on: { click: () => pickScene(s.id) } }, s.text || LOOKS[s.visual]), s.start, sceneEnd(i) - s.start)]);
  const gs = b.captions === false ? [] : RC.groups(P.cut), subs = gs.map((g, i) => at(el('button', { className: 'blk sub', tabIndex: -1, on: { click: () => seek(g[0].start) } }, g.map(x => x.text).join(' ')), g[0].start, (gs[i + 1]?.[0].start ?? P.total) - g[0].start));
  const fx = b.fx.map(f => { const n = el('button', { className: 'blk fxb drag' + (f.id === sel.fx ? ' on' : '') }, f.kind); n.style.left = f.at * k + 'px'; return grab(n, f, 'fx'); });
  const cw = Math.min(12000, Math.ceil(w)), wave = el('canvas', { width: cw, height: 28 }), g = wave.getContext('2d'); wave.style.width = w + 'px'; g.fillStyle = '#f3b541';
  for (const m of P.map) { const n = Math.max(1, Math.round((m.end - m.start) * k * cw / w / 3)); for (let i = 0; i < n; i++) { const a = m.start + (m.end - m.start) * i / n, z = m.start + (m.end - m.start) * (i + 1) / n, h = Math.max(1, Math.max(0, ...P.peaks.slice(Math.floor(a * 25), Math.max(Math.floor(a * 25) + 1, Math.ceil(z * 25)))) * 24); g.fillRect((m.at + (m.end - m.start) * i / n) * k * cw / w, 14 - h / 2, 2, h); } }
  D.inner.style.width = w + 24 + 'px';
  D.inner.replaceChildren(ruler, lane(cuts, 'big'), lane(pics, '', 'photos'), lane(over, '', 'overlay'), lane(subs, '', 'script'), lane(fx, '', 'sound'), lane([wave]), lane(b.music ? [at(el('div', { className: 'blk' }, b.music.split('/').pop().replace(/\.\w+$/, '')), 0, P.total)] : [], '', 'scenes'), D.head);
  D.head.style.left = T * k + 'px'; D.total.textContent = '/ ' + code(P.total);
}
// drag a picture or effect; edges of pictures stretch them; both snap to scenes and the playhead
function grab(n, item, kind) {
  n.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); choose(); } });
  const choose = () => { sel = { scene: sel.scene, [kind]: item.id }; drawPanels(); drawTracks(); };
  n.addEventListener('pointerdown', e => {
    if (job) return; e.stopPropagation(); n.setPointerCapture(e.pointerId);
    const x0 = e.clientX, k = pps(), stretch = e.target.className === 'grip', a0 = item.at, d0 = item.dur || 0, marks = [T, ...scenes().map(s => s.start), P.total]; let next = null;
    const stick = t => marks.reduce((best, m) => Math.abs(m - t) < Math.abs(best - t) ? m : best, t + 7 / k), near = t => { const m = stick(t); return Math.abs(m - t) * k < 7 ? m : t; };
    n.onpointermove = m => { const dx = (m.clientX - x0) / k; if (Math.abs(dx * k) < 3 && !next) return;
      next = stretch ? { dur: clamp(near(a0 + d0 + dx) - a0, .3, P.total - a0) } : { at: clamp(near(a0 + dx), 0, P.total - Math.max(.1, Math.min(d0, P.total))) };
      if (stretch) n.style.width = next.dur * k + 'px'; else n.style.left = next.at * k + 'px'; };
    n.onpointerup = () => { n.onpointermove = n.onpointerup = null; if (!next) return choose(); for (const q in next) next[q] = +next[q].toFixed(3); edit(() => { Object.assign(item, next); sel = { scene: sel.scene, [kind]: item.id }; }); };
  });
  return n;
}
view.addEventListener('pointerdown', e => {
  if (!P || job || !e.target.closest('.lanes') || e.target.closest('.blk:not(div)')) return;
  if (e.offsetY > D.lanes.clientHeight && e.target === D.lanes) return;
  const go = m => seek((m.clientX - D.inner.getBoundingClientRect().left) / pps()); go(e);
  const up = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', up); }; addEventListener('pointermove', go); addEventListener('pointerup', up);
});
addEventListener('keydown', guard(async e => {
  if (!P || job || $('dialog').open) return; const typing = e.target.matches('textarea,input[type=text]'), mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); return e.shiftKey ? travel(redo, undo) : travel(undo, redo); }
  if (typing || mod || e.target.matches('select')) return;
  if (e.key === ' ' && !e.target.matches('button,input')) { e.preventDefault(); if (playing) pause(); else play(); }
  else if (e.key === 's' || e.key === 'S') split();
  else if (e.key === 'Delete' || e.key === 'Backspace') remove();
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.matches('input')) { e.preventDefault(); pause(); seek(T + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)); }
}));

// ---------- Claude ----------
let claude = null;
const wait = ms => new Promise(r => setTimeout(r, ms));
const LOOK_KEYS = ['visual', 'text', 'subtext', 'layout', 'chart', 'unit', 'data'];
async function suggest() {
  pause(); await flush(); const before = clone(P.board), start = snap(), { name } = P; const said = await S.suggest(name); if (P?.name !== name) return;
  const fresh = await S.open(name), after = fresh.board; undo.push(start); redo = [];
  // The edit is already saved. Show it landing piece by piece so it is clear what changed.
  const jobs = [], recut = JSON.stringify(fresh.map) !== JSON.stringify(P.map);
  if (!recut) after.scenes.forEach((s, i) => { const o = before.scenes[i]; if (!o || o.id !== s.id) return;
    if (LOOK_KEYS.some(k => JSON.stringify(o[k]) !== JSON.stringify(s[k]))) jobs.push(['Overlay', 'overlay', b => Object.assign(b.scenes[i], Object.fromEntries(LOOK_KEYS.map(k => [k, s[k]]))), s.id, () => D.scenes.querySelector('.on')]);
    if ((o.zoom || '') !== (s.zoom || '')) jobs.push(['Camera', 'scenes', b => { b.scenes[i].zoom = s.zoom; }, s.id, () => D.scenes.querySelector('.on .pick')]);
    if ((o.grade || '') !== (s.grade || '')) jobs.push(['Color', 'color', b => Object.assign(b.scenes[i], { grade: s.grade, reveal: s.reveal }), s.id, () => D.color.querySelector('.on')]); });
  if (!recut) after.fx.forEach(f => { if (!before.fx.some(x => x.id === f.id)) jobs.push(['Sound', 'sound', b => b.fx.push(f), null, () => [...D.inner.querySelectorAll('.fxb')].at(-1)]); });
  claude = el('div', { className: 'status' }, el('i'), 'Claude is editing'); drawBar(); view.firstChild.inert = true; const cur = {};
  try { for (const [label, color, apply, id, target] of jobs.slice(0, 24)) {
    apply(P.board); built = null; if (id) { sel = { scene: id }; seek(Math.min(scenes().find(x => x.id === id).start + .8, P.total)); } drawPanels(); drawTracks(); frame(); if (id) D.scenes.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    const r = target()?.getBoundingClientRect(); if (r) { if (!cur[label]) { const c = cur[label] = el('div', { className: 'cur', style: `--c:var(--${color});transform:translate(${innerWidth / 2}px,${innerHeight / 2}px)` }, svg('M3 2l7 19 3-8 8-3z', 18), el('span', {}, label)); c.firstChild.style.color = `var(--${color})`; document.body.append(c); c.getBoundingClientRect(); } cur[label].style.transform = `translate(${r.left + Math.min(r.width * .6, 130)}px,${r.top + r.height * .5}px)`; }
    await wait(420);
  } } finally {
    Object.values(cur).forEach(c => { c.style.opacity = 0; setTimeout(() => c.remove(), 450); }); claude = null; view.firstChild.inert = false;
    await load(name); built = null; drawAll();
  }
  if (said?.reply) {
    const d = dialog('bring', el('h1', {}, 'Claude followed the notes'), el('p', {}, said.reply), said.cut > 0 && el('p', {}, `${many(said.cut, 'line')} cut. The video is now ${mmss(P.total)}.`), said.over && el('p', {}, `That is still over the ${mmss(said.limit)} the notes ask for. Untick more lines in the script.`),
      el('p', {}, 'Undo takes it all back.'), el('div', { className: 'row' }, btn('Check it', () => d.close(), 'go')));
    return;
  }
  toast(jobs.length ? `Claude made ${jobs.length} change${jobs.length > 1 ? 's' : ''}. Undo takes them all back.` : 'Claude left it as it is.');
}
async function make() {
  const i = scenes().findIndex(s => NEEDS.includes(s.visual) && !(s.text || '').trim()); if (i >= 0) { pickScene(scenes()[i].id); throw new Error(`Scene ${i + 1} needs some text.`); }
  const c = scenes().findIndex(s => s.visual === 'chart' && !s.data?.length); if (c >= 0) { pickScene(scenes()[c].id); throw new Error(`Scene ${c + 1} needs numbers for its chart.`); }
  pause(); await flush(); const { name } = P; await S.render(name); if (P?.name !== name) return; P.final = (await S.open(name)).final; drawBar(); finished();
}
function finished() {
  pause(); const v = el('video', { src: P.final, controls: true }), d = dialog('wide', el('h1', {}, P.edit.title), v, el('p', {}, 'Saved in Finished, with a subtitles file you can upload next to it in YouTube Studio.'), el('div', { className: 'row' }, btn('Show in folder', () => S.reveal(P.name), 'go'), btn('Keep editing', () => d.close())));
  d.onclose = () => { v.pause(); v.removeAttribute('src'); };
}

// ---------- YouTube text ----------
function youtube() {
  pause(); const p = P.publish, copy = (text, b) => btn('Copy', async e => { await S.copy(text); const n = e.target; n.textContent = 'Copied'; setTimeout(() => { n.textContent = 'Copy'; }, 1200); }, 'bare');
  const write = async () => { d.close(); await flush(); const { name } = P; await S.publish(name); if (P?.name !== name) return; P.publish = (await S.open(name)).publish; youtube(); };
  const about = p && [p.description, p.chapters.join('\n')].filter(Boolean).join('\n\n');
  const d = dialog('', el('h1', {}, 'YouTube text'), ...(p ? [el('div', { className: 'copies' }, p.titles.map(t => el('div', {}, el('span', {}, t), copy(t))), el('div', { className: 'long' }, el('span', {}, about), copy(about)))] : [el('p', {}, 'Claude reads the script and suggests titles, a description and chapters. Check them before you post.')]),
    el('div', { className: 'row' }, btn(p ? 'Write it again' : 'Write it', write, p ? '' : 'go'), btn('Close', () => d.close(), p ? 'go' : '')));
}

// ---------- thumbnail ----------
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That picture could not be opened.')); i.src = src; });
async function thumbnail() {
  pause(); await flush(); const { name } = P, spot = () => { const m = P.map[Math.max(0, P.map.findLastIndex(m => T >= m.at - .0005))]; return Math.min(m.end - .04, m.start + T - m.at); };
  let art = await S.still({ name }); if (!art) art = await S.still({ name, at: spot() }); if (P?.name !== name) return;
  let [back, cut] = await Promise.all([loadImg(art.frame), loadImg(art.you)]); const [W, H] = P.edit.format === 'landscape' ? [1280, 720] : SIZES[P.edit.format];
  const st = { text: (P.publish?.thumbnail?.[0] || P.edit.title).slice(0, 40), color: P.board.accent, size: 100, x: .5, y: .24, px: 0, py: 0, zoom: 100, backdrop: 'blur', order: 'behind', line: 8, ...P.board.thumb };
  // Keep only the person: drop faint leftovers, then any piece not joined to the largest one.
  const you = el('canvas', { width: W, height: H }), yg = you.getContext('2d', { willReadFrequently: true }); yg.drawImage(cut, 0, 0, W, H); {
    const px = yg.getImageData(0, 0, W, H), a = px.data, id = new Int32Array(W * H), stack = []; let n = 0, best = 0, most = 0;
    for (let i = 0; i < id.length; i++) { if (id[i] || a[i * 4 + 3] < 100) continue; n++; let count = 0; id[i] = n; stack.push(i);
      while (stack.length) { const p = stack.pop(), x = p % W; count++; for (const q of [x && p - 1, x < W - 1 && p + 1, p - W, p + W]) if (q !== false && q >= 0 && q < id.length && !id[q] && a[q * 4 + 3] >= 100) { id[q] = n; stack.push(q); } }
      if (count > most) { most = count; best = n; } }
    const near = i => { for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (id[i + y * W + x] === best) return true; return false; }; // soft edge pixels stay
    if (best) for (let i = 0; i < id.length; i++) if (a[i * 4 + 3] && id[i] !== best && !near(i)) a[i * 4 + 3] = 0;
    yg.putImageData(px, 0, 0); }
  const c = el('canvas', { width: W, height: H, ariaLabel: 'Thumbnail. Drag the words or yourself to move them.' }), g = c.getContext('2d'); let edge = null, box = null;
  const outline = () => { // white cutout edge, made once per picture because it is the slow part
    edge = el('canvas', { width: W, height: H }); const e = edge.getContext('2d'); for (let i = 0; i < 24; i++) e.drawImage(you, Math.cos(i * Math.PI / 12) * st.line, Math.sin(i * Math.PI / 12) * st.line, W, H);
    e.globalCompositeOperation = 'source-in'; e.fillStyle = '#fff'; e.fillRect(0, 0, W, H); };
  const layout = () => { // break into the lines that allow the largest type
    const words = st.text.trim().toUpperCase().split(/\s+/), wide = l => { g.font = '800 100px Studio'; g.letterSpacing = '-3px'; return g.measureText(l).width; }; let best = { px: 0, lines: [''] };
    for (let n = 1; n <= Math.min(3, words.length); n++) { const goal = words.join(' ').length / n, lines = ['']; for (const w of words) { const l = lines.at(-1); if (l && (l + ' ' + w).length > goal + 2 && lines.length < n) lines.push(w); else lines[lines.length - 1] = l ? l + ' ' + w : w; }
      const px = Math.min(W * .86 / Math.max(...lines.map(wide)) * 100, H * (st.order === 'behind' ? .42 : .62) / lines.length, H * .36); if (px > best.px) best = { px, lines }; }
    return { ...best, px: best.px * st.size / 100 }; };
  const words = () => { if (!st.text.trim()) { box = null; return; } const { px, lines } = layout(); g.font = `800 ${px}px Studio`; g.letterSpacing = -px * .03 + 'px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    box = { h: lines.length * px * .95, w: Math.max(...lines.map(l => g.measureText(l).width)) }; lines.forEach((l, i) => { const y = st.y * H + (i - (lines.length - 1) / 2) * px * .95; g.lineWidth = px * .13; g.strokeStyle = '#0c0e12'; g.strokeText(l, st.x * W, y); g.fillStyle = st.color; g.fillText(l, st.x * W, y); }); };
  const draw = () => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.filter = { blur: 'blur(14px) brightness(.72)', dark: 'brightness(.4) saturate(.8)', plain: 'none' }[st.backdrop]; const pad = st.backdrop === 'blur' ? 30 : 0; g.drawImage(back, -pad, -pad, W + pad * 2, H + pad * 2); g.filter = 'none';
    if (st.order === 'behind') words();
    const k = st.zoom / 100; g.save(); g.translate(W / 2 + st.px * W, H + st.py * H); g.scale(k, k); g.translate(-W / 2, -H); if (st.line && st.backdrop !== 'plain') g.drawImage(edge, 0, 0); if (st.backdrop !== 'plain' || st.order === 'behind') g.drawImage(you, 0, 0, W, H); g.restore();
    if (st.order !== 'behind') words(); };
  const set = (k, v) => { st[k] = v; if (k === 'line') outline(); draw(); }, two = (label, map, k) => pickOne(label, map, st[k], v => set(k, v));
  c.onpointerdown = e => { const r = c.getBoundingClientRect(), at = m => [(m.clientX - r.left) / r.width, (m.clientY - r.top) / r.height], [x, y] = at(e), text = box && Math.abs(x - st.x) * W < box.w / 2 && Math.abs(y - st.y) * H < box.h / 2, o = { ...st };
    c.setPointerCapture(e.pointerId); c.onpointermove = m => { const [a, b] = at(m); if (text) { st.x = clamp(o.x + a - x, 0, 1); st.y = clamp(o.y + b - y, 0, 1); } else if (st.backdrop !== 'plain') { st.px = clamp(o.px + a - x, -.8, .8); st.py = clamp(o.py + b - y, -.5, .8); } draw(); }; c.onpointerup = () => { c.onpointermove = null; }; };
  const input = el('input', { type: 'text', value: st.text, maxLength: 60, ariaLabel: 'Words', on: { input: e => set('text', e.target.value) } }), ideas = P.publish?.thumbnail || [];
  const keep = () => edit(b => { b.thumb = { ...st }; }, '', nothing);
  const d = dialog('wide thumb', el('h1', {}, 'Thumbnail'), el('div', { className: 'maker' }, el('div', { className: 'stage' }, c), el('div', { className: 'knobs' }, input, ideas.length ? el('div', { className: 'chips' }, ideas.map(t => btn(t, () => { input.value = t; set('text', t); }))) : null,
    slider('Words', st.size, 30, 150, 1, v => v + '%', v => set('size', v)), slider('You', st.zoom, 50, 200, 1, v => v + '%', v => set('zoom', v)), slider('Outline', st.line, 0, 20, 1, v => v + ' px', v => set('line', v)),
    two('Background', { blur: 'Blurred', dark: 'Darkened', plain: 'As filmed' }, 'backdrop'), two('Words go', { behind: 'Behind you', front: 'In front' }, 'order'), el('label', { className: 'tick' }, el('input', { type: 'color', value: st.color, on: { input: e => set('color', e.target.value) } }), 'Word color'),
    btn('Use the frame at the playhead', async () => { keep(); d.close(); await S.still({ name, at: spot() }); if (P?.name === name) await thumbnail(); }, 'bare'))),
    el('div', { className: 'row' }, btn('Save thumbnail', async () => { keep(); await S.saveThumb({ name, data: c.toDataURL('image/jpeg', .92) }); d.close(); toast('Saved in Finished as ' + name + '-thumbnail.jpg'); }, 'go'), btn('Close', () => { keep(); d.close(); })));
  await document.fonts.load('800 100px Studio'); outline(); draw();
}
guard(home)();
