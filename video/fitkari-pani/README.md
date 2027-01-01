# Fitkari (alum) water explainer, 45 s, 1080x1920

Uses the toon engine and models from `../haldi-stain/src`. Run `npm install` there first, then link it here:

    ln -sfn ../haldi-stain/node_modules node_modules
    python3 make_captions.py   # word timings -> src/captions.json
    npm run audio              # voice + synthesised music and effects -> audio/mix.m4a
    npm run render             # dist/fitkari-pani.mp4 (add `-- --jobs 4` to go faster)

Scene, caption and effect times are on the raw voice clock; the film plays 1.06x faster.
Alum only settles the mud. It does not kill germs, so the boiling step must stay in the script.
