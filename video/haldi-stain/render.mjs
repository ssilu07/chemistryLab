// node render.mjs                 -> out/haldi-stain.mp4 (silent frames + mixed audio)
// node render.mjs --sheet 1,2,3   -> contact sheet of stills at those times
import { createRequire } from 'module'; import { spawn, execFileSync } from 'child_process'; import fs from 'fs'; import path from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(new URL(import.meta.url).pathname), args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const FPS = 30, DUR = 104.5, outDir = opt('--out', path.join(here, 'dist')); fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(here, 'dist/index.html'), '<body style="margin:0"><script src="bundle.js"></script>');
async function open() {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] }); const p = await b.newPage();
  p.on('console', m => ['error', 'warning'].includes(m.type()) && !/GPU stall|fallback/.test(m.text()) && console.log('[page]', m.text().slice(0, 1500))); p.on('pageerror', e => console.log('[err]', e.stack));
  await p.goto('file://' + path.join(here, 'dist/index.html')); await p.evaluate(() => window.ready); return [b, p];
}
if (args.includes('--sheet')) {
  const ts = opt('--sheet').split(',').map(Number), sc = +opt('--scale', .33), cols = +opt('--cols', Math.min(6, ts.length)); const [b, p] = await open(), T = Date.now(); const files = [];
  for (const [i, t] of ts.entries()) { const f = path.join(outDir, `s${String(i).padStart(3, '0')}.jpg`); fs.writeFileSync(f, Buffer.from(await p.evaluate(([t, s]) => grab(t, s), [t, sc]), 'base64')); files.push(f); }
  console.log('ms/frame', (Date.now() - T) / ts.length); await b.close();
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(outDir, 's%03d.jpg'), '-frames:v', '1', '-vf', `tile=${cols}x${Math.ceil(ts.length / cols)}:padding=6`, '-q:v', '3', path.join(outDir, opt('--name', 'sheet') + '.jpg')]); files.forEach(f => fs.unlinkSync(f)); process.exit(0);
}
// parallel segments: --jobs N
const jobs = +opt('--jobs', 2), N = Math.round(DUR * FPS), per = Math.ceil(N / (jobs * 6)); const segs = []; for (let i = 0; i < N; i += per) segs.push([i, Math.min(N, i + per)]); const todo = segs.map((s, i) => [i, ...s]).filter(([i]) => !fs.existsSync(path.join(outDir, `seg${i}.mp4`)));
await Promise.all(Array.from({ length: jobs }, async () => {
  const [b, p] = await open(); let s;
  while ((s = todo.shift())) {
    const [i, a, z] = s, f = path.join(outDir, `seg${i}.mp4`); const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', FPS, '-i', '-', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', f + '.tmp.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let n = a; n < z; n++) { const d = Buffer.from(await p.evaluate(t => grab(t, 1, .96), n / FPS), 'base64'); if (!ff.stdin.write(d)) await new Promise(r => ff.stdin.once('drain', r)); }
    ff.stdin.end(); await new Promise(r => ff.on('close', r)); fs.renameSync(f + '.tmp.mp4', f); console.log('segment', i, 'of', segs.length, 'done');
  }
  await b.close();
}));
fs.writeFileSync(path.join(outDir, 'list.txt'), segs.map((_, i) => `file 'seg${i}.mp4'`).join('\n'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(outDir, 'list.txt'), '-i', path.join(here, 'audio/mix.m4a'), '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', path.join(outDir, 'haldi-stain.mp4')], { stdio: 'inherit' });
console.log('done');
