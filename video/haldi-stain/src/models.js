import { THREE, toon, mesh, canvasTex, rnd, lerp, clamp } from './engine.js';
const { Group, SphereGeometry: Sph, CylinderGeometry: Cyl, BoxGeometry: Box, TorusGeometry: Tor, ConeGeometry: Cone, Vector3: V3 } = THREE;
export const grp = (...k) => { const g = new Group(); k.forEach(c => g.add(c)); return g; };
export const tube = (pts, r, mat, seg = 40, rs = 10, closed = false) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)), closed), seg, r, rs, closed), mat);
export const place = (g, p, s = 1) => { g.position.set(...p); g.scale.setScalar(s); return g; };
export const slathe = (pts, mat, seg = 56) => lathe(new THREE.CatmullRomCurve3(pts.map(p => new V3(p[0], p[1], 0)), false, 'centripetal').getPoints(pts.length * 7).map(p => [Math.max(0, p.x), p.y]), mat, seg);
const lathe = (pts, mat, seg = 40) => mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), mat);

/* ---------- stain ---------- */
const stainMask = (() => {
  // radial height field with lobes and satellite drops
  const N = 384, d = new Uint8Array(N * N);
  const drops = Array.from({ length: 11 }, (_, i) => { const a = rnd(i + 3) * 6.28, r = .58 + rnd(i + 9) * .3; return [Math.cos(a) * r, Math.sin(a) * r, .04 + rnd(i + 20) * .07]; });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * 2 - 1, v = y / N * 2 - 1, a = Math.atan2(v, u), r = Math.hypot(u, v);
    const R = .55 + .07 * Math.sin(a * 3 + 1) + .05 * Math.sin(a * 5 + 2.2) + .035 * Math.sin(a * 9) + (v < 0 ? .1 * Math.max(0, Math.cos(a * 4 + 2)) : 0);
    let h = 1 - r / R * .9;
    for (const [dx, dy, dr] of drops) h = Math.max(h, .1 + .25 * (1 - Math.hypot(u - dx, v - dy) / dr));
    d[y * N + x] = clamp(h) * 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();
export const COL = { dal: '#f2b10f', red: '#c8281c', pale: '#f6df86', chutney: '#3f9a2c' };
export const makeStain = (x, y, size) => ({
  sMask: { value: stainMask }, sC1: { value: new THREE.Color(COL.dal) }, sC2: { value: new THREE.Color(COL.red) },
  sGrow: { value: 0 }, sWave: { value: 0 }, sAmt: { value: 1 }, sBack: { value: .45 }, sWet: { value: 0 }, sPos: { value: new THREE.Vector2(x, y) }, sSize: { value: size },
});

/* ---------- shirt ---------- */
const sw = v => v < .1 ? lerp(.24, .86, Math.pow(v / .1, .75)) : v < .2 ? lerp(.86, .8, (v - .1) / .1) : lerp(.8, .86, (v - .2) / .8);
const sd = v => v < .1 ? lerp(.17, .24, v / .1) : lerp(.24, .33, Math.min(1, (v - .1) * 2));
const LEN = 2.45;
const fold = (x, v, back) => (.035 * Math.sin(x * 9 + v * 3 + back) + .02 * Math.sin(x * 17 - v * 5)) * clamp((v - .25) * 1.6) + .012 * Math.sin(v * 22 + x * 6);
export const frontZ = (x, y) => { const v = clamp(-y / LEN), w = sw(v); return sd(v) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x / w), 2.6)), 1 / 2.6) + fold(x, v, 0); };
function bodyGeo() {
  const U = 96, Vn = 56, p = [], idx = [];
  for (let j = 0; j <= Vn; j++) for (let i = 0; i <= U; i++) {
    const v = j / Vn, a = i / U * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / 2.6;
    const x = Math.sign(c) * Math.pow(Math.abs(c), e) * sw(v); let z = Math.sign(s) * Math.pow(Math.abs(s), e) * sd(v);
    z += fold(x, v, s > 0 ? 0 : 2) * Math.sign(s) * Math.min(1, Math.abs(s) * 2);
    p.push(x, -v * LEN - (v > .9 ? (v - .9) * 1.2 * (1 - (x / .86) ** 2) : 0), z);
  }
  for (let j = 0; j < Vn; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
  // weld the seam normals
  const n = g.attributes.normal; for (let j = 0; j <= Vn; j++) { const a = j * (U + 1), b = a + U; const q = new V3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, q.x, q.y, q.z); n.setXYZ(b, q.x, q.y, q.z); }
  return g;
}
function sleeve(side, cloth, cuff) {
  const c = new THREE.CatmullRomCurve3([[.56, -.3, 0], [.84, -.46, 0], [1.04, -.86, .02], [1.13, -1.35, .07], [1.17, -1.85, .14]].map(p => new V3(p[0] * side, p[1], p[2])));
  const g = new THREE.TubeGeometry(c, 40, 1, 20), pos = g.attributes.position, P = new V3();
  for (let j = 0; j <= 40; j++) { const k = j / 40, o = c.getPointAt(k), r = lerp(.235, .165, k) + .012 * Math.sin(k * 40) * k; for (let i = 0; i <= 20; i++) { const q = j * 21 + i; P.fromBufferAttribute(pos, q).sub(o).multiplyScalar(r); pos.setXYZ(q, o.x + P.x, o.y + P.y, o.z + P.z * .85); } }
  g.computeVertexNormals();
  const e = c.getPointAt(1), cf = mesh(new Cyl(.185, .175, .27, 24), cuff, [e.x, e.y - .1, e.z + .01], [-.12, 0, side * .05]);
  return grp(mesh(g, cloth), cf, mesh(new Cyl(.028, .028, .03, 12), '#e9e2d2', [e.x - side * .02, e.y - .1, e.z + .2], [1.45, 0, 0]));
}
export function makeEye(r = .15, white = '#ffffff') {
  const pupil = grp(mesh(new Sph(r * .52, 20, 16), toon('#22150f', { paint: .1 }), [0, 0, r * .68]), mesh(new Sph(r * .17, 12, 10), toon('#ffffff', { emissive: '#ffffff', line: false }), [r * .17, r * .2, r * 1.12]));
  const ball = mesh(new Sph(r, 24, 20), toon(white, { paint: .1, emissive: '#ffffff', glow: .25 })); ball.scale.z = .75;
  const lid = mesh(new Sph(r * 1.08, 24, 12, 0, 6.3, 0, 1.57), toon('#e7e2d6')); lid.scale.z = .8; lid.visible = false;
  const g = grp(ball, pupil, lid); g.userData = { pupil, ball, lid, r }; return g;
}
export function makeFace(s = 1, lidColor) {
  const L = makeEye(.155), R = makeEye(.155); L.position.x = -.21; R.position.x = .21;
  if (lidColor) [L, R].forEach(e => e.userData.lid.material = toon(lidColor));
  const bm = toon('#3a2218', { paint: .1 }); const bl = mesh(new THREE.CapsuleGeometry(.024, .17, 4, 8), bm), br = mesh(new THREE.CapsuleGeometry(.024, .17, 4, 8), bm);
  const mm = toon('#5a1512', { paint: .1 });
  const arc = (k) => tube([[-.15, k * .09, 0], [-.08, k * -.02, .02], [0, k * -.06, .03], [.08, k * -.02, .02], [.15, k * .09, 0]], .022, mm, 20, 8);
  const M = { smile: arc(1), sad: arc(-1), flat: arc(0.05), o: mesh(new Sph(.1, 20, 16), mm, [0, 0, 0], null, [.8, 1.15, .3]), grin: mesh(new THREE.SphereGeometry(.17, 24, 12, 0, 6.3, 1.57, 1.57), mm, [0, .04, 0], null, [1, .9, .3]) };
  const tongue = mesh(new Sph(.07, 14, 10), '#e8747c', [0, -.075, .035], null, [1, .55, .3]); M.grin.add(tongue);
  const mouth = grp(...Object.values(M)); mouth.position.set(0, -.27, 0);
  const g = grp(L, R, bl, br, mouth); g.scale.setScalar(s);
  g.userData.set = ({ m = 'smile', look = [0, 0], brow = 0, open = 1, blink = 0, mouthS = 1 }) => {
    for (const k in M) M[k].visible = k === m; mouth.scale.setScalar(mouthS);
    for (const e of [L, R]) { const u = e.userData; u.pupil.position.set(look[0] * .05, look[1] * .05, 0); e.scale.set(open, open * (1 - blink * .88), open); }
    bl.position.set(-.21, .23 + (open - 1) * .2 + Math.max(0, -brow) * .03, .07); br.position.set(.21, bl.position.y, .07);
    bl.rotation.set(0, 0, Math.PI / 2 - brow * .45); br.rotation.set(0, 0, Math.PI / 2 + brow * .45);   // brow>0 angry, <0 worried
  };
  g.userData.set({}); return g;
}
export function makeShirt({ hanger = true, face = true } = {}) {
  const stain = makeStain(0.02, -1.5, .62), chut = makeStain(.1, -1.35, .78); chut.sC1.value.set(COL.chutney);
  const cloth = toon('#fbf8f0', { stain, paint: .22, scale: .6, side: THREE.DoubleSide, emissive: '#fffaf0', glow: .10 });
  const trim = toon('#f4efe2', { paint: .2, emissive: '#fffaf0', glow: .08 }), g = new Group();
  const body = mesh(bodyGeo(), cloth); g.add(body, sleeve(1, cloth, trim), sleeve(-1, cloth, trim));
  // placket + buttons follow the front surface
  const pp = []; for (let i = 0; i <= 30; i++) { const y = -.16 - i / 30 * (LEN - .13); pp.push([0, y, frontZ(0, y) + .006]); }
  const pl = tube(pp, 1, toon('#fbf8f0', { stain, paint: .2, emissive: '#fffaf0', glow: .1 }), 60, 8), a = pl.geometry.attributes.position;
  for (let i = 0; i < a.count; i++) { const k = Math.floor(i / 9) / 60, y = lerp(pp[0][1], pp[30][1], k), dz = a.getZ(i) - frontZ(0, y); a.setXYZ(i, a.getX(i) * .075, y, frontZ(0, y) + .006 + clamp(dz, -1, 1) * .012); } pl.geometry.computeVertexNormals(); g.add(pl);
  for (const y of [-.32, -1.02, -1.95, -2.28]) g.add(mesh(new Cyl(.034, .034, .03, 16), '#d8c9a8', [0, y, frontZ(0, y) + .03], [Math.PI / 2, 0, 0]));
  // collar
  const cs = new THREE.Shape(); cs.moveTo(0, 0); cs.lineTo(.33, .1); cs.lineTo(.36, -.02); cs.lineTo(.2, -.28); cs.closePath();
  const cg = new THREE.ExtrudeGeometry(cs, { depth: .03, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2 });
  for (const s of [1, -1]) { const c = mesh(cg, trim, [s * .01, -.06, .215], [-.28, s * -.25, s * .06], [s, 1, 1]); c.material = s < 0 ? toon('#f4efe2', { paint: .2, side: THREE.DoubleSide, emissive: '#fffaf0', glow: .08 }) : trim; g.add(c); }
  g.add(mesh(new Tor(.215, .055, 10, 30), trim, [0, .03, .0], [Math.PI / 2, 0, 0], [1.1, .85, 1.3]));
  // pocket
  const pk = mesh(new Box(.34, .38, .02, 8, 8, 1), trim, [0, 0, 0]), q = pk.geometry.attributes.position;
  for (let i = 0; i < q.count; i++) { const x = q.getX(i) + .5, y = q.getY(i) - .98; q.setXYZ(i, x, y, frontZ(x, y) + .012 + q.getZ(i)); } pk.geometry.computeVertexNormals(); g.add(pk);
  let f; if (face) { f = makeFace(1); f.position.set(0, -.66, frontZ(0, -.66) + .045); f.rotation.x = -.05; g.add(f); }
  let h; if (hanger) { const wood = toon('#a8632f', { paint: .9 }); h = grp(tube([[-.62, -.3, 0], [-.35, -.12, 0], [0, .1, 0], [.35, -.12, 0], [.62, -.3, 0]], .04, wood), tube([[0, .12, 0], [0, .33, 0], [.1, .42, 0], [.12, .54, 0], [0, .63, 0], [-.11, .55, 0]], .018, toon('#b9bec6'))); g.add(h); }
  g.userData = { stain, face: f, hanger: h, cloth }; return g;
}

/* ---------- props ---------- */
export function katori(fill) {
  const g = grp(slathe([[0, 0], [.2, 0], [.24, .02], [.36, .2], [.4, .36], [.43, .37], [.43, .395], [.39, .39], [.34, .2], [.22, .05], [0, .04]], toon('#c9d2dc', { paint: .35, side: THREE.DoubleSide })));
  if (fill) { g.userData.fill = mesh(new Cyl(.385, .36, .05, 32), fill, [0, .32, 0]); g.add(g.userData.fill); } return g;
}
export function spoon() {
  const m = toon('#ccd5df', { paint: .35, side: THREE.DoubleSide });
  return grp(mesh(new Sph(.17, 24, 12, 0, 6.3, 1.57, 1.57), m, [0, 0, 0], null, [.8, .45, 1.15]), tube([[0, -.01, .18], [0, .05, .32], [0, .2, .8], [0, .3, 1.25]], .03, m));
}
export function soapBar() { return grp(mesh(new THREE.CapsuleGeometry(.19, .3, 8, 20), toon('#f59ab8', { paint: .4 }), [0, 0, 0], [0, 0, Math.PI / 2], [1, 1, .62]), mesh(new Tor(.11, .014, 8, 24), '#d96f92', [0, 0, .115], null, [1.5, .8, .4])); }
export function bubbles(n, seed, mat) { const g = new Group(); for (let i = 0; i < n; i++) g.add(mesh(new Sph(1, 16, 12), mat)); return g; }
export const bubbleMat = () => { const m = toon('#bfe9ff', { opacity: .26, emissive: '#bfe8ff', glow: .2, ink: true, depthWrite: true, paint: .1 }); m.userData.bubble = true; return m; };
export const foamMat = () => toon('#ffffff', { paint: .15, emissive: '#ffffff', glow: .22 });
export function lotaa() {
  return grp(slathe([[0, 0], [.17, 0], [.2, .03], [.38, .2], [.42, .38], [.36, .56], [.24, .66], [.24, .7], [.33, .78], [.31, .785], [.2, .7], [.2, .64], [.32, .5], [.36, .36], [.3, .2], [0, .05]], toon('#d08b3a', { paint: .6, side: THREE.DoubleSide })), mesh(new Tor(.41, .016, 8, 40), '#a8641f', [0, .33, 0], [1.57, 0, 0]));
}
export function bucket() {
  const m = toon('#2f74d0', { paint: .4, side: THREE.DoubleSide });
  const b = grp(lathe([[0, 0], [.92, 0], [.95, .03], [1.25, 1.55], [1.33, 1.56], [1.33, 1.64], [1.21, 1.63], [.9, .06], [0, .05]], m, 56), mesh(new Tor(1.18, .035, 8, 50), '#1f58a8', [0, 1.1, 0], [1.57, 0, 0]), mesh(new Tor(1.05, .035, 8, 50), '#1f58a8', [0, .45, 0], [1.57, 0, 0]));
  const h = mesh(new Tor(1.32, .03, 8, 40, Math.PI), toon('#b9bec6'), [0, 1.6, 0], [-Math.PI / 2 + .2, 0, 0]); b.add(h); return b;
}
const label = (w, h, bg, lines, fg = '#fff') => canvasTex(w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; lines.forEach(([t, s, y, c]) => { g.font = `900 ${s}px Poppins`; if (c) g.fillStyle = c; g.fillText(t, w / 2, y); }); });
export function bottle(color, cap, lines, bg) {
  const b = grp(slathe([[0, 0], [.34, 0], [.38, .04], [.38, .45], [.38, .85], [.33, 1.0], [.16, 1.12], [.15, 1.22], [0, 1.22]], toon(color, { paint: .35 })), mesh(new Cyl(.13, .17, .2, 20), cap, [0, 1.3, 0]), mesh(new Cone(.07, .2, 14), cap, [0, 1.48, 0]));
  b.add(mesh(new Cyl(.386, .386, .52, 40, 1, true, -1.15, 2.3), toon('#fff', { map: label(512, 256, bg, lines), paint: .15 }), [0, .46, 0])); return b;
}
export function lemonHalf() {
  const face = canvasTex(256, 256, (g) => { g.fillStyle = '#fff6c9'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); for (let i = 0; i < 9; i++) { g.save(); g.rotate(i * 6.283 / 9); g.fillStyle = i % 2 ? '#f6e04a' : '#f2d632'; g.beginPath(); g.moveTo(0, -12); g.lineTo(-30, -92); g.quadraticCurveTo(0, -116, 30, -92); g.closePath(); g.fill(); g.restore(); } });
  const t = toon('#fff', { map: face, paint: .15 }); const rind = toon('#f2cf1d', { paint: .5 });
  return grp(mesh(new Sph(.4, 32, 16, 0, 6.3, 0, 1.57), rind, null, null, [1, 1.1, 1]), mesh(new THREE.CircleGeometry(.4, 40), t, [0, 0, 0], [Math.PI / 2, 0, 0]), mesh(new Cone(.09, .13, 14), rind, [0, .47, 0]));
}
export function iron() {
  const s = new THREE.Shape(); s.moveTo(-.62, -.36); s.quadraticCurveTo(-.7, 0, -.62, .36); s.lineTo(.1, .36); s.quadraticCurveTo(.62, .26, .86, 0); s.quadraticCurveTo(.62, -.26, .1, -.36); s.closePath();
  const ex = (d, b) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 20 });
  const red = toon('#e2402f', { paint: .4 }), blk = toon('#30303a', { paint: .4 });
  return grp(mesh(ex(.06, .02), toon('#cfd6de', { paint: .35 }), [0, .0, 0], [-Math.PI / 2, 0, 0]), mesh(ex(.2, .06), red, [-.03, .14, 0], [-Math.PI / 2, 0, 0], [.88, .84, 1]), tube([[-.5, .38, 0], [-.52, .68, 0], [-.3, .8, 0], [.15, .76, 0], [.36, .6, 0], [.38, .4, 0]], .085, blk), mesh(new Cyl(.13, .14, .08, 20), '#f4c63a', [.06, .43, 0]), tube([[-.5, .7, 0], [-.9, .9, .1], [-1.3, .6, .2], [-2.2, .9, .1], [-3.4, .8, 0]], .035, blk));
}
export function sunGuy() {
  const g = new Group(), ray = new Group(); g.add(mesh(new Sph(.8, 40, 30), toon('#ffc928', { paint: .4, emissive: '#ffb000', glow: .45 })));
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, r = i % 2 ? 1.2 : 1.28; ray.add(mesh(new Cone(.15, i % 2 ? .34 : .5, 4), toon('#ff9d1e', { paint: .4, emissive: '#ff8a00', glow: .4 }), [Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, a - 1.571])); } g.add(ray);
  const k = toon('#1f2030', { paint: .2 }); const gl = new Group();
  for (const s of [-1, 1]) { gl.add(mesh(new Cyl(.27, .22, .08, 28), k, [s * .3, .12, .76], [1.45, 0, 0], [1, 1, .85]), mesh(new Box(.16, .03, .02), toon('#8fa4d8', { line: false }), [s * .3 - .06, .2, .83], [0, 0, .6])); }
  gl.add(mesh(new Box(.2, .06, .06), k, [0, .18, .8])); g.add(gl);
  const sm = tube([[-.26, -.24, .74], [-.1, -.36, .74], [.12, -.35, .74], [.3, -.2, .72]], .035, toon('#7a2a10'), 20, 8); g.add(sm);
  g.userData = { ray, gl }; return g;
}
/* curcumin character: two rings joined by a chain, hugging a fibre */
export function curcu() {
  const mat = toon('#f4b41a', { paint: .35, emissive: '#f4a000', glow: .12 }), g = new Group(), body = new Group();
  body.add(mesh(new Sph(.36, 30, 24), mat, [0, 0, 0], null, [1, .92, .85]));
  const arms = []; for (const s of [-1, 1]) { body.add(tube([[s * .28, -.02, 0], [s * .46, .1, .03], [s * .56, -.02, .02]], .06, mat, 14, 8)); const h = mesh(new Sph(.13, 18, 14), mat, [s * .6, -.06, .02]); arms.push(h); body.add(h); }
  const f = makeFace(.72, '#d9940a'); f.position.set(0, .06, .3); body.add(f); g.add(body);
  g.userData = { mat, face: f, body, arms }; return g;
}
export function soapMol(withFace = true) {
  const g = new Group(), head = mesh(new Sph(.26, 26, 20), toon('#2f9be8', { paint: .35, emissive: '#1a78d0', glow: .15 })); g.add(head);
  const p = []; for (let i = 0; i < 9; i++) p.push([(i % 2 ? .07 : -.07) * (i ? 1 : 0), -.2 - i * .12, 0]);
  const tail = tube(p, .05, toon('#ffe9b0', { paint: .3 }), 50, 8); g.add(tail);
  if (withFace) { const f = makeFace(.5, '#1f7fc8'); f.position.set(0, .05, .22); g.add(f); g.userData.face = f; } g.userData.tail = tail; g.userData.head = head; return g;
}
export function marigold(c = '#f79a12') { const g = new Group(), m = toon(c, { paint: .9, scale: 2 }); g.add(mesh(new THREE.IcosahedronGeometry(.11, 1), m, null, null, [1, .8, 1]), mesh(new THREE.IcosahedronGeometry(.075, 1), m, [0, .0, .06])); return g; }
export function pot(seed, flower = '#e8447a') {
  const clay = toon('#c9633a', { paint: .8 }); const g = grp(lathe([[0, 0], [.3, 0], [.42, .55], [.5, .56], [.5, .7], [.4, .7], [.38, .6], [0, .6]], clay, 30));
  const leaf = toon('#3f8f3b', { paint: .8, side: THREE.DoubleSide }), l2 = toon('#69ad3e', { paint: .8, side: THREE.DoubleSide });
  for (let i = 0; i < 20; i++) { const a = rnd(seed + i) * 6.28, r = .08 + rnd(seed + i + .5) * .36, h = .75 + rnd(seed + i + .7) * .75; g.add(mesh(new Sph(.16, 8, 6), i % 3 ? leaf : l2, [Math.cos(a) * r, h, Math.sin(a) * r], [rnd(i) * 2, a, rnd(i + 2)], [1, .25, .55])); }
  for (let i = 0; i < 5; i++) { const a = rnd(seed + i + 50) * 6.28, r = .3 * rnd(seed + i + 60); g.add(mesh(new THREE.IcosahedronGeometry(.1, 1), flower, [Math.cos(a) * r, 1.25 + rnd(i + seed) * .35, Math.sin(a) * r + .1])); } return g;
}
export const splashMat = (c) => toon(c, { paint: .25, emissive: c, glow: .1 });
export function puff(c, n, seed) { const g = new Group(), m = toon(c, { paint: .4, emissive: c, glow: .15 }); for (let i = 0; i < n; i++) g.add(mesh(new Sph(1, 16, 12), m)); return g; }
export function star(c = '#ffe14d') { const s = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? .22 : 1; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } return mesh(new THREE.ExtrudeGeometry(s, { depth: .08, bevelEnabled: false }), toon(c, { paint: .1, emissive: c, glow: .6 })); }
/* wall clock */
export function clock() {
  const t = canvasTex(512, 512, (g) => { g.fillStyle = '#fffdf2'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#f2b10f'; g.beginPath(); g.moveTo(256, 256); g.arc(256, 256, 215, -Math.PI / 2, 0); g.fill(); g.fillStyle = '#2a1b14'; g.font = '900 64px Poppins'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6; g.fillText(i, 256 + Math.sin(a) * 180, 256 - Math.cos(a) * 180); } });
  const hand = (w, h) => { const k = grp(mesh(new Box(w, h, .03), '#2a1b14', [0, h / 2 - .05, 0])); k.position.z = .12; return k; };
  const m = hand(.05, .6), h = hand(.07, .4); const g = grp(mesh(new Cyl(.9, .9, .14, 48), '#d8392b', null, [1.571, 0, 0]), mesh(new THREE.CircleGeometry(.79, 48), toon('#fff', { map: t, paint: .1 }), [0, 0, .08]), m, h, mesh(new Sph(.07, 14, 10), '#d8392b', [0, 0, .15])); g.userData = { m, h }; return g;
}
