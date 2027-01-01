import f8 from '@fontsource/poppins/files/poppins-latin-800-normal.woff2';
import f9 from '@fontsource/poppins/files/poppins-latin-900-normal.woff2';
import logo from '../../../app/src/main/res/drawable/lab_craft_logo.png';
import caps from './captions.json';
import { THREE, W, H, makeRenderer, outBack, ease, clamp, canvasTex } from './engine.js';

const out = document.createElement('canvas'); out.width = W; out.height = H; document.body.appendChild(out); const g = out.getContext('2d');
const INK = '#24140e';
const font = (s, w = 900) => `${w} ${s}px Poppins`;
const box = (x, y, w, h, r, fill, lw = 9) => { g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, r); g.fillStyle = fill; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); };
const scaled = (x, y, k, rot, fn) => { if (k <= .01) return; g.save(); g.translate(x, y); g.scale(k, k); g.rotate(rot || 0); fn(); g.restore(); };
const txt = (s, x, y, size, fill, o = {}) => { g.font = font(size, o.w); g.textAlign = o.align || 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; if (o.stroke) { g.lineWidth = o.stroke; g.strokeStyle = INK; g.strokeText(s, x, y); } g.fillStyle = fill; g.fillText(s, x, y); };
const tick = (x, y, s, c) => { g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s * .25, y + s * .7); g.lineTo(x + s, y - s * .75); g.lineWidth = s * .5; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = c; g.stroke(); };

const ui = {
  tag(s, [x, y], k, bg, fg, _w) { scaled(x, y, k, -.025, () => { g.font = font(66); const w = g.measureText(s).width + 76; box(5, 9, w, 118, 30, INK, 0); box(0, 0, w, 118, 30, bg); txt(s, 0, 6, 66, fg); }); },
  cross([x, y], k, s) { scaled(x, y, k, 0, () => { for (const [c, w] of [[INK, s * .34], ['#ee2e24', s * .23]]) { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(-s / 2, -s / 2); g.lineTo(s / 2, s / 2); g.moveTo(s / 2, -s / 2); g.lineTo(-s / 2, s / 2); g.stroke(); } }); },
  big(s, k, [x, y], c, size, rot) { scaled(x, y, k, rot, () => txt(s, 0, 0, size, c, { stroke: 40 })); },
  steps(t, a) { g.globalAlpha = a; for (let i = 0; i < 4; i++) scaled(180 + i * 240, 1500, outBack(t, i * .16, .35), 0, () => { box(0, 0, 196, 196, 50, ['#ffd21f', '#35c26b', '#3aa0f0', '#ff7a3a'][i]); txt(i + 1, 0, 8, 120, '#fff', { stroke: 20 }); }); g.globalAlpha = 1; },
  ph(t, a) { g.globalAlpha = a; scaled(540, 1480, outBack(t, 0, .35), 0, () => { box(0, 0, 940, 300, 44, '#fffaf0'); const gr = g.createLinearGradient(-400, 0, 400, 0); gr.addColorStop(0, '#ffd21f'); gr.addColorStop(.55, '#f6b51e'); gr.addColorStop(.68, '#d8491f'); gr.addColorStop(1, '#a81818'); g.beginPath(); g.roundRect(-410, -20, 820, 76, 38); g.fillStyle = gr; g.fill(); g.lineWidth = 7; g.stroke(); txt('ACID', -400, -82, 54, '#2a1710', { align: 'left' }); txt('BASE', 400, -82, 54, '#2a1710', { align: 'right' }); txt('pH', 0, -82, 64, '#2a1710'); txt('haldi peeli', -375, 22, 46, '#2a1710', { align: 'left', w: 800 }); txt('haldi laal', 378, 22, 46, '#fff', { align: 'right', w: 800 }); const x = Math.sin(t * 2.1 - 1.57) * 360; g.beginPath(); g.moveTo(x, 64); g.lineTo(x - 32, 120); g.lineTo(x + 32, 120); g.closePath(); g.fillStyle = INK; g.fill(); }); g.globalAlpha = 1; },
  loop(t, a) { g.globalAlpha = a; [2, 3, 4].forEach((n, i) => scaled(270 + i * 270, 1480, outBack(t, i * .15, .3) * (1 + .1 * Math.max(0, Math.sin((t - .4) * 7 - i * 1.2))), 0, () => { box(0, 0, 190, 190, 50, ['#35c26b', '#3aa0f0', '#ff7a3a'][i]); txt(n, 0, 8, 118, '#fff', { stroke: 20 }); })); for (const i of [0, 1]) scaled(405 + i * 270, 1480, outBack(t, .3 + i * .1, .3), 0, () => { g.beginPath(); g.moveTo(-16, -24); g.lineTo(16, 0); g.lineTo(-16, 24); g.lineWidth = 16; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.stroke(); }); g.globalAlpha = 1; },
  cta(k, t) { scaled(540, 1385, .9 * k * (1 + .025 * Math.sin(t * 6)), 0, () => { box(6, 12, 800, 190, 60, INK, 0); box(0, 0, 800, 190, 60, '#b6f23c', 11); txt('LAB CRAFT', 0, -28, 88, '#16300a'); txt('Play Store par', 0, 52, 46, '#16300a', { w: 800 }); }); },
};
const STEPS = [[45.2, 54.45, 1, 'DAAL UTHAO'], [54.5, 65.35, 2, 'SABUN + 15 MIN'], [65.4, 70.92, 3, 'DHO LO'], [71, 79.55, 4, 'DHOOP']];
const SC = ['#ffd21f', '#35c26b', '#3aa0f0', '#ff7a3a'];
function stepBadge(t) {
  for (const [a, b, n, s] of STEPS) if (t >= a && t < b) {
    const k = outBack(t, a, .35) * (1 - ease(t, b - .15, b)), big = 1 + .35 * (1 - ease(t, a + .7, a + 1.05));
    scaled(540, 196, k * big, 0, () => { g.font = font(50); const tw = g.measureText(s).width, w = tw + 190; box(4, 8, w, 104, 52, INK, 0); box(0, 0, w, 104, 52, '#fffaf0', 8); g.beginPath(); g.arc(-w / 2 + 62, 0, 62, 0, 7); g.fillStyle = SC[n - 1]; g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); txt(n, -w / 2 + 62, 5, 76, '#fff', { stroke: 14 }); txt(s, 50, 4, 50, '#2a1710'); });
  }
}
function captions(t) {
  const c = caps.find(c => t >= c.s - .03 && t < c.e - .03 && t < c.w[c.w.length - 1][1] + 1.3); if (!c) return;
  const k = .82 + .18 * outBack(t, c.s - .03, .16); let size = 92; g.font = font(size, 800); const sp = 26;
  let ws = c.w.map(w => g.measureText(w[0]).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1);
  scaled(540, 372, k * Math.min(1, 960 / tot), 0, () => { let x = -tot / 2; c.w.forEach(([s, a], i) => { const act = t >= a - .03 && (i === c.w.length - 1 || t < c.w[i + 1][1] - .03); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14; g.shadowOffsetY = 6; g.font = font(size, 800); g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = INK; g.strokeText(s, x, 0); g.shadowColor = 'transparent'; g.fillStyle = act ? '#ffd91f' : '#fff'; g.fillText(s, x, 0); x += ws[i] + sp; }); });
}
window.ready = (async () => {
  for (const [f, w] of [[f8, '800'], [f9, '900']]) { const ff = new FontFace('Poppins', `url(${f})`, { weight: w }); await ff.load(); document.fonts.add(ff); }
  const img = new Image(); img.src = logo; await img.decode();
  const sc = await import('./scenes.js').then(async (m) => m);
  const gl = document.createElement('canvas'); gl.width = W; gl.height = H; const draw = makeRenderer(gl);
  sc.paintEnd(img);
  window.renderAt = (t) => {
    const s = sc.shots.find(s => t >= s.t0 && t < s.t1); const q = [];
    const proxy = new Proxy(ui, { get: (o, k) => (...a) => q.push([k, a]) });
    s.update(t, proxy); draw(s.scene, s.cam); g.drawImage(gl, 0, 0);
    q.forEach(([k, a]) => ui[k](...a)); stepBadge(t); captions(t);
    const fo = ease(t, 104.1, 104.5); if (fo) { g.fillStyle = `rgba(10,20,20,${fo})`; g.fillRect(0, 0, W, H); }
  };
  window.grab = async (t, scale = 1, q = .95) => { renderAt(t); let c = out; if (scale !== 1) { c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(out, 0, 0, c.width, c.height); } return c.toDataURL('image/jpeg', q).slice(23); };
})();
