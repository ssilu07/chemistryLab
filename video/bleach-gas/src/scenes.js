// Toilet cleaner + bleach = chlorine gas. All times are on the raw voice clock.
import { THREE, toon, mesh, rnd, lerp, clamp, ease, kf, outBack, lights } from '../../haldi-stain/src/engine.js';
import * as M from '../../haldi-stain/src/models.js';
import * as P from './props.js';
const { grp, tube } = M;
const { Vector3: V3, SphereGeometry: Sph, CylinderGeometry: Cyl, BoxGeometry: Box, PlaneGeometry: Plane, TorusGeometry: Tor } = THREE;
const S = []; export const shots = S;
const mixc = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(k));
const shake = (t, a, d, amp) => { const k = t > a ? clamp(1 - (t - a) / d) : 0; return [Math.sin(t * 71) * amp * k, Math.cos(t * 83) * amp * k]; };
const blink = t => (t * .37) % 1 > .955 ? 1 : 0;
function shot(t0, t1, make) { const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 9 / 16, .1, 60); S.push({ t0, t1, scene, cam, update: make(scene, cam) }); }
const look = (cam, p, q, sh = [0, 0], roll = 0) => { cam.position.set(p[0] + sh[0], p[1] + sh[1], p[2]); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(q[0] + sh[0], q[1] + sh[1], q[2]); cam.updateMatrixWorld(); };
const drops = (s, n, mat, r = .07) => Array.from({ length: n }, (_, i) => { const m = mesh(new Sph(r * (.5 + rnd(i)), 12, 10), mat); s.add(m); return m; });
const stars = (s, n) => Array.from({ length: n }, () => { const q = M.star(); s.add(q); return q; });
const ring = (ss, t, a, [x, y, z], rx, ry, size, off = 1e9) => ss.forEach((m, i) => { const k = outBack(t, a + i * .05, .25) * (1 - ease(t, off, off + .2)), g = i / ss.length * 6.28 + .3; m.visible = k > .01; m.position.set(x + Math.cos(g) * rx, y + Math.sin(g) * ry, z); m.scale.setScalar(size * Math.max(.01, k)); m.rotation.z = t * 2; });
// rising, spreading gas: born at c from time a
const gas = (g, t, a, c, { w = 1.6, h = 2.6, r = .5, sp = .45, amt = 1 } = {}) => g.children.forEach((m, i) => { const age = (t - a) * sp - rnd(i + .7) * .9, k = age % 1; m.visible = age > 0 && amt > .02; const an = rnd(i) * 6.283, q = Math.sqrt(k); m.position.set(c[0] + Math.cos(an) * w * q * rnd(i + .3) + .08 * Math.sin(t * 2 + i), c[1] + h * k * (.35 + .65 * rnd(i + .5)), c[2] + Math.sin(an) * .55 * q + .25); m.scale.setScalar(Math.max(.001, amt * r * (.5 + .7 * rnd(i + .9)) * Math.sin(Math.PI * Math.min(1, k * .92 + .08)))); });
const pour = (ms, t, from, to, on) => ms.forEach((m, i) => { const k = (t * 2.4 + i / ms.length) % 1; m.visible = on; m.position.set(lerp(from[0], to[0], Math.sqrt(k)) + (rnd(i) - .5) * .05, lerp(from[1], to[1], k * k), from[2]); m.scale.set(.85, 1.5, .85); });
const swing = (b, t, k = 1, up = 0) => { b.userData.l.rotation.z = -.35 - .25 * k * Math.sin(t * 6) - up; b.userData.r.rotation.z = .35 + .25 * k * Math.sin(t * 6 + 1) + up; };

/* ===== A : STOP ===== */
shot(0, 6.1, (s, cam) => {
  const set = P.bathroom(s), tl = P.toilet(); s.add(tl); const ac = P.jug('acid'), bl = P.jug('bleach'); ac.scale.setScalar(.72); bl.scale.setScalar(.7); s.add(ac, bl); const g = P.gasCloud(46, .55); s.add(g);
  const pa = drops(s, 26, toon('#3f7ff0', { paint: .2, emissive: '#3f7ff0', glow: .2 }), .1), pb = drops(s, 26, toon('#e9fbff', { paint: .2, emissive: '#c8f2ff', glow: .3 }), .1);
  return (t, ui) => {
    const go = ease(t, 3.45, 3.8), jump = t < .12 ? 1 : 0, rec = outBack(t, .1, .35) * (1 - go), tt = Math.sin(t * 30) * .02 * (t > .1 && t < 1 ? 1 : 0);
    ac.position.set(-1.2 - .02 * rec, 2.35 + .12 * rec, .55); ac.rotation.z = -lerp(1.0 - .55 * rec, 1.75, go) + tt; bl.position.set(1.2 + .02 * rec, 2.35 + .12 * rec, .55); bl.rotation.z = lerp(1.0 - .55 * rec, 1.75, go) - tt; swing(ac, t, .5, .3); swing(bl, t, .5, .3);
    const scare = t < 3.5; const fa = scare ? (t < 1 ? { m: 'o', open: 1.3, brow: -1, look: [.3, 0] } : { m: 'flat', look: [Math.sin(t * 3) > 0 ? .9 : 0, -.2], brow: -.4, blink: blink(t) }) : { m: 'grin', brow: .5, look: [.5, -.5] }; ac.userData.face.set(fa); bl.userData.face.set({ ...fa, look: [-(fa.look[0]), fa.look[1]] });
    const on = t > 3.75 && t < 4.7; pour(pa, t, [-.42, 2.05, .45], [-.2, 1.5, .1], on); pour(pb, t, [.42, 2.05, .45], [.2, 1.5, .1], on);
    gas(g, t, 4.05, [0, 1.5, .1], { w: 2.0, h: 3.2, r: .62, sp: .95, amt: ease(t, 4.05, 4.5) }); tl.userData.water.material.color.copy(mixc('#8fd8f2', '#c6dc3a', ease(t, 4, 4.6)));
    tl.userData.face.set(t < 1 ? { m: 'o', open: 1.35, brow: -1, look: [0, .8], mouthS: 1.2 } : t < 3.5 ? { m: 'sad', brow: -1, look: [Math.sin(t * 4), .8], blink: blink(t) } : t < 4.3 ? { m: 'o', open: 1.35, brow: -1, look: [0, 1] } : { m: 'sad', blink: 1, brow: -1, mouthS: 1.2 }); tl.rotation.z = t > 4.2 ? .025 * Math.sin(t * 38) : t < 1 ? .012 * Math.sin(t * 45) : 0;
    set.fan.userData.blades.rotation.z = 0; set.win.userData.open(0);
    look(cam, [kf(t, [[0, 0], [1, .15], [3.4, -.3], [6, .1]]), kf(t, [[0, 2.6], [3.4, 2.9], [6, 2.5]]), kf(t, [[0, 7.0], [.15, 8.6], [3.4, 8.1], [4.3, 8.0], [6, 8.9]])], [0, kf(t, [[0, 2.1], [3.4, 1.95], [6, 2.0]]), 0], [shake(t, .08, .5, .09)[0] + shake(t, 4.1, .7, .06)[0], shake(t, .08, .5, .09)[1]]);
    if (t < .5) ui.flash('#ff2a1a', .4 * (1 - t / .5)); if (t > 2.45 && t < 3.5) ui.cross([540, 800], outBack(t, 2.48, .25) * (1 - ease(t, 3.35, 3.5)), 360); if (t > 4.6) ui.tag('ZEHREELI GAS!', [540, 1660], outBack(t, 4.66, .3), '#c6dc3a', '#2b3206');
  };
});
/* ===== B : double safai? double khatra ===== */
shot(6.1, 12.25, (s, cam) => {
  const set = P.bathroom(s); set.win.visible = false; const ac = P.jug('acid'), bl = P.jug('bleach'); s.add(ac, bl); const ss = stars(s, 9), g = P.gasCloud(44, .55); s.add(g); const sir = grp(mesh(new Cyl(.42, .46, .16, 28), '#3a3f4c'), mesh(new Sph(.36, 26, 18, 0, 6.3, 0, 1.57), toon('#ff3a2a', { emissive: '#ff3a2a', glow: .6 }), [0, .08, 0])); sir.position.set(0, 3.1, -1.6); s.add(sir);
  return (t, ui) => {
    const bad = t > 9.55, hop = bad ? 0 : Math.abs(Math.sin(t * 6)) * .1, tr = bad ? .025 * Math.sin(t * 44) : 0; ac.position.set(-.78 + tr, hop, .4); bl.position.set(.78 - tr, hop, .4); ac.rotation.set(0, .12, -.04); bl.rotation.set(0, -.12, .04); swing(ac, t, bad ? .2 : 1, bad ? 0 : 1.6); swing(bl, t, bad ? .2 : 1, bad ? 0 : 1.6);
    const f = bad ? { m: 'o', open: 1.3, brow: -1, look: [0, .6] } : t < 7.4 ? { m: 'smile', look: [.7, 0], brow: .2 } : { m: 'grin', look: [0, 0], brow: .4, blink: blink(t) }; ac.userData.face.set(f); bl.userData.face.set({ ...f, look: [-f.look[0], f.look[1]] });
    ring(ss, t, 8.55, [0, 1.25, .9], 1.45, 1.35, .17, 9.35); sir.visible = bad; sir.position.y = 2.6; sir.scale.setScalar(Math.max(.01, outBack(t, 9.55, .3)) * (1 + .08 * Math.sin(t * 20))); gas(g, t, 9.7, [0, .1, -.5], { w: 2.2, h: 2.9, r: .5, sp: .6, amt: ease(t, 9.7, 10.3) });
    look(cam, [kf(t, [[6.1, .9], [9.5, -.3], [12.2, 0]]), 1.7, kf(t, [[6.1, 8.2], [9.45, 7.4], [9.6, 6.9], [12.2, 7.8]])], [0, 1.55, 0], shake(t, 11.04, .6, .07), kf(t, [[6.1, 0], [9.5, 0], [9.7, .05], [12.2, -.04]]));
    if (bad) ui.flash('#ff1a10', .16 + .13 * Math.sin(t * 13)); if (t > 8.5 && t < 9.5) ui.tag('DOUBLE SAFAI?', [540, 1640], outBack(t, 8.56, .3) * (1 - ease(t, 9.35, 9.5)), '#8fe0ff', '#12324a'); if (t > 11) ui.tag('DOUBLE KHATRA!', [540, 1640], outBack(t, 11.04, .3), '#e2402f', '#fff');
  };
});
/* ===== C : inside the bleach ===== */
shot(12.25, 21.74, (s, cam) => {
  s.userData.bg = '#3c9cc6'; lights(s, { pos: [-3, 6, 8], amb: 1.5, size: 7 }); const bg = toon('#5cc0e4', { paint: .9, scale: .2, line: false }); s.add(mesh(new Plane(30, 30), bg, [0, 0, -5]));
  const cg = P.cage(), vl = P.chlorine(), ds = [0, 1, 2, 3].map(() => { const d = P.acidDrop(); s.add(d); return d; }), bb = drops(s, 24, M.bubbleMat(), .2), g = P.gasCloud(60, .6), ss = stars(s, 7); s.add(cg, vl, g); const bits = drops(s, 16, toon('#ffc22e', { paint: .3 }), .09);
  return (t, ui) => {
    const br = t > 19.3, k = ease(t, 19.3, 19.6), out = outBack(t, 20.05, .5), { lock, shackle, bars } = cg.userData; bg.color.copy(mixc('#5cc0e4', '#a9bd3c', ease(t, 20.1, 21.3))); s.userData.bg = '#' + mixc('#3c9cc6', '#8ea02c', ease(t, 20.1, 21.3)).getHexString();
    const rat = t > 14.9 && t < 17.1 ? .03 * Math.sin(t * 40) * (Math.sin(t * 5) > 0 ? 1 : 0) : 0; cg.position.set(rat, lerp(.05, -.2, k), 0); cg.rotation.y = .18 * Math.sin(t * .9); const cs = outBack(t, 12.65, .45); cg.visible = cs > .02; cg.scale.setScalar(Math.max(.01, cs)); bars.forEach((b, i) => { const x0 = b.userData.x ??= b.position.x; b.rotation.z = -Math.sign(x0 || (i % 2 ? 1 : -1)) * .75 * k; b.position.x = x0 + Math.sign(x0 || 1) * .45 * k; });
    lock.position.set(0, -.62 - (br ? 9 * (t - 19.3) ** 2 - 1.6 * (t - 19.3) : 0), .86 + k * .6); lock.rotation.z = br ? (t - 19.3) * 7 : t > 18.9 ? .1 * Math.sin(t * 60) : rat * 3; lock.scale.setScalar(1 + .35 * outBack(t, 16.0, .3) * (1 - ease(t, 16.9, 17.1))); shackle.rotation.z = br ? .8 : 0;
    vl.visible = t > 13.6; vl.scale.setScalar(Math.max(.01, lerp(.82 * outBack(t, 13.9, .4), 1.32, out))); vl.position.set(rat * 2 + .03 * Math.sin(t * 5), .05 + .05 * Math.sin(t * 3) + out * .45, out * 1.1); vl.rotation.z = .08 * Math.sin(t * 4) + out * .1 * Math.sin(t * 9);
    vl.userData.face.set(t < 17.2 ? { m: t > 15.2 ? 'flat' : 'sad', brow: t > 15.2 ? .8 : -.6, look: [Math.sin(t * 2), -.2], blink: blink(t) } : t < 19.3 ? { m: 'o', look: [-.3, .8], open: 1.2, brow: -.2 } : { m: 'grin', brow: 1, open: 1.2, look: [0, 0], mouthS: 1.25 });
    ds.forEach((d, i) => { const a = ease(t, 17.25 + i * .18, 18.1 + i * .18), hit = i ? 0 : ease(t, 18.85, 19.28) * (1 - ease(t, 19.3, 19.7)), tx = [0, -.92, .92, -.95][i], ty = [-1.75, .95, 1.0, -1.9][i]; d.visible = t > 17.2; d.position.set(lerp([-3, -3, 3, -3][i], tx, a), lerp([1, 3, 3, -3][i], ty, a) + .07 * Math.sin(t * 5 + i) + hit * .95, 1.2 + (i ? 0 : .2)); d.scale.setScalar(.78); d.rotation.z = .12 * Math.sin(t * 6 + i); d.userData.face.set({ m: 'grin', brow: .8, look: [0, i === 1 || i === 2 ? -.6 : .8], blink: blink(t + i) }); if (out > .5) d.position.y -= (out - .5) * 1.1 * (ty < 0 ? 1 : -1); });
    ring(ss, t, 19.28, [0, -.6, 1.6], .9, .8, .24, 19.75); bits.forEach((m, i) => { const q = t - 19.3, a = rnd(i) * 6.28; m.visible = q > 0 && q < 1; m.position.set(Math.cos(a) * 2.4 * q, -.6 + Math.sin(a) * 2.2 * q - 2 * q * q, 1.3); });
    gas(g, t, 20.0, [0, -1.6, -.6], { w: 2.3, h: 4.8, r: .8, sp: .95, amt: ease(t, 20.05, 20.6) }); bb.forEach((b, i) => b.position.set((rnd(i) - .5) * 5.5, ((t * (.8 + rnd(i + .2)) + rnd(i + .4) * 9) % 9) - 4.5, -1.6 - rnd(i + .8)));
    look(cam, [kf(t, [[12.25, .6], [15, -.45], [18, .3], [21.7, 0]]), kf(t, [[12.25, .5], [21.7, -.1]]), kf(t, [[12.25, 2.6], [13.7, 8.2], [16, 6.9], [17.2, 8.4], [18.9, 7.4], [19.3, 7.1], [20.1, 8.3], [21.7, 7.0]])], [0, kf(t, [[12.25, 0], [16, -.05], [20, 0], [21.7, .1]]), 0], [shake(t, 19.3, .45, .1)[0] + shake(t, 20.5, 1, .05)[0], shake(t, 19.3, .45, .1)[1]], kf(t, [[12.25, .35], [13.7, 0], [22, 0]]));
    if (t > 14.4 && t < 15.9) ui.tag('CHLORINE', [540, 1500], outBack(t, 14.42, .3) * (1 - ease(t, 15.75, 15.9)), '#c6dc3a', '#2b3206'); if (t > 18.05 && t < 18.95) ui.tag('ACID', [800, 1540], outBack(t, 18.08, .3) * (1 - ease(t, 18.8, 18.95)), '#ff5a3a', '#fff'); if (t > 20.5) ui.tag('CHLORINE GAS!', [540, 1640], outBack(t, 20.56, .3), '#c6dc3a', '#2b3206');
  };
});
/* ===== D1 : eyes ===== */
shot(21.74, 23.64, (s, cam) => {
  s.userData.bg = '#c9a06a'; lights(s, { pos: [-3, 5, 8], amb: 1.5 }); s.add(mesh(new Plane(30, 30), toon('#d99a6c', { paint: .9, scale: .2 }), [0, 0, -2])); const e = [-1, 1].map(x => { const q = P.bigEye(); q.position.set(x * .88, 0, 0); q.scale.setScalar(.76); s.add(q); return q; }), br = [-1, 1].map(x => { const q = mesh(new THREE.CapsuleGeometry(.13, .9, 8, 16), toon('#2a1a14'), [x * .88, 1.25, .5]); s.add(q); return q; }), g = P.gasCloud(30, .42); s.add(g); const tr = drops(s, 22, toon('#8fdcff', { emissive: '#8fdcff', glow: .35, paint: .1 }), .13);
  return (t) => {
    const r = ease(t, 22.1, 22.9); e.forEach((q, i) => { const u = q.userData; u.iris.rotation.set(.06 * Math.sin(t * 20), .2 * Math.sin(t * 9 + i), 0); u.veins.visible = r > .05; u.white.material.color.copy(mixc('#fff7f0', '#ff9d90', r)); const c = clamp(.25 + .3 * r + (Math.sin(t * 9) > .75 ? .5 : 0)); u.up.rotation.x = -.95 + c * .75; u.lo.rotation.x = Math.PI + .55 - c * .3; q.position.x = (i ? .88 : -.88) + .015 * Math.sin(t * 50) * r; });
    br.forEach((q, i) => { q.rotation.z = Math.PI / 2 + (i ? -1 : 1) * .35; q.position.y = 1.2 + .05 * Math.sin(t * 14); });
    tr.forEach((m, i) => { const k = (t * 1.5 + rnd(i)) % 1, x = (i % 2 ? .88 : -.88) + [-.28, 0, .28][i % 3]; m.visible = t > 22.3; m.position.set(x, -.6 - 2.2 * k * k, 1.05); m.scale.set(.9, 1.35, .6); });
    gas(g, t, 21.2, [0, -3.2, .2], { w: 2, h: 2.8, r: .5, sp: .8 }); look(cam, [0, 0, kf(t, [[21.74, 8.2], [23.6, 6.9]])], [0, .05, 0], shake(t, 22.3, 1.2, .03), .03 * Math.sin(t * 3));
  };
});
/* ===== D2 : lungs ===== */
shot(23.64, 27.72, (s, cam) => {
  s.userData.bg = '#7a3346'; lights(s, { pos: [-3, 5, 8], amb: 1.5 }); s.add(mesh(new Plane(30, 30), toon('#9a4358', { paint: 1, scale: .2 }), [0, 0, -3])); for (let i = 0; i < 5; i++) for (const x of [-1, 1]) s.add(tube([[x * .3, 1.5 - i * .75, -1.5], [x * 1.3, 1.75 - i * .75, -1.2], [x * 2.1, 1.3 - i * .75, -.9]], .13, toon('#f3dccb', { paint: .5 }), 24, 10));
  const L = P.lungs(); s.add(L); L.scale.setScalar(.92); const g = P.gasCloud(22, .75); s.add(g); const ac = Array.from({ length: 8 }, () => { const d = P.acidDrop(); s.add(d); return d; });
  return (t, ui) => {
    const u = L.userData, hurt = ease(t, 24.9, 25.8), cough = t > 26.1 ? Math.pow(Math.abs(Math.sin((t - 26.1) * 5.2)), 6) : 0, b = .05 * Math.sin(t * 4) * (1 - hurt) - .07 * hurt - .12 * cough; u.l.scale.set(.85 * (1 + b), 1 + b * .6, .6); u.r.scale.copy(u.l.scale); u.mat.color.copy(mixc('#f08a92', '#a85a5e', hurt)); L.position.set(.02 * Math.sin(t * 40) * hurt, -.35 + cough * .15, 0);
    const f = t < 24.3 ? { m: 'smile', look: [0, 0] } : t < 25 ? { m: 'o', look: [0, 1], open: 1.25, brow: -.8 } : t < 26.1 ? { m: 'sad', brow: -1, look: [0, -.4], open: 1.1 } : { m: cough > .3 ? 'o' : 'sad', blink: cough > .2 ? 1 : .35, brow: -1 }; u.fa.set(f); u.fb.set(f);
    g.children.forEach((m, i) => { const k = clamp((t - 23.7 - i * .05 - rnd(i + .1) * .2) / 1.1), sd = i % 2 ? 1 : -1, d = clamp((k - .55) / .45), bob = .05 * Math.sin(t * 4 + i); m.visible = k > 0 && t < 26.6; m.position.set(sd * (d * (.5 + rnd(i) * .55)) + bob + (rnd(i + .6) - .5) * .26 * (1 - d), lerp(3.2, .55, Math.min(1, k / .55)) - d * (.5 + rnd(i + .4) * 1.0) - .35, .55 + .2 * d); m.scale.setScalar((.1 + .17 * rnd(i + .8)) * (1 - ease(t, 24.9 + i * .03, 25.5 + i * .03)) + .001); });
    ac.forEach((d, i) => { const k = outBack(t, 24.95 + i * .09, .35), x = i % 2 ? 1 : -1; d.visible = k > .01; d.position.set(x * [.5, .92, .52, .9][i >> 1], [-1.15, -1.2, .2, -.02][i >> 1] + .04 * Math.sin(t * 7 + i), .8); d.scale.setScalar(.36 * Math.max(.01, k)); d.userData.face.set({ m: 'grin', brow: .9 }); });
    look(cam, [kf(t, [[23.64, .5], [27.7, -.4]]), .2, kf(t, [[23.64, 8.8], [25, 7.7], [27.7, 7.2]])], [0, .1, 0], [.05 * cough, .04 * cough]); if (t > 24.9 && t < 26.2) ui.tag('ACID BANTA HAI', [540, 1600], outBack(t, 24.96, .3) * (1 - ease(t, 26.05, 26.2)), '#ff5a3a', '#fff'); if (t > 26.2) ui.tag('SAANS MUSHKIL', [540, 1600], outBack(t, 26.25, .3), '#e2402f', '#fff');
  };
});
/* ===== E0 : what to do ===== */
shot(27.72, 29.1, (s, cam) => {
  const set = P.bathroom(s), p = P.person(); set.win.userData.open(0); s.add(p); p.position.set(0, .05, .6);
  return (t, ui) => { const u = p.userData; u.head.rotation.z = .12 * Math.sin(t * 4); u.ra.rotation.set(0, 0, 2.5); u.ra.position.z = .25; u.la.rotation.z = -.35; u.face.set({ m: 'flat', look: [Math.sin(t * 5), .8], brow: -.6, blink: blink(t) }); look(cam, [.3, 2.0, kf(t, [[27.7, 7.6], [29.1, 6.6]])], [0, 1.75, 0]); ui.big('?', outBack(t, 27.9, .25), [870, 740], '#ffd21f', 320, Math.sin(t * 6) * .12); };
});
/* ===== E1 : one cleaner at a time ===== */
shot(29.1, 32.02, (s, cam) => {
  P.bathroom(s); const tl = P.toilet(); tl.position.z = -.3; s.add(tl); const ac = P.jug('acid'), bl = P.jug('bleach'); ac.scale.setScalar(.82); bl.scale.setScalar(.8); s.add(ac, bl); const ss = stars(s, 6);
  return (t, ui) => {
    const q = outBack(t, 29.2, .4), away = ease(t, 30.5, 31.1); ac.position.set(lerp(-3, -1.0, q), Math.abs(Math.sin(t * 6)) * .06, 1.3); bl.position.set(lerp(3, 1.0, q) + away * 2.6, Math.abs(Math.sin(t * 14)) * .12 * (away > 0 && away < 1 ? 1 : 0), 1.3); bl.rotation.y = away * .9; swing(ac, t, .8, ease(t, 31, 31.3) * 1.7); swing(bl, t, 1, away * 1.2); ac.userData.face.set(t < 30.5 ? { m: 'smile', look: [.7, 0], blink: blink(t) } : { m: 'grin', look: [0, 0], brow: .3 }); bl.userData.face.set({ m: 'smile', look: [away ? .6 : -.7, 0] });
    tl.userData.face.set(t < 30.8 ? { m: 'flat', look: [Math.sin(t * 5), -.3], brow: -.4 } : { m: 'grin', look: [-.6, -.3] }); ring(ss, t, 31.2, [-.9, .85, 1.95], .75, .95, .13); look(cam, [kf(t, [[29.1, .5], [32, -.3]]), 2.2, kf(t, [[29.1, 8.9], [32, 8.2]])], [0, 1.75, 0]);
    if (t > 31.1) ui.tag('BAS EK!', [800, 1400], outBack(t, 31.15, .3), '#ffd21f', '#3a2206');
  };
});
/* ===== E2 : flush ===== */
shot(32.02, 35.14, (s, cam) => {
  P.bathroom(s); const tl = P.toilet(); s.add(tl); const wm = toon('#8fdcff', { paint: .2, emissive: '#6fcfff', glow: .3 }), sw = drops(s, 70, wm, .13), sp = drops(s, 24, wm, .07), ss = stars(s, 8); const blue = drops(s, 14, toon('#3f7ff0', { paint: .3 }), .12);
  return (t) => {
    const f = ease(t, 32.9, 33.3), e = 1 - ease(t, 34.6, 34.95), w = tl.userData; w.water.material.color.copy(mixc('#4f8df5', '#a9ecff', ease(t, 33.2, 34.4))); w.dirt.children.forEach((m, i) => { const k = ease(t, 33.2 + i * .1, 33.6 + i * .1); m.visible = k < .98; m.position.y -= 0; m.scale.set(1 - k, 1.3 * (1 - k) + .01, .35); });
    sw.forEach((m, i) => { const k = (t * .9 + i / 70) % 1, a = k * 14 + (i % 3) * 2.1, r = .86 * (1 - k * .9); m.visible = f * e > .1; m.position.set(Math.cos(a) * r, 1.72 - k * .18, Math.sin(a) * r); m.scale.set(1.2, .6, 1.2).multiplyScalar(f * e + .01); }); blue.forEach((m, i) => { const a = t * 7 + i * .45, k = ease(t, 33, 34.3); m.visible = k < .97; m.position.set(Math.cos(a) * .7 * (1 - k), 1.6, Math.sin(a) * .7 * (1 - k)); });
    sp.forEach((m, i) => { const k = (t * 1.8 + rnd(i)) % 1, a = rnd(i + .2) * 6.28; m.visible = f * e > .3; m.position.set(Math.cos(a) * (.5 + k * .8), 1.7 + 1.5 * k - 1.7 * k * k, Math.sin(a) * (.5 + k * .5)); });
    w.face.set(t < 32.9 ? { m: 'smile', look: [0, .8] } : t < 34.5 ? { m: 'o', look: [Math.cos(t * 12), Math.sin(t * 12)], open: 1.2 } : { m: 'grin', open: 1.1 }); tl.rotation.z = .018 * Math.sin(t * 34) * f * e; ring(ss, t, 34.5, [0, 1.3, 1.3], 1.25, 1.1, .17); look(cam, [kf(t, [[32, -.6], [35.1, .4]]), kf(t, [[32, 3.4], [34.2, 4.3], [35.1, 3.2]]), kf(t, [[32, 8.0], [34.2, 6.9], [35.1, 7.4]])], [0, 1.75, 0]);
  };
});
/* ===== E3 : window and exhaust ===== */
shot(35.14, 38.2, (s, cam) => {
  const set = P.bathroom(s), p = P.person(); p.position.set(0, 1.1, -.2); s.add(p); set.win.position.set(-1.0, 4.6, -2.3); set.fan.position.set(1.1, 4.7, -2.25); set.win.scale.setScalar(.82); set.fan.scale.setScalar(.82); const wm = toon('#ffffff', { emissive: '#ffffff', glow: .5, line: false, opacity: .8 }), ln = Array.from({ length: 9 }, () => { const m = tube([[-.5, 0, 0], [-.2, .07, 0], [.15, -.07, 0], [.5, 0, 0]], .03, wm, 20, 8); m.castShadow = false; s.add(m); return m; }), g = P.gasCloud(14, .4); s.add(g);
  return (t) => {
    const o = outBack(t, 35.95, .5), on = ease(t, 36.5, 37.1); set.win.userData.open(o); set.fan.userData.blades.rotation.z = -(t > 36.5 ? (t - 36.5) ** 1.4 * 14 : 0); ln.forEach((m, i) => { const k = (t * .8 + i / 9) % 1; m.visible = o > .8; m.position.set(lerp(-1.1, 1.1, k), 3.95 + .5 * Math.sin(k * 3.14 + i) - .5 * Math.sin(k * 3.14) * (i % 3), -2 + 1.7 * Math.sin(k * 3.14)); m.scale.setScalar(.9 * Math.sin(k * 3.14) + .01); });
    g.children.forEach((m, i) => { const k = clamp((t - 36.5 - rnd(i) * .7) / .9), x0 = (rnd(i + .2) - .5) * 2.6, y0 = 2.2 + rnd(i + .5) * 2; m.visible = k < .98; m.position.set(lerp(x0, 1.1, k * k), lerp(y0, 4.7, k), lerp(-.9, -2.1, k)); m.scale.setScalar(.26 * (1 - k) + .01); });
    const u = p.userData; u.la.rotation.z = -2.5 * ease(t, 35.7, 36) + .1 * Math.sin(t * 9); u.ra.rotation.z = 2.5 * ease(t, 36.4, 36.7) - .1 * Math.sin(t * 9); u.head.rotation.z = .07 * Math.sin(t * 5); u.face.set(t < 36 ? { m: 'smile', look: [-.7, .8] } : t < 37.1 ? { m: 'smile', look: [.8, .8] } : { m: 'grin', blink: t < 37.8 ? 1 : 0, look: [0, .2] }); look(cam, [kf(t, [[35.1, -.5], [38.2, .4]]), 3.2, kf(t, [[35.1, 6.9], [38.2, 6.3]])], [0, 3.45, -1]);
  };
});
/* ===== F1 : it already got mixed ===== */
shot(38.2, 40.98, (s, cam) => {
  P.bathroom(s); const tl = P.toilet(); tl.position.set(-.55, 0, -.5); s.add(tl); const g = P.gasCloud(46, .55), p = P.person(); s.add(g, p); p.scale.setScalar(.82); const mop = grp(mesh(new Cyl(.04, .04, 2.2, 12), '#c08a4a', [0, .9, 0]), mesh(new Sph(.24, 18, 12), toon('#f4f0e4', { paint: 1 }), [0, -.25, 0], null, [1.2, .7, 1])); s.add(mop);
  return (t, ui) => {
    const no = t > 39.9; gas(g, t, 37.0, [-.55, 1.45, -.5], { w: 1.9, h: 2.6, r: .55, sp: .7 }); tl.userData.face.set({ m: 'sad', brow: -1, blink: Math.sin(t * 6) > 0 ? 1 : 0 }); tl.userData.water.material.color.set('#c6dc3a'); p.position.set(.85 + (no ? .15 : 0), 0, 1.2); p.rotation.y = -.45; const u = p.userData; u.ra.rotation.set(-1.2, 0, .1); u.la.rotation.set(-1.2, 0, -.1); u.face.set(no ? { m: 'o', look: [-.5, 0], open: 1.3, brow: -1 } : { m: 'flat', look: [-.8, -.2], brow: -.8 }); mop.position.set(.42, .5 + .06 * Math.sin(t * 9) * (no ? 0 : 1), 1.85); mop.rotation.z = .2 + .12 * Math.sin(t * 9) * (no ? 0 : 1);
    look(cam, [kf(t, [[38.2, .5], [41, -.1]]), 2.2, kf(t, [[38.2, 8.7], [41, 7.7]])], [.05, 1.7, 0], shake(t, 39.92, .4, .06)); if (no) ui.cross([540, 1010], outBack(t, 39.95, .25), 430);
  };
});
/* ===== F2 : get out ===== */
function outdoors(s) { s.userData.bg = '#8fdcff'; lights(s, { pos: [-4, 7, 7], amb: 1.6, size: 8 }); s.add(mesh(new Plane(40, 24), toon('#8fdcff', { paint: .5, scale: .2, line: false }), [0, 6, -9]), mesh(new Plane(40, 24), toon('#7cc44a', { paint: .9 }), [0, 0, 0], [-1.571, 0, 0])); for (const [x, r, c] of [[-4, 3, '#5fae3c'], [3.5, 3.6, '#6cba44'], [0, 2.4, '#4f9c36']]) s.add(mesh(new Sph(r, 32, 20), toon(c, { paint: .8 }), [x, -.9, -7])); s.add(mesh(new Sph(.6, 24, 18), toon('#ffd93a', { emissive: '#ffd93a', glow: .6 }), [1.9, 5.6, -7])); const cl = [[-1.6, 5.2], [1.1, 4.4], [-.3, 6.2]].map(([x, y]) => { const c = M.puff('#ffffff', 5); c.children.forEach((m, i) => { m.position.set((i - 2) * .3, .14 * Math.sin(i * 2), 0); m.scale.setScalar(.3 + .12 * (i % 2)); m.castShadow = false; }); c.position.set(x, y, -6); s.add(c); return c; }); const tr = x => s.add(mesh(new Cyl(.14, .2, 1.5, 12), toon('#8a5a30', { paint: .8 }), [x, .75, -3.2]), ...[0, 1, 2].map(i => mesh(new Sph(.65, 20, 16), toon('#4a9a38', { paint: .8 }), [x + (i - 1) * .45, 1.9 + (i % 2) * .45, -3.2]))); tr(2.3); return cl; }
shot(40.98, 43.3, (s, cam) => {
  const cl = outdoors(s), p = P.person(); s.add(p); const wl = toon('#f2c98a', { paint: .8 }); s.add(mesh(new Box(1.9, 4.6, .3), wl, [-2.75, 2.3, -1.6]), mesh(new Box(1.9, .9, .3), wl, [-.85, 4.15, -1.6]), mesh(new Box(.5, 4.6, .3), wl, [.35, 2.3, -1.6]), mesh(new Box(1.9, 3.7, .1), '#3b4a1a', [-.85, 1.85, -1.9]), mesh(new Box(5, .3, 1), toon('#c9533a', { paint: .7 }), [-1.5, 4.7, -1.4])); const g = P.gasCloud(18, .6); s.add(g); const d = drops(s, 14, toon('#d9c79a', { paint: .5 }), .16);
  return (t) => {
    const k = ease(t, 40.9, 42.5), stop = ease(t, 42.45, 42.8), r = Math.sin(t * 17) * (1 - stop), u = p.userData; p.position.set(lerp(-.85, .15, k), Math.abs(r) * .14, lerp(-1.7, 1.9, k)); p.rotation.set(.16 * (1 - stop), .25 * (1 - k), 0); u.ll.rotation.x = r * 1.1; u.rl.rotation.x = -r * 1.1; u.la.rotation.set(-r * 1.3, 0, -.2 - stop * 1.9); u.ra.rotation.set(r * 1.3, 0, .2 + stop * 1.9); u.face.set(t < 42.5 ? { m: 'o', open: 1.25, brow: -1 } : { m: 'grin', blink: 1, brow: -.3 });
    gas(g, t, 40, [-.85, .4, -1.75], { w: .8, h: 2.6, r: .45, sp: .7 }); d.forEach((m, i) => { const q = (t * 2 + rnd(i)) % 1; m.visible = t < 42.5 && t > 41.2; m.position.set(p.position.x + (rnd(i + .3) - .5) * .9, .1 + q * .5, p.position.z - .4 - q * .7); m.scale.setScalar(1 - q + .01); }); cl.forEach((c, i) => c.position.x += .002 * (i + 1));
    look(cam, [kf(t, [[41, .9], [43.3, .1]]), 2.1, kf(t, [[41, 7.6], [43.3, 8.6]])], [0, 1.75, 0]);
  };
});
/* ===== F3 : 112 ===== */
shot(43.3, 46.52, (s, cam) => {
  outdoors(s); const p = P.person(); s.add(p); p.position.set(-.55, 0, .6); const ph = P.phone((g, w, h) => { g.fillStyle = '#0e2b3d'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#9fd8f0'; g.font = '800 62px Poppins'; g.fillText('EMERGENCY', w / 2, 190); g.fillStyle = '#fff'; g.font = '900 290px Poppins'; g.fillText('112', w / 2, 450); g.fillStyle = '#2fc45c'; g.beginPath(); g.arc(w / 2, 800, 120, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '900 72px Poppins'; g.fillText('CALL', w / 2, 806); }); s.add(ph);
  return (t) => { const u = p.userData, q = outBack(t, 44.55, .45), c = t < 44.6 ? Math.pow(Math.abs(Math.sin(t * 7)), 4) : 0, rg = t > 45.7 ? .05 * Math.sin(t * 46) : 0; u.head.rotation.set(.18 * c, 0, .05 * Math.sin(t * 4)); u.la.rotation.set(-.9 * (1 - q), 0, .55 * (1 - q) - .2); u.ra.rotation.set(-1.3 * q, 0, .25 + q * .4); u.face.set(t < 44.6 ? { m: c > .4 ? 'o' : 'sad', brow: -1, blink: c > .3 ? 1 : 0 } : { m: 'flat', look: [.9, -.1], brow: -.4, blink: blink(t) }); ph.visible = q > .01; ph.position.set(lerp(3, .58, q), 1.5, 2.0); ph.rotation.set(0, -.22, -.06 + rg); ph.scale.setScalar(.6 * (1 + .05 * ease(t, 45.6, 45.8))); look(cam, [kf(t, [[43.3, -.3], [46.5, .3]]), 2.1, kf(t, [[43.3, 7.3], [44.6, 7.6], [46.5, 7.0]])], [.05, 1.72, .5]); };
});
/* ===== G : Lab Craft card ===== */
const ec = document.createElement('canvas'); ec.width = 580; ec.height = 1100; const ecTex = new THREE.CanvasTexture(ec); ecTex.colorSpace = THREE.SRGBColorSpace; ecTex.anisotropy = 8;
export function paintEnd(img) { const g = ec.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 1100); gr.addColorStop(0, '#04101f'); gr.addColorStop(1, '#072a2a'); g.fillStyle = gr; g.fillRect(0, 0, 580, 1100); g.drawImage(img, 30, 150, 520, 520); g.textAlign = 'center'; g.fillStyle = '#b6f23c'; g.font = '900 84px Poppins'; g.fillText('Lab Craft', 290, 790); g.fillStyle = '#d8f4ff'; g.font = '800 38px Poppins'; g.fillText('3D Real Lab', 290, 860); ecTex.needsUpdate = true; }
shot(46.52, 999, (s, cam) => {
  s.userData.bg = '#3aa39c'; lights(s, { pos: [-3, 6, 7], amb: 1.6 }); s.add(mesh(new Plane(30, 30), toon('#5fc4bb', { paint: 1, scale: .22 }), [0, 0, -4]), mesh(new Box(12, .3, 5), toon('#3d5d86', { paint: .5 }), [0, -2.75, 0]));
  const ph = new THREE.Group(), b = new THREE.Shape(), w = .95, h = 1.75, r = .2; b.moveTo(-w + r, -h); b.lineTo(w - r, -h); b.quadraticCurveTo(w, -h, w, -h + r); b.lineTo(w, h - r); b.quadraticCurveTo(w, h, w - r, h); b.lineTo(-w + r, h); b.quadraticCurveTo(-w, h, -w, h - r); b.lineTo(-w, -h + r); b.quadraticCurveTo(-w, -h, -w + r, -h);
  ph.add(mesh(new THREE.ExtrudeGeometry(b, { depth: .16, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }), toon('#23242e', { paint: .3 }))); const scr = mesh(new Plane(1.74, 3.3), toon('#ffffff', { map: ecTex, paint: .02, emissive: '#ffffff', glow: .5 }), [0, 0, .2]); scr.material.emissiveMap = ecTex; ph.add(scr); s.add(ph);
  const ac = P.jug('acid'), bl = P.jug('bleach'), vl = P.chlorine(), ss = stars(s, 6), bb = drops(s, 14, M.bubbleMat(), .2); s.add(ac, bl, vl);
  return (t, ui) => {
    const p = outBack(t, 46.55, .45), hop = Math.abs(Math.sin(t * 5)) * .07; ph.scale.setScalar(.92 * p + .001); ph.position.set(0, .15 + .05 * Math.sin(t * 2), .2); ph.rotation.set(0, -.28 + .1 * Math.sin(t * 1.4) + (1 - p) * 2, .03);
    ac.position.set(-.95, lerp(-5, -2.3, outBack(t, 47.0, .4)) + hop, 1.2); ac.scale.setScalar(.5); ac.rotation.y = .2; swing(ac, t, 1, 1.5); ac.userData.face.set({ m: 'grin', look: [.5, .5], blink: blink(t) }); bl.position.set(.93, lerp(-5, -2.3, outBack(t, 47.2, .4)) + .07 - hop, 1.2); bl.scale.setScalar(.52); bl.rotation.y = -.2; swing(bl, t, 1, 1.5); bl.userData.face.set({ m: 'grin', look: [-.5, .5], blink: blink(t + .6) });
    vl.position.set(0, lerp(7, 1.28, outBack(t, 47.5, .5)) + .04 * Math.sin(t * 3), -.9); vl.scale.setScalar(.001); vl.visible = false; bb.forEach((q, i) => q.position.set((rnd(i) - .5) * 4.5, ((t * .5 + rnd(i + .4) * 7) % 7) - 3.5, -1.6 + rnd(i) * .6)); ring(ss, t, 48.9, [0, .2, .9], 1.25, 2.15, .13); look(cam, [.5 * Math.sin(t * .6), .2, kf(t, [[46.5, 8.6], [48, 8], [55, 7.6]])], [0, .05, 0]);
    if (t > 48.8 && t < 51.55) ui.cta(outBack(t, 48.86, .35) * (1 - ease(t, 51.4, 51.55)), t); if (t > 51.55) ui.share(outBack(t, 51.6, .35), t);
  };
});
