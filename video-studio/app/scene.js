// Draws everything on top of the footage. The app's preview and the final render both use this file,
// so what you see is what you get. draw(t) depends only on t, which keeps frame-by-frame rendering exact.
(root => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const EASES = {
    soft: x => 1 - (1 - x) ** 3,
    snappy: x => x >= 1 ? 1 : 1 - 2 ** (-10 * x),
    smooth: x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2,
    bouncy: x => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2,
  };
  const MOTION = { ease: 'soft', rise: 60, blur: 6, speed: .5 };

  function groups(words, limit = 4) {
    const out = []; let cur = [];
    for (const w of words) { cur.push(w); if (cur.length === limit || /[.!?,]$/.test(w.text)) { out.push(cur); cur = []; } }
    return cur.length ? [...out, cur] : out;
  }
  function div(cls, parent, text) {
    const n = document.createElement('div'); n.className = cls; if (text != null) n.textContent = text; parent.append(n); return n;
  }

  // els: frame (moves on "throw"), under (behind the person), over, caps
  function build(els, s) {
    const { W, H, dur } = s, wide = W > H, m = { ...MOTION, ...s.motion }, ease = EASES[m.ease] || EASES.soft, acts = [];
    const clips = [...els.over.querySelectorAll('[data-clip]')]; // footage the renderer has already placed
    for (const k of ['under', 'over', 'caps']) els[k].replaceChildren();
    els.frame.style.transform = '';
    const enter = (n, at, extra = '', rise = m.rise) => acts.push(t => {
      const x = clamp((t - at) / m.speed), e = ease(x);
      n.style.opacity = clamp(x * 2.2);
      n.style.transform = `${extra} translateY(${((1 - e) * rise).toFixed(2)}px)`;
      n.style.filter = x < 1 && m.blur ? `blur(${((1 - clamp(e)) * m.blur).toFixed(2)}px)` : '';
    });
    const text = s.text || '';
    if (s.visual === 'behind') {
      const n = div('rc-behind', els.under, text), longest = Math.max(1, ...text.split(/\s+/).map(x => x.length));
      n.style.fontSize = Math.min(330, Math.floor(W * .9 / (longest * .72))) + 'px'; n.style.top = (s.y ?? 9) + '%'; n.style.color = s.accent;
      enter(n, .05, '', m.rise * 2.5);
    } else if (s.visual === 'prompt') {
      const n = div('rc-bar', els.over), step = Math.min(.04, dur * .6 / Math.max(1, text.length)); n.style.width = wide ? '46%' : '86%';
      const cs = [...text].map(c => { const x = document.createElement('span'); x.textContent = c; n.append(x); return x; });
      enter(n, 0, '', -m.rise); acts.push(t => cs.forEach((c, i) => { c.style.opacity = t >= .3 + i * step ? 1 : 0; }));
    } else if (s.visual === 'card') {
      const n = div('rc-card', els.over); n.style.width = wide ? '46%' : '86%'; div('rc-t', n, text); if (s.subtext) div('rc-s', n, s.subtext);
      enter(n, .05);
    } else if ((s.visual === 'wall' || s.visual === 'ring') && s.images.length) {
      const ring = s.visual === 'ring', box = div(ring ? 'rc-stage' : 'rc-wall', els.over), hold = ring ? div('rc-ring', box) : box;
      for (let i = 0; i < (ring ? 8 : 9); i++) {
        const n = document.createElement('img'); n.src = s.images[i % s.images.length]; n.alt = ''; hold.append(n);
        if (ring) n.style.transform = `rotateY(${i * 45}deg) translateZ(430px)`; else enter(n, i * .05, '', m.rise);
      }
      if (ring) acts.push(t => { hold.style.transform = `rotateY(${(-200 * t / dur).toFixed(3)}deg)`; });
    }
    for (const p of s.photos || []) {
      const own = p.clip && clips.shift(), n = own || div('', els.over), img = own ? own.firstElementChild : document.createElement(p.clip ? 'video' : 'img');
      n.className = 'rc-photo rc-' + p.style; if (own) els.over.append(own); else { if (p.clip) { img.muted = true; img.preload = 'auto'; } else img.alt = ''; img.src = p.src; n.append(img); }
      acts.push(t => {
        const on = t >= p.at && t < p.at + p.dur, x = clamp((t - p.at) / m.speed), e = ease(x), out = clamp((p.at + p.dur - t) / .18);
        n.style.visibility = on ? 'visible' : 'hidden';
        if (p.clip && !own) { // preview only: follow the playhead
          const want = clamp(t - p.at, 0, (img.duration || 1e9) - .04), run = on && s.playing?.() && t - p.at < (img.duration || 0) - .05;
          if (Math.abs(img.currentTime - want) > (run ? .25 : .03) && !img.seeking) img.currentTime = want;
          if (run && img.paused) img.play().catch(() => {}); else if (!run && !img.paused) img.pause();
        }
        if (!on) return;
        n.style.opacity = Math.min(clamp(x * 2.2), out);
        n.style.transform = `translateY(${((1 - e) * m.rise).toFixed(2)}px)`; n.style.filter = x < 1 && m.blur ? `blur(${((1 - clamp(e)) * m.blur).toFixed(2)}px)` : '';
        img.style.transform = p.style === 'full' && !p.clip ? `scale(${(1 + .06 * clamp((t - p.at) / p.dur)).toFixed(5)})` : '';
      });
    }
    if (s.enter === 'flash' || s.enter === 'dip') {
      const n = div('rc-full', els.over); n.style.background = s.enter === 'flash' ? '#fff' : '#000'; acts.push(t => { n.style.opacity = 1 - clamp(t / .3); });
    }
    if (s.captions) {
      const gs = groups(s.words).map(g => {
        const n = div('rc-cap', els.caps); n.style.fontSize = s.cap.px + 'px'; n.style.bottom = s.cap.bottom + '%';
        return { n, g, spans: g.map((w, i) => { const x = document.createElement('span'); x.textContent = w.text; if (i) n.append(' '); n.append(x); return x; }) };
      });
      acts.push(t => gs.forEach(({ n, g, spans }, i) => {
        const on = t >= g[0].at && t < (gs[i + 1] ? gs[i + 1].g[0].at : Infinity); n.style.visibility = on ? 'visible' : 'hidden'; if (!on) return;
        const now = g.findLastIndex(w => t >= w.at); spans.forEach((x, j) => { x.style.color = j === now ? s.accent : '#fff'; });
      }));
    }
    if (s.exit === 'throw') acts.push(t => {
      const x = clamp((t - Math.max(0, dur - .4)) / .4) ** 3;
      els.frame.style.transform = `translate(${W * 1.4 * x}px,${-H * .25 * x}px) rotate(${28 * x}deg)`;
    });
    if (els.graded) acts.push(t => {
      const a = dur * .15, d = Math.min(1.2, dur * .6), x = s.reveal ? EASES.smooth(clamp((t - a) / d)) : 1;
      els.graded.style.clipPath = `inset(0 0 0 ${(100 * (1 - x)).toFixed(3)}%)`;
    });
    const draw = t => { for (const f of acts) f(t); };
    draw(0);
    return draw;
  }
  root.RoughCut = { build, groups, EASES, MOTION };
})(window);
