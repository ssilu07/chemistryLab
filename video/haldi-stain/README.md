# Haldi stain explainer (vertical video, 1080x1920, 30 fps)

A 104 second Hinglish short: why a turmeric stain turns red with soap, and how to remove it from white cotton.
Based on the `haldi_base` and `haldi_reversal` experiments in the app's 3D Real Lab.

| File | What it does |
|---|---|
| `src/engine.js` | Toon renderer (Three.js): painted shading and ink outlines |
| `src/models.js` | Shirt, characters and props |
| `src/scenes.js` | Every shot and its animation, timed to the voice track |
| `src/main.js` | Captions, step badges and labels |
| `src/captions.json` | Word timings, made by `make_captions.py` |
| `make_audio.py` | Music and sound effects, mixed with `audio/voice.mp3` |
| `render.mjs` | Renders the frames in headless Chromium and encodes with ffmpeg |

```bash
npm install
```
```bash
npm run audio
```
```bash
npm run render
```

The video lands in `dist/haldi-stain.mp4`. Stills: `node render.mjs --sheet 5.5,28,66`.
Needs Playwright with Chromium, ffmpeg, and Python with numpy. The voice is ElevenLabs "Raunak M".
