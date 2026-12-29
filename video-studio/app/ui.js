const S = window.studio, $ = id => document.getElementById(id), view = $('view');
let P = null, step = 1, player = null, saving = null;

function el(tag, props = {}, ...kids) {
  const { on, ...rest } = props, n = document.createElement(tag);
  for (const [k, v] of Object.entries(rest)) k in n ? n[k] = v : n.setAttribute(k, v);
  for (const [k, f] of Object.entries(on || {})) n.addEventListener(k, f);
  n.append(...kids.filter(x => x != null && x !== false));
  return n;
}
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function toast(msg) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').hidden = true, 9000); }
const guard = f => async (...a) => { try { return await f(...a); } catch (e) { toast(e.message); } };
S.onProgress(p => {
  $('busy').hidden = !p;
  if (p) { $('busyWhat').textContent = p.what; $('busyBar').value = p.done / p.total || 0; if (document.activeElement !== $('busyStop')) $('busyStop').focus(); }
});
$('busyStop').onclick = () => S.stop();
$('brand').onclick = guard(async () => { await flush(); home(); });
$('toast').onclick = () => $('toast').hidden = true;

// ---- home ----
async function home() {
  P = null; player = null; $('steps').hidden = true;
  const h = await S.home();
  const pick = guard(async () => { if (await S.pickLibrary()) home(); });
  if (!h.library) return view.replaceChildren(el('div', { className: 'panel page' }, el('h1', {}, 'Where should videos live?'),
    el('p', {}, 'Pick a folder on your shared drive. Anyone who opens Rough Cut and picks the same folder sees the same videos.'),
    el('button', { className: 'go', on: { click: pick } }, 'Choose folder')));
  if (!h.ok) return view.replaceChildren(el('div', { className: 'panel page' }, el('h1', {}, "Can't find your video folder"),
    el('p', {}, `${h.library} isn't available. Connect to your drive, then try again.`),
    el('div', { className: 'row' }, el('button', { className: 'go', on: { click: guard(home) } }, 'Try again'), el('button', { on: { click: pick } }, 'Choose another folder'))));
  const drop = el('button', { className: 'drop', on: {
    click: guard(async () => { const f = await S.pickFootage(); if (f) setup(f); }),
    dragover: e => { e.preventDefault(); drop.classList.add('over'); }, dragleave: () => drop.classList.remove('over'),
    drop: e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) setup(S.pathOf(f)); } } },
    'Start a new video', el('small', {}, 'Drop a recording here, or click to choose one'));
  view.replaceChildren(drop, el('h2', { style: 'margin-top:32px' }, 'Your videos'),
    h.projects.length ? el('div', { className: 'grid' }, ...h.projects.map(p => el('button', { className: 'proj', on: { click: guard(() => open(p.name)) } },
      el('img', { src: p.thumb || '', alt: '' }), el('div', {}, el('b', {}, p.title), el('span', {}, `${p.step}, ${mmss(p.duration)} recorded`)))))
      : el('p', {}, 'Nothing here yet. Your first video will show up here.'),
    el('footer', {}, `Saved in ${h.library}`, el('button', { on: { click: pick } }, 'Change folder')));
}
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => e.preventDefault());

function setup(file) {
  const guess = file.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  const title = el('input', { type: 'text', value: guess, maxLength: 80 });
  const shape = (v, a, b, checked) => el('label', {}, el('input', { type: 'radio', name: 'shape', value: v, checked }), ' ' + a, el('small', {}, b));
  view.replaceChildren(el('form', { className: 'panel page', on: { submit: guard(async e => {
    e.preventDefault();
    const name = await S.create({ file, title: title.value, format: document.querySelector('[name=shape]:checked').value });
    await open(name);
  }) } }, el('h1', {}, 'New video'), el('label', { className: 'field' }, el('span', {}, 'Name'), title),
    el('fieldset', { className: 'shapes' }, el('legend', {}, 'Shape'), shape('landscape', 'YouTube', 'Wide, 16:9', true), shape('portrait', 'Shorts', 'Tall, 9:16'), shape('square', 'Square', '1:1')),
    el('div', { className: 'row' }, el('button', { className: 'go' }, 'Import and find the pauses'), el('button', { type: 'button', on: { click: home } }, 'Cancel'))));
  title.select();
}

// ---- project ----
async function open(name, at) {
  P = await S.open(name);
  if (!P.edit) throw new Error('This video could not be opened.');
  step = at || (P.final ? 3 : P.cut ? 2 : 1);
  show();
}
function show() {
  $('steps').hidden = false;
  $('steps').replaceChildren(...['1. Cut', '2. Style', '3. Finish'].map((t, i) => {
    const b = el('button', { disabled: i > 0 && !P.cut, on: { click: guard(async () => { await flush(); await open(P.name, i + 1); }) } }, t);
    if (step === i + 1) b.setAttribute('aria-current', 'step');
    return b;
  }));
  [cutStep, styleStep, finishStep][step - 1]();
  scrollTo(0, 0);
}
const head = (title, text, ...btns) => el('div', { className: 'head' }, el('div', {}, el('h1', {}, title), el('p', {}, text)), el('div', { className: 'row' }, ...btns));

function cutStep() {
  const segs = P.edit.segments, video = el('video', { src: P.proxy, controls: true, preload: 'auto' }), len = el('b');
  player = video;
  const rows = segs.map(s => {
    const box = el('input', { type: 'checkbox', checked: s.keep, ariaLabel: 'Keep: ' + s.text, on: { change: () => { s.keep = box.checked; draw(); } } });
    return el('div', { className: 'line' }, box, el('button', { className: 'say', title: 'Play from here', on: { click: () => { video.currentTime = s.start; video.play(); } } },
      s.text || '(no words)', el('small', {}, mmss(s.start) + (s.reason ? ' · ' + s.reason : ''))));
  });
  const draw = () => {
    rows.forEach((r, i) => r.classList.toggle('off', !segs[i].keep));
    len.textContent = `${mmss(segs.filter(s => s.keep).reduce((t, s) => t + s.end - s.start, 0))} kept of ${mmss(P.edit.duration)}`;
  };
  const tick = () => {
    if (player !== video) return;
    if (!video.paused && !video.seeking) {
      const t = video.currentTime, i = segs.findIndex(s => t >= s.start - .03 && t < s.end);
      rows.forEach((r, j) => r.classList.toggle('now', i === j));
      if (i < 0 || !segs[i].keep) { const n = segs.find(s => s.keep && s.start > t); if (n) video.currentTime = n.start; else video.pause(); }
    }
    requestAnimationFrame(tick);
  };
  view.replaceChildren(head(P.edit.title, 'Pauses are already gone. Untick any line you want to drop. Click a line to hear it.',
    el('button', { className: 'go', on: { click: guard(async () => { await S.cut({ name: P.name, keep: segs.filter(s => s.keep).map(s => s.id) }); await open(P.name, 2); }) } }, 'Use this cut')),
    el('div', { className: 'split' }, el('div', { className: 'stick' }, video, len), el('div', {}, ...rows)));
  draw(); tick();
}

const LOOKS = { none: 'Just me', behind: 'Big words behind me', prompt: 'Typing bar', card: 'Title card', wall: 'Photo wall', ring: 'Spinning photos' };
const GRADES = { '': 'Natural color', golden: 'Golden hour', moody: 'Moody' };
const pickList = (label, map, value, change) => el('select', { ariaLabel: label, on: { change: e => change(e.target.value) } },
  ...Object.entries(map).map(([v, t]) => el('option', { value: v, selected: v === (value || '') }, t)));
const check = (text, value, change) => el('label', {}, el('input', { type: 'checkbox', checked: !!value, on: { change: e => change(e.target.checked) } }), text);

function save() { clearTimeout(saving); const p = P; saving = setTimeout(() => { saving = null; S.saveBoard({ name: p.name, board: p.board }).catch(e => toast(e.message)); }, 400); }
async function flush() { if (saving) { clearTimeout(saving); saving = null; await S.saveBoard({ name: P.name, board: P.board }); } }

function styleStep() {
  const b = P.board, sc = b.scenes, video = el('video', { src: P.cut, controls: true, preload: 'auto' });
  player = video;
  const needs = v => ['behind', 'prompt', 'card'].includes(v);
  const card = (s, i) => {
    const end = i + 1 < sc.length ? sc[i + 1].start : Infinity, node = el('div', { className: 'scene' });
    const fill = () => {
      const set = (k, v) => { if (v === '' || v === false || v == null) delete s[k]; else s[k] = v; save(); };
      const look = pickList('What to show', { ...LOOKS }, s.visual || 'none', v => { s.visual = v; if (needs(v) && !s.text) s.text = P.words.filter(w => w.start >= s.start - .05 && w.start < end).slice(0, v === 'behind' ? 2 : 6).map(w => w.text).join(' ').replace(/[.,!?]+$/, '') || 'Title'; save(); fill(); });
      const grade = pickList('Color', GRADES, s.grade, v => { s.grade = v || null; if (!v) delete s.reveal; save(); fill(); });
      const text = (k, ph) => el('input', { type: 'text', value: s[k] || '', placeholder: ph, ariaLabel: ph, maxLength: 140, on: { input: e => set(k, e.target.value) } });
      node.replaceChildren(el('button', { className: 'say', title: 'Play this part', on: { click: () => { video.currentTime = s.start; video.play(); } } },
        `${mmss(s.start)}  ${P.words.filter(w => (w.start + w.end) / 2 >= s.start && (w.start + w.end) / 2 < end).map(w => w.text).join(' ') || '(no words)'}`),
        el('div', { className: 'row' }, look, grade, s.grade && check('Wipe the color in', s.reveal, v => set('reveal', v)), check('Throw off screen at the end', s.exit, v => set('exit', v ? 'throw' : ''))),
        needs(s.visual) ? text('text', s.visual === 'behind' ? '1 to 3 big words' : 'Text to show') : '', s.visual === 'card' ? text('subtext', 'Smaller text (optional)') : '');
    };
    fill(); return node;
  };
  const cards = sc.map(card);
  video.ontimeupdate = () => { let n = -1; sc.forEach((s, i) => { if (video.currentTime >= s.start - .02) n = i; }); cards.forEach((c, i) => c.classList.toggle('now', i === n)); };
  view.replaceChildren(head('Pick a look', 'Leave most parts as "Just me" and dress up the moments that matter.',
    el('button', { on: { click: guard(async () => { await flush(); await S.suggest(P.name); await open(P.name, 2); toast('Claude picked some looks. Change anything you like.'); }) } }, 'Let Claude choose'),
    el('button', { className: 'go', on: { click: guard(make) } }, 'Make my video')),
    el('div', { className: 'split' }, el('div', { className: 'stick' }, video,
      el('div', { className: 'set' }, check('Captions on the video', b.captions !== false, v => { b.captions = v; save(); }),
        el('label', {}, el('input', { type: 'color', value: b.accent || '#ffd84d', on: { input: e => { b.accent = e.target.value; save(); } } }), 'Highlight color'))),
      el('div', {}, ...cards)));
}
async function make() {
  const bad = P.board.scenes.find(s => ['behind', 'prompt', 'card'].includes(s.visual) && !(s.text || '').trim());
  if (bad) throw new Error(`The part at ${mmss(bad.start)} needs some text to show.`);
  clearTimeout(saving); saving = null;
  await S.saveBoard({ name: P.name, board: P.board });
  await S.render(P.name); await open(P.name, 3);
}
function finishStep() {
  if (!P.final) return view.replaceChildren(head('Not made yet', 'Choose your looks, then make the video.', el('button', { className: 'go', on: { click: guard(make) } }, 'Make my video')));
  player = el('video', { src: P.final, controls: true });
  view.replaceChildren(head('Your video', 'The folder also has a captions file (.srt) to upload with it in YouTube Studio.',
    el('button', { on: { click: guard(async () => { await open(P.name, 2); }) } }, 'Change something'),
    el('button', { className: 'go', on: { click: guard(() => S.reveal(P.name)) } }, 'Show in folder')), player);
}
guard(home)();
