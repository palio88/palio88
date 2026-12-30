// Source of app/backdrops.js: moving backgrounds drawn with Paper Shaders (Apache-2.0, see app/licenses).
// Rebuild after a change: npm i --no-save esbuild @paper-design/shaders@0.0.84 && npx esbuild backdrops.mjs --bundle --format=iife --minify --legal-comments=eof --outfile=app/backdrops.js
import { ShaderMount, ShaderFitOptions, getShaderColorFromString as rgba, defaultObjectSizing, defaultPatternSizing,
  meshGradientFragmentShader as mesh, neuroNoiseFragmentShader as threads } from '@paper-design/shaders';

const sizing = (d, scale) => ({ u_fit: ShaderFitOptions[d.fit], u_scale: scale, u_rotation: d.rotation, u_offsetX: 0, u_offsetY: 0, u_originX: .5, u_originY: .5, u_worldWidth: 0, u_worldHeight: 0 });
const flow = (...colors) => ({ shader: mesh, speed: .35, pixels: 480 * 270, css: `linear-gradient(160deg,${colors.join(',')})`,
  uniforms: { u_colors: colors.map(rgba), u_colorsCount: colors.length, u_distortion: .75, u_swirl: .25, u_grainMixer: 0, u_grainOverlay: 0, ...sizing({ ...defaultObjectSizing, fit: 'cover' }, 1.15) } });
const LOOKS = {
  night: () => flow('#0a1014', '#113740', '#0a1014', '#2a7a78'),
  ember: () => flow('#150b08', '#6b2413', '#1a0d0a', '#c8602c'),
  paper: () => flow('#f7f5ef', '#dfe8e6', '#fbfaf5', '#ecdfd0'),
  accent: a => flow(mix(a, .1), mix(a, .42), mix(a, .06), mix(a, .8)),
  threads: () => ({ shader: threads, speed: .5, pixels: 1280 * 720, css: '#07090c', uniforms: { u_colorFront: rgba('#e6f1f2'), u_colorMid: rgba('#2f7f96'), u_colorBack: rgba('#07090c'), u_brightness: .05, u_contrast: .3, ...sizing(defaultPatternSizing, 1.6) } }),
};
const mix = (hex, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

// Shows a background in `el`. draw(t) depends only on t, so rendering frame by frame is exact.
function mount(el, name, accent, W, H) {
  const key = name + (name === 'accent' ? accent : '');
  if (el.backdrop?.key === key) return el.backdrop;
  el.backdrop?.dispose();
  const look = (LOOKS[name] || LOOKS.night)(accent); el.style.background = look.css;
  let m = null; const hidden = document.createElement('div'); // the shader draws off the page
  try { m = new ShaderMount(hidden, look.shader, look.uniforms, { preserveDrawingBuffer: true }, 0, 0, .1, look.pixels); } catch { /* no WebGL: the still gradient stays */ }
  // Size it now, by the video's own size. The library waits for a browser event, which can come too late when rendering.
  if (m) { m.resizeObserver?.disconnect(); m.intersectionObserver?.disconnect(); m.handleVisualViewportChange = () => {}; m.parentWidth = W; m.parentHeight = H; m.handleResize(); }
  // Each frame is copied to an ordinary canvas: Chromium can misdraw a WebGL one where a video partly covers it.
  const from = m?.canvasElement, to = document.createElement('canvas'), ink = to.getContext('2d');
  if (m) { to.width = from.width; to.height = from.height; to.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; el.append(to); }
  const draw = t => { if (m) { m.setFrame(5000 + t * 1000 * look.speed); ink.drawImage(from, 0, 0); } };
  return el.backdrop = { key, draw, dispose: () => { m?.dispose(); el.replaceChildren(); el.backdrop = null; } };
}
window.Backdrops = { mount, light: ['paper'] };
