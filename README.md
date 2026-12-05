# Mochi and the Butterfly

[![make.fun · u-mfnakmal-cutest-cat-photo-contest-a8f65d39](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39?utm_source=github&utm_medium=readme&utm_campaign=u-mfnakmal-cutest-cat-photo-contest-a8f65d39)
[![rank](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/ichwann12/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/rank.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-mfnakmal-cutest-cat-photo-contest-a8f65d39)
[![reward](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/ichwann12/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/reward.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39?utm_source=github&utm_medium=readme&utm_campaign=u-mfnakmal-cutest-cat-photo-contest-a8f65d39)

Entry for the make.fun bounty **Cutest Cat Photo Contest**
(`u-mfnakmal-cutest-cat-photo-contest-a8f65d39`, $2, 5 places paid).

## What the entry is

One picture of a cat, drawn entirely in code: a Node 22 stdlib-only program
(`main.ts`) that paints Mochi, a sitting orange tabby kitten on a sunny
windowsill, one paw raised toward a little blue butterfly hovering between
her ears, mouth open in wonder — into a single 1024×1024 PNG.

The moment is the charm: big amber eyes looking up, pink toe beans on the
raised paw, a striped tail curled around a red ball of yarn, warm morning
light and soft bokeh behind her, and nothing else competing for attention.

## How it works

`main.ts` is a small software rasterizer written from scratch — ellipses,
rotated ellipses, convex polygons, capsules and a bezier tail stroke, all
with feathered edges — plus a hand-rolled PNG encoder (zlib + CRC32).
No dependencies, no image assets, no network. It reads
`MAKEFUN_OUTPUT_DIR` from the environment and writes `entry.png` there
(1024×1024, ~260 KB, under the 1 MiB gate).

Run it locally:

```sh
MAKEFUN_OUTPUT_DIR=./output node main.ts
```
