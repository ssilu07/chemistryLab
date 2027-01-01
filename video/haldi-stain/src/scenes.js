import { THREE, toon, mesh, canvasTex, rnd, lerp, clamp, ease, kf, outBack, lights } from './engine.js';
import * as M from './models.js';
const { grp, tube, COL } = M;
const { Vector3: V3, SphereGeometry: Sph, CylinderGeometry: Cyl, BoxGeometry: Box, PlaneGeometry: Plane, TorusGeometry: Tor } = THREE;
const S = [];   // {t0,t1,scene,cam,update}
const mixc = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(k));
const shake = (t, a, d, amp) => { const k = clamp(1 - (t - a) / d) * (t > a ? 1 : 0); return [Math.sin(t * 71) * amp * k, Math.cos(t * 83) * amp * k]; };
const blink = t => { const q = (t * .37) % 1; return q > .955 ? 1 : 0; };
function shot(t0, t1, make) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 9 / 16, .1, 60);
  const upd = make(scene, cam); S.push({ t0, t1, scene, cam, update: (t, ui) => { upd(t, ui); cam.updateMatrixWorld(); } });
}
const look = (cam, p, q, sh = [0, 0], roll = 0) => { cam.position.set(p[0] + sh[0], p[1] + sh[1], p[2]); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(q[0] + sh[0], q[1] + sh[1], q[2]); cam.updateMatrixWorld(); };
const at = (cam, v) => { const p = new V3(...v).project(cam); return [(p.x * .5 + .5) * 1080, (.5 - p.y * .5) * 1920]; };

/* ---------- textures ---------- */
const tiles = (c1, c2, grout, n = 4) => canvasTex(1024, 1024, (g, w) => { const s = w / n; g.fillStyle = grout; g.fillRect(0, 0, w, w); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = rnd(i * 7 + j * 3.3); g.fillStyle = mixc(c1, c2, k).getStyle(); g.beginPath(); g.roundRect(i * s + 6, j * s + 6, s - 12, s - 12, 12); g.fill(); g.strokeStyle = 'rgba(60,20,10,.28)'; g.lineWidth = 3; if (k > .6) { g.beginPath(); g.moveTo(i * s + 20, j * s + s * .6); g.lineTo(i * s + s * .4, j * s + s * .5); g.lineTo(i * s + s * .5, j * s + s * .25); g.stroke(); } } }, [3, 3]);
const plaster = (base, dark, brick) => canvasTex(1024, 1024, (g, w) => {
  g.fillStyle = base; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,20,40'},.05)`; g.beginPath(); g.ellipse(rnd(i) * w, rnd(i + .5) * w, 40 + rnd(i + .2) * 130, 30 + rnd(i + .7) * 90, rnd(i) * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 4; i++) { const x = [130, 900, 820, 240][i], y = [760, 250, 850, 140][i], r = 50 + rnd(i) * 35; g.fillStyle = dark; g.beginPath(); for (let a = 0; a < 6.3; a += .45) g.lineTo(x + Math.cos(a) * r * (1 + rnd(a + i) * .5) * 1.4, y + Math.sin(a) * r * (1 + rnd(a + i + 3) * .5)); g.closePath(); g.fill(); g.save(); g.clip(); g.fillStyle = brick; for (let b = -4; b < 4; b++) for (let c = -3; c < 3; c++) g.fillRect(x + c * 62 + (b % 2 ? 31 : 0), y + b * 30, 55, 24); g.restore(); g.strokeStyle = 'rgba(40,20,20,.5)'; g.lineWidth = 4; g.stroke(); }
  g.strokeStyle = 'rgba(20,40,50,.35)'; g.lineWidth = 4; for (let i = 0; i < 6; i++) { let x = rnd(i + 30) * w, y = rnd(i + 40) * w; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd(i * 5 + k) - .5) * 70; y += 20 + rnd(i + k) * 30; g.lineTo(x, y); } g.stroke(); }
});
const woodTex = (a, b, rep) => canvasTex(512, 512, (g, w) => { g.fillStyle = a; g.fillRect(0, 0, w, w); for (let p = 0; p < 4; p++) { g.fillStyle = mixc(a, b, rnd(p) * .7).getStyle(); g.fillRect(p * 128, 0, 124, 512); g.fillStyle = 'rgba(50,20,8,.75)'; g.fillRect(p * 128 + 123, 0, 5, 512); g.strokeStyle = 'rgba(70,30,10,.35)'; g.lineWidth = 3; for (let i = 0; i < 5; i++) { const x = p * 128 + 14 + i * 23; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 14 * (rnd(i + p) - .5), 170, x - 20 * (rnd(i) - .5), 340, x, 512); g.stroke(); } } }, rep);

/* ---------- courtyard ---------- */
const T = { floor: tiles('#d8693f', '#bb4f2f', '#7d8a45'), wall: plaster('#2fa39a', '#9fb9a8', '#c8674a'), door: woodTex('#d9497c', '#b92f66'), table: woodTex('#b97740', '#8f5427', [2, 1]), ply: woodTex('#c98a4d', '#a8662f') };
function courtyard(s) {
  s.userData.bg = '#8fd0ee'; lights(s, { pos: [-3.5, 7, 6.5] });
  s.add(mesh(new Plane(18, 18), toon('#fff', { map: T.floor, paint: .5 }), [0, 0, 2], [-Math.PI / 2, 0, 0]));
  s.add(mesh(new Box(14, 7.4, .3), toon('#fff', { map: T.wall, paint: .5 }), [0, 3.7, -2.4]), mesh(new Box(14, .7, .5), toon('#b5452f', { paint: .6 }), [0, .35, -2.3]), mesh(new Box(14.2, .3, .8), toon('#f0c98a', { paint: .5 }), [0, 7.4, -2.3]));
  // door
  const fr = toon('#7a3b1c', { paint: .9 });
  s.add(mesh(new Box(2.1, 4.5, .2), toon('#fff', { map: T.door, paint: .5 }), [-1.75, 2.35, -2.2]), mesh(new Box(.24, 4.8, .36), fr, [-2.9, 2.4, -2.15]), mesh(new Box(.24, 4.8, .36), fr, [-.6, 2.4, -2.15]), mesh(new Box(2.9, .34, .44), fr, [-1.75, 4.85, -2.12]), mesh(new Box(2.9, .22, .9), toon('#e6d3ae', { paint: .5 }), [-1.75, .1, -1.9]));
  for (const x of [-2.2, -1.3]) for (const y of [1.4, 3.3]) s.add(mesh(new Box(.62, 1.25, .08), toon('#e7649a', { paint: .5 }), [x, y, -2.06]));
  s.add(mesh(new Tor(.1, .025, 8, 20), '#e3a93a', [-1.6, 2.4, -2.0]), mesh(new Tor(.1, .025, 8, 20), '#e3a93a', [-1.9, 2.4, -2.0]));
  const leafM = toon('#3f8f3b', { paint: .8, side: THREE.DoubleSide });
  for (let i = 0; i < 13; i++) { const x = -3 + i * .208; s.add(M.place(M.marigold(i % 2 ? '#f79a12' : '#ffc61c'), [x, 4.72 - Math.sin(i / 12 * 3.14) * .12, -1.82], 1.15)); if (i % 2) s.add(mesh(new Sph(.17, 8, 6), leafM, [x, 4.45 - Math.sin(i / 12 * 3.14) * .1, -1.84], null, [.4, 1, .15])); }
  // window with a jaali shutter
  s.add(mesh(new Box(1.5, 1.9, .2), fr, [1.85, 3.4, -2.2]), mesh(new Box(1.2, 1.6, .22), '#2b2030', [1.85, 3.4, -2.18])); for (let i = 0; i < 5; i++) s.add(mesh(new Cyl(.03, .03, 1.6, 8), '#e3a93a', [1.4 + i * .225, 3.4, -2.02]));
  s.add(M.place(M.pot(1), [1.3, 0, -1.5], 1), M.place(M.pot(8, '#ffb52e'), [2.25, 0, -1.2], 1.15), M.place(M.pot(15, '#ff6f4d'), [-3, 0, -1.1], 1.05));
  // wedding bulbs
  const wire = []; for (let i = 0; i <= 16; i++) wire.push([-4 + i * .5, 6.0 - Math.abs(Math.sin(i / 16 * 3.14 * 3)) * .55, -1.7]); s.add(tube(wire, .016, toon('#26323a'), 80, 6));
  const bulbs = wire.map((p, i) => { const c = ['#ffd24a', '#ff6b6b', '#6be3ff', '#9dff7a'][i % 4], b = mesh(new Sph(.085, 14, 10), toon(c, { emissive: c, glow: .6, paint: .1 }), [p[0], p[1] - .1, p[2]]); s.add(b); return b; });
  // rope
  s.add(tube([[-5, 4.5, 0], [0, 4.2, 0], [5, 4.5, 0]], .025, toon('#e8d7a8', { paint: .8 }), 40, 8));
  for (let i = 0; i < 9; i++) s.add(mesh(new Sph(.13, 8, 6), toon(i % 2 ? '#e3a72c' : '#7fa63a', { side: THREE.DoubleSide }), [-2.2 + rnd(i + 5) * 4.6, .02, -1 + rnd(i + 2) * 4], [0, rnd(i) * 6, 0], [1, .12, .55]));
  return (t) => bulbs.forEach((b, i) => { b.material.emissiveIntensity = (Math.floor(t * 3) + i) % 2 ? .8 : .15; });
}
const hang = (s, x = 0) => { const sh = M.makeShirt(); sh.position.set(x, 3.58, 0); s.add(sh); return sh; };
const drops = (s, n, mat, r = .07) => { const a = []; for (let i = 0; i < n; i++) { const m = mesh(new Sph(r * (.5 + rnd(i)), 12, 10), mat); s.add(m); a.push(m); } return a; };
const burst = (ds, t, t0, o, sp = 2.5, life = 1, g = 6) => ds.forEach((d, i) => { const k = t - t0 - rnd(i + .1) * .06; d.visible = k > 0 && k < life; if (!d.visible) return; const a = rnd(i + .3) * 6.28, v = sp * (.4 + rnd(i + .7)); d.position.set(o[0] + Math.cos(a) * v * k, o[1] + Math.sin(a) * v * k + sp * .3 * k - g * k * k / 2, o[2] + (.3 + rnd(i + .9)) * sp * .45 * k); const q = 1 - k / life * .7, vy = Math.sin(a) * v + sp * .3 - g * k; d.scale.set(q * .78, q * 1.35, q * .78); d.rotation.z = Math.atan2(vy, Math.cos(a) * v) - 1.571; });

/* ===== 1+2 : dal falls, soap turns it red ===== */
shot(0, 16.75, (s, cam) => {
  const amb = courtyard(s), sh = hang(s), f = sh.userData.face.userData, st = sh.userData.stain;
  const dalM = M.splashMat(COL.dal), bowl = M.katori(toon(COL.dal, { paint: .4 })); s.add(bowl);
  const stream = []; for (let i = 0; i < 16; i++) { const m = mesh(new Sph(.11 + rnd(i) * .09, 14, 12), dalM); s.add(m); stream.push(m); }
  const sp = drops(s, 34, dalM, .085), drip = drops(s, 3, dalM, .07);
  const soap = M.soapBar(); s.add(soap); const fm = M.foamMat(), foam = []; for (let i = 0; i < 26; i++) { const m = mesh(new Sph(1, 14, 12), fm); s.add(m); foam.push(m); }
  const stars = [0, 1, 2, 3].map(i => { const q = M.star(); s.add(q); return q; });
  const H = [0.02, 2.08, .36];
  return (t, ui) => {
    amb(t);
    sh.rotation.z = .035 * Math.sin(t * 1.9) + (t > 5.2 ? .12 * Math.sin((t - 5.2) * 9) * Math.exp(-(t - 5.2) * 2) : 0); sh.rotation.y = .1 * Math.sin(t * 1.2);
    // bowl slides in, tips and throws the dal
    const k = ease(t, 4.05, 4.75); bowl.visible = t > 4 && t < 6.6; bowl.position.set(lerp(2.6, 1.05, k) + ease(t, 5.3, 6.4) * .2, lerp(4.6, 3.35, k) - Math.max(0, t - 5.3) ** 2 * 5, lerp(1.6, 1.2, k)); bowl.rotation.set(0, 0, kf(t, [[4.5, 0], [5.0, 1.9], [5.3, 2.1], [6.3, 7]])); bowl.userData.fill.visible = t < 5;
    stream.forEach((m, i) => { const q = (t - 4.85 - i * .025) / .33; m.visible = q > 0 && q < 1; m.position.set(lerp(.95, H[0], q) + (rnd(i) - .5) * .25, lerp(3.35, H[1], q) + Math.sin(q * 3.14) * .25, lerp(1.2, H[2], q)); m.scale.set(1, 1.4, 1); });
    burst(sp, t, 5.2, H, 2.6, .9);
    drip.forEach((d, i) => { const q = ((t * .7 + i * .33) % 1); d.visible = t > 5.5 && t < 6.6; d.position.set(-.12 + i * .13, 1.95 - q * q * 1.9, .42); });
    st.sGrow.value = kf(t, [[5.17, 0], [5.45, .86], [7, .93]]);
    // soap rubbing
    const on = ease(t, 6.1, 6.6) * (1 - ease(t, 8.0, 8.35)); soap.visible = on > 0.01; const rx = Math.sin((t - 6.6) * 17) * .26 * (t > 6.6 ? 1 : 0);
    soap.position.set(lerp(2, H[0] + rx, on), lerp(1, H[1] - .0 + Math.sin(t * 8) * .09, on), lerp(1.8, .52, on)); soap.rotation.z = .2 + rx * .6;
    foam.forEach((m, i) => { const a = rnd(i) * 6.28, r = Math.sqrt(rnd(i + .4)) * .4, g = outBack(t, 6.7 + rnd(i + .2) * 1.1, .25) * (1 - ease(t, 8.2 + rnd(i) * .4, 8.9 + rnd(i) * .5)); m.visible = g > .01; m.scale.setScalar(g * (.05 + rnd(i + .6) * .08)); m.position.set(H[0] + Math.cos(a) * r, H[1] + Math.sin(a) * r - ease(t, 8.2, 9.3) * .5, .4 + rnd(i) * .07); });
    st.sWet.value = ease(t, 6.8, 7.6); st.sWave.value = ease(t, 8.6, 10.0);
    // acting
    const u = t < 4.4 ? { m: 'grin', look: [Math.sin(t * 1.5), .2], brow: 0 } : t < 5.17 ? { m: 'flat', look: [1, .6], open: 1.15 } : t < 6.1 ? { m: 'o', look: [0, -1], open: 1.3, brow: -1, mouthS: 1.2 } : t < 8.1 ? { m: 'sad', look: [Math.sin(t * 17) * .5, -1], brow: -.8 } : t < 9.6 ? { m: 'flat', look: [0, -1], brow: -.3 } : t < 10.75 ? { m: 'o', look: [0, -1], open: 1.42, brow: -1, mouthS: 1.5 } : t < 14 ? { m: 'smile', look: [0, .1], brow: -.2 } : { m: 'flat', look: [Math.sin(t * 2), -1], brow: -.5 };
    f.set({ ...u, blink: u.m === 'o' ? 0 : blink(t) });
    stars.forEach((q, i) => { const g = t < 3.9 ? outBack(t, 2.5 + i * .18, .3) * (1 - ease(t, 3.5, 3.9)) : 0; q.visible = g > .01; q.scale.setScalar(.16 * g); q.position.set([-1.05, 1.1, .75, -.8][i], [3.3, 2.9, 1.3, 1.6][i], .8); q.rotation.z = t; });
    const z = kf(t, [[0, 8.4], [2.4, 7.2], [4.2, 7.3], [5.1, 6.9], [5.5, 5.4], [6.3, 5.3], [8.4, 4.7], [9.6, 3.9], [10.6, 3.7], [11.2, 6.2], [14, 6.4], [15.6, 3.4], [16.75, .95]]);
    const y = kf(t, [[0, 2.75], [5.1, 2.7], [5.6, 2.5], [8.4, 2.35], [9.6, 2.3], [10.6, 2.35], [11.2, 2.8], [14, 2.75], [15.6, 2.3], [16.75, 2.08]]);
    const x = kf(t, [[0, -1.1], [2.4, .35], [4.2, .2], [8, -.25], [9.6, .2], [11.2, 0], [16, .02]]);
    look(cam, [x, y, z], [x * .12, y - .02, 0], [shake(t, 5.18, .5, .07), shake(t, 9.66, .45, .05)].reduce((a, b) => [a[0] + b[0], a[1] + b[1]]), Math.sin(t * .7) * .015);
    if (t > 11.9 && t < 14.0) ui.steps(t - 11.9, 1 - ease(t, 13.75, 14));
    if (t > 14.9) ui.big('?', outBack(t, 15.2, .3) * (1 - ease(t, 16.3, 16.6)), [860, 760], '#ffd21f', 330, Math.sin(t * 5) * .12);
  };
});

/* ---------- fibres ---------- */
const twist = canvasTex(256, 256, (g) => { g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${i % 2 ? '170,140,120' : '255,255,255'},${.10 + rnd(i) * .2})`; g.lineWidth = 1.5 + rnd(i + .2) * 3; const y = rnd(i + .4) * 256, x = rnd(i + .7) * 256; g.beginPath(); g.moveTo(x - 60, y - 60); g.lineTo(x + 60, y + 60); g.stroke(); } }, [16, 3]);
// three-ply yarn: a tube whose radius is lobed and twists along its length
function yarn(pts, r, mat) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), N = 260, K = 42, g = new THREE.TubeGeometry(c, N, 1, K), p = g.attributes.position, P = new V3();
  for (let j = 0; j <= N; j++) { const o = c.getPointAt(j / N); for (let i = 0; i <= K; i++) { const q = j * (K + 1) + i, a = i / K * Math.PI * 2 + j * .21; const l = r * (.70 + .36 * Math.pow(Math.abs(Math.cos(a * 1.5)), .55)); P.fromBufferAttribute(p, q).sub(o).multiplyScalar(l); p.setXYZ(q, o.x + P.x, o.y + P.y, o.z + P.z); } }
  g.computeVertexNormals(); return mesh(g, mat);
}
const SPC = 1.5, AMP = .42;
function weave(s, tint = '#fff') {
  s.userData.bg = '#5c3a2c'; lights(s, { pos: [-3, 6, 8], amb: 1.35, size: 7 });
  const mk = (pts) => { const m = yarn(pts, .6, toon(tint, { map: twist, paint: .25, emissive: '#fff4e0', glow: .07 })); s.add(m); return m; };
  for (let j = -3; j <= 3; j++) { const p = [], q = []; for (let i = -16; i <= 16; i++) { const a = i * SPC / 4; p.push([a, j * SPC, AMP * Math.cos(Math.PI * (a / SPC + j))]); q.push([j * SPC, a, -AMP * Math.cos(Math.PI * (a / SPC + j))]); } mk(p); if (Math.abs(j) < 3) mk(q); }
  s.add(mesh(new Plane(20, 20), toon('#7a4c38', { paint: .8 }), [0, 0, -2]));
  for (let i = 0; i < 46; i++) { const x = (rnd(i) - .5) * 6, y = (rnd(i + .5) - .5) * 9; s.add(tube([[x, y, .7], [x + .15, y + .18, 1.05], [x + .1 + rnd(i) * .3, y + .4, 1.0]], .012, toon('#fff7e6', { line: false }), 12, 5)); }
}
const SPOT = [[0, 0], [-1.5, 1.5], [1.5, 1.5], [-1.5, -1.5], [1.5, -1.5], [0, 3], [0, -3], [-1.35, 0.1], [1.4, -.05]];
function crowd(s, n = 7, color = COL.dal) { return SPOT.slice(0, n).map(([x, y], i) => { const g = M.curcu(); g.position.set(x + (rnd(i) - .5) * .25, y + (rnd(i + .4) - .5) * .25, 1.2); g.scale.setScalar(i ? .82 + rnd(i) * .2 : 1.1); g.userData.home = g.position.clone(); g.userData.s = g.scale.x; g.userData.mat.color.set(color); s.add(g); return g; }); }
const paintGuy = (g, k) => { const c = mixc(COL.dal, '#dd2a1c', k); g.userData.mat.color.copy(c); g.userData.mat.emissive.copy(c); };
const idle = (g, t, i) => { const h = g.userData.home; g.position.set(h.x, h.y + .03 * Math.sin(t * 3 + i), h.z); g.rotation.z = .09 * Math.sin(t * 2.2 + i * 1.7); };

/* ===== 3 : inside the stain ===== */
shot(16.75, 45.15, (s, cam) => {
  weave(s); const gs = crowd(s), bm = M.bubbleMat(), bub = drops(s, 26, bm, .3);
  const mols = []; for (let i = 0; i < 5; i++) { const m = M.soapMol(); s.add(m); mols.push(m); }
  const lem = M.lemonHalf(); s.add(lem); const ym = toon('#ffe234', { paint: .2, emissive: '#ffd800', glow: .35 }); const drop = mesh(M.slathe([[0, -.5], [.3, -.42], [.45, -.15], [.4, .15], [.2, .5], [.05, .85], [0, .95]], ym).geometry, ym); s.add(drop); const df = M.makeFace(.9); df.position.set(0, -.05, .42); drop.add(df);
  const sp = drops(s, 60, ym, .075);
  return (t, ui) => {
    const c0 = gs[0].userData.home;
    gs.forEach((g, i) => {
      idle(g, t, i); const d = Math.hypot(g.position.x - c0.x, g.position.y - c0.y);
      const red = ease(t, 27.2 + d * .32, 27.7 + d * .32), yel = ease(t, 34.4 + d * .18, 34.75 + d * .18); paintGuy(g, red * (1 - yel));
      const hop = (a) => { const q = clamp((t - a) / .45); return Math.sin(q * 3.14) * .22; }; g.scale.setScalar(g.userData.s * (outBack(t, 20.3 + i * .09, .4)) * (1 + hop(27.3 + d * .32) + hop(34.5 + d * .18)));
      const u = t < 24.2 ? { m: 'grin', look: [Math.sin(t + i), .2] } : t < 27.3 + d * .32 ? { m: 'o', look: [Math.sin(t * 3 + i), -.8], brow: -.7, mouthS: .8 } : t < 29.9 ? { m: 'sad', brow: 1, look: [0, 0] } : t < 31.5 ? { m: 'flat', look: [0, 1], brow: 0, open: 1.1 } : t < 34.5 + d * .18 ? { m: 'o', look: [0, .8], open: 1.2 } : t < 39 ? { m: 'grin', look: [0, .1] } : { m: 'smile', look: [Math.sin(t * 1.3 + i) * .8, 0], brow: .55 };
      g.userData.face.userData.set({ ...u, blink: blink(t + i * .7) });
      if (t > 41) g.position.x += Math.sin(t * 9 + i) * .02;
    });
    bub.forEach((b, i) => { const a = 24 + rnd(i) * 2.2, q = (t - a) / 3.6; b.visible = q > 0 && q < 1 && t < 30; b.position.set((rnd(i + .3) - .5) * 5 + Math.sin(t * 2 + i) * .15, -5 + q * 10, 1.9 + rnd(i + .6) * 1.3); });
    mols.forEach((m, i) => { const q = ease(t, 24.1 + i * .12, 25.5 + i * .12), o = ease(t, 29.4, 30.1); m.visible = t > 24 && t < 30.2; m.position.set([-1.25, 1.25, -1.1, 1.2, .1][i], lerp(-6, [.95, .75, -2.1, -2.3, -1.25][i], q) - o * 6 + .07 * Math.sin(t * 3 + i), 2.2); m.rotation.z = .25 * Math.sin(t * 1.8 + i); m.userData.face.userData.set({ m: 'smile', look: [0, .5] }); });
    lem.visible = t > 29.7 && t < 32.4; const li = ease(t, 29.8, 30.3) * (1 - ease(t, 31.6, 32.2)); lem.position.set(.15, lerp(6, 1.72, li), 2.1); lem.rotation.set(-1.0, 0, .25 + .06 * Math.sin(t * 9)); lem.scale.set(1.5 - ease(t, 30.5, 31) * .2, 1.4, 1.4);
    const dq = ease(t, 30.6, 31.2), fall = clamp((t - 32.9) / .5); drop.visible = t > 30.6 && t < 33.42; drop.scale.setScalar(.95 * dq); drop.position.set(.1, lerp(lerp(1.35, 1.0, dq), c0.y, fall * fall) + .04 * Math.sin(t * 5), 2.35 - fall * .6); df.userData.set({ m: t > 32.8 ? 'grin' : 'smile', brow: .5, look: [0, -.7] });
    burst(sp, t, 33.4, [c0.x, c0.y, 1.9], 4.2, 1.1, 5);
    const z = kf(t, [[16.75, 4.2], [18.9, 8.6], [20.6, 8.2], [23.1, 4.6], [24.2, 4.6], [25.4, 8.4], [29.4, 7.9], [31, 7.2], [33.4, 6.4], [35, 7.8], [39.1, 8.2], [39.8, 5.2], [43, 4.7], [44.3, 7], [45.15, 9.5]]);
    const x = kf(t, [[16.75, .7], [20, -.9], [23.1, .35], [25.4, .8], [29.4, -.8], [33, .1], [39, .7], [43, -.3], [45, 0]]), y = kf(t, [[16.75, .7], [20, .5], [23.1, .1], [33, .45], [35, .1], [45, .1]]);
    look(cam, [x, y, z], [x * .3, y + .1, .8], shake(t, 33.4, .5, .09), kf(t, [[16.75, .3], [19, 0], [45, 0]]));
    if (t > 23.1 && t < 25.1) ui.tag('CURCUMIN', at(cam, [c0.x, c0.y - .62, 1.4]), outBack(t, 23.15, .3) * (1 - ease(t, 24.9, 25.1)), '#f4b41a', '#2a1710', 250);
    if (t > 25.1 && t < 29.6) ui.tag('SABUN = BASE', [540, 1440], outBack(t, 25.2, .3) * (1 - ease(t, 29.4, 29.6)), '#2f9be8', '#fff');
    if (t > 32.1 && t < 34.3) ui.tag('NIMBU = ACID', [540, 1440], outBack(t, 32.3, .3) * (1 - ease(t, 34.1, 34.3)), '#ffe234', '#2a1710');
    if (t > 35.7 && t < 39.2) ui.ph(t - 35.7, 1 - ease(t, 39, 39.2));
    if (t > 41.7 && t < 43.6) ui.tag('DAAG ABHI BHI YAHIN!', [540, 1440], outBack(t, 41.8, .3) * (1 - ease(t, 43.4, 43.6)), '#e2402f', '#fff');
  };
});

/* ---------- table set ---------- */
function tableSet(s) {
  const amb = courtyard(s); const top = toon('#fff', { map: T.table, paint: .5 }); s.add(mesh(new Box(5.4, .22, 3.9), top, [0, 1.5, 2.2])); for (const x of [-2.4, 2.4]) for (const z of [.6, 3.8]) s.add(mesh(new Box(.2, 1.5, .2), toon('#8f5427', { paint: .8 }), [x, .75, z]));
  const sh = M.makeShirt({ hanger: false }); sh.rotation.x = -Math.PI / 2; sh.position.set(0, 1.72, 1.05); sh.scale.z = .55; s.add(sh); return [amb, sh];
}
/* ===== 4a : scoop, do not rub ===== */
shot(45.15, 48.72, (s, cam) => {
  const [amb, sh] = tableSet(s), st = sh.userData.stain, f = sh.userData.face.userData; st.sGrow.value = .9; st.sSize.value = .66;
  const dm = M.splashMat(COL.dal), gl = []; for (let i = 0; i < 16; i++) { const a = rnd(i) * 6.28, r = Math.sqrt(rnd(i + .5)) * .25; const m = mesh(new Sph(.1 + rnd(i + .2) * .05, 16, 12), dm, [Math.cos(a) * r, 1.96, 2.55 + Math.sin(a) * r]); m.userData.h = m.position.clone(); s.add(m); gl.push(m); }
  const sp = M.spoon(); s.add(sp); const load = grp(...[0, 1, 2, 3].map(i => mesh(new Sph(.1, 14, 10), dm, [(i % 2 - .5) * .1, .03 + (i > 1 ? .05 : 0), (i > 1 ? .07 : -.05)]))); sp.add(load);
  s.add(M.place(M.katori(toon(COL.dal)), [1.35, 1.62, 3.15], .8)); const soap = M.soapBar(); s.add(soap);
  return (t, ui) => {
    amb(t); f.set({ m: t < 47.2 ? 'sad' : 'flat', look: [0, -1], brow: -.5, blink: blink(t) });
    const rub = t < 47.15; soap.visible = rub; soap.position.set(Math.sin(t * 18) * .3, 2.2 + ease(t, 46.8, 47.15) * 3, 2.55); soap.rotation.set(-1.57, 0, 0);
    const q = ease(t, 47.2, 47.6), sw = ease(t, 47.6, 48.15), up = ease(t, 48.15, 48.6); sp.visible = t > 47.1;
    sp.position.set(lerp(1.6, .42, q) - sw * .55 + up * 1.35, lerp(3.2, 2.0, q) + up * .75, lerp(3.6, 2.6, q) + up * .4); sp.rotation.set(-.2 - up * .0, 1.1, 0); sp.scale.setScalar(1.35);
    load.scale.setScalar(.01 + sw); gl.forEach((m) => { const h = m.userData.h, gone = clamp((h.x + .4 - (.9 - sw * 1.2)) * 6) * (sw > 0 ? 1 : 0); m.scale.set(1 - gone, .6 * (1 - gone), 1 - gone); m.visible = gone < .98; });
    look(cam, [kf(t, [[45.15, -1.2], [48.7, .7]]), kf(t, [[45.15, 5.9], [47.2, 5.0], [48.7, 4.9]]), kf(t, [[45.15, 6.9], [47.2, 5.7], [48.7, 5.6]])], [0, 1.75, 2.15]);
    if (t > 46.15 && t < 47.25) ui.cross(at(cam, [0, 1.95, 2.5]), outBack(t, 46.3, .25) * (1 - ease(t, 47.05, 47.25)), 270);
  };
});
/* ===== 4b : water from the back ===== */
shot(48.72, 51.15, (s, cam) => {
  const amb = courtyard(s), sh = hang(s), st = sh.userData.stain; st.sGrow.value = .9; st.sBack.value = .62;
  const lo = M.lotaa(); s.add(lo); const wm = toon('#8fd8ff', { opacity: .72, ink: true, depthWrite: true, emissive: '#5cc4ff', glow: .35, paint: .3 }); const ws = drops(s, 90, wm, .15), yd = drops(s, 30, M.splashMat('#f6c93a'), .05);
  return (t) => {
    amb(t); sh.rotation.y = Math.PI * ease(t, 48.72, 49.5) + .05 * Math.sin(t * 2); sh.userData.face.visible = t < 49.3; sh.userData.face.userData.set({ m: 'flat', look: [1, 0] });
    const q = ease(t, 49.2, 49.75); lo.position.set(lerp(3, .95, q), lerp(4, 2.55, q), .95); lo.rotation.z = 1.35 * ease(t, 49.6, 49.95); lo.scale.setScalar(1.05); st.sWet.value = ease(t, 50, 50.5); st.sAmt.value = 1 - .25 * ease(t, 50, 51.1);
    ws.forEach((m, i) => { const k = ((t * 1.6 + i / 90) % 1), on = t > 49.9 + k * .5; m.visible = on; const e = k / .28; if (e < 1) m.position.set(lerp(.28, .02, e) + (rnd(i) - .5) * .12, lerp(3.0, 2.15, e * e), lerp(.95, .5, e)); else { const r = (k - .28) / .72; m.position.set((rnd(i) - .5) * (.25 + r * .8), 2.1 - r * r * 2.3, .42 + r * .1 * rnd(i + .3)); } m.scale.set(.7, 1.3, .45); });
    yd.forEach((m, i) => { const r = ((t * 1.1 + i / 22) % 1); m.visible = t > 50.25 + r * .5; m.position.set((rnd(i + .6) - .5) * .6, 1.95 - r * r * 2, .6); m.scale.set(.75, 1.9, .5); });
    look(cam, [kf(t, [[48.7, -.8], [51, .5]]), 2.55, kf(t, [[48.7, 7], [50, 5.6], [51.1, 5]])], [0, 2.4, 0]);
  };
});
/* ===== 4c : rubbing pushes it in ===== */
shot(51.15, 54.45, (s, cam) => {
  weave(s); const gs = crowd(s); const br = new THREE.Group(); br.add(mesh(new Box(4.4, 1.9, .7, 1, 1, 1), toon('#fff', { map: T.ply, paint: .6 }), [0, 0, 1.15])); const bm = toon('#3f7fd6', { paint: .5 }); for (let i = 0; i < 11; i++) for (let j = 0; j < 4; j++) br.add(mesh(new Cyl(.1, .07, .9, 8), bm, [-2 + i * .4, -.7 + j * .47, .4], [1.571, 0, 0])); s.add(br);
  return (t, ui) => {
    const on = ease(t, 51.2, 51.7), off = ease(t, 53.5, 54.1), r = Math.sin(t * 11); br.position.set(r * .8, lerp(6, 1.1, on) + off * 6, 1.9 + off); br.rotation.set(-.55, 0, r * .05);
    gs.forEach((g, i) => { idle(g, t, i); const d = ease(t, 52 + rnd(i) * .5, 53.6); g.position.z = lerp(1.2, .55, d); g.position.x += r * .07 * (1 - d); const h = g.userData.home, sx = Math.round(h.x / SPC) * SPC + (h.x > 0 ? -.72 : .72), sy = Math.round(h.y / SPC) * SPC - .72; g.position.x = lerp(g.position.x, sx, d); g.position.y = lerp(g.position.y, sy, d); g.scale.setScalar(g.userData.s * lerp(1, .86, d)); g.userData.face.userData.set({ m: d > .6 ? 'grin' : 'o', look: [r * .6, d > .6 ? 0 : 1], brow: d > .6 ? .8 : -.6 }); });
    look(cam, [kf(t, [[51.1, 1.8], [54.4, .5]]), kf(t, [[51.1, -1.6], [54.4, -.6]]), kf(t, [[51.1, 7.6], [54.4, 5.6]])], [0, -.15, .6], [r * .02, 0]);
    if (t > 52.3) ui.cross([540, 1380], outBack(t, 52.4, .25) * (1 - ease(t, 54.2, 54.45)), 200);
  };
});
/* ===== 5a : liquid soap + 15 minutes ===== */
shot(54.45, 58.45, (s, cam) => {
  const [amb, sh] = tableSet(s), st = sh.userData.stain, f = sh.userData.face.userData; st.sGrow.value = .88; st.sAmt.value = .85; st.sWet.value = .8;
  const bt = M.bottle('#35c26b', '#ffffff', [['SABUN', 92, 120], ['LIQUID', 50, 190, '#ffe14d']], '#128a4a'); s.add(bt); const gm = toon('#7df0a8', { paint: .2, emissive: '#3ddc84', glow: .25 }); const sq = drops(s, 44, gm, .075), bl = []; for (let i = 0; i < 20; i++) { const a = rnd(i) * 6.28, r = Math.sqrt(rnd(i + .5)) * .42; const m = mesh(new Sph(.13, 14, 12), gm, [Math.cos(a) * r, 1.93, 2.55 + Math.sin(a) * r]); s.add(m); bl.push(m); }
  const bb = [], bm = M.bubbleMat(); for (let i = 0; i < 16; i++) { const m = mesh(new Sph(.1 + rnd(i) * .09, 14, 12), bm); s.add(m); bb.push(m); }
  const ck = M.clock(); s.add(ck);
  return (t, ui) => {
    amb(t); const q = ease(t, 54.5, 55.2), o = ease(t, 56.55, 57); bt.position.set(lerp(3, .95, q) + o * 3, lerp(4.5, 3.35, q) + o, 2.5); bt.rotation.z = 2.1 * ease(t, 54.8, 55.4); bt.scale.setScalar(.95);
    sq.forEach((m, i) => { const k = (t * 3 + i / 44) % 1; m.visible = t > 55.4 && t < 56.6; m.position.set(lerp(-.22, 0, k), lerp(2.65, 1.9, k), 2.52 + (rnd(i) - .5) * .05); });
    bl.forEach((m, i) => { const g = outBack(t, 55.6 + rnd(i) * .9, .3) * (1 - .25 * ease(t, 57, 58)); m.visible = g > .01; m.scale.set(g, g * .45, g); });
    st.sWave.value = ease(t, 56.1, 57.5); bb.forEach((m, i) => { const k = (t * .55 + rnd(i)) % 1; m.visible = t > 56 && t < 57.1; m.position.set((rnd(i + .2) - .5) * 1.2 + Math.sin(t * 3 + i) * .05, 1.95 + k * 1.9, 2.5 + (rnd(i + .7) - .5) * .8); m.scale.setScalar(Math.min(1, k * 5) * (k > .95 ? 0.01 : 1)); });
    f.set({ m: t > 56.9 ? 'smile' : 'flat', look: [0, -1], brow: -.3, blink: t > 57.2 ? 1 : blink(t) });
    const c = outBack(t, 56.9, .4); ck.visible = c > .01; ck.scale.setScalar(.5 * c); ck.position.set(-.05, 2.9, 1.75); ck.lookAt(cam.position); const a = ease(t, 57, 58.3); ck.userData.m.rotation.z = -a * Math.PI / 2; ck.userData.h.rotation.z = -a * .13 - 1.2;
    look(cam, [kf(t, [[54.4, .9], [58.4, -.6]]), kf(t, [[54.4, 5.3], [56.6, 4.7], [57.4, 5.1]]), kf(t, [[54.4, 6.6], [56.6, 5.5], [57.4, 6.9]])], [0, kf(t, [[56.6, 1.9], [57.4, 2.2]]), 2.1]);
    if (t > 57) ui.tag('15 MINUTE', [540, 1480], outBack(t, 57.1, .3), '#d8392b', '#fff');
  };
});
/* ===== 5b : what a soap molecule is ===== */
shot(58.45, 62.3, (s, cam) => {
  s.userData.bg = '#16466e'; lights(s, { pos: [-3, 5, 7], amb: 1.6 }); s.add(mesh(new Plane(30, 30), toon('#2b78b0', { paint: .9, scale: .25 }), [0, 0, -4]));
  const m = M.soapMol(); m.scale.setScalar(2.1); s.add(m); const oil = grp(); const om = toon('#f0a81c', { paint: .35, emissive: '#e08a00', glow: .2 }); const ob = mesh(new Sph(.75, 36, 28), om); const of = M.makeFace(1.1, '#c98a10'); of.position.set(0, .05, .66); oil.add(ob, of); s.add(oil);
  const wat = grp(), wm = toon('#58c6ff', { paint: .3, emissive: '#2aa8f0', glow: .25 }); const ws = []; for (let i = 0; i < 7; i++) { const d = mesh(M.slathe([[0, -.3], [.2, -.24], [.28, -.05], [.2, .18], [.05, .42], [0, .46]], wm).geometry, wm); wat.add(d); ws.push(d); const fc = M.makeFace(.5); fc.position.set(0, .0, .25); fc.userData.set({ m: 'grin' }); d.add(fc); } s.add(wat);
  const bm = M.bubbleMat(), bb = drops(s, 20, bm, .25);
  return (t, ui) => {
    m.position.set(0, 1.05 + .05 * Math.sin(t * 3), 0); m.rotation.z = .07 * Math.sin(t * 2.4); m.scale.setScalar(2.1 * outBack(t, 58.45, .4)); m.userData.face.userData.set({ m: 'grin', look: [0, t < 61 ? -1 : 1], blink: blink(t) });
    const q = ease(t, 59.3, 60.1); oil.position.set(lerp(-3.4, 0, q), -1.75 + .05 * Math.sin(t * 4), .0); oil.rotation.z = (1 - q) * 2; of.userData.set({ m: t > 60.1 ? 'o' : 'smile', look: [0, 1], open: 1.1, brow: t > 60.1 ? -.8 : 0 });
    ws.forEach((d, i) => { const a = i / 7 * 6.283 + t * .5, k = outBack(t, 61 + i * .05, .35); d.visible = k > .01; d.scale.setScalar(k * .95); d.position.set(Math.cos(a) * 1.08, 1.2 + Math.sin(a) * 1.05, .15 + .2 * Math.sin(a * 2)); });
    bb.forEach((b, i) => { b.position.set((rnd(i) - .5) * 6, ((t * .6 + rnd(i + .4) * 9) % 9) - 4.5, -2 + rnd(i + .8)); });
    look(cam, [kf(t, [[58.4, -.6], [62.3, .5]]), 0, kf(t, [[58.4, 7.3], [60.3, 7.9], [62.3, 7.6]])], [0, -.05, 0]);
    if (t > 59.75) ui.tag('TEL', [860, 1230], outBack(t, 59.8, .3), '#f0a81c', '#2a1710'); if (t > 61.4) ui.tag('PAANI', [850, 930], outBack(t, 61.5, .3), '#58c6ff', '#12304a');
  };
});
/* ===== 5c : soap lifts the stain off ===== */
shot(62.3, 65.38, (s, cam) => {
  weave(s, '#eaf6ff'); const gs = crowd(s, 7), sets = gs.map((g, i) => Array.from({ length: i ? 5 : 8 }, () => { const m = M.soapMol(false); m.scale.setScalar(i ? .62 : .8); s.add(m); return m; })), bb = drops(s, 24, M.bubbleMat(), .26);
  return (t) => {
    gs.forEach((g, i) => { idle(g, t, i); paintGuy(g, 1); const a0 = 62.3 + i * .08, near = ease(t, a0, a0 + .9), lift = ease(t, 63.5 + i * .13, 65.3 + i * .13), pull = t > 63 && lift < .1 ? Math.sin(t * 40) * .025 : 0; g.position.x += pull + lift * (g.userData.home.x * .5 + Math.sin(i) * .6); g.position.y += lift * 2.3; g.position.z += lift * 1.6; g.scale.setScalar(g.userData.s * (1 + .12 * Math.sin(lift * 3.14)));
      g.userData.face.userData.set({ m: lift > .05 ? 'o' : 'sad', open: 1.15, look: [Math.sin(t * 7), .4], brow: -1 });
      sets[i].forEach((m, j) => { const n = sets[i].length, a = j / n * 6.283 + i + lift * 1.5, r = lerp(4.5, i ? 1.02 : 1.35, near); m.position.set(g.position.x + Math.cos(a) * r, g.position.y + Math.sin(a) * r, g.position.z + .1); m.rotation.z = a - Math.PI / 2; }); });
    bb.forEach((b, i) => b.position.set((rnd(i) - .5) * 5, ((t * 1.3 + rnd(i + .4) * 9) % 9) - 4.5, 2 + rnd(i + .8)));
    look(cam, [kf(t, [[62.3, -.8], [65.4, .6]]), kf(t, [[62.3, 0], [63.6, 0], [65.4, 1.5]]), kf(t, [[62.3, 6.4], [65.4, 8.6]])], [0, kf(t, [[63.6, 0], [65.4, 1.6]]), .8]);
  };
});
/* ===== 6 : rinse in the balti ===== */
shot(65.38, 70.95, (s, cam) => {
  const amb = courtyard(s), sh = hang(s), st = sh.userData.stain, f = sh.userData.face.userData; st.sGrow.value = .84; st.sAmt.value = .9; st.sWave.value = 1; st.sWet.value = .6;
  const bk = M.bucket(); bk.position.set(0, 0, .2); bk.scale.set(1.08, 1, 1.0); s.add(bk); const wm = toon('#8fd8ff', { paint: .4, emissive: '#5cc4ff', glow: .2 }), wt = mesh(new Cyl(1.17, 1.1, .05, 48), wm, [0, 1.35, 0]); bk.add(wt); const fm = M.foamMat(), fo = []; for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283, m = mesh(new Sph(.13 + rnd(i) * .1, 14, 12), fm, [Math.cos(a) * 1.0, 1.42, Math.sin(a) * 1.0]); bk.add(m); fo.push(m); }
  const sp = drops(s, 60, toon('#a9e2ff', { paint: .2, emissive: '#6fcfff', glow: .3 }), .075), dr = drops(s, 24, toon('#a9e2ff', { paint: .2, emissive: '#6fcfff', glow: .3 }), .055);
  return (t, ui) => {
    amb(t); const dip = kf(t, [[65.4, 1.3], [66.2, 1.2], [66.55, -.95], [66.95, -.35], [67.25, -.95], [67.55, -.35], [67.8, -.9], [68.35, 1.05], [71, 1.1]]), inn = clamp((.9 - dip) / 1.4);
    sh.position.set(Math.sin(t * 12) * .05 * inn, 3.55 + dip - .1, .2 * inn + .1); sh.scale.set(lerp(1, .78, inn), 1, lerp(1, .9, inn)); sh.rotation.z = .05 * Math.sin(t * 2.3);
    if (t > 67.2) { st.sWave.value = 1; st.sC2.value.set(COL.red).lerp(new THREE.Color(COL.pale), ease(t, 67.2, 68.0)); st.sC1.value.copy(st.sC2.value); st.sAmt.value = lerp(.9, .8, ease(t, 67, 68)); }
    wm.color.copy(mixc('#8fd8ff', '#f3b48a', ease(t, 66.5, 68))); wm.emissive.copy(wm.color); wt.rotation.y = t * 3; fo.forEach((m, i) => { m.position.y = 1.42 + .05 * Math.sin(t * 7 + i); });
    const b = [66.5, 67.2, 67.78].filter(a => t > a).pop() ?? 99; burst(sp, t, b, [0, 1.7, .9], 3.2, .8, 8);
    dr.forEach((m, i) => { const r = (t * 1.3 + i / 24) % 1; m.visible = t > 68.3 && dip > .8; m.position.set((rnd(i) - .5) * 1.7, 2.2 - r * r * .9, .35); });
    f.set({ m: inn > .3 ? 'o' : t > 68.2 ? 'grin' : 'flat', look: [0, t > 68.2 ? -.8 : -1], brow: t > 68.2 ? 0 : -.5, blink: inn > .5 ? 1 : blink(t) });
    look(cam, [kf(t, [[65.4, .9], [71, -.5]]), kf(t, [[65.4, 3.2], [67.8, 2.9], [69, 3.35]]), kf(t, [[65.4, 7.9], [67.8, 7.1], [69.2, 5.4], [71, 4.7]])], [0, kf(t, [[65.4, 2.3], [67.8, 2.2], [69, 3.0]]), 0], shake(t, b, .3, .05));
  };
});
/* ---------- terrace ---------- */
function terrace(s) {
  s.userData.bg = '#6cc3ee'; lights(s, { pos: [3.2, 8, 6], int: 2.7, amb: 1.6, sun: '#ffeec2' });
  s.add(mesh(new Plane(60, 40), toon('#6cc3ee', { paint: .35, scale: .12, emissive: '#6cc3ee', glow: .35, line: false }), [0, 8, -18]));
  s.add(mesh(new Plane(18, 14), toon('#fff', { map: tiles('#efd9ae', '#e2c48e', '#b98f5f'), paint: .5 }), [0, 0, 2], [-Math.PI / 2, 0, 0]));
  s.add(mesh(new Box(14, .95, .3), toon('#e8785a', { paint: .6 }), [0, .48, -2.4]), mesh(new Box(14.2, .16, .5), toon('#fbe3bd', { paint: .5 }), [0, 1.0, -2.4]));
  const cols = ['#f3a25d', '#e86f7c', '#8f7fd0', '#f4cf63', '#5fb7a8', '#ef8f4e', '#d86aa0']; for (let i = 0; i < 11; i++) { const h = 2 + rnd(i) * 2.6, w = 1.5 + rnd(i + .3), x = -8 + i * 1.6, z = -8 - rnd(i + .6) * 3; s.add(mesh(new Box(w, h, 1.5), toon(cols[i % 7], { paint: .6 }), [x, h / 2 - .6, z])); for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) s.add(mesh(new Box(.3, .42, .1), '#4b3550', [x - .33 + a * .66, h - 1.2 - b * .8, z + .78])); if (i % 3 === 0) s.add(mesh(new Cyl(.42, .42, .75, 20), toon('#2b2b33'), [x + .2, h - .2, z]), mesh(new Cyl(.2, .2, .15, 16), toon('#2b2b33'), [x + .2, h + .22, z])); }
  const cl = [], cm = toon('#ffffff', { paint: .2, emissive: '#ffffff', glow: .35 }); for (let i = 0; i < 4; i++) { const c = grp(...[0, 1, 2, 3].map(k => mesh(new Sph(.6 + rnd(i * 4 + k) * .5, 20, 14), cm, [k * .85 - 1.3, rnd(k + i) * .3, 0], null, [1, .7, .5]))); s.add(c); cl.push(c); }
  const ks = [['#e8334a', '#ffd23a'], ['#3b6fe0', '#ff8a3a'], ['#8b3fd0', '#8df06a']].map(([a, b], i) => { const k = grp(mesh(new Box(.8, .8, .04), a, null, [0, 0, .785]), mesh(new Box(.42, .42, .06), b, null, [0, 0, .785]), tube([[0, -.55, 0], [.1, -.8, 0], [-.08, -1.05, 0], [.06, -1.3, 0]], .03, toon(b))); s.add(k); return k; });
  for (const x of [-2.6, 2.6]) s.add(mesh(new Cyl(.07, .09, 4.6, 12), toon('#9a6332', { paint: .9 }), [x, 2.3, -.1])); s.add(tube([[-2.6, 4.4, -.1], [0, 4.12, 0], [2.6, 4.4, -.1]], .025, toon('#f5e7c2')));
  s.add(M.place(M.pot(4, '#ff5d8f'), [-1.9, 0, -1.6], 1), M.place(M.pot(12, '#ffb52e'), [2.0, 0, -1.5], 1.1));
  return t => { cl.forEach((c, i) => c.position.set(-7 + i * 4.3 + t * .09 % 3, 7 + (i % 2) * 1.5, -12)); ks.forEach((k, i) => { k.position.set([-2.9, 2.6, -1.2][i] + Math.sin(t * .9 + i) * .4, [6.2, 5.2, 7.6][i] + Math.cos(t * 1.1 + i) * .3, -7); k.rotation.z = .25 * Math.sin(t * 1.4 + i); }); };
}
const clip = () => grp(mesh(new Box(.07, .3, .1), '#f0503c'), mesh(new Box(.075, .07, .12), '#d2d7dd', [0, .02, 0]));
function terraceShot(a, b, mode) {
  shot(a, b, (s, cam) => {
    const amb = terrace(s), sh = hang(s), st = sh.userData.stain, f = sh.userData.face.userData, sun = M.sunGuy(); s.add(sun); sh.userData.hanger.visible = true; st.sC1.value.set(COL.pale); st.sGrow.value = .84;
    const rays = []; for (let i = 0; i < 5; i++) { const r = mesh(new Cyl(.1, .42, 7, 16, 1, true), toon('#fff3a8', { opacity: .2, emissive: '#ffe36b', glow: .8, line: false, side: THREE.DoubleSide, paint: .05 })); s.add(r); rays.push(r); r.castShadow = r.receiveShadow = false; }
    const dr = drops(s, 14, toon('#a9e2ff', { paint: .2, emissive: '#6fcfff', glow: .3 }), .07), stars = Array.from({ length: 7 }, () => { const q = M.star(); s.add(q); return q; });
    return (t, ui) => {
      amb(t); const late = mode === 1; sh.rotation.z = .05 * Math.sin(t * 2); sh.rotation.y = .12 * Math.sin(t * 1.3); st.sWet.value = late ? 0 : .7;
      st.sAmt.value = late ? .55 * (1 - ease(t, 77.9, 78.95)) : lerp(.8, .62, ease(t, 74, 75.7));
      const q = late ? 1 : outBack(t, 71.7, .6); sun.position.set(1.2, lerp(9, 5.0, q), -1.2); sun.rotation.y = -.25; sun.userData.ray.rotation.z = t * .6; sun.scale.setScalar(.66); sun.userData.gl.position.y = late ? 0 : lerp(.55, 0, outBack(t, 72.4, .35));
      rays.forEach((r, i) => { const on = late ? 1 - ease(t, 79, 79.5) : ease(t, 73.6, 74.4); r.visible = on > .01; r.material.opacity = on * (.16 + .06 * Math.sin(t * 5 + i)); const A = new V3(1.1, 4.9, -1.5), B = new V3(-1.7 + i * .75, .6, -.8); r.position.copy(A).lerp(B, .5); r.scale.y = A.distanceTo(B) / 7; r.quaternion.setFromUnitVectors(new V3(0, -1, 0), B.clone().sub(A).normalize()); });
      dr.forEach((m, i) => { const r = (t * 1.1 + i / 14) % 1; m.visible = !late; m.position.set((rnd(i) - .5) * 1.5, 1.05 - r * r, .2); });
      stars.forEach((m, i) => { const k = late ? outBack(t, 78.85 + i * .05, .3) * (1 - ease(t, 79.45, 79.6)) : 0; m.visible = k > .01; const a = i / 7 * 6.28; m.position.set(Math.cos(a) * .85, 2.1 + Math.sin(a) * .8, .8); m.scale.setScalar(.17 * k); m.rotation.z = t * 2; });
      f.set({ m: late ? (t > 78.8 ? 'grin' : 'smile') : 'smile', look: late ? [0, -1] : [.9, 1], blink: blink(t) });
      late ? look(cam, [kf(t, [[77.8, .7], [79.6, -.2]]), 2.4, kf(t, [[77.8, 4.9], [79.6, 5.4]])], [0, 2.35, 0]) : look(cam, [kf(t, [[70.9, -.9], [75.7, .5]]), kf(t, [[70.9, 2.3], [72.3, 3.0], [75.7, 2.7]]), kf(t, [[70.9, 6.6], [72.3, 8.6], [75.7, 7.4]])], [.1, kf(t, [[70.9, 2.6], [72.3, 3.7], [74, 3.5], [75.7, 2.7]]), 0]);
    };
  });
}
terraceShot(70.95, 75.7, 0);
/* ===== 7b : light breaks curcumin ===== */
shot(75.7, 77.88, (s, cam) => {
  weave(s, '#fff8e0'); const gs = crowd(s, 7), rs = gs.map(() => { const r = mesh(new Cyl(.24, .3, 9, 16, 1, true), toon('#fff3a8', { opacity: .5, emissive: '#ffe36b', glow: .9, line: false, paint: .05 })); r.castShadow = r.receiveShadow = false; s.add(r); return r; }), sh = gs.map(() => drops(s, 12, toon('#fff0b8', { paint: .2, emissive: '#ffeeb0', glow: .3 }), .15));
  return (t) => {
    gs.forEach((g, i) => { idle(g, t, i); const hit = 75.95 + i * .1, br = 76.75 + i * .1, p = g.position, k = ease(t, hit, hit + .18), fade = ease(t, hit, br); rs[i].visible = t > hit && t < br + .25; rs[i].material.opacity = .5 * k * (1 - ease(t, br, br + .25)); const d = new V3(.5, 1, .55).normalize(); rs[i].position.set(p.x, p.y, p.z).addScaledVector(d, lerp(10, 4.6, k)); rs[i].quaternion.setFromUnitVectors(new V3(0, 1, 0), d);
      g.position.x += Math.sin(t * 60) * .04 * fade; const c = mixc(COL.dal, '#fff6d8', fade); g.userData.mat.color.copy(c); g.userData.mat.emissive.copy(c); g.userData.mat.emissiveIntensity = .12 + .5 * fade; g.visible = t < br; g.scale.setScalar(g.userData.s * (1 + .22 * fade)); g.userData.face.userData.set({ m: 'o', open: 1 + .35 * k, look: [.5, 1], brow: -1, mouthS: 1.2 }); burst(sh[i], t, br, [p.x, p.y, p.z + .2], 2.6, .8, 2); });
    look(cam, [kf(t, [[75.7, -.9], [77.9, .5]]), .2, kf(t, [[75.7, 6.3], [77.9, 7.9]])], [0, .15, .8], shake(t, 76.75, .9, .035));
  };
});
terraceShot(77.88, 79.62, 1);

/* ===== 8a : repeat, never press ===== */
shot(79.62, 86.6, (s, cam) => {
  const [amb, sh] = tableSet(s), st = sh.userData.stain, f = sh.userData.face.userData; st.sGrow.value = .8; st.sC1.value.set(COL.pale); st.sAmt.value = .75;
  const ir = M.iron(); s.add(ir); const sm = M.puff('#f4f6fa', 16); s.add(sm);
  return (t, ui) => {
    amb(t); const q = ease(t, 82.5, 83.5), ban = ease(t, 83.95, 84.3); ir.position.set(lerp(-3.5, .1, q) - ban * .25 + Math.sin(t * 30) * .01 * q, lerp(3.2, 2.1, q) + ban * .12, 2.75); ir.rotation.set(0, .25, -.06 + ban * .25); ir.scale.setScalar(.72); ir.position.x -= ease(t, 84.95, 85.4) * 4; ir.visible = t > 82.4 && t < 85.4;
    sm.children.forEach((m, i) => { const k = (t * .9 + i / 16) % 1; m.visible = t > 83.1 && t < 85; m.position.set(ir.position.x + .1 + (rnd(i) - .5) * 1.1, ir.position.y + k * 1.4, 2.5 + rnd(i + .4) * .5); m.scale.setScalar(.14 * Math.sin(k * 3.14) + .001); });
    const hard = ease(t, 85.2, 85.8); st.sC1.value.copy(mixc(COL.pale, '#a8660f', hard)); st.sAmt.value = lerp(.75, 1, hard);
    f.set(t < 82.5 ? { m: 'flat', look: [0, -1], blink: blink(t) } : { m: 'o', look: [-.8, -1], open: 1.3, brow: -1 });
    look(cam, [kf(t, [[79.6, .8], [82.4, -.1], [86.6, .6]]), kf(t, [[79.6, 4.9], [82.4, 4.7], [84, 4.8], [85.4, 4.3]]), kf(t, [[79.6, 5.4], [82.4, 5.9], [84, 6.4], [85.4, 5.2]])], [0, 1.85, 2.15]);
    if (t > 80.5 && t < 82.4) ui.loop(t - 80.6, 1 - ease(t, 82.2, 82.4));
    if (t > 83.85 && t < 85) ui.cross(at(cam, [ir.position.x + .1, ir.position.y + .3, 2.6]), outBack(t, 83.9, .25) * (1 - ease(t, 84.8, 85)), 250);
  };
});
/* ===== 8b : bleach + acid warning ===== */
shot(86.6, 91.95, (s, cam) => {
  s.userData.bg = '#3a1020'; lights(s, { pos: [-3, 6, 6], amb: 1.25, sky: '#ffd9d0', ground: '#7a3040' });
  s.add(mesh(new Plane(20, 14), toon('#a82a35', { paint: .9, scale: .2 }), [0, 4, -3.5]), mesh(new Box(9, .3, 5), toon('#fff', { map: T.table, paint: .5 }), [0, -.15, 0]));
  const b = M.bottle('#f4f7fb', '#2b62d8', [['BLEACH', 96, 125], ['!  DANGER  !', 44, 195, '#ffe14d']], '#2b62d8'); b.scale.setScalar(1.35); b.position.set(-1.0, 0, -.4); const v = M.bottle('#d8b27a', '#7a3b1c', [['SIRKA', 110, 155]], '#7a3b1c'); v.position.set(1.15, 0, -.6); v.scale.setScalar(1.2); const l = M.lemonHalf(); s.add(b, v, l);
  const bowl = M.katori(toon('#cfe8ff')); bowl.scale.setScalar(1.55); bowl.position.set(.1, 0, .9); s.add(bowl); const ld = drops(s, 10, toon('#ffe234', { emissive: '#ffd800', glow: .3 }), .08);
  const gas = M.puff('#b7d63a', 30); s.add(gas); const sk = grp(M.makeFace(1.5, '#8fb020')); s.add(sk); sk.children[0].userData.set({ m: 'grin', brow: 1, open: 1.15 });
  return (t, ui) => {
    b.visible = true; b.scale.setScalar(1.35 * outBack(t, 86.95, .4) + .001); l.scale.setScalar(1.15 * outBack(t, 87.85, .35) + .001); v.scale.setScalar(1.2 * outBack(t, 88.45, .35) + .001); l.position.set(.35, 2.05 + .04 * Math.sin(t * 6), 1.0); l.rotation.set(-.35, 0, .35);
    ld.forEach((m, i) => { const k = (t * 1.5 + i / 10) % 1; m.visible = t > 88.7 && t < 90.6; m.position.set(.2, lerp(1.85, .55, k * k), 1.0); });
    const g = ease(t, 89.4, 91); gas.children.forEach((m, i) => { const a = rnd(i) * 6.28 + t * .6, r = Math.sqrt(rnd(i + .4)) * 1.25 * g; m.visible = g > .01; m.position.set(.05 + Math.cos(a) * r, .7 + g * 1.5 + Math.sin(a) * r * .9, .9 + .5 * Math.sin(a * 2) * g); m.scale.setScalar(g * (.32 + rnd(i + .8) * .34)); }); bowl.userData.fill.material.color.copy(mixc('#cfe8ff', '#b7d63a', g));
    const e = outBack(t, 90.5, .35); sk.visible = e > .01; sk.scale.setScalar(e); sk.position.set(.05, 2.35 + .05 * Math.sin(t * 5), 2.2);
    look(cam, [kf(t, [[86.6, -.7], [91.9, .5]]), kf(t, [[86.6, 2.1], [91.9, 2.5]]), kf(t, [[86.6, 6.3], [89.4, 6.6], [91.9, 7.2]])], [0, kf(t, [[86.6, 1.35], [91.9, 1.75]]), 0], shake(t, 90.35, 1, .03));
    if (t > 89.1) ui.cross(at(cam, [.05, 1.2, 1.2]).map((a, i) => i ? a + (t > 90.3 ? 170 : 0) : a), outBack(t, 89.15, .25) * (1 - ease(t, 90.2, 90.4)), 290);
    if (t > 90.3) ui.tag('ZEHREELI CHLORINE GAS', [540, 1500], outBack(t, 90.35, .3), '#b7d63a', '#26330a');
  };
});
/* ===== 9 : clean ... and chutney ===== */
shot(91.95, 97.95, (s, cam) => {
  const amb = courtyard(s), sh = hang(s), f = sh.userData.face.userData, st = sh.userData.stain; st.sSize.value = .85; st.sPos.value.set(.03, -1.42); st.sC1.value.set(COL.chutney); const cm = M.splashMat(COL.chutney), bowl = M.katori(toon(COL.chutney)); s.add(bowl);
  const sp = drops(s, 40, cm, .08), str = []; for (let i = 0; i < 14; i++) { const m = mesh(new Sph(.07 + rnd(i) * .07, 14, 12), cm); s.add(m); str.push(m); } const stars = Array.from({ length: 9 }, () => { const q = M.star(); s.add(q); return q; }); const tie = grp(mesh(new THREE.ConeGeometry(.15, .26, 4), '#d8234a', [-.14, 0, 0], [0, 0, -1.571]), mesh(new THREE.ConeGeometry(.15, .26, 4), '#d8234a', [.14, 0, 0], [0, 0, 1.571]), mesh(new Sph(.07, 12, 10), '#a81638')); s.add(tie); const H = [.03, 2.16, .36];
  return (t) => {
    amb(t); const danc = t < 95.4 ? 1 : 0; sh.position.y = 3.58 + Math.abs(Math.sin(t * 6)) * .09 * danc; sh.rotation.z = .1 * Math.sin(t * 6) * danc + (t > 96 ? .1 * Math.sin((t - 96) * 9) * Math.exp(-(t - 96) * 2.2) : 0); sh.rotation.y = .15 * Math.sin(t * 3) * danc;
    tie.visible = t > 94.2; tie.scale.setScalar(outBack(t, 94.25, .3) * 1.15 + .001); const o = new V3(0, -.2, .42).applyEuler(sh.rotation).add(sh.position); tie.position.copy(o); tie.rotation.z = sh.rotation.z;
    stars.forEach((q, i) => { const k = outBack(t, 92.1 + i * .12, .3) * (1 - ease(t, 94.6, 95)); q.visible = k > .01; const a = i / 9 * 6.28; q.position.set(Math.cos(a) * 1.15, 2.4 + Math.sin(a) * 1.35, .8); q.scale.setScalar(.17 * k); q.rotation.z = t * 2; });
    const k = ease(t, 95.2, 95.65); bowl.visible = t > 95.15; bowl.position.set(lerp(-2.6, -1.0, k), lerp(4.6, 3.3, k) - Math.max(0, t - 96.2) ** 2 * 5, 1.2); bowl.rotation.z = -kf(t, [[95.45, 0], [95.85, 1.9], [96.2, 2.1], [97.2, 7]]); bowl.userData.fill.visible = t < 95.8;
    str.forEach((m, i) => { const q = (t - 95.72 - i * .02) / .28; m.visible = q > 0 && q < 1; m.position.set(lerp(-.9, H[0], q) + (rnd(i) - .5) * .2, lerp(3.3, H[1], q) + Math.sin(q * 3.14) * .2, lerp(1.2, H[2], q)); });
    burst(sp, t, 96.0, H, 2.8, .95); st.sGrow.value = kf(t, [[95.97, 0], [96.25, .88], [98, .95]]);
    f.set(t < 95.2 ? { m: 'grin', look: [0, .1], blink: Math.sin(t * 2) > .9 ? 1 : 0 } : t < 96 ? { m: 'o', look: [-1, .7], open: 1.3, brow: -1 } : t < 96.9 ? { m: 'o', look: [0, -1], open: 1.42, brow: -1, mouthS: 1.4 } : { m: 'flat', look: [0, 0], brow: .1, blink: .45 });
    look(cam, [kf(t, [[91.9, .9], [95, -.3], [96.2, 0]]), 2.7, kf(t, [[91.9, 5.6], [93.5, 7], [95.2, 6.9], [96, 5.4], [96.9, 5.2], [97.9, 3.6]])], [0, kf(t, [[91.9, 2.5], [96, 2.55], [96.9, 2.55], [97.9, 2.85]]), 0], shake(t, 96, .45, .08));
  };
});
/* ===== 10 : Lab Craft card ===== */
const ec = document.createElement('canvas'); ec.width = 580; ec.height = 1100; const ecTex = new THREE.CanvasTexture(ec); ecTex.colorSpace = THREE.SRGBColorSpace; ecTex.anisotropy = 8;
export function paintEnd(img) {
  const g = ec.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 1100); gr.addColorStop(0, '#04101f'); gr.addColorStop(1, '#072a2a'); g.fillStyle = gr; g.fillRect(0, 0, 580, 1100);
  g.drawImage(img, 30, 150, 520, 520); g.textAlign = 'center'; g.fillStyle = '#b6f23c'; g.font = '900 84px Poppins'; g.fillText('Lab Craft', 290, 790); g.fillStyle = '#d8f4ff'; g.font = '800 38px Poppins'; g.fillText('3D Real Lab', 290, 860);
  ecTex.needsUpdate = true;
}
shot(97.95, 999, (s, cam) => {
  s.userData.bg = '#0d3b4a'; lights(s, { pos: [-3, 6, 7], amb: 1.6 }); s.add(mesh(new Plane(30, 30), toon('#128f86', { paint: 1, scale: .22 }), [0, 0, -4]), mesh(new Box(12, .3, 5), toon('#fff', { map: T.table, paint: .5 }), [0, -2.75, 0]));
  const ph = new THREE.Group(), bs = new THREE.Shape(); const rr = (w, h, r) => { bs.moveTo(-w + r, -h); bs.lineTo(w - r, -h); bs.quadraticCurveTo(w, -h, w, -h + r); bs.lineTo(w, h - r); bs.quadraticCurveTo(w, h, w - r, h); bs.lineTo(-w + r, h); bs.quadraticCurveTo(-w, h, -w, h - r); bs.lineTo(-w, -h + r); bs.quadraticCurveTo(-w, -h, -w + r, -h); }; rr(.95, 1.75, .2);
  ph.add(mesh(new THREE.ExtrudeGeometry(bs, { depth: .16, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }), toon('#23242e', { paint: .3 }))); const scr = mesh(new Plane(1.74, 3.3), toon('#ffffff', { map: ecTex, paint: .02, emissive: '#ffffff', glow: 0 }), [0, 0, .2]); scr.material.emissiveMap = ecTex; scr.material.emissiveIntensity = .5; ph.add(scr); s.add(ph);
  const sh = M.makeShirt({ hanger: false }); sh.scale.setScalar(.72); s.add(sh); const st = sh.userData.stain; st.sC1.value.set(COL.chutney); st.sGrow.value = .9; st.sSize.value = .85; const gu = M.curcu(); s.add(gu); const so = M.soapMol(); s.add(so); const le = M.lemonHalf(); s.add(le); const bb = drops(s, 18, M.bubbleMat(), .2); const stars = Array.from({ length: 6 }, () => { const q = M.star(); s.add(q); return q; });
  return (t, ui) => {
    const p = outBack(t, 98.0, .5); ph.scale.setScalar(.92 * p + .001); ph.position.set(0, .15 + .05 * Math.sin(t * 2), .2); ph.rotation.set(0, -.28 + .1 * Math.sin(t * 1.4) + (1 - p) * 2, .03);
    const a = outBack(t, 98.5, .4), hop = Math.abs(Math.sin(t * 5)) * .08; sh.position.set(-1.0, lerp(-5, -.95, a) + hop, 1.1); sh.scale.setScalar(.6); sh.rotation.set(0, .25, .06 * Math.sin(t * 5)); sh.userData.face.userData.set({ m: 'grin', look: [.8, .5], blink: blink(t) });
    gu.position.set(1.12, lerp(-5, -1.95, outBack(t, 98.8, .4)) + hop, 1.3); gu.userData.face.userData.set({ m: 'grin', look: [-.8, .7], blink: blink(t + .6) }); so.position.set(1.2, lerp(6, 1.35, outBack(t, 99.1, .4)) - hop, .9); so.rotation.z = .25 * Math.sin(t * 2); so.userData.face.userData.set({ m: 'smile', look: [-.7, -.3] }); le.position.set(-1.2, lerp(6, 1.5, outBack(t, 99.3, .4)) + hop, .6); le.rotation.set(-1.2, 0, .3 * Math.sin(t * 2));
    bb.forEach((b, i) => b.position.set((rnd(i) - .5) * 4.5, ((t * .5 + rnd(i + .4) * 7) % 7) - 3.5, -1.6 + rnd(i) * .6)); stars.forEach((q, i) => { const k = outBack(t, 100.4 + i * .08, .3); q.visible = k > .01; const g = i / 6 * 6.28 + .4; q.position.set(Math.cos(g) * 1.25, .2 + Math.sin(g) * 2.15, .9); q.scale.setScalar(.13 * k); q.rotation.z = t * 2; });
    look(cam, [.5 * Math.sin(t * .6), .2, kf(t, [[97.9, 8.6], [99.5, 8], [104.5, 7.6]])], [0, .05, 0]);
    if (t > 100.3) ui.cta(outBack(t, 100.45, .35), t);
  };
});
export const shots = S;
