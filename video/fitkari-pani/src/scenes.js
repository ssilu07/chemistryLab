// Fitkari (alum) water cleaning. All times are on the raw voice clock.
import { THREE, toon, mesh, canvasTex, rnd, lerp, clamp, ease, kf, outBack, lights } from '../../haldi-stain/src/engine.js';
import * as M from '../../haldi-stain/src/models.js';
const { grp, tube, slathe, place } = M;
const { Vector3: V3, SphereGeometry: Sph, CylinderGeometry: Cyl, BoxGeometry: Box, PlaneGeometry: Plane, TorusGeometry: Tor } = THREE;
const S = []; export const shots = S;
const mixc = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(k));
const shake = (t, a, d, amp) => { const k = t > a ? clamp(1 - (t - a) / d) : 0; return [Math.sin(t * 71) * amp * k, Math.cos(t * 83) * amp * k]; };
const blink = t => (t * .37) % 1 > .955 ? 1 : 0;
function shot(t0, t1, make) { const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 9 / 16, .1, 60); S.push({ t0, t1, scene, cam, update: make(scene, cam) }); }
const look = (cam, p, q, sh = [0, 0], roll = 0) => { cam.position.set(p[0] + sh[0], p[1] + sh[1], p[2]); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(q[0] + sh[0], q[1] + sh[1], q[2]); cam.updateMatrixWorld(); };
const at = (cam, v) => { const p = new V3(...v).project(cam); return [(p.x * .5 + .5) * 1080, (.5 - p.y * .5) * 1920]; };
const drops = (s, n, mat, r = .07) => Array.from({ length: n }, (_, i) => { const m = mesh(new Sph(r * (.5 + rnd(i)), 12, 10), mat); s.add(m); return m; });
const stars = (s, n) => Array.from({ length: n }, () => { const q = M.star(); s.add(q); return q; });
const WATER = '#9fdcf5', MUD = '#9c5a1a';

/* ---------- kitchen ---------- */
const jaal = canvasTex(1024, 1024, (g, w) => { const n = 4, s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = i * s, y = j * s, a = (i + j) % 2; g.fillStyle = a ? '#f7f1de' : '#2b62b8'; g.fillRect(x, y, s, s); g.save(); g.translate(x + s / 2, y + s / 2); for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 2); g.fillStyle = a ? '#2b62b8' : '#f7f1de'; g.beginPath(); g.ellipse(0, -62, 24, 48, 0, 0, 7); g.fill(); g.fillStyle = '#f0a02c'; g.beginPath(); g.arc(-88, -88, 20, 0, 7); g.fill(); } g.fillStyle = '#e2572f'; g.beginPath(); g.arc(0, 0, 21, 0, 7); g.fill(); g.restore(); g.strokeStyle = '#3a2a2a'; g.lineWidth = 6; g.strokeRect(x, y, s, s); } }, [5, 1.5]);
const granite = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = '#2f6b58'; g.fillRect(0, 0, w, h); for (let i = 0; i < 420; i++) { g.fillStyle = ['rgba(20,50,45,.5)', 'rgba(140,200,170,.35)', 'rgba(240,235,200,.3)'][i % 3]; g.beginPath(); g.ellipse(rnd(i) * w, rnd(i + .5) * h, 3 + rnd(i + .2) * 12, 2 + rnd(i + .7) * 7, rnd(i) * 3, 0, 7); g.fill(); } }, [2, 1]);
function tap() { const m = toon('#c9d3de', { paint: .35 }), r = toon('#e2402f'); return grp(tube([[0, .35, -2.2], [0, .38, -1.2], [0, .38, -.4], [0, .3, -.05], [0, .05, 0]], .13, m, 50, 16), mesh(new Cyl(.17, .15, .16, 20), m, [0, .02, 0]), mesh(new Cyl(.07, .07, .35, 12), m, [0, .6, -.75]), mesh(new Box(.62, .1, .16), r, [0, .8, -.75]), mesh(new Cyl(.3, .3, .1, 24), m, [0, .36, -2.1], [1.571, 0, 0])); }
function kitchen(s, { withTap = false } = {}) {
  s.userData.bg = '#f2b24a'; lights(s, { pos: [-3.5, 6, 6.5], amb: 1.5 });
  s.add(mesh(new Plane(16, 9), toon('#f0a63a', { paint: .9, scale: .25 }), [0, 6, -2.4]), mesh(new Plane(12, 3.6), toon('#fff', { map: jaal, paint: .3 }), [0, 1.8, -2.3]), mesh(new Box(12, .16, .14), '#8a3a22', [0, 3.6, -2.25]));
  s.add(mesh(new Box(13, .4, 5.4), toon('#fff', { map: granite, paint: .4 }), [0, -.2, .4]), mesh(new Box(13, 3, .3), toon('#b5552f', { paint: .8 }), [0, -1.9, 2.8]));
  // shelf with dabbas
  const wood = toon('#8a4d25', { paint: .9 }); s.add(mesh(new Box(7, .14, .8), wood, [0, 4.35, -1.95]));
  ['#e2572f', '#f4d03a', '#4aa35a', '#d8dfe6', '#c24b8a', '#f4d03a', '#d8dfe6'].forEach((c, i) => { const h = .6 + rnd(i) * .35, x = -2.7 + i * .9; s.add(mesh(new Cyl(.3, .3, h, 24), toon(c, { paint: .4 }), [x, 4.42 + h / 2, -1.9]), mesh(new Cyl(.32, .32, .12, 24), '#c4ccd6', [x, 4.46 + h, -1.9]), mesh(new Sph(.06, 10, 8), '#c4ccd6', [x, 4.56 + h, -1.9])); });
  // matka, mango basket, mirch string
  const clay = toon('#c9633a', { paint: .9 }); s.add(place(grp(slathe([[0, 0], [.35, .02], [.75, .45], [.78, .8], [.5, 1.2], [.32, 1.32], [.34, 1.42], [.46, 1.5]], clay), mesh(new Cyl(.48, .48, .07, 30), '#a84d2a', [0, 1.52, 0])), [-2.0, 0, -1.3], .95));
  const bk = grp(slathe([[0, 0], [.45, 0], [.66, .34], [.7, .36]], toon('#b98242', { paint: 1, side: THREE.DoubleSide }))); for (let i = 0; i < 6; i++) bk.add(mesh(new Sph(.2, 18, 14), toon(i % 2 ? '#f7a823' : '#a8c23a', { paint: .5 }), [Math.cos(i * 1.05) * .32 * (i ? 1 : 0), .42 + (i % 2) * .07, Math.sin(i * 1.05) * .3], [0, i, .5], [1, 1.2, .9])); s.add(place(bk, [2.0, 0, -1.2], .95));
  for (let i = 0; i < 7; i++) s.add(mesh(new THREE.ConeGeometry(.06, .34, 8), i % 3 ? '#3f9a3a' : '#d8342a', [1.35 + (i % 2 ? .08 : -.08), 3.9 - i * .14, -2.05], [0, 0, Math.PI + (i % 2 ? .6 : -.6)]));
  if (withTap) { const p = tap(); p.position.set(0, 2.55, .2); s.add(p); return p; }
}
/* ---------- the glass ---------- */
function glass() {
  const g = new THREE.Group(), cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d'), tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const wm = toon('#fff', { map: tx, paint: .12, opacity: .85, ink: true, depthWrite: true, emissive: '#ffffff', glow: 0 }), HW = 1.95;
  const body = mesh(new Cyl(.83, .68, HW, 48, 1, true), wm), top = mesh(new THREE.CircleGeometry(.83, 48), toon('#fff', { paint: .15, opacity: .9, ink: true, depthWrite: true }), null, [-Math.PI / 2, 0, 0]); body.rotation.y = Math.PI; g.add(body, top);
  const shell = mesh(new Cyl(.9, .72, 2.3, 48, 1, true), toon('#d9f2ff', { opacity: .09, ink: true, side: THREE.DoubleSide, paint: .05 }), [0, 1.2, 0]); shell.renderOrder = 3; shell.receiveShadow = false;
  const rim = mesh(new Tor(.9, .035, 10, 56), toon('#e6f6ff', { paint: .1, emissive: '#cfeeff', glow: .2 }), [0, 2.35, 0], [1.571, 0, 0]), base = mesh(new Cyl(.73, .7, .14, 48), toon('#bfe4f5', { paint: .2 }), [0, .07, 0]);
  const hl = mesh(new THREE.CapsuleGeometry(.04, 1.0, 6, 12), toon('#ffffff', { emissive: '#ffffff', line: false, opacity: .55 }), [-.52, 1.4, .67], [.08, -.65, .03]); hl.renderOrder = 4; g.add(shell, rim, base, hl);
  const f = M.makeFace(1.05, '#9fdcf5'); f.position.set(0, 1.42, .86); f.rotation.x = .07; g.add(f); g.userData.face = f.userData;
  // mud 0..1 suspended dirt, sed 0..1 settled layer, fill 0..1
  g.userData.water = ({ mud = 0, sed = 0, fill = 1, t = 0, spin = 0 }) => {
    const top0 = mixc(WATER, MUD, mud), bot = mixc(WATER, '#6e421d', Math.min(1, mud + sed * .25)); const gr = c.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top0.getStyle()); gr.addColorStop(1, bot.getStyle()); c.globalAlpha = 1; c.clearRect(0, 0, 512, 256); c.globalAlpha = lerp(.5, .97, Math.min(1, mud * 1.3)); c.fillStyle = gr; c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 90; i++) { const a = clamp(mud * 1.3 + sed * .1 - rnd(i + .9) * .35); if (a <= 0) continue; const x = (rnd(i) * 512 + Math.sin(t * .8 + i) * 12 + spin * 90 * (1 + rnd(i))) % 512, y = (rnd(i + .4) * 250 + Math.sin(t + i * 2) * 8); c.globalAlpha = a * .75; c.fillStyle = i % 3 ? '#4f2d12' : '#c08a4a'; c.beginPath(); c.ellipse(x, y, 4 + rnd(i + .7) * 7, 3 + rnd(i + .6) * 5, i, 0, 7); c.fill(); } c.globalAlpha = 1;
    if (sed > 0) { const h = 54 * sed; c.fillStyle = '#5a3415'; c.beginPath(); c.moveTo(0, 256); for (let x = 0; x <= 512; x += 16) c.lineTo(x, 256 - h - Math.sin(x * Math.PI / 64) * 5 * sed); c.lineTo(512, 256); c.fill(); c.fillStyle = '#7d4c22'; for (let i = 0; i < 50; i++) { c.beginPath(); c.arc(rnd(i) * 512, 256 - rnd(i + .5) * h, 5, 0, 7); c.fill(); } }
    tx.needsUpdate = true; wm.opacity = 1; top.material.opacity = lerp(.6, .97, mud); body.scale.set(1, Math.max(.01, fill), 1); body.position.y = .15 + HW * fill / 2; top.position.y = .15 + HW * fill; top.scale.setScalar(.975); top.material.color.copy(mixc('#c5ecfb', '#b87430', mud)); body.visible = top.visible = fill > .01;
  }; g.userData.water({}); return g;
}
/* ---------- characters ---------- */
function fitkari(string = true) {
  const geo = new THREE.IcosahedronGeometry(.5, 0), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (rnd(Math.round(x * 10) * 3.1 + Math.round(y * 10) * 1.7 + Math.round(z * 10) * 5.3) - .5) * .28; p.setXYZ(i, x * k, y * k * 1.15, z * k * .9); } geo.computeVertexNormals();
  const g = grp(mesh(geo, toon('#eef0ff', { paint: .35, emissive: '#dfe4ff', glow: .22 }))); const f = M.makeFace(.8, '#cfd6f5'); f.position.set(0, .06, .44); g.add(f); g.userData.face = f.userData;
  if (string) g.add(tube([[0, .45, 0], [.03, 1.1, 0], [-.02, 2.0, 0], [0, 4.5, 0]], .03, toon('#c9a468', { paint: 1 })), mesh(new Tor(.3, .03, 8, 26), '#c9a468', [0, .4, 0], [1.571, 0, 0], [1, 1, 1])); return g;
}
const sign = (plus, c) => { const m = toon(c, { paint: .1, emissive: c, glow: .3 }), g = grp(mesh(new Box(.34, .1, .1), m)); if (plus) g.add(mesh(new Box(.1, .34, .1), m)); return g; };
function clay(i) {
  const geo = new Sph(.4, 30, 24), p = geo.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), q = 1 + .09 * Math.sin(x * 11 + i) * Math.cos(y * 12 + i * 2) + .05 * Math.sin(z * 17 + x * 9); p.setXYZ(k, x * q, y * q, z * q); } geo.computeVertexNormals();
  const g = grp(mesh(geo, toon(['#a8683a', '#8f5529', '#b97a45'][i % 3], { paint: .8 }))); const f = M.makeFace(.78, '#8a5527'); f.position.set(0, .05, .37); g.add(f); const s = sign(false, '#ff4a3d'); s.position.set(0, .62, .1); g.add(s); g.userData = { face: f.userData, sign: s }; return g;
}
function alu() {
  const g = grp(mesh(new Sph(.27, 28, 22), toon('#8fb8ff', { paint: .3, emissive: '#5a8cff', glow: .2 }))); const f = M.makeFace(.52, '#6d98e0'); f.position.set(0, .03, .24); g.add(f); const s = sign(true, '#ffe14d'); s.position.set(0, .46, .05); s.scale.setScalar(.85); g.add(s);
  const cs = new THREE.Shape(); cs.moveTo(-.14, .1); cs.lineTo(.14, .1); cs.lineTo(.34, -.5); cs.quadraticCurveTo(.17, -.4, 0, -.52); cs.quadraticCurveTo(-.17, -.4, -.34, -.5); cs.closePath(); const cape = mesh(new THREE.ShapeGeometry(cs), toon('#e2402f', { side: THREE.DoubleSide, paint: .4 }), [0, .05, -.2], [.25, 0, 0]); g.add(cape); g.userData = { face: f.userData, sign: s, cape }; return g;
}
function germ(i) { const c = ['#7ed03a', '#b45be0', '#3fc9a5'][i % 3], m = toon(c, { paint: .4, emissive: c, glow: .12 }), g = grp(mesh(new Sph(.3, 24, 20), m)); for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283; g.add(mesh(new Cyl(.03, .045, .18, 8), m, [Math.cos(a) * .36, Math.sin(a) * .36, 0], [0, 0, a - 1.571]), mesh(new Sph(.055, 10, 8), m, [Math.cos(a) * .46, Math.sin(a) * .46, 0])); } const f = M.makeFace(.62, c); f.position.set(0, .04, .27); g.add(f); g.userData.face = f.userData; return g; }
function patila(cloth) {
  const st = toon('#cdd6e0', { paint: .35, side: THREE.DoubleSide }); const g = grp(slathe([[0, 0], [.95, 0], [1.05, .1], [1.05, .6], [1.05, 1.1], [1.05, 1.15], [1.24, 1.2], [1.24, 1.24], [1.02, 1.22], [1.0, 1.1], [1.0, .2], [0, .12]], st)); for (const s of [-1, 1]) g.add(mesh(new Tor(.17, .045, 8, 20), '#aab4c0', [s * 1.15, .8, 0], [1.571, 0, 0]));
  const w = mesh(new Cyl(.99, .99, .05, 48), toon('#a9e2ff', { paint: .4, emissive: '#6fcfff', glow: .2 }), [0, 1.02, 0]); g.add(w); g.userData.water = w;
  if (cloth) { const cm = toon('#fffaf0', { paint: .3, side: THREE.DoubleSide, emissive: '#fffaf0', glow: .1 }); g.add(slathe([[0, 1.02], [.4, 1.06], [.9, 1.2], [1.22, 1.29], [1.3, 1.22], [1.32, .95], [1.36, .82]], cm), mesh(new Tor(1.28, .035, 8, 50), '#d8423a', [0, 1.1, 0], [1.571, 0, 0])); } return g;
}

/* ===== A : dirty tap water ===== */
shot(0, 4.02, (s, cam) => {
  const tp = kitchen(s, { withTap: true }), gl = glass(); gl.position.set(0, 0, .2); s.add(gl); const st = drops(s, 70, toon('#9a6430', { paint: .5, emissive: '#7a4a1e', glow: .1 }), .12), sp = drops(s, 26, toon('#a8703a', { paint: .4 }), .06);
  return (t) => {
    const fill = kf(t, [[0, .1], [1.1, .45], [2.6, .93], [4, .95]]), lvl = .15 + 1.95 * fill, on = t < 2.75; gl.userData.water({ mud: 1, fill, t }); gl.rotation.z = on ? .012 * Math.sin(t * 40) : .05 * Math.sin((t - 2.75) * 14) * Math.exp(-(t - 2.75) * 2.5);
    st.forEach((m, i) => { const k = (t * 2.6 + i / 70) % 1, y = 2.5 - k * (2.45 - lvl); m.visible = on || (t < 2.95 && y < 2.5 - (t - 2.75) * 8); m.position.set((rnd(i) - .5) * .06, y, .2 + (rnd(i + .3) - .5) * .06); m.scale.set(.85, 1.6, .85); });
    sp.forEach((m, i) => { const k = (t * 2 + rnd(i)) % 1, a = rnd(i + .2) * 6.28; m.visible = on; m.position.set(Math.cos(a) * k * .6, lvl + .9 * k - 1.6 * k * k, .2 + Math.sin(a) * k * .5); });
    gl.userData.face.set(t < 1.2 ? { m: 'flat', look: [0, 1], brow: -.3 } : t < 2.35 ? { m: 'o', look: [0, -1], open: 1.35, brow: -1, mouthS: 1.2 } : { m: 'sad', look: [Math.sin(t * 9) * .4, -.4], brow: -1, blink: t > 3.2 && t < 3.5 ? 1 : 0 });
    look(cam, [kf(t, [[0, -1.2], [1.2, .2], [4, .4]]), kf(t, [[0, 2.6], [1.3, 2.05], [4, 2.0]]), kf(t, [[0, 7.6], [1.1, 6.9], [1.45, 5.3], [4, 5.0]])], [0, kf(t, [[0, 1.9], [1.45, 1.75]]), 0], shake(t, 1.28, .5, .05));
  };
});
/* ===== B : stir, and it clears by itself ===== */
shot(4.02, 8.35, (s, cam) => {
  kitchen(s); const gl = glass(); gl.position.set(0, 0, .2); s.add(gl); const fk = fitkari(); s.add(fk); const ss = stars(s, 7);
  return (t, ui) => {
    const q = ease(t, 4.05, 4.55), dip = ease(t, 4.6, 4.95), out = ease(t, 6.0, 6.5), a = (t - 4.7) * 9, r = .33 * dip * (1 - out); fk.position.set(Math.cos(a) * r, lerp(6, 3.0, q) - dip * .78 + out * 4.5, .2 + Math.sin(a) * r); fk.rotation.y = Math.sin(t * 5) * .4; fk.scale.setScalar(.95); fk.userData.face.set({ m: 'grin', look: [0, -.5], brow: .3 });
    const c = ease(t, 5.8, 7.3); gl.userData.water({ mud: 1 - c, sed: ease(t, 6.0, 7.4), fill: .95, t, spin: Math.min(t, 6.6) * 1.3 });
    gl.userData.face.set(t < 5.8 ? { m: 'o', look: [Math.cos(a) * .8, .9], open: 1.1, brow: -.5 } : t < 7.1 ? { m: 'flat', look: [0, -1], open: 1.15, brow: -.3 } : { m: 'grin', look: [0, 0], open: 1.15, blink: 0 });
    ss.forEach((m, i) => { const k = outBack(t, 7.05 + i * .05, .3) * (1 - ease(t, 7.7, 7.9)), g = i / 7 * 6.28; m.visible = k > .01; m.position.set(Math.cos(g) * 1.15, 1.3 + Math.sin(g) * 1.25, .9); m.scale.setScalar(.17 * k); m.rotation.z = t * 2; });
    look(cam, [kf(t, [[4, -.9], [6, .4], [7.5, .1], [8.35, 0]]), kf(t, [[4, 2.5], [6, 2.2], [7.5, 1.5], [8.35, .75]]), kf(t, [[4, 6.6], [5, 5.9], [7.5, 5.4], [7.8, 5.2], [8.35, 1.35]])], [0, kf(t, [[4, 2.0], [5.5, 1.6], [7.6, 1.35], [8.35, .75]]), 0]);
    if (t > 7.5) ui.big('?', outBack(t, 7.55, .25) * (1 - ease(t, 7.95, 8.15)), [850, 760], '#ffd21f', 330, Math.sin(t * 6) * .12);
  };
});
/* ===== C : inside the water ===== */
shot(8.35, 24.35, (s, cam) => {
  s.userData.bg = '#5d4327'; lights(s, { pos: [-3, 6, 8], amb: 1.5, size: 7 }); const bg = toon('#8a6a42', { paint: .9, scale: .2, line: false }), floor = toon('#5e3a1a', { paint: 1, scale: .6 }); const bp = mesh(new Plane(30, 30), bg, [0, 0, -5]); s.add(bp); s.add(mesh(new Box(20, 1, 9), floor, [0, -5.4, 0])); for (let i = 0; i < 16; i++) s.add(mesh(new Sph(.35 + rnd(i) * .5, 16, 12), floor, [-4 + i * .55, -4.9, -1.5 + rnd(i + .4) * 2.5], null, [1, .5, 1]));
  const H = [[-.62, .25], [.66, .2], [-1.2, 1.5], [1.15, 1.45], [0, -1.05], [-1.3, -1.35], [1.3, -1.3], [.05, 1.45], [0, -2.5]], K = [[-.45, .15], [.42, .2], [-.72, .85], [.72, .9], [0, -.5], [-.85, -.45], [.85, -.4], [0, .95], [.02, -1.1]], A = [[0, .5], [-.95, .25], [.95, .28], [-.45, -.3], [.45, -.28], [-.38, 1.3], [.4, 1.35]];
  const cs = H.map((_, i) => { const c = clay(i); s.add(c); return c; }), al = A.map(() => { const a = alu(); s.add(a); return a; }), fk = fitkari(false); s.add(fk); const zap = stars(s, 3), bb = drops(s, 18, M.bubbleMat(), .2), ss = stars(s, 6), dust = drops(s, 40, toon('#7d5228', { paint: .6 }), .17), dirt = drops(s, 60, toon('#5a3a1c', { paint: .4, line: false }), .05);
  return (t, ui) => {
    const join = (i) => ease(t, 19.6 + i * .11, 20.3 + i * .11), fq = clamp((t - 23.2) / .75), fall = fq * fq * 4.35, heavy = ease(t, 21.3, 22.2) * (1 - ease(t, 23.1, 23.2)), land = t > 23.95, clear = ease(t, 22.9, 24.2);
    bg.color.copy(mixc('#8a6a42', '#52b4dc', clear)); s.userData.bg = '#' + mixc('#5d4327', '#3c9cc6', clear).getHexString();
    // push: the pair in the middle keeps bouncing apart
    const ph = t > 12.6 && t < 16.2 ? Math.pow(Math.abs(Math.cos((t - 13.15) / .7 * Math.PI)), 2.2) * ease(t, 12.6, 12.9) * (1 - ease(t, 15, 15.4)) : 0;
    cs.forEach((c, i) => {
      const j = join(i), w = 1 - j, sq = land ? .12 * Math.exp(-(t - 23.95) * 6) : 0; let x = H[i][0] + w * .16 * Math.sin(t * 1.3 + i * 2), y = H[i][1] + w * .2 * Math.sin(t * 1.6 + i * 1.3); if (i < 2) x += (i ? -1 : 1) * (ph * .3 - (1 - ph) * .14 * (t > 12.6 && t < 15.4 ? 1 : 0));
      if (t > 16.2 && j < 1) { const o = ease(t, 16.3, 16.9) * (1 - ease(t, 19.4, 19.7)); x += Math.sign(H[i][0] || .01) * o * .45 * (Math.abs(x) < 1 ? 1 : .15); if (i === 7 || i < 2) y -= o * 1.25; }
      c.position.set(lerp(x, K[i][0], j), lerp(y, K[i][1], j) - fall + .05 * Math.sin(t * 34) * heavy * .6 - heavy * .15, lerp(0, .12 * (i % 3), j)); c.rotation.z = .12 * Math.sin(t * 1.9 + i) * w; c.scale.setScalar((i ? 1 : 1.05) * outBack(t, 9.4 + i * .09, .4) * (1 - sq)); c.visible = t > 9.4 + i * .09;
      const sg = outBack(t, 11.35 + i * .05, .3); c.userData.sign.visible = sg > .01 && j < .9; c.userData.sign.scale.setScalar(Math.max(.01, sg * (1 - j) * (1 + .15 * Math.sin(t * 8 + i))));
      c.userData.face.set(t < 12.5 ? { m: i % 2 ? 'grin' : 'smile', look: [Math.sin(t + i), 0], blink: blink(t + i * .6) } : t < 16.2 ? { m: i < 2 ? 'flat' : 'sad', brow: 1, look: [i < 2 ? (i ? -1 : 1) : Math.sin(t * 2 + i), 0] } : t < 19.6 + i * .11 ? { m: 'o', look: [-H[i][0], 1 - H[i][1] * .5], open: 1.2, brow: -.8 } : t < 21.3 ? { m: 'grin', look: [-K[i][0], 0], blink: blink(t + i) } : t < 23.95 ? { m: 'o', look: [0, -1], open: 1.3, brow: -1 } : { m: 'flat', blink: .6, brow: -.3 });
    });
    zap.forEach((z, i) => { const k0 = 13.15 + i * .7, k = t > k0 - .04 && t < k0 + .2 ? 1 - Math.abs(t - k0 - .08) / .13 : 0; z.visible = k > .01; z.position.set(0, .25, .5); z.scale.setScalar(.6 * Math.max(.01, k)); z.rotation.z = i; });
    const fi = outBack(t, 16.3, .6), fo = ease(t, 19.5, 20.2); fk.visible = t > 16.25 && t < 20.3; fk.position.set(0, lerp(6, .5, fi) + fo * 6 + .06 * Math.sin(t * 3), .6); fk.scale.setScalar(1.95); fk.rotation.y = .25 * Math.sin(t * 2); fk.userData.face.set({ m: t > 16.9 ? 'grin' : 'smile', brow: .5, look: [0, -.4] }); ss.forEach((m, i) => { const k = outBack(t, 16.85 + i * .05, .25) * (1 - ease(t, 17.6, 17.9)), g = i / 6 * 6.28 + .5; m.visible = k > .01; m.position.set(Math.cos(g) * 1.35, .5 + Math.sin(g) * 1.4, 1.1); m.scale.setScalar(.22 * k); m.rotation.z = t * 2; });
    al.forEach((a, i) => { const k = outBack(t, 18.0 + i * .1, .4), j = ease(t, 19.5 + i * .1, 20.1 + i * .1), g = -Math.PI * (i / 6) , rx = Math.cos(g) * 1.25, ry = .2 + Math.sin(g) * 1.4; a.visible = k > .01; a.position.set(lerp(rx * k, A[i][0], j), lerp(.5 + (ry - .5) * k, A[i][1], j) + .05 * Math.sin(t * 4 + i) * (1 - j) - fall, lerp(1.5, .5, j)); a.scale.setScalar(Math.max(.01, k) * .98); a.userData.cape.rotation.y = .3 * Math.sin(t * 7 + i); a.userData.sign.visible = j < .9; a.userData.face.set({ m: t > 21.3 && t < 23.9 ? 'o' : 'grin', brow: .4, look: [0, t > 21.3 ? -1 : 0], blink: blink(t + i) }); });
    bb.forEach((b, i) => b.position.set((rnd(i) - .5) * 5.5, ((t * (.8 + rnd(i + .2)) + rnd(i + .4) * 9) % 9) - 4.5, -1.5 - rnd(i + .8))); dirt.forEach((d, i) => { d.visible = clear < .9; d.position.set((rnd(i) - .5) * 6 + Math.sin(t * .7 + i) * .2, (rnd(i + .5) - .5) * 9 + Math.cos(t * .6 + i) * .2 - clear * 6, -1 - rnd(i + .2) * 2); });
    dust.forEach((d, i) => { const k = (t - 23.95) / .9, a = rnd(i) * 3.14; d.visible = k > 0 && k < 1; d.position.set(Math.cos(a) * (1 + 2.2 * k * rnd(i + .3)), -4.6 + Math.sin(a) * 1.5 * k * (1 - k * .5), .8 + rnd(i + .6)); d.scale.setScalar(Math.max(.01, 1.5 * (1 - k))); });
    look(cam, [kf(t, [[8.35, .8], [11, -.5], [12.6, 0], [16, .35], [19, -.3], [22, .3], [24, 0]]), kf(t, [[8.35, .3], [20, -.15], [23.25, -.1], [23.95, -3.0]]), kf(t, [[8.35, 3.5], [9.7, 7.9], [12.4, 7.6], [13, 5.6], [14.9, 5.6], [15.6, 7.9], [19.5, 7.9], [21.4, 6.7], [23.2, 6.5], [23.95, 7.6]])], [0, kf(t, [[8.35, .1], [13, .1], [15.6, -.25], [20, .1], [23.25, 0], [23.95, -3.3]]), 0], shake(t, 23.95, .4, .12), kf(t, [[8.35, .3], [9.8, 0], [24, 0]]));
    if (t > 11.3 && t < 12.55) ui.tag('MINUS (-) CHARGE', [540, 1640], outBack(t, 11.4, .3) * (1 - ease(t, 12.4, 12.55)), '#ff4a3d', '#fff');
    if (t > 18.0 && t < 19.6) ui.tag('ALUMINIUM (+)', [540, 1640], outBack(t, 18.1, .3) * (1 - ease(t, 19.4, 19.6)), '#8fb8ff', '#16264a');
  };
});
/* ===== D : step 1 ===== */
shot(24.35, 30.3, (s, cam) => {
  kitchen(s); const gl = glass(); gl.position.set(0, 0, .2); s.add(gl); const fk = fitkari(); s.add(fk); const dr = drops(s, 14, toon('#a9e2ff', { paint: .2, emissive: '#6fcfff', glow: .3 }), .06);
  return (t, ui) => {
    const n = clamp((t - 27.3) / .36, 0, 5), a = n * 6.283, dip = ease(t, 26.75, 27.2), out = ease(t, 29.3, 29.9), q = ease(t, 25.7, 26.3), r = .36 * dip * (1 - out); fk.position.set(Math.cos(a) * r, lerp(6.4, 3.1, q) - dip * .88 + out * 1.1, .2 + Math.sin(a) * r); fk.rotation.y = .4 * Math.sin(t * 4); fk.scale.setScalar(.95); fk.userData.face.set({ m: 'grin', look: [0, -.6], brow: .2, blink: blink(t) });
    gl.userData.water({ mud: lerp(1, .88, ease(t, 28, 30)), fill: .95, t, spin: a * .22 }); gl.rotation.z = .015 * Math.sin(a); gl.userData.face.set(t < 25.66 ? { m: 'flat', look: [Math.sin(t * 5), .6], brow: -.5 } : t < 27.2 ? { m: 'smile', look: [0, 1] } : t < 29.3 ? { m: 'grin', look: [Math.cos(a), Math.sin(a) * .4 + .5], open: 1.1 } : { m: 'smile', look: [0, 1], blink: blink(t) });
    dr.forEach((m, i) => { const k = (t * 1.6 + i / 14) % 1; m.visible = t > 29.6; m.position.set((rnd(i) - .5) * .4, fk.position.y - .5 - k * k * 1.3, .2 + (rnd(i + .4) - .5) * .3); });
    look(cam, [kf(t, [[24.35, .7], [27, -.4], [30.3, .5]]), kf(t, [[24.35, 2.0], [26.4, 3.1], [28.9, 3.3], [30.3, 2.5]]), kf(t, [[24.35, 5.6], [26.4, 6.6], [28.9, 6.0], [30.3, 6.6]])], [0, kf(t, [[24.35, 1.5], [26.4, 1.75], [30.3, 1.8]]), 0]);
    if (t > 24.7 && t < 25.66) ui.big('?', outBack(t, 24.8, .25) * (1 - ease(t, 25.5, 25.66)), [860, 820], '#ffd21f', 300, Math.sin(t * 6) * .12);
    if (t > 27.3 && t < 29.35) ui.big(String(Math.min(5, Math.floor(n) + 1)), 1 + .25 * (1 - (n % 1 || 1)) - ease(t, 29.2, 29.35), [880, 1420], '#ffd21f', 300, .08);
  };
});
/* ===== E : step 2 ===== */
shot(30.3, 34.95, (s, cam) => {
  kitchen(s); const gl = glass(); gl.position.set(-.38, 0, .2); s.add(gl); const ck = M.clock(); s.add(ck); ck.position.set(.98, 2.2, .3); const ss = stars(s, 6), z = drops(s, 24, toon('#6e421d', { paint: .4 }), .06);
  return (t, ui) => {
    const c = ease(t, 31.6, 34.2); gl.userData.water({ mud: .88 * (1 - c), sed: ease(t, 31.6, 34.3), fill: .95, t: Math.min(t, 31.5) }); ck.scale.setScalar(.46 * outBack(t, 30.9, .4) + .001); const h = ease(t, 31.2, 34.3); ck.userData.m.rotation.z = -h * 6.283; ck.userData.h.rotation.z = -h * .52 - 1.0;
    z.forEach((m, i) => { m.visible = false; }); gl.userData.face.set(t < 31.3 ? { m: 'smile', look: [0, 0], blink: blink(t) } : t < 33.9 ? { m: 'smile', blink: 1, brow: -.2 } : { m: 'grin', open: 1.15, look: [0, -.6] });
    ss.forEach((m, i) => { const k = outBack(t, 34.2 + i * .05, .25), g = i / 6 * 6.28 + .3; m.visible = k > .01; m.position.set(-.38 + Math.cos(g) * 1.05, 1.25 + Math.sin(g) * 1.25, .9); m.scale.setScalar(.16 * k); m.rotation.z = t * 2; });
    look(cam, [kf(t, [[30.3, -.7], [34.9, .45]]), kf(t, [[30.3, 2.2], [34.9, 1.9]]), kf(t, [[30.3, 6.9], [34.9, 6.3]])], [.08, kf(t, [[30.3, 1.75], [34.9, 1.6]]), 0]); ck.lookAt(cam.position);
    if (t > 31.8) ui.tag('HILAO MAT!', [540, 1540], outBack(t, 31.85, .3) * (1 - ease(t, 34.0, 34.2)), '#e2402f', '#fff');
  };
});
/* ===== F1 : filter ===== */
shot(34.95, 37.36, (s, cam) => {
  kitchen(s); const p = patila(true); p.position.set(-.3, 0, .3); p.scale.setScalar(.86); s.add(p); const gl = glass(); s.add(gl); const wm = toon('#a9e2ff', { paint: .2, emissive: '#6fcfff', glow: .3, opacity: .85, ink: true, depthWrite: true }), ws = drops(s, 90, wm, .14), sp = drops(s, 16, wm, .06);
  return (t) => {
    const q = ease(t, 34.95, 35.5), tl = ease(t, 35.45, 36.0); gl.position.set(lerp(2.6, 1.5, q), lerp(1.2, 2.0, q) + tl * .1, .3); gl.rotation.z = tl * 1.32; gl.scale.setScalar(.82); gl.userData.water({ mud: 0, sed: 1, fill: .95 - .5 * ease(t, 35.95, 37.4), t }); gl.userData.face.set({ m: 'smile', look: [-.6, -.6], brow: -.2, blink: blink(t) });
    const mx = gl.position.x - Math.sin(gl.rotation.z) * 1.9, my = gl.position.y + Math.cos(gl.rotation.z) * 1.9 - .55; ws.forEach((m, i) => { const k = (t * 2.2 + i / 90) % 1; m.visible = t > 35.9 + k * .35; m.position.set(lerp(mx, -.4, Math.sqrt(k)) + (rnd(i) - .5) * .09, lerp(my, 1.15, k * k), .3 + (rnd(i + .5) - .5) * .09); m.scale.set(.9, 1.35, .8); });
    sp.forEach((m, i) => { const k = (t * 2.3 + rnd(i)) % 1, a = rnd(i + .2) * 6.28; m.visible = t > 36.25; m.position.set(-.4 + Math.cos(a) * k * .6, 1.2 + .9 * k - 1.3 * k * k, .3 + Math.sin(a) * .5 * k); });
    look(cam, [kf(t, [[34.95, .6], [37.36, -.3]]), 2.6, kf(t, [[34.95, 7.3], [36, 6.5], [37.36, 6.0]])], [0, 1.75, 0]);
  };
});
/* ===== F2 : boil ===== */
shot(37.36, 38.9, (s, cam) => {
  kitchen(s); const stv = grp(mesh(new Box(3.4, .4, 2.3), toon('#3a3f4c', { paint: .5 }), [0, .2, 0]), mesh(new Cyl(.16, .16, .14, 20), '#e2402f', [-1.1, .2, 1.2], [1.571, 0, 0]), mesh(new Cyl(.16, .16, .14, 20), '#e2402f', [1.1, .2, 1.2], [1.571, 0, 0])); stv.position.z = .3; s.add(stv); const fl = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, o = mesh(new THREE.ConeGeometry(.13, .5, 10), toon('#3f8fff', { emissive: '#2f7dff', glow: .7, paint: .1 }), [Math.cos(a) * .78, .62, .3 + Math.sin(a) * .78]), y = mesh(new THREE.ConeGeometry(.06, .24, 8), toon('#ffd24a', { emissive: '#ffb000', glow: .9, paint: .1 }), [Math.cos(a) * .88, .54, .3 + Math.sin(a) * .88]); s.add(o, y); fl.push(o); }
  const p = patila(false); p.position.set(0, .82, .3); s.add(p); const f = M.makeFace(1.15, '#b6c0cc'); f.position.set(0, .66, 1.08); p.add(f); const bm = M.bubbleMat(), bb = drops(s, 30, toon('#d5f2ff', { paint: .1, emissive: '#aee6ff', glow: .35 }), .14), sm = M.puff('#f7f9fc', 14); s.add(sm);
  return (t) => {
    fl.forEach((m, i) => m.scale.set(1, .8 + .35 * Math.sin(t * 22 + i * 2.1), 1)); p.position.x = .025 * Math.sin(t * 45); p.rotation.z = .012 * Math.sin(t * 38);
    bb.forEach((m, i) => { const k = (t * 1.9 + rnd(i + .3)) % 1, a = rnd(i) * 6.28, r = Math.sqrt(rnd(i + .6)) * .85; m.position.set(Math.cos(a) * r, 1.8 + Math.sin(k * 3.14) * .28, .3 + Math.sin(a) * r); m.scale.setScalar(.4 + .9 * Math.sin(k * 3.14)); });
    sm.children.forEach((m, i) => { const k = (t * .75 + i / 14) % 1; m.position.set((rnd(i) - .5) * 1.3 + Math.sin(t * 3 + i) * .1, 2.2 + k * 1.7, .2); m.scale.setScalar(.22 * Math.sin(k * 3.14) + .001); }); f.userData.set({ m: 'o', open: 1.15, brow: -.6, look: [Math.sin(t * 12) * .4, .7] });
    look(cam, [kf(t, [[37.36, .8], [38.9, -.2]]), 2.7, kf(t, [[37.36, 6.7], [38.9, 5.7]])], [0, 1.6, 0]);
  };
});
/* ===== G : looks clean, germs alive ===== */
shot(38.9, 42.38, (s, cam) => {
  kitchen(s); const gl = glass(); gl.position.set(0, 0, .2); s.add(gl); gl.userData.water({ mud: 0, sed: 0, fill: .95 }); const ss = stars(s, 6), L = new THREE.Group(); s.add(L); const disc = mesh(new THREE.CircleGeometry(1.0, 56), toon('#7fd0f2', { paint: .5, emissive: '#5bbce8', glow: .25 }), [0, 0, 0]); L.add(disc, mesh(new Tor(1.04, .1, 14, 60), toon('#8a3a22', { paint: .6 })), tube([[.76, -.76, 0], [1.1, -1.1, 0], [1.75, -1.75, 0]], .13, toon('#8a3a22', { paint: .6 }))); const gs = [0, 1, 2, 3, 4].map(i => { const g = germ(i); L.add(g); return g; }); L.children.forEach(m => { m.castShadow = false; });
  return (t, ui) => {
    ss.forEach((m, i) => { const k = outBack(t, 39.15 + i * .05, .25) * (1 - ease(t, 39.95, 40.15)), g = i / 6 * 6.28 + .3; m.visible = k > .01; m.position.set(Math.cos(g) * 1.12, 1.25 + Math.sin(g) * 1.25, .9); m.scale.setScalar(.17 * k); m.rotation.z = t * 2; });
    const q = ease(t, 40.0, 40.45); L.position.set(lerp(3.6, .12, q), lerp(-1.2, .92, q) + .03 * Math.sin(t * 3), 1.55); L.scale.setScalar(.64);
    gs.forEach((g, i) => { const k = outBack(t, 40.45 + i * .11, .35); g.visible = k > .01; const a = i / 5 * 6.283 + t * .5; g.position.set(i ? Math.cos(a) * .58 : 0, i ? Math.sin(a) * .55 : 0, .22 + i * .03); g.scale.setScalar(.72 * Math.max(.01, k) * (1 + .08 * Math.sin(t * 9 + i * 2))); g.rotation.z = .25 * Math.sin(t * 4 + i); g.userData.face.set({ m: 'grin', brow: .9, look: [Math.sin(t * 3 + i), 0], open: 1.1 }); });
    gl.userData.face.set(t < 40.3 ? { m: 'grin', look: [0, 0], blink: blink(t) } : { m: 'o', look: [0, -1], open: 1.35, brow: -1, mouthS: .9 }); gl.userData.face.set; look(cam, [kf(t, [[38.9, -.5], [42.4, .3]]), kf(t, [[38.9, 2.0], [42.4, 1.7]]), kf(t, [[38.9, 6.4], [40, 6.0], [40.9, 4.9], [42.4, 4.6]])], [.05, kf(t, [[38.9, 1.5], [40.9, 1.38]]), 0], shake(t, 41.45, .7, .02));
    if (t > 41.1) ui.tag('ISLIYE UBALO!', [540, 1640], outBack(t, 41.15, .3), '#7ed03a', '#1d3608');
  };
});
/* ===== H : safe to drink ===== */
shot(42.38, 43.78, (s, cam) => {
  kitchen(s); const gl = glass(); gl.position.set(0, 0, .2); s.add(gl); gl.userData.water({ mud: 0, sed: 0, fill: .95 }); const gs = [0, 1, 2].map(i => { const g = germ(i), h = mesh(new Tor(.2, .03, 8, 26), toon('#ffe14d', { emissive: '#ffe14d', glow: .6 }), [0, .62, 0], [1.3, 0, 0]); g.add(h); s.add(g); return g; }), ss = stars(s, 8), straw = tube([[.25, .6, 0], [.42, 2.1, 0], [.5, 2.75, 0], [.95, 3.0, 0]], .06, toon('#e2402f')); gl.add(straw);
  return (t) => {
    gl.position.y = Math.abs(Math.sin(t * 7)) * .1; gl.rotation.z = .06 * Math.sin(t * 7); gl.userData.face.set({ m: 'grin', open: 1.1, look: [0, .1], blink: Math.sin(t * 4) > .8 ? 1 : 0 });
    gs.forEach((g, i) => { const k = clamp((t - 42.4 - i * .08) / 1.3); g.position.set([-1.15, 1.2, -.9][i] + .1 * Math.sin(t * 5 + i), lerp(.9, 3.6, k) + i * .3, .5); g.scale.setScalar(.72 * (1 - .3 * k)); g.userData.face.set({ m: 'sad', blink: 1, brow: -1 }); });
    ss.forEach((m, i) => { const k = outBack(t, 42.45 + i * .04, .25), g = i / 8 * 6.28; m.visible = k > .01; m.position.set(Math.cos(g) * 1.15, 1.2 + Math.sin(g) * 1.3, .9); m.scale.setScalar(.15 * k); m.rotation.z = t * 2; });
    look(cam, [kf(t, [[42.38, .6], [43.78, -.2]]), 2.0, kf(t, [[42.38, 5.4], [43.78, 6.2]])], [0, 1.6, 0]);
  };
});
/* ===== I : Lab Craft card ===== */
const ec = document.createElement('canvas'); ec.width = 580; ec.height = 1100; const ecTex = new THREE.CanvasTexture(ec); ecTex.colorSpace = THREE.SRGBColorSpace; ecTex.anisotropy = 8;
export function paintEnd(img) { const g = ec.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 1100); gr.addColorStop(0, '#04101f'); gr.addColorStop(1, '#072a2a'); g.fillStyle = gr; g.fillRect(0, 0, 580, 1100); g.drawImage(img, 30, 150, 520, 520); g.textAlign = 'center'; g.fillStyle = '#b6f23c'; g.font = '900 84px Poppins'; g.fillText('Lab Craft', 290, 790); g.fillStyle = '#d8f4ff'; g.font = '800 38px Poppins'; g.fillText('3D Real Lab', 290, 860); ecTex.needsUpdate = true; }
shot(43.78, 999, (s, cam) => {
  s.userData.bg = '#d8862a'; lights(s, { pos: [-3, 6, 7], amb: 1.6 }); s.add(mesh(new Plane(30, 30), toon('#f0a63a', { paint: 1, scale: .22 }), [0, 0, -4]), mesh(new Box(12, .3, 5), toon('#fff', { map: granite, paint: .5 }), [0, -2.75, 0]));
  const ph = new THREE.Group(), b = new THREE.Shape(), w = .95, h = 1.75, r = .2; b.moveTo(-w + r, -h); b.lineTo(w - r, -h); b.quadraticCurveTo(w, -h, w, -h + r); b.lineTo(w, h - r); b.quadraticCurveTo(w, h, w - r, h); b.lineTo(-w + r, h); b.quadraticCurveTo(-w, h, -w, h - r); b.lineTo(-w, -h + r); b.quadraticCurveTo(-w, -h, -w + r, -h);
  ph.add(mesh(new THREE.ExtrudeGeometry(b, { depth: .16, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }), toon('#23242e', { paint: .3 }))); const scr = mesh(new Plane(1.74, 3.3), toon('#ffffff', { map: ecTex, paint: .02, emissive: '#ffffff', glow: .5 }), [0, 0, .2]); scr.material.emissiveMap = ecTex; ph.add(scr); s.add(ph);
  const gl = glass(); gl.userData.water({ mud: 0, fill: .95 }); s.add(gl); const fk = fitkari(false), c = clay(1), a = alu(); c.userData.sign.visible = false; s.add(fk, c, a); const ss = stars(s, 6), bb = drops(s, 14, M.bubbleMat(), .2);
  return (t, ui) => {
    const p = outBack(t, 43.8, .45), hop = Math.abs(Math.sin(t * 5)) * .08; ph.scale.setScalar(.92 * p + .001); ph.position.set(0, .15 + .05 * Math.sin(t * 2), .2); ph.rotation.set(0, -.28 + .1 * Math.sin(t * 1.4) + (1 - p) * 2, .03);
    gl.position.set(-1.0, lerp(-5, -2.55, outBack(t, 44.1, .4)) + hop, 1.1); gl.scale.setScalar(.58); gl.rotation.set(0, .25, .05 * Math.sin(t * 5)); gl.userData.face.set({ m: 'grin', look: [.8, .5], blink: blink(t) });
    fk.position.set(.95, lerp(-5, -2.0, outBack(t, 44.3, .4)) + hop, 1.2); fk.scale.setScalar(.8); fk.userData.face.set({ m: 'grin', look: [-.8, .6], blink: blink(t + .6) }); c.position.set(-1.2, lerp(6, 1.35, outBack(t, 44.5, .4)) + hop, .6); c.scale.setScalar(.85); c.userData.face.set({ m: 'smile', look: [.8, -.3] }); a.position.set(1.22, lerp(6, 1.3, outBack(t, 44.7, .4)) - hop, .8); a.scale.setScalar(1.2); a.userData.face.set({ m: 'grin', look: [-.8, -.2], brow: .4 });
    bb.forEach((q, i) => q.position.set((rnd(i) - .5) * 4.5, ((t * .5 + rnd(i + .4) * 7) % 7) - 3.5, -1.6 + rnd(i) * .6)); ss.forEach((q, i) => { const k = outBack(t, 45.2 + i * .06, .3), g = i / 6 * 6.28 + .4; q.visible = k > .01; q.position.set(Math.cos(g) * 1.25, .2 + Math.sin(g) * 2.15, .9); q.scale.setScalar(.13 * k); q.rotation.z = t * 2; });
    look(cam, [.5 * Math.sin(t * .6), .2, kf(t, [[43.78, 8.6], [45, 8], [47.7, 7.7]])], [0, .05, 0]); if (t > 45.1) ui.cta(outBack(t, 45.15, .35), t);
  };
});
