# Toilet cleaner + bleach safety explainer, 51 s, 1080x1920

Uses the toon engine and models from `../haldi-stain/src`. Run `npm install` there first, then link it here:

    ln -sfn ../haldi-stain/node_modules node_modules
    python3 make_captions.py   # word timings -> src/captions.json
    npm run audio              # voice + synthesised music and effects -> audio/mix.m4a
    npm run render             # dist/bleach-gas.mp4 (add `-- --jobs 4` to go faster)

`src/props.js` holds the bathroom and characters, `src/scenes.js` the shots.
Times are on the raw voice clock; the film plays 1.08x faster.
No real brands are shown. Keep the "get out, call 112" part in any shorter cut.
