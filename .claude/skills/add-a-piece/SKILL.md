---
name: add-a-piece
description: Model a new piece of gym equipment in code for the GYM3D catalogue - research the real sizes, write a measured spec, build the geometry in several rounds, tag its finishes, declare its moving parts, register and check it. Use for "add a <machine> to the catalogue", "model a new bench", "build a piece that is missing" or "improve the model of <piece>".
---

# Add a piece

A piece is one folder, `src/assets/<id>/`, with `index.js` (`build( options )` returns a `THREE.Group`) and `meta.json`. Everything is made in code: no model files, no textures, no logos, no maker names.

## 1. Read first
1. `CONVENTIONS.md`: units, axes, origin, finish slots, anchors, controls. It is the contract; this page is only the order of work.
2. The two pieces in `src/assets` closest to yours. Reuse their approach and the shared kits:

| Kit | For |
| --- | --- |
| `src/geometry` | bevelled plates, round and square tubes, slotted uprights, bolts, lathed parts |
| `src/assets/_shared/upholstered-pad.js` | pads with seams |
| `src/assets/_shared/lever-arm.js` | plate-loaded lever machines |
| `src/assets/_shared/weight-stack.js`, `cable-system.js` | pin-loaded and cable machines |
| `src/assets/_shared/linear-carriage.js` | sleds and guided carriages |
| `src/assets/_shared/plate-loading.js` | anything that carries plates or a bar |

## 2. Measure
Find the overall width, depth and height of the real thing, then tube sizes, pad sizes, seat and grip heights. Look at it from the front, the side, above and close up. Write the numbers as named constants at the top of `index.js`, in metres, and say in a comment which are estimates. Imperial sizes go through `INCH`. If a size cannot be found, derive it from a known one in the same view (a 2 in sleeve, a 450 mm plate).

## 3. Build
- Origin at the floor centre of the footprint, lowest point on y = 0, front towards +Z. Never scale a mesh.
- Blockout first: the right overall box and the main members. Then welds, fasteners, seams, hinges, end caps, gaps. Edges are bevelled; nothing is a bare box.
- Every part touches what holds it. A bolt sits on the face it fastens. No part cuts through another that should not.
- Tag every mesh with a finish slot (`finishTag( mesh, 'frame' )`) and end `build()` with `return initFinish( root, meta, options.finish );`. Do not create materials in `build()`.
- Repeated parts are instanced. Budget: about 170,000 triangles and 50 meshes for a machine, 60,000 and 30 for a small piece.
- Show it ready to use: a rack has its hooks, a dispenser its roll.
- Wall and ceiling pieces are still built standing on y = 0. Add `root.userData.mount = { kind: 'wall', height_m: 1.2 }` (or `'ceiling'`) so a gym hangs them at the right height.

## 4. Moving parts
Only what the real thing does. One entry per control in `meta.json` (`key`, `label`, `type`, range, `default`, `live`), and a setter in `root.userData` that moves the part without a rebuild. `"animate": "rep"` for a pull and return, `"loop"` for something that turns. Solve linkages and cables from their real pivots, so that nothing stretches or slides.

## 5. Register
`src/assets/index.js`: one import of `build`, one of `meta.json`, one line in `ASSETS`. Add a row to `EQUIPMENT.md`. If the piece takes weights, add what "loaded" means to `READY` in `src/gym/ready.js`.

## 6. Rounds: at least three
```
npm run dev                                          http://localhost:5173/?asset=<id>
npm run stills -- --asset <id> --label v1            pictures in renders/<id>/v1/
npm run stills -- --asset <id> --label black --finish "Stealth Black"
```
Look at every still next to the real thing from the same angle. Write down the differences in proportion, joints and detail, fix them, render again with the next label. In the last round, look at all seven presets, a close-up of the best detail, and each moving part half way through its travel (`--opt key=value`).

## 7. Checks
All must pass:
```
npm run check:finish                                 the finish system
npm run check:mechanisms -- --asset <id>             moving pieces: add a case for yours to tools/check-mechanisms.mjs
npm run check:fit                                    bar holders and plate mounts: add yours to tools/check-fit.mjs
npm run build
```
Size, origin and finish slots, as a script to run from the root of the repo (`node check-piece.mjs <id>`; delete it afterwards):
```js
import { createServer } from 'vite';
const vite = await createServer( { configFile: false, appType: 'custom', server: { middlewareMode: true, ws: false } } );
const { ASSETS } = await vite.ssrLoadModule( '/src/assets/index.js' );
const { Box3 } = await import( 'three' );
const { build, meta } = ASSETS[ process.argv[ 2 ] ], root = build( {} ), b = new Box3().setFromObject( root, true );
console.log( 'size', b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, 'meta', meta.dims_m );
console.log( 'lowest point', b.min.y, 'centre', ( b.min.x + b.max.x ) / 2, ( b.min.z + b.max.z ) / 2, '(all should be 0)' );
root.traverse( ( o ) => o.isMesh && ! o.userData.finishSlot && console.log( 'no finish slot:', o.name ) );
await vite.close();
```
Last, stand it in a gym: add it to a file in `src/gyms`, then `npm run check:gym -- <gym>` and `npm run gym:stills -- <gym>`. A piece that looks right next to the others at eye height is done.

## Hand over
Say what was built, its size against the real one, triangles and meshes, which checks ran with their results, and what is still an estimate or simpler than the real thing.
