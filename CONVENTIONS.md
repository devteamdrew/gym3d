# GYM3D conventions

## Units and axes
- **Metres**, real-world scale. Imperial sizes go through `INCH` (`0.0254`) and `GAUGE[11]` etc. from `src/geometry`.
- **Y up**. **+Z is the front** of the equipment (the side you approach it from). +X is screen-right in the `front` view, i.e. the right-hand side for someone standing in front of it looking at it.
- **Asset origin = floor centre of the footprint**: the asset's bounding box is centred on X and Z at the origin and its lowest point sits on y = 0.
- Never scale meshes to size them. Bake dimensions into geometry. The surface shaders read object-space positions in metres, so a scaled mesh scales its orange peel, knurl pitch and wear too.

## Asset layout
```
src/assets/<asset-id>/
  index.js     export function build(options) -> THREE.Group
  meta.json    id, name, category, dims_m {width, depth, height}, materials[], licence, views{}
```
- Register it in `src/assets/index.js` (one import pair + one entry; static imports keep the single-file build working).
- `build()` creates its own materials and geometry each call and returns a `THREE.Group` named after the asset. Name meshes descriptively (`upright-front-left`, `j-cup liner`).
- Meshes cast and receive shadows by default; set `mesh.userData.castShadow = false` to opt out.
- `meta.views` can override the standard views (`front`, `side`, `three-quarter`, `top`, `closeup`) or add extra named shots: `{ "target": [x,y,z], "dir": [x,y,z], "distance": m }` (dir points from target to camera). Extras appear in the viewer's View menu and are rendered by `npm run stills`.
- Asset ids are kebab-case. Ids starting with `_` are internal (calibration).

## Geometry and materials stay separable
- Geometry comes from `src/geometry` (or plain three geometry). Every generator returns indexed `BufferGeometry` with explicit normals and UVs in metres.
- Materials come only from the factories in `src/materials`. Each returns a MeshStandard/MeshPhysical material with GLSL injected via `onBeforeCompile`, and registers a plain twin: `getFallback(material)`.
- `setFallbackMode(root, true)` swaps a whole asset to fallbacks (viewer "Fallback" button); `cloneForExport(root)` returns a fallback-only clone for `GLTFExporter`. Do not put custom `ShaderMaterial`s on assets: they would not survive export.
- Variation between identical parts: pass a different `seed` to the material factory (patterns are object-space, so two meshes with the same geometry and seed wear identically).

## Finishes
Every asset makes its colours and finishes switchable through one shared system (`src/core/finish.js`, presets in `src/core/finish-presets.js`). Meshes do not own materials: they are **tagged with a slot**, and `initFinish()` hands out materials from the factories in `src/materials`.

**Slots** (`mesh.userData.finishSlot`, set with `finishTag(mesh, slot, opts)`):

| slot | what | allowed types (default first) |
|---|---|---|
| `frame` | powder-coated / painted structure | powderCoat, paint, ceramicCoat, bareSteel, zinc, chrome |
| `upholstery` | pads | vinyl |
| `metal` | bright metal parts: sleeves, horns, pull-up bars, pins | chrome, zinc, blackZinc, bareSteel, brass, ceramicCoat |
| `hardware` | bolts, nuts, washers | zinc, blackZinc, bareSteel, chrome, brass |
| `rubber` | feet, pads, bumpers | rubber |
| `plastic` | UHMW liners, end caps | uhmw, rubber |
| `grip` | grip tape | gripTape |
| `accent` | trim (reserved) | paint, powderCoat, any metal, ceramicCoat, vinyl |

An asset may declare extra slots (the barbell's `shaft`), or restrict / re-default a standard one, in `meta.json` under `finishSlots`: `{ "shaft": { "label": "Shaft", "types": ["chrome","blackZinc","bareSteel","ceramicCoat"], "default": { "type": "chrome", "color": "#cdd0d2" } } }`. Only slots that have meshes appear in the viewer.

**Platinum** is one value everywhere: `powderCoat #7d7c79` with `metalness 0.35` (`PLATINUM` / `PLATINUM_METALNESS` in `finish-presets.js`), a light warm-grey metallic. The colour without its metalness reads near-white under the studio key, so an asset whose own default is platinum writes `{ "type": "powderCoat", "color": "#7d7c79", "metalness": 0.35 }` in `meta.defaultFinish.frame`; never invent a local platinum.

**Value** of a slot: `{ type, color, roughness?, wear?, metalness? }`. `type` is one of `powderCoat paint ceramicCoat chrome zinc blackZinc bareSteel brass vinyl rubber uhmw gripTape` (`FINISH_TYPES`); `color` is `0xRRGGBB`, `'#rrggbb'` or a CSS name (getFinish returns `'#rrggbb'`); `roughness` and `wear` are optional overrides (`null` = factory default; wear only affects types that have it). Changing `type` without `color` keeps the colour when both types are coatings and otherwise takes the new type's own colour.

**Finish spec** (accepted by `options.finish`, `applyFinish`, `meta.defaultFinish`, `?finish=`): a preset name (`'Platinum / Navy'`, case/punctuation-insensitive), `{ preset: 'Stealth Black', frame: 0xc4471c }`, a partial per-slot patch `{ metal: 'brass', frame: { color: '#336699' } }` (a bare slot value is a colour or a type name), or a JSON string of an object. A preset resets every slot to the asset default first, slots it does not name keep the asset default; a plain patch merges over the current finish. A preset colour carries its own metalness: the default's metallic flake (platinum) is dropped when a preset recolours the slot without naming a metalness.

**House presets** (`finish-presets.js`) and what makes each one read on any asset: Stealth Black (matte black, black zinc), Platinum / Navy (platinum, navy pads + navy trim + navy UHMW caps/liners), Platinum / Black (platinum, black pads + black zinc fasteners), Red / Black (red powder coat, black pads, black zinc), White / Grey (white, grey pads, white UHMW), Raw Steel (bare brushed steel, saddle-tan pads), Competition (gloss competition-blue frame, red pads and trim, chrome everywhere; never a red frame, so it is not a Red / Black clone).

**Per-asset preset mapping** (table-driven, no asset code in core). Presets only name the standard slots; an asset maps them onto its own slots in `meta.json`:
- `finishSlots[slot].presetFrom: "metal"` (or a list): the slot takes the preset's value of that slot instead of its own (plate inserts follow `metal`; dumbbell-rack tray mats and plate-tree horn collars wear the preset `accent`). A value of a type the slot does not allow is reduced to its colour.
- `presetFinish: { "<preset>": { slot: value | null } }`: asset-specific values per preset, merged over the asset default (a `{ color }` keeps the default's type); `null` = keep the asset default for that slot under that preset. Used by olympic-barbell (shaft / sleeves per preset), iron-plates, lifting-platform (wood tone; grey drop-zone rubber for White / Grey), dumbbells / dumbbell-rack (heads, numbers), plate-tree.
- Precedence for a preset: asset default < preset slots < `presetFrom` < `presetFinish` < `presetLock` (a `presetFinish` entry for that preset beats the lock) < explicit slot values in the spec. Helpers: `presetSlotsFor(preset, meta)`, `assetPresetTable(meta, preset)`.
- `root.userData.onFinishPreset(presetName | null)`: called after every preset applied to the root (build or live, also the same preset again) and after `resetFinish` (null); for looks a slot can not hold (per-instance colours: Competition colour-codes instanced plates by weight). It may call `applyFinish` on the root; it is not re-entered.

Asset mappings in place: barbell (Stealth Black = black zinc shaft + sleeves, Platinum / Navy = navy ceramicCoat + chrome, Platinum / Black = black zinc + satin zinc, Red / Black = red ceramicCoat + chrome, White / Grey = gunmetal-grey ceramicCoat + chrome, Raw Steel = bare steel + zinc, Competition = hard-chrome comp bar; `shaftFinish` / `sleeveFinish` / `ceramicCoatColor` are shorthands for the bar's default finish only). Plates (`presetPlateColor` in iron-plates meta: Platinum / Navy navy, White / Grey grey, Competition colour-coded by weight; Stealth Black near-black + black insert, Red / Black red-filled numbers, Raw Steel cast-iron coat + bare insert, Competition white numbers; a chosen `plateColor` holds under every preset; plates still ignore per-slot host edits).

**Adopting it, in 5 steps**
1. Delete the material creation from `build()`. Tag every mesh: `finishTag(mesh, 'frame')`. Optional extras: `{ seed }` (variation between identical parts; parts with the same slot/type/seed/params share one material), `{ params }` (geometry-bound factory options: `axis`, `origin`, `radius`, `segments`, `bands`, `stitch`, `flecks`, ...).
2. Tell the system how the part is shaped with `{ family }` where it matters: `'turned'` for lathe parts of revolution (sleeves, collars, end caps; `params.axis`), `'shaft'` for the ray-marched barbell shaft (`params`: axis, radius, segments, knurl, pitch ...), `'knurl'` for knurled bars; default is the generic surface (tubes, plates, bolts). The metal types map to the right factory for the family.
3. `meta.json`: add `finishSlots` for any extra slot or non-standard default, and optionally `"defaultFinish": "Platinum / Navy"` (a finish spec). Colours in JSON are `'#rrggbb'`.
4. Last line of `build(options)`: `return initFinish( root, meta, options.finish );` with `import meta from './meta.json'` and `import { finishTag, initFinish } from '../../core/finish.js'`.
5. Run `node tools/check-finish.mjs` for the pattern (it audits `_calibration`), then render two variants: `npm run stills -- --asset <id> --label finish-check/a --finish "Stealth Black"` and a second preset. In the viewer the Finish panel lists your slots.

**Checklist** (per asset)
- [ ] every mesh has a `finishSlot` (`auditFinish(root).untagged` is empty; `initFinish` warns otherwise)
- [ ] no factory material is created in `build()`; extra slots are declared in `meta.finishSlots` with label, types, default
- [ ] meshes of a part of revolution / shaft / knurled bar carry the right `family` and `params`
- [ ] slot choices are semantic (frame = structure, metal = bright parts, hardware = fasteners), so presets look right
- [ ] default look is unchanged (or intentionally set via `finishSlots` defaults / `defaultFinish`)
- [ ] two presets render without errors; `?finish=` works in the viewer; fallback mode shows the same colours
- [ ] live changes need no rebuild: use `applyFinish(root, patch)`, never touch `mesh.material` yourself

**Preset locks**: a part that keeps its own finish on the real machine whatever the look (the black bench still has a bright zinc ladder) opts out of presets per slot: `"finishSlots": { "metal": { ..., "presetLock": true } }` (or a list of preset names, `"presetLock": ["Stealth Black"]`). Under a locked preset the slot keeps `meta.defaultFinish[slot]` (else `finishSlots[slot].default`); per-slot edits and an explicit slot value in the spec still win. Implemented as a spec rewrite, `lockFinishSpec(spec, meta)` in `src/core/finish-presets.js`; `initFinish` and `applyFinish` apply it themselves, so it holds on every path (viewer, `?finish=`, stills, `build({ finish })` called directly).

**Nested finishes**: a finished group inside a finished host (plates loaded with `plate-loading.js`) keeps its own slots; the host's `initFinish` skips it. House presets reach it live: when the host's preset changes, `finish.js` calls the group's `userData.finishFollow(presetName | null)` (plates apply the preset to themselves, so they map exactly like stand-alone plates); per-slot host edits (frame colour) do not. Groups added after the build call `followHostFinish(host, group)`. Asset-specific finish types (`plateRubber`, `plateUrethane`, `wood`, `dropRubber`) are declared in `FINISH_TYPES` in `finish.js`; their factories stay in the asset's `materials.js`, which must not import `finish.js`.

Live API: `applyFinish(root, patch)` edits colour/roughness/wear in place (no recompile) and swaps cached materials on type changes; `getFinish(root)`, `getDefaultFinish(root)`, `resetFinish(root)`, `getFinishInfo(root)` (for UIs), `auditFinish(root)`, `disposeFinish(root)`. The plain fallback twins are kept in step, so `cloneForExport(root)` carries the chosen finish, and `root.userData.finish` mirrors it as plain JSON (glTF extras). Zinc "yellow" is a colour of the `zinc` type (no iridescence).

## Anchors
Assets that work together publish mount points in `root.userData.anchors` (host-local, metres, `THREE.Vector3`). The barbell must really sit on every rack and bench, so bar holders follow one contract, used by `src/core/fit.js` and the viewer.

**Hosts that hold a bar** expose `anchors.barRests`, one entry per position the bar can rest in, plus `anchors.defaultBarRest` (a rest name):

```js
{
  name: 'jcup-6',             // unique; racks: jcup-<hole>, safety; benches: hook-1 (top) .. hook-n
  kind: 'jcup',               // 'jcup' | 'safety' | 'hook' | others (spotter arms, landmine, ...)
  label: 'J-cups, hole 6',    // for UIs
  left:  Vector3,             // LOWEST CONTACT POINT of the left cradle (where the shaft's underside touches)
  right: Vector3,             // same, right cradle
  faces: { left: [innerX, outerX], right: [innerX, outerX] }, // each cradle's side faces in X (outer = outermost
                              // part of the holder at bar height: the collar must clear it)
  normal: Vector3(0, 1, 0),   // cradle normal at the contact (shaft centre = contact + shaftRadius * normal)
  hostOptions: { jcupHole: 6 }, // optional: build() options that put the cradles at this rest
  active: true,               // false if the cradles are not there in this build (viewer rebuilds with hostOptions)
  view: { contact: [inward, up, z] }, // optional camera hint for the fit-contact close-ups (default [0.55, 0.32, 1])
}
```
- Contact points come from the same numbers that build the geometry (no hand-typed heights), measured on the actual tessellation where it matters (a faceted pocket sits higher than its true arc).
- Movable holders (J-cups, safeties) list every position the options allow; only the built one is `active`.
- **The barbell** exposes `userData.barSpec`: `{ variant, length, shaftRadius, collarRadius, sleeveRadius, collarInnerSpan, collarOuterSpan, hubProud, sleeveStart, sleeveEnd, axisY, sections }`. `sections` = right-half solids of revolution `[x0, x1, radius, part]` (`shaft`, `hub`, `collar`, `sleeve`), mirrored for the left; `axisY` = bar axis height in the bar's own frame.

**Fit API** (`src/core/fit.js`): `placeBar(bar, host, restName)` puts the bar level, centred between the cradles, shaft in both; `checkFit(bar, host, restName)` measures against the host's real triangles (exact triangle-vs-cylinder distance per bar section): contact gap per side (+ floats, - sinks), any other intersection, collar clearance to each cradle's outer face, smallest collar/sleeve clearance, tilt. Pass = |gap| <= 0.5 mm, no other overlap > 0.5 mm, collars >= 5 mm outside the cradles and touching nothing, tilt <= 0.05 deg (`FIT_LIMITS`).

**Checklist for a new bar holder**: publish `barRests` + `defaultBarRest`; add the host to `tools/check-fit.mjs` cases; `node tools/check-fit.mjs` must pass for both bars (men's 1310 mm collar span, 28 mm shaft; women's 1310 mm, 25 mm). If it fails, the host is wrong: real equipment fits a standard bar with clearance. Render `npm run stills -- --asset <id> --bar mens20 --rest <name> --label v1 --views hero,fit-contact-left,fit-contact-right,fit-top-left,fit-top-right` (goes to `renders/fit/<id>/v1/`) and look at every still. In the viewer: `?asset=<id>&bar=mens20|womens15&rest=<name>`, or the Bar toggle + rest picker.

### Plate mounts
Anything that holds Olympic plates (bar sleeves, Smith sleeves, leg press and plate-tree horns) is loaded with the real `iron-plates` through **`src/assets/_shared/plate-loading.js`**. Hosts keep their own anchor format; adapters normalise it to one **mount**:

```js
{
  name: 'left',            // unique per host: 'left' | 'right' (bars, smith), the horn name (horns)
  kind: 'sleeve',          // 'sleeve' | 'sled' | 'storage'
  host, follow,            // follow = the Object3D the plates are parented to (moves with it)
  start: Vector3,          // in follow's frame: the axis point ON THE STOP FACE (collar / bumper face)
  end: Vector3,            // the free tip of the sleeve / horn, on the axis
  axis: Vector3,           // unit, start -> end
  length,                  // usable length (m)
  diameter, sleeveDiameter,// bore class (0.05) and the actual sleeve / horn diameter
  maxPlate,                // largest plate diameter (m) the mount takes, or null
  minPlate,                // smallest plate diameter (m), or null; rail cradles (bumper-rack) refuse smaller ('too-small')
}
```
- Adapters, chosen by `mountsOf(host)`:
  - **Barbell** `userData.barSpec`: the stop face is the outermost section wider than the plate bore (the collar shoulder, `sleeveStart` + 1 mm). The plates follow `sleeve-left` / `sleeve-right`, so they spin with the sleeves.
  - **Smith** `anchors.plateSleeves.left|right`: from `innerCollarFace`; the plates follow `userData.parts.bar`.
  - **Leg press** and **plate tree** `anchors.plateHorns`: `kind: 'sled'` horns use `local` in `anchors.sled`, and storage horns the host root. `maxPlate` is kept.
- `loadPlates(mount, weights, { units, material, finish, plateColor, detail, spin, gap, overflow })`:
  - stacks plates flush from the stop face outward, in the order given, and continues an existing stack;
  - refuses a plate whose bore does not clear the sleeve, or that is larger than `maxPlate`;
  - `overflow: 'report'` (load what fits, list the rest), `'refuse'` or `'throw'`;
  - returns `{ ok, group, added, rejected, plates, used, free, total: { lb, kg, count } }`.
- `unloadPlates(mount, count)` takes plates off the free end. `loadOnto(host, { mountName: weights })` loads several mounts at once.
- Plates are instanced (one draw per plate size and part) under a `plate-mount <name>` pivot (+Z = axis) and carry their **own finish** (their own `initFinish`), independent of the host.
- **A new plate host** publishes its anchors in one of the three shapes above, or adds an adapter, and passes `npm run check:fit`. The check covers: plates on the axis, first plate within 0.5 mm of the stop face, no host triangle more than 0.5 mm into any plate, flush stacks, floor clearance, and plates following every moving pose.
- **Plate families**: an item's `material` picks its family, so bumper / change plates load everywhere iron plates do: `'rubber' | 'urethane'` (or anything unknown) = `iron-plates` exactly as before; `'bumper'` (colour-coded, `bumper-plates`) `'bumper-black'` (black training) and `'change'` (IWF change plates 0.5-5 kg, `change-plates`). `loadPlates( mount, [ 25, 25 ], { units: 'kg', material: 'bumper' } )`, or per item `{ weight, units, material }`; families mix on one sleeve (stacking uses each plate's real thickness). A family is `{ name, owns( material ), spec( weight, units, material ), instances( items, transforms, o ), envelope?( spec ) }`; `registerPlateFamily( f )`, `plateFamilyOf( material )`, `plateSpecOf( item )`. A single-family stack keeps one finished group; a mixed stack's `group` is a container (`userData.plateFamilies`) with one finished group per family, each following the host's preset.
- **Floor seating**: `seatOnPlates( host, floorY = 0 )` lifts a loaded bar (host parent unrotated) so its lowest plate rim sits on the floor (450 mm plates: bar axis at 225 mm); `lowestPlatePoint( host )` is the world y of that rim.
- **Collars** (`src/assets/collars`): `addCollar( mount, 'spring' | 'leverClamp' | 'competition', { detail, finish, open, spin } )` clamps a collar on the sleeve outside the last plate (on the stop face if none); `loadPlates( mount, weights, { collar: type } )` / `loadOnto( host, map, { collar } )` do it after loading. The stack carries `stack.collar = { type, spec: { type, width, bore, massKg, bands }, offset, group }`; the collar slides out / back with later `loadPlates` / `unloadPlates`, and a collared (or collar-requested) sleeve keeps the collar's width free (a plate that would leave no room is refused as overflow). Refusals: `reason: 'no-room'` (sleeve full), `'bore'` (not within 3 mm of the sleeve). `removeCollar( mount )`, `collarOf( mount )`, `collarsOf( host )`; result of `loadPlates` gains `collar: { type, offset, width, massKg }` (collar mass is NOT in `total`). The collar group follows the host's house preset.
- **Exact plate radii**: `plateRadiusOf( item, units, material )`, `maxPlateRadius( host )`; use these, not a Box3 of the instanced (spun) plates, which over-reaches by up to sqrt 2.
- **Plate fit for any family**: `src/assets/bumper-plates/tools/plate-fit.mjs` (`checkStacks( label, host )`: axis, stop-face contact, flush stack, floor, host overlap against each family's envelope, collars), run by the BELLS block of `tools/check-fit.mjs`.

### Lever arms
Plate-loaded lever machines (iso row, iso bench / incline / shoulder press, pulldown, chest-supported row) build their arms with **`src/assets/_shared/lever-arm.js`**. Reference implementation: `src/assets/iso-row`.

- **Frame**: `leverFrame({ pivot, axis, ref, out })` gives the arm's polar frame. Angles are in degrees about `axis`, positive = the working direction; `point(r, phi, t)`, `dir(phi)`, `plane(phi, offset)`, `polar(p)`. Build every part in the arm's START pose, in host space, then `binMeshes(bin, prefix, tags, pivot)` moves it into the arm group (origin at the pivot).
- **Parts** (each adds geometry to a `PartBin` under keys you choose, then you tag them):
  - `addPivotHub` (fixed stub shaft + UHMW thrust washer, arm bearing housing, grease nipple, domed cap);
  - `addMember` (bent rectangular tube with cut planes and end caps), `addRoundBar` (grips, rubber tips);
  - `addPlateHorn` (2 in Olympic horn: flange, bumper collar, chrome sleeve, rubber tip; returns `{ start, end, diameter, sleeveDiameter, length }` with `start` on the collar face);
  - `addStopBumper` (rubber face exactly on `frame.plane(phi, offset)`, backing plate, bolts), `addCounterweight`, `addStartAdjuster`, `addPopPin`.
- **Rig**: `createLeverRig({ arms: [{ name, group, pivot, axis, restAngle, range, horns }], independent: true })` -> `rig.setU(name, u)` (0 = start bumper, 1 = stop bumper), `setAngle(name, deg)`, `setAll(u)`, `rig.state[name] = { angle, u, contact: 'start' | 'stop' | null }`. `independent: false` locks the arms together (converging press).
- **Anchors**: `rig.anchors` is the host's `userData.anchors.plateHorns`, in the leg-press field convention, with `kind: 'arm'`, `parent: 'arm-<name>'` and `local: { start, end }` in the arm group (`anchors['arm-<name>']`). `start` / `end` / `axis` are updated IN PLACE on every setter call.
- **Plates**: `armMounts(host, rig)` returns plate-loading mounts that follow the arm groups; load with `loadPlates(mount, weights)`. (`hornMounts` only follows `parent: 'sled'`; for arm horns use `armMounts`.) Call `initFinish` BEFORE loading, because plates keep their own finish.
- **Gate**: `checkLeverRig(rig, { root, movers, obstacles, bumpers, handles, shafts, samples })` -> `{ ok, lines }`. It checks that the pivot stays fixed and coaxial with its shaft, that nothing interpenetrates over the stroke (each arm vs the frame, and vs the other arm at start, mid and full stroke), that both bumpers touch (0 mm) at their ends and lift off in between, that the handles trace the expected arc, that the anchors follow, and that the arms are independent. Every lever asset has a case in `tools/check-mechanisms.mjs` that runs it.

### Weight stacks
Selectorized machines build their stack with **`src/assets/_shared/weight-stack.js`** (full option list in the file header). Reference implementation: `src/assets/shoulder-press`. `lat-pulldown` and `cable-crossover` keep their own older stacks.

- **Frame**: the selector stem is the local Y axis, y = 0 is the floor, the pin face looks towards +X, the guide rods stand at z = +-`rodSpacing` / 2. Move and yaw `stack.group`; never scale it.
- **Build**: `createWeightStack({ plates: [{ lb, kg, length }, ...], depth, pitch, bottom, rodSpacing, rodDiameter, rodSpan: [y0, y1], fitting, units, addOns, ... })`. Plates are listed TOP first with the weight of each plate; the labels print the running total.
- **Live**: `setSelected(n)` (1 = top plate; plates 1..n ride), `setLift(m)`, `setAddOn(k)`, `load(units?)`, `state`. Feed `setLift` only the lift solved by `createRouteRig`, with `stack.anchor` (moved into host space) as the rig's `'stack'` anchor node and `maxLift: stack.maxLift`.
- **Room**: `stack.envelope(lift)` is the local Box3 the moving stack sweeps; size the tower and shroud with it. `createStackShroud({ width, y: [y0, y1], x, thickness, clipYs, clipReach, side })` gives the rear panel with its post clips.
- **Finish slots**: declare `stack`, `labels` (and `shroud`) in `meta.finishSlots`; the rest use the house slots.
- **Gate**: `checkWeightStack(stack, { lifts, selected })` -> `{ ok, lines }`, run from `tools/check-mechanisms.mjs`. It checks that exactly the plates on and above the pin rise by the lift, that the pin sits in its hole, that add-ons ride on the top plate and that nothing hits the parked add-ons. The asset's own check still has to cover cable length and tower clearance.

## Controls
An asset's adjustable parts (pull, pin, pad angles, seat holes, cutaway...) are declared once in `meta.json` under `controls`; the viewer builds its Controls panel from them, `?<key>=<value>` sets them from the URL and `npm run stills -- --opt key=value` renders them.

**Canonical shape**: an ARRAY of controls, one object each (order = panel order):

```json
"controls": [
  { "key": "pull", "label": "Pull", "type": "range", "min": 0, "max": 1, "step": 0.01, "default": 0, "live": "setPull", "animate": "rep" },
  { "key": "selectedPlate", "label": "Pin", "type": "int", "min": 1, "max": 19, "default": 10, "live": "setSelectedPlate" },
  { "key": "backAngle", "label": "Back angle", "type": "steps", "unit": "deg", "values": [0, 15, 30, 45, 60, 75], "default": 45,
    "live": { "setter": "setAdjust", "arg": "object" }, "animate": "cycle" },
  { "key": "units", "label": "Plate numbers", "type": "select", "values": ["lb", "kg"], "labels": ["lb", "kg"], "default": "lb" },
  { "key": "cutaway", "label": "Cutaway", "type": "bool", "default": false }
]
```

| field | meaning |
|---|---|
| `key` | the `build()` option name; also the URL / `--opt` key (must not clash with `asset env view turntable fallback ui pr finish bar rest`) |
| `label`, `unit` | panel text; `unit: "deg"` prints a degree sign |
| `type` | `range` (slider, float), `int` (slider, whole numbers), `steps` (segmented buttons over `values`, numbers), `select` (segmented buttons over `values`, strings), `bool` (toggle) |
| `min max step` / `values labels` | range+int / steps+select (`labels` optional, same length as `values`) |
| `default` | same as the `build()` default |
| `live` | how to apply without a rebuild: `"setX"` = `root.userData.setX(value)`; `{ "setter": "setX", "arg": "object" }` = `setX({ [key]: value })`. Omit / `false` = the viewer rebuilds with `build({ ...options, [key]: value })` |
| `animate` | optional, live controls only: `"rep"` = a natural pull/return loop over min..max (Play rep), `"cycle"` = step through `values` (Cycle) |
| `animate: "loop"` (**for cardio / continuous motion**) | live `range` controls only: Play runs a seamless wrap-around, `min -> max`, back to `min`, forever until Stop / `viewer.stopAnim()` (belt scroll, fan or flywheel spin, pedal crank, step-chain revolution). Button reads "Play" / "Stop". The setter gets the WRAPPED value in `[min, max)` every frame, phase is continuous across the wrap, and the loop continues from the control's current value. **The asset's own geometry must be periodic over `min..max`** (pose at `max` == pose at `min`, e.g. `0..1` = one full revolution / one belt-slat pitch): that is the asset's job, the viewer cannot hide a pop |
| `rate`, `rateKey` | optional, with `animate: "loop"`: `rate` = cycles per second at Play (default 1); `rateKey` = key of ANOTHER control whose current value multiplies the rate (effective rate = `rate * value`, so give it a non-zero default; 0 holds the loop still; follows the control live while playing, no jump) |
| `requires` | optional `{ otherKey: value }`: the state a person puts the machine in before using this control. The panel and Play rep set it first (leg-press `sledTravel` requires `handles: "released"`, Smith `barHeight` requires `barRotation: "free"`); `setControl()` itself stays literal (a locked sled stays on its catches) |
| `sets` | optional `[keys]`: other controls this one also sets (cable-crossover `pullBoth` sets `pullL`, `pullR`); their values follow it so the panel shows them and a rebuild re-applies the same pose |

Rules: live setters must be cheap enough to call every frame (they run while dragging and during Play rep) and must not move anything outside the asset. A rebuild keeps the camera, turntable angle, finish (incl. live edits), the bar and every other control value. Every value is also passed to `build()`, so a live control must be accepted as a build option too.

**Also accepted** (no migration needed to work): `controls` as an OBJECT keyed by option name (`{ "pull": { "type": "range", ..., "live": "setPull" } }`), `options` as a synonym of `values` for select, `type` omitted (inferred: `values` -> steps, boolean default -> bool, else range) and `"live": true` (calls `set<Key>(value)` if the root has it, else `setAdjust({ [key]: value })`). Until an asset declares its controls, `CONTROL_FALLBACKS` in `src/core/viewer.js` can supply them (array) or patch them (object); meta always wins over the table. It is empty now: every asset declares its own. A rebuild whose extra options include a control key (a bar rest's `hostOptions: { jcupHole }`) updates that control's value, and a bar on a rest that is no longer active moves to the host's default rest (the power rack's J-cups follow the `jcupHole` control).

**Loop controls**: for continuous motion declare a phase control, live, and drive it with `loop`:

```json
{ "key": "beltPhase", "type": "range", "min": 0, "max": 1, "live": "setBeltPhase", "animate": "loop", "rate": 1.5, "rateKey": "speed" }
```

`setBeltPhase(p)` is called with `p` in `[0, 1)` and must place the moving parts as a pure function of `p` (periodic: `p = 1` looks exactly like `p = 0`). Keep `speed` a separate live range (default non-zero, e.g. `0..3`, default 1) and name it in `rateKey`. **Deterministic use**: renderers (demo, motion tests, stills) must NOT rely on Play; call the setter directly with `(t * rate) % 1` (times the speed value if any). `window.__gym.play(key)` / `stop()` work for loop controls too. `check-mechanisms` sweeps a loop control at `0.999`, `0`, `0.5`, `0.25` (no NaN, no stray movement) and runs Play for 8 s.

**Self-check**: `node tools/check-mechanisms.mjs [--asset <id>]` drives every control of every moving asset through the panel's own DOM elements in headless Chromium and checks what moves (`renders/mechanisms/` gets before/after stills). Add a case there for a new machine.

API: `normalizeControls(meta, id)` and `coerceControl(c, value)` (viewer.js); `viewer.setControl(key, value)`, `viewer.setOptions({...})`, `viewer.playControl(key)`, `viewer.stopAnim()`, `viewer.controlState()`, `viewer.onControl(fn)`, `viewer.assetControls` (the list; `viewer.controls` is the OrbitControls); in the page `window.__gym.controls() / setControl() / play() / stop()` and `setup({ options })`.

## Shaders
- Inject into three's PBR shader only through `extendMaterial()` in `src/shaders/inject.js` (one injection point after normals, before lighting) so lights, shadows, environment, fog and tone mapping stay correct.
- Shared GLSL lives in `src/shaders/lib`. Procedural detail must fade before it aliases (`gymDetailFade`, footprint-filtered slopes); check every new pattern in a far view and a close-up.

## Renders
- Stills go to `renders/<asset-id>/<label>/<env>-<view>[-fallback].png` plus `manifest.json`. Labels name a run (`v1`, `v2`, `demo`); a new label never overwrites an earlier one.
- Default still size 1920x1080 (`--scale 2` for 3840x2160).
