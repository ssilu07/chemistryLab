// Toon renderer: three-tone lighting + painted brush texture + ink outlines drawn in a post pass.
import * as THREE from 'three';
export const W = 1080, H = 1920;

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const ease = (t, a, b) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };
export const outBack = (t, a, d = 0.35) => { const x = clamp((t - a) / d); if (x <= 0) return 0; const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
export const kf = (t, keys) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const k = ease(t, keys[i - 1][0], keys[i][0]), a = keys[i - 1][1], b = keys[i][1];
    return Array.isArray(a) ? a.map((v, j) => lerp(v, b[j], k)) : lerp(a, b, k);
  }
  return keys[keys.length - 1][1];
};
export const rnd = (s) => { const x = Math.sin(s * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

// tileable brush-stroke texture; r = broad strokes, g = fine grain
const brush = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1500; i++) {
    const x = rnd(i) * 512, y = rnd(i + .3) * 512, l = 30 + rnd(i + .6) * 110, a = -0.5 + rnd(i + .8) * .7, v = rnd(i + .9) > .5 ? 255 : 0;
    g.strokeStyle = `rgba(${v},${v},${v},${.03 + rnd(i + .2) * .07})`; g.lineWidth = 2 + rnd(i + .4) * 16; g.lineCap = 'round';
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      if (x + ox < -150 || x + ox > 660 || y + oy < -150 || y + oy > 660) continue;
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + l * .5, y + oy + 12 * rnd(i + .1), x + ox + l * Math.cos(a), y + oy + l * Math.sin(a)); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
})();
const ramp = (() => {
  const d = new Uint8Array([70, 70, 70, 200, 200, 255, 255, 255]);
  const t = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();

let nextId = 1;
/** Toon material. opts: map, paint (brush strength), scale (brush scale), opacity, emissive, line (false = no ink), stain (uniform set) */
export function toon(color, o = {}) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: ramp, map: o.map || null, side: o.side ?? THREE.FrontSide });
  if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.glow ?? 1; }
  if (o.opacity !== undefined) { m.transparent = true; m.opacity = o.opacity; m.depthWrite = !!o.depthWrite; }
  const id = o.line === false ? 0 : ((nextId++ * 0.6180339) % 1) * .9 + .05;
  const noInfo = o.opacity !== undefined && !o.ink;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBrush: { value: brush }, uId: { value: id }, uPaint: { value: o.paint ?? .55 }, uPS: { value: o.scale ?? .5 } });
    if (o.stain) Object.assign(s.uniforms, o.stain);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPO; varying vec3 vNO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPO = position; vNO = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      layout(location = 1) out highp vec4 gInfo;
      varying vec3 vPO; varying vec3 vNO; uniform sampler2D uBrush; uniform float uId, uPaint, uPS;
      float tri(float k){ vec3 w = pow(abs(normalize(vNO)), vec3(4.)); w /= w.x+w.y+w.z; vec3 p = vPO*uPS*k;
        return texture2D(uBrush,p.zy).r*w.x + texture2D(uBrush,p.xz).r*w.y + texture2D(uBrush,p.xy).r*w.z; }
      ${o.stain ? 'uniform sampler2D sMask; uniform vec3 sC1, sC2; uniform float sGrow, sWave, sAmt, sBack, sWet; uniform vec2 sPos; uniform float sSize;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      ${o.stain ? `{ vec2 q = (vPO.xy - sPos)/sSize*.5+.5; float v = (q.x<0.||q.y<0.||q.x>1.||q.y>1.)?0.:texture2D(sMask,q).r;
        float th = 1.-sGrow; float a = smoothstep(th, th+.03, v); float ring = a*(1.-smoothstep(th+.02, th+.16, v));
        vec3 c = mix(sC1, sC2, smoothstep(1.-sWave*1.15, 1.-sWave*1.15+.12, v+.0001));
        c *= 1.-ring*.22; float face = vNO.z > 0. ? 1. : sBack;
        float wet = smoothstep(th-.25, th-.2, v)*sWet*face; diffuseColor.rgb *= mix(vec3(1.), vec3(.80,.87,.95), wet);
        diffuseColor.rgb = mix(diffuseColor.rgb, c, a*sAmt*face); }` : ''}
      float br = tri(1.) - .5; float br2 = tri(3.1) - .5;
      diffuseColor.rgb *= 1. + (br*1.5 + br2*.8)*uPaint;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(1.06,.97,.9), clamp(br*3.,0.,1.)*uPaint);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${o.stain ? 'totalEmissiveRadiance *= mix(vec3(1.), diffuseColor.rgb*diffuseColor.rgb, .95);' : ''}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
      gInfo = vec4(normalize(vNormal).xy*.5+.5, uId, ${noInfo ? '0.' : '1.'});`);
  };
  m.customProgramCacheKey = () => `t${o.stain ? 1 : 0}${noInfo ? 1 : 0}`;
  return m;
}
const shine = toon('#ffffff', { emissive: '#ffffff', line: false, paint: 0 });
export const mesh = (geo, mat, pos, rot, scl) => {
  const m = new THREE.Mesh(geo, typeof mat === 'string' || typeof mat === 'number' ? toon(mat) : mat);
  if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot);
  if (scl) Array.isArray(scl) ? m.scale.set(...scl) : m.scale.setScalar(scl);
  m.castShadow = m.receiveShadow = true; if (m.material.transparent) m.castShadow = false;
  if (m.material.userData.bubble) { const r = geo.parameters.radius, k = new THREE.Mesh(new THREE.SphereGeometry(r * .2, 12, 10), shine); k.position.set(-r * .42, r * .48, r * .8); k.scale.set(1.3, .8, .4); k.rotation.z = .7; m.add(k); m.receiveShadow = false; } return m;
};

export function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: false });
  r.setPixelRatio(1); r.setSize(W, H, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const rt = new THREE.WebGLRenderTarget(W, H, { count: 2, type: THREE.HalfFloatType, samples: 4, depthBuffer: true });
  rt.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
  rt.textures[1].minFilter = rt.textures[1].magFilter = THREE.NearestFilter;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { c: { value: rt.textures[0] }, n: { value: rt.textures[1] }, d: { value: rt.depthTexture }, b: { value: brush }, near: { value: .1 }, far: { value: 100 }, lw: { value: 1.7 }, grade: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D c,n,d,b; uniform float near,far,lw; uniform vec3 grade;
      float ld(vec2 p){ float z = texture2D(d,p).r; return near*far/(far - z*(far-near)); }
      void main(){
        vec2 px = 1./vec2(${W}.,${H}.);
        vec2 wob = (vec2(texture2D(b,v*vec2(1.1,2.)).r, texture2D(b,v.yx*vec2(2.,1.1)+.37).r)-.5)*9.*px;
        vec2 p = v+wob; float w = lw*(.75+.9*texture2D(b,v*vec2(.7,1.3)+.2).r);
        vec4 m = texture2D(n,p); float z = ld(p); float e = 0.;
        for(int i=0;i<8;i++){ float a = float(i)*.7853982; vec2 o = vec2(cos(a),sin(a))*w*px;
          vec4 q = texture2D(n,p+o); float zz = ld(p+o);
          float id = step(.004,abs(q.z-m.z));
          float nd = smoothstep(.34,.55,length(q.xy-m.xy));
          float dz = smoothstep(.05,.09,abs(zz-z)/min(z,zz));
          e += (min(m.z,q.z) < .01 && dz<.5) ? 0. : max(id,max(nd*.8,dz)); }
        e = smoothstep(.6,3.2,e);
        vec3 col = texture2D(c,v).rgb*grade;
        col = pow(clamp(col,0.,1.), vec3(1./2.2));
        float g = dot(col,vec3(.3,.59,.11)); col = mix(vec3(g),col,1.12);
        col = mix(col, vec3(.15,.085,.07), e*.9);
        col *= 1.+ (texture2D(b,v*vec2(2.,3.5)).r-.5)*.10;
        float vg = length((v-.5)*vec2(.9,1.)); col *= 1.-smoothstep(.42,.8,vg)*.28;
        gl_FragColor = vec4(col,1.); }`, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.Camera();
  return (scene, cam) => {
    const u = quad.material.uniforms; u.near.value = cam.near; u.far.value = cam.far;
    r.setRenderTarget(rt); r.setClearColor(scene.userData.bg ?? '#8fd0ee', 1); r.clear(); r.render(scene, cam);
    r.setRenderTarget(null); r.render(qs, qc);
  };
}
export function lights(scene, o = {}) {
  const hemi = new THREE.HemisphereLight(o.sky ?? '#cfe0ff', o.ground ?? '#c58f86', o.amb ?? 1.5); scene.add(hemi);
  const s = new THREE.DirectionalLight(o.sun ?? '#fff0cf', o.int ?? 2.3); s.position.set(...(o.pos ?? [4, 7, 6])); s.castShadow = true;
  const q = o.size ?? 6; Object.assign(s.shadow.camera, { left: -q, right: q, top: q, bottom: -q, near: .5, far: 30 });
  s.shadow.mapSize.set(1536, 1536); s.shadow.bias = -.0015; s.shadow.normalBias = .03; s.shadow.radius = 2; scene.add(s); return s;
}
export { THREE };
