# Stacked

A physics balance stacker for phones, by ON THE HOUSE. Stack the free stuff, see how high you get.

- `npm run dev` runs it locally. It only plays on a phone-sized touch screen (or browser device emulation).
- `npm run build` typechecks, builds to `dist/`, prints the asset manifest and fails over 8 MB.
- `src/sim/` is the game itself with no rendering, so it runs headless. `scripts/lab/` holds the stability and fairness benches.
- `brand-src/` holds the supplied originals. `node scripts/build-assets.mjs` turns them into what ships.
- The full typeface file is not in this repo. Only the subset the game uses is.
