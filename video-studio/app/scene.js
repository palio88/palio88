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

  const luma = hex => [1, 3, 5].reduce((n, i, j) => n + parseInt(hex.slice(i, i + 2), 16) * [.299, .587, .114][j], 0);
  const put = (n, x, y, w, h) => { if (n) Object.assign(n.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); };
  // Where the speaker and the content go. "split": speaker in a rounded box with the head out over its edge.
  // "cutout": speaker cut out in front of the backdrop. Returns the size of the content area.
  function place(els, s) {
    const { W, H } = s, wide = W > H, split = s.layout === 'split', alone = s.layout === 'cutout' && !s.waiting;
    for (const n of [els.frame, els.caps]) { n.classList.toggle('rc-split', split); n.classList.toggle('rc-light', split && Backdrops.light.includes(s.backdrop)); }
    if (els.bg) els.bg.style.display = split || alone ? '' : 'none';
    els.box.style.opacity = alone ? 0 : 1; els.box.style.clipPath = split ? `inset(0 round ${wide ? '44px' : '44px 44px 0 0'})` : '';
    if (els.person) els.person.style.clipPath = '';
    if (!split) { for (const n of [els.box, els.fit, els.person, els.under, els.over]) put(n, 0, 0, W, H); return [W, H]; }
    const [hx, top] = s.head || [.5, .29], pop = top < .04 ? 0 : (wide ? .07 : .045) * H, tall = Math.min(.8 * H, 1.15 * (1 - top) * H - pop); // no tighter on the face than 115%
    const [bx, by, bw, bh] = wide ? [.55 * W, (H - tall + pop) / 2, .41 * W, tall] : [.04 * W, .5 * H, .92 * W, .5 * H], k = Math.max(bw / W, (bh + pop) / (H * (1 - top)));
    const x = clamp(bx + bw / 2 - hx * W * k, bx + bw - W * k, bx), y = by - pop - top * H * k, r = 44;
    put(els.box, bx, by, bw, bh); put(els.fit, x - bx, y - by, W * k, H * k); put(els.person, x, y, W * k, H * k);
    // the box already shows everything below its edge; only what rises above it comes from the cutout
    if (els.person) els.person.style.clipPath = `inset(0 ${x + W * k - bx - bw + r}px ${y + H * k - by - 2}px ${bx + r - x}px)`;
    const area = wide ? [.04 * W, .1 * H, .48 * W, .68 * H] : [.04 * W, .05 * H, .92 * W, .335 * H];
    put(els.under, ...area); put(els.over, ...area); return [area[2], area[3]];
  }

  function chart(s, card, acts, m) {
    const data = s.data || [], kind = s.chart || 'bars', at = .25, places = Math.max(0, ...data.map(d => (String(d.value).split('.')[1] || '').length)), u = s.unit || '';
    const show = v => { const n = Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: places }), sign = v < 0 ? '-' : ''; return /^[$€£¥]$/.test(u) ? sign + u + n : sign + n + (/^[a-z]{2,}/i.test(u) ? ' ' : '') + u; };
    if (!data.length) return;
    if (kind === 'number') { const n = div('rc-big', card), d = data[0]; if (d.label) div('rc-s', card, d.label); acts.push(t => { n.textContent = show(d.value * EASES.soft(clamp((t - at) / 1.1))); }); return; }
    if (kind === 'bars') {
      const top = Math.max(...data.map(d => d.value)) || 1, box = div('rc-bars', card);
      data.forEach((d, i) => { div('rc-l', box, d.label); const row = div('rc-row', box), b = div('rc-b', row), v = div('rc-v', row); b.style.background = s.accent;
        acts.push(t => { const e = EASES.soft(clamp((t - at - i * .12) / .8)); b.style.width = `calc((100% - 190px) * ${(d.value / top * e).toFixed(5)})`; v.textContent = show(d.value * e); v.style.opacity = clamp(e * 4); }); });
      return;
    }
    const vals = data.map(d => d.value), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), w = 1000, h = 380, px = i => 14 + i * (w - 28) / Math.max(1, data.length - 1), py = v => h - 16 - (v - lo) / ((hi - lo) || 1) * (h - 90);
    const ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'svg'), add = (tag, a) => { const n = document.createElementNS(ns, tag); for (const k in a) n.setAttribute(k, a[k]); g.append(n); return n; };
    g.setAttribute('viewBox', `0 0 ${w} ${h}`); g.setAttribute('class', 'rc-line'); add('line', { x1: 0, x2: w, y1: py(0), y2: py(0), stroke: '#3a414d', 'stroke-width': 2 });
    const pts = vals.map((v, i) => [px(i), py(v)]), path = add('polyline', { points: pts.map(p => p.join()).join(' '), fill: 'none', stroke: s.accent, 'stroke-width': 7, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': 1 });
    const last = pts.at(-1), dot = add('circle', { cx: last[0], cy: last[1], r: 13, fill: s.accent, stroke: '#15181e', 'stroke-width': 6 }), note = (i, end) => { const n = add('text', { x: end ? w - 2 : 2, y: pts[i][1] - 28, fill: '#fff', 'font-size': 46, 'font-weight': 800, 'text-anchor': end ? 'end' : 'start' }); n.textContent = show(vals[i]); return n; };
    const a = note(0, false), z = pts.length > 1 ? note(pts.length - 1, true) : a; card.append(g); const ends = div('rc-ends', card); div('', ends, data[0].label); if (data.length > 1) div('', ends, data.at(-1).label);
    acts.push(t => { const e = EASES.smooth(clamp((t - at) / 1.2)); path.setAttribute('stroke-dashoffset', 1 - e); path.style.opacity = e > 0 ? 1 : 0; dot.style.opacity = z.style.opacity = clamp((e - .93) / .07); a.style.opacity = clamp((t - at) / .3); });
  }

  // els: frame (moves on "throw"), under (behind the person), over, caps
  function build(els, s) {
    const { W, H, dur } = s, [aw] = place(els, s), split = s.layout === 'split', wide = W > H && !split, m = { ...MOTION, ...s.motion }, ease = EASES[m.ease] || EASES.soft, acts = [];
    const clips = [...els.over.querySelectorAll('[data-clip]')]; // footage the renderer has already placed
    for (const k of ['under', 'over', 'caps']) els[k].replaceChildren();
    els.frame.style.transform = '';
    const bg = els.bg && els.bg.style.display !== 'none' && Backdrops.mount(els.bg, s.backdrop || 'night', s.accent, W, H); if (bg) acts.push(bg.draw);
    const enter = (n, at, rise = m.rise, texts = []) => {
      const kind = m.enter || 'rise', parts = kind === 'words' ? texts.flatMap(x => { // one word after another
        const words = x.textContent.split(/\s+/).filter(Boolean); x.replaceChildren(); return words.map((w, i) => { if (i) x.append(' '); const y = document.createElement('span'); y.className = 'rc-w'; y.textContent = w; x.append(y); return y; }); }) : [];
      const soft = (y, x, e) => { y.style.filter = x < 1 && m.blur ? `blur(${((1 - clamp(e)) * m.blur).toFixed(2)}px)` : ''; };
      acts.push(t => {
        const x = clamp((t - at) / m.speed), e = ease(x); n.style.opacity = parts.length && !n.matches('.rc-card,.rc-bar') ? 1 : clamp(x * 2.2);
        if (kind === 'wipe') { n.style.clipPath = x < 1 ? `inset(-20% ${(100 * (1 - clamp(e))).toFixed(2)}% -20% -5%)` : ''; return; }
        n.style.transform = parts.length ? '' : kind === 'pop' ? `scale(${(.8 + .2 * e).toFixed(4)})` : `translateY(${((1 - e) * rise).toFixed(2)}px)`; if (!parts.length) soft(n, x, e);
        parts.forEach((p, i) => { const x = clamp((t - at - i * .09) / m.speed), e = ease(x); p.style.opacity = clamp(x * 2.2); p.style.transform = `translateY(${((1 - e) * .45).toFixed(3)}em)`; soft(p, x, e); });
      });
    };
    const text = s.text || '';
    if (s.visual === 'behind') {
      const n = div('rc-behind', els.under, text), longest = Math.max(1, ...text.split(/\s+/).map(x => x.length));
      n.style.fontSize = Math.min(split ? 230 : 330, Math.floor(aw * .9 / (longest * .72))) + 'px'; n.style.top = (s.y ?? 9) + '%'; n.style.color = s.accent;
      enter(n, .05, m.rise * 2.5, [n]);
    } else if (s.visual === 'prompt') {
      const n = div('rc-bar', els.over), step = Math.min(.04, dur * .6 / Math.max(1, text.length)); n.style.width = wide ? '46%' : '86%';
      const cs = [...text].map(c => { const x = document.createElement('span'); x.textContent = c; n.append(x); return x; });
      enter(n, 0, -m.rise); acts.push(t => cs.forEach((c, i) => { c.style.opacity = t >= .3 + i * step ? 1 : 0; }));
    } else if (s.visual === 'card') {
      const n = div('rc-card', els.over); n.style.width = wide ? '46%' : '86%'; const ts = [div('rc-t', n, text)]; if (s.subtext) ts.push(div('rc-s', n, s.subtext));
      enter(n, .05, m.rise, ts);
    } else if (s.visual === 'chart') {
      const n = div('rc-card rc-chart', els.over); n.style.width = wide ? '50%' : '86%'; const ts = text ? [div('rc-t', n, text)] : []; chart(s, n, acts, m);
      enter(n, .05, m.rise, ts);
    } else if ((s.visual === 'wall' || s.visual === 'ring') && s.images.length) {
      const ring = s.visual === 'ring', box = div(ring ? 'rc-stage' : 'rc-wall', els.over), hold = ring ? div('rc-ring', box) : box;
      for (let i = 0; i < (ring ? 8 : 9); i++) {
        const n = document.createElement('img'); n.src = s.images[i % s.images.length]; n.alt = ''; hold.append(n);
        if (ring) n.style.transform = `rotateY(${i * 45}deg) translateZ(430px)`; else enter(n, i * .05);
      }
      if (ring) acts.push(t => { hold.style.transform = `rotateY(${(-200 * t / dur).toFixed(3)}deg)`; });
    }
    const titled = split && text && !['behind', 'prompt', 'card', 'chart'].includes(s.visual); els.frame.classList.toggle('rc-titled', !!titled);
    if (titled) {
      const n = div('rc-title', els.over, text), longest = Math.max(1, ...text.split(/\s+/).map(x => x.length)), rest = ['wall', 'ring'].includes(s.visual) || s.photos?.length;
      n.style.fontSize = Math.floor(Math.min(rest ? 104 : 150, aw / (Math.max(longest, text.length / 2) * .6))) + 'px'; if (!rest) n.style.height = '100%'; enter(n, .05, m.rise, [n]);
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
      const n = div('rc-full', els.caps); n.style.background = s.enter === 'flash' ? '#fff' : '#000'; acts.push(t => { n.style.opacity = 1 - clamp(t / .3); });
    }
    if (s.captions) {
      const gs = groups(s.words).map(g => {
        const n = div('rc-cap', els.caps); n.style.fontSize = s.cap.px + 'px'; if (!split) n.style.bottom = s.cap.bottom + '%'; if (s.cap.pill) n.classList.add('rc-pill');
        return { n, g, spans: g.map((w, i) => { const x = document.createElement('span'); x.textContent = w.text; if (i) n.append(' '); n.append(x); return x; }) };
      });
      const plain = els.caps.matches('.rc-light') ? '#14171c' : '#fff', on = luma(s.accent) > 140 ? '#101318' : '#fff';
      acts.push(t => gs.forEach(({ n, g, spans }, i) => {
        const live = t >= g[0].at && t < (gs[i + 1] ? gs[i + 1].g[0].at : Infinity); n.style.visibility = live ? 'visible' : 'hidden'; if (!live) return;
        const now = g.findLastIndex(w => t >= w.at); spans.forEach((x, j) => { if (s.cap.pill) { x.style.background = j === now ? s.accent : ''; x.style.color = j === now ? on : plain; x.style.textShadow = j === now ? 'none' : ''; } else x.style.color = j === now ? s.accent : plain; });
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
