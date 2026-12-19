<h1 align="center">GYM3D</h1>

<p align="center"><img src="docs/images/banner.jpg" width="100%" alt="Racks, benches, machines and plates from the catalogue, loaded and ready to use"></p>

<p align="center">A growing catalogue of gym machines, racks, bars and weights, modelled in code with <a href="https://threejs.org">three.js</a> and GLSL.</p>

<p align="center"><b>66 pieces so far</b>&nbsp;· real-world sizes in metres&nbsp;· moving parts&nbsp;· recolour live&nbsp;· no model files to download&nbsp;· <a href="LICENSE">MIT licence</a></p>

<p align="center"><a href="#in-motion">In motion</a>&nbsp;· <a href="#colour-presets">Colour presets</a>&nbsp;· <a href="#gallery">All the pieces</a>&nbsp;· <a href="#quick-start">Quick start</a>&nbsp;· <a href="#use-one-piece-in-your-own-threejs-scene">Use a piece in your scene</a></p>

Every piece is a function that returns a `THREE.Group`. Its geometry is generated when you call it, in metres with Y up, so it drops into your own three.js scene at the right size. A viewer, a stills renderer and check scripts are included.

## In motion

Lever arms swing, carriages slide and weight stacks follow their cables. You can set each movement from your own code, frame by frame, without rebuilding the model.

<table>
<tr>
<td align="center" width="50%"><img src="docs/motion/leg-press.webp" width="400" alt="The loaded sled of the leg press slides down its rails and back up"><br><sub><b>45 Degree Linear Leg Press</b></sub></td>
<td align="center" width="50%"><img src="docs/motion/lat-pulldown.webp" width="400" alt="The bar of the lat pulldown comes down while the weight stack rises"><br><sub><b>Lat Pulldown</b></sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/motion/iso-bench-press.webp" width="400" alt="Both loaded arms of the bench press machine swing forward and back"><br><sub><b>Iso-Lateral Bench Press</b></sub></td>
<td align="center" width="50%"><img src="docs/motion/functional-trainer.webp" width="400" alt="Both cable handles of the functional trainer are pulled out and return"><br><sub><b>Functional Trainer</b></sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/motion/pendulum-squat.webp" width="400" alt="The loaded arm of the pendulum squat rises and comes back down"><br><sub><b>Pendulum Squat</b></sub></td>
<td align="center" width="50%"><img src="docs/motion/seated-leg-curl.webp" width="400" alt="The roller of the seated leg curl swings down while the weight stack rises"><br><sub><b>Seated Leg Curl</b></sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/motion/rower.webp" width="400" alt="The seat and handle of the rower go through one full stroke"><br><sub><b>Air Rower</b></sub></td>
<td align="center" width="50%"><img src="docs/motion/stair-climber.webp" width="400" alt="The steps of the stair climber travel down without a break"><br><sub><b>Stair Climber</b></sub></td>
</tr>
</table>

## Colour presets

Seven presets come with the catalogue. You can also set the material type and colour of the frame, pads, metal and other parts one by one. The change shows at once, with no rebuild. See [Finishes](#finishes).

<p align="center"><img src="docs/motion/finishes.webp" width="100%" alt="The same hack squat in seven colour presets, one after the other"></p>

## Gallery

66 pieces so far, with more on the way. Click a picture for the full-size still. All stills are rendered with the code in this repository, in a mix of the colour presets above; any piece can wear any of them. [EQUIPMENT.md](EQUIPMENT.md) lists every piece with its size and what moves.

**Jump to:** [Chest](#chest) · [Back](#back) · [Legs](#legs) · [Shoulders](#shoulders) · [Arms](#arms) · [Core](#core) · [Racks and cables](#racks-and-cables) · [Benches](#benches) · [Bars](#bars) · [Weights and storage](#weights-and-storage) · [Cardio](#cardio) · [Gym fit-out](#gym-fit-out)

### Chest

Plate-loaded chest presses.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/iso-bench-press.jpg"><img src="docs/thumbs/iso-bench-press.jpg" width="250" alt="Iso-Lateral Bench Press"></a><br><sub><b>Iso-Lateral Bench Press</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/iso-incline-press.jpg"><img src="docs/thumbs/iso-incline-press.jpg" width="250" alt="Iso-Lateral Incline Press"></a><br><sub><b>Iso-Lateral Incline Press</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/iso-decline-press.jpg"><img src="docs/thumbs/iso-decline-press.jpg" width="250" alt="Iso-Lateral Decline Press"></a><br><sub><b>Iso-Lateral Decline Press</b></sub></td>
</tr>
</table>

### Back

Pulldowns and rows.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/lat-pulldown.jpg"><img src="docs/thumbs/lat-pulldown.jpg" width="250" alt="Selectorized Lat Pulldown"></a><br><sub><b>Selectorized Lat Pulldown</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/iso-front-pulldown.jpg"><img src="docs/thumbs/iso-front-pulldown.jpg" width="250" alt="Iso-Lateral Front Pulldown"></a><br><sub><b>Iso-Lateral Front Pulldown</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/iso-row.jpg"><img src="docs/thumbs/iso-row.jpg" width="250" alt="Iso-Lateral Row"></a><br><sub><b>Iso-Lateral Row</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/iso-high-row.jpg"><img src="docs/thumbs/iso-high-row.jpg" width="250" alt="Iso-Lateral High Row"></a><br><sub><b>Iso-Lateral High Row</b></sub></td>
</tr>
</table>

### Legs

Presses, squats and leg isolation machines.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/leg-press-45.jpg"><img src="docs/thumbs/leg-press-45.jpg" width="250" alt="45 Degree Linear Leg Press"></a><br><sub><b>45 Degree Linear Leg Press</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/hack-squat.jpg"><img src="docs/thumbs/hack-squat.jpg" width="250" alt="Plate-Loaded Hack Squat"></a><br><sub><b>Plate-Loaded Hack Squat</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/pendulum-squat.jpg"><img src="docs/thumbs/pendulum-squat.jpg" width="250" alt="Pendulum Squat"></a><br><sub><b>Pendulum Squat</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/leg-extension.jpg"><img src="docs/thumbs/leg-extension.jpg" width="250" alt="Leg Extension"></a><br><sub><b>Leg Extension</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/seated-leg-curl.jpg"><img src="docs/thumbs/seated-leg-curl.jpg" width="250" alt="Seated Leg Curl"></a><br><sub><b>Seated Leg Curl</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/lying-leg-curl.jpg"><img src="docs/thumbs/lying-leg-curl.jpg" width="250" alt="Lying Leg Curl"></a><br><sub><b>Lying Leg Curl</b></sub></td>
</tr>
</table>

### Shoulders

Overhead and standing presses.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/shoulder-press.jpg"><img src="docs/thumbs/shoulder-press.jpg" width="250" alt="Shoulder Press"></a><br><sub><b>Shoulder Press</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/iso-shoulder-press.jpg"><img src="docs/thumbs/iso-shoulder-press.jpg" width="250" alt="Iso-Lateral Shoulder Press"></a><br><sub><b>Iso-Lateral Shoulder Press</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/ground-base-jammer.jpg"><img src="docs/thumbs/ground-base-jammer.jpg" width="250" alt="Ground Base Jammer"></a><br><sub><b>Ground Base Jammer</b></sub></td>
</tr>
</table>

### Arms

Curl and extension stations.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/biceps-curl.jpg"><img src="docs/thumbs/biceps-curl.jpg" width="250" alt="Biceps Curl"></a><br><sub><b>Biceps Curl</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/triceps-extension.jpg"><img src="docs/thumbs/triceps-extension.jpg" width="250" alt="Triceps Extension"></a><br><sub><b>Triceps Extension</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/preacher-curl-bench.jpg"><img src="docs/thumbs/preacher-curl-bench.jpg" width="250" alt="Preacher Curl Bench"></a><br><sub><b>Preacher Curl Bench</b></sub></td>
</tr>
</table>

### Core

Abdominal stations.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/ab-crunch.jpg"><img src="docs/thumbs/ab-crunch.jpg" width="250" alt="Abdominal Crunch"></a><br><sub><b>Abdominal Crunch</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/ab-bench.jpg"><img src="docs/thumbs/ab-bench.jpg" width="250" alt="Adjustable Ab / Decline Bench"></a><br><sub><b>Adjustable Ab / Decline Bench</b></sub></td>
</tr>
</table>

### Racks and cables

Racks, the Smith machine, platform and cable stations.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/power-rack.jpg"><img src="docs/thumbs/power-rack.jpg" width="250" alt="Commercial Power Rack"></a><br><sub><b>Commercial Power Rack</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/smith-machine.jpg"><img src="docs/thumbs/smith-machine.jpg" width="250" alt="Smith Machine"></a><br><sub><b>Smith Machine</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/lifting-platform.jpg"><img src="docs/thumbs/lifting-platform.jpg" width="250" alt="Deadlift / Lifting Platform"></a><br><sub><b>Deadlift / Lifting Platform</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/cable-crossover.jpg"><img src="docs/thumbs/cable-crossover.jpg" width="250" alt="Adjustable Cable Crossover"></a><br><sub><b>Adjustable Cable Crossover</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/functional-trainer.jpg"><img src="docs/thumbs/functional-trainer.jpg" width="250" alt="Functional Trainer"></a><br><sub><b>Functional Trainer</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/cable-column.jpg"><img src="docs/thumbs/cable-column.jpg" width="250" alt="Cable Column"></a><br><sub><b>Cable Column</b></sub></td>
</tr>
</table>

### Benches

Flat, incline, decline, adjustable and military benches.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/olympic-flat-bench.jpg"><img src="docs/thumbs/olympic-flat-bench.jpg" width="250" alt="Olympic Flat Bench"></a><br><sub><b>Olympic Flat Bench</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/olympic-incline-bench.jpg"><img src="docs/thumbs/olympic-incline-bench.jpg" width="250" alt="Olympic Incline Bench"></a><br><sub><b>Olympic Incline Bench</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/olympic-decline-bench.jpg"><img src="docs/thumbs/olympic-decline-bench.jpg" width="250" alt="Olympic Decline Bench"></a><br><sub><b>Olympic Decline Bench</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/adjustable-bench.jpg"><img src="docs/thumbs/adjustable-bench.jpg" width="250" alt="Multi-Adjustable Bench"></a><br><sub><b>Multi-Adjustable Bench</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/military-bench.jpg"><img src="docs/thumbs/military-bench.jpg" width="250" alt="Olympic Military Bench"></a><br><sub><b>Olympic Military Bench</b></sub></td>
</tr>
</table>

### Bars

Barbells, specialty bars and the landmine.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/olympic-barbell.jpg"><img src="docs/thumbs/olympic-barbell.jpg" width="250" alt="Olympic Barbell"></a><br><sub><b>Olympic Barbell</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/ez-curl-bar.jpg"><img src="docs/thumbs/ez-curl-bar.jpg" width="250" alt="EZ Curl Bar"></a><br><sub><b>EZ Curl Bar</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/trap-bar.jpg"><img src="docs/thumbs/trap-bar.jpg" width="250" alt="Trap / Hex Bar"></a><br><sub><b>Trap / Hex Bar</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/safety-squat-bar.jpg"><img src="docs/thumbs/safety-squat-bar.jpg" width="250" alt="Safety Squat Bar"></a><br><sub><b>Safety Squat Bar</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/multi-grip-bar.jpg"><img src="docs/thumbs/multi-grip-bar.jpg" width="250" alt="Multi-grip bar"></a><br><sub><b>Multi-grip bar</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/technique-bar.jpg"><img src="docs/thumbs/technique-bar.jpg" width="250" alt="Technique bar"></a><br><sub><b>Technique bar</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/fixed-barbells.jpg"><img src="docs/thumbs/fixed-barbells.jpg" width="250" alt="Fixed Rubber Barbells"></a><br><sub><b>Fixed Rubber Barbells</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/landmine.jpg"><img src="docs/thumbs/landmine.jpg" width="250" alt="Post Landmine"></a><br><sub><b>Post Landmine</b></sub></td>
</tr>
</table>

### Weights and storage

Dumbbells, kettlebells, plates, collars and the racks that hold them.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/dumbbells.jpg"><img src="docs/thumbs/dumbbells.jpg" width="250" alt="Round Urethane Dumbbells"></a><br><sub><b>Round Urethane Dumbbells</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/dumbbell-rack.jpg"><img src="docs/thumbs/dumbbell-rack.jpg" width="250" alt="Two-Tier Saddle Dumbbell Rack"></a><br><sub><b>Two-Tier Saddle Dumbbell Rack</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/kettlebells.jpg"><img src="docs/thumbs/kettlebells.jpg" width="250" alt="Competition Kettlebells"></a><br><sub><b>Competition Kettlebells</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/kettlebell-rack.jpg"><img src="docs/thumbs/kettlebell-rack.jpg" width="250" alt="Kettlebell Rack"></a><br><sub><b>Kettlebell Rack</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/iron-plates.jpg"><img src="docs/thumbs/iron-plates.jpg" width="250" alt="Olympic Grip Plates"></a><br><sub><b>Olympic Grip Plates</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/bumper-plates.jpg"><img src="docs/thumbs/bumper-plates.jpg" width="250" alt="Bumper Plates"></a><br><sub><b>Bumper Plates</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/change-plates.jpg"><img src="docs/thumbs/change-plates.jpg" width="250" alt="Change Plates"></a><br><sub><b>Change Plates</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/collars.jpg"><img src="docs/thumbs/collars.jpg" width="250" alt="Barbell Collars"></a><br><sub><b>Barbell Collars</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/plate-tree.jpg"><img src="docs/thumbs/plate-tree.jpg" width="250" alt="Plate Tree"></a><br><sub><b>Plate Tree</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/bumper-rack.jpg"><img src="docs/thumbs/bumper-rack.jpg" width="250" alt="Bumper Plate Rack"></a><br><sub><b>Bumper Plate Rack</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/fixed-barbell-rack.jpg"><img src="docs/thumbs/fixed-barbell-rack.jpg" width="250" alt="Fixed Barbell Rack"></a><br><sub><b>Fixed Barbell Rack</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/barbell-storage.jpg"><img src="docs/thumbs/barbell-storage.jpg" width="250" alt="Barbell Storage"></a><br><sub><b>Barbell Storage</b></sub></td>
</tr>
</table>

### Cardio

Treadmill, rower, air bike and stair climber.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/treadmill.jpg"><img src="docs/thumbs/treadmill.jpg" width="250" alt="Commercial Treadmill"></a><br><sub><b>Commercial Treadmill</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/rower.jpg"><img src="docs/thumbs/rower.jpg" width="250" alt="Air Rower"></a><br><sub><b>Air Rower</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/air-bike.jpg"><img src="docs/thumbs/air-bike.jpg" width="250" alt="Fan Air Bike"></a><br><sub><b>Fan Air Bike</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/stair-climber.jpg"><img src="docs/thumbs/stair-climber.jpg" width="250" alt="Stair Climber"></a><br><sub><b>Stair Climber</b></sub></td>
</tr>
</table>

### Gym fit-out

Lockers, reception, water, cleaning, air and sound, and the racks for small kit.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/lockers.jpg"><img src="docs/thumbs/lockers.jpg" width="250" alt="Lockers"></a><br><sub><b>Lockers</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/reception-desk.jpg"><img src="docs/thumbs/reception-desk.jpg" width="250" alt="Reception Desk"></a><br><sub><b>Reception Desk</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/water-fountain.jpg"><img src="docs/thumbs/water-fountain.jpg" width="250" alt="Bottle-Filler Water Fountain"></a><br><sub><b>Bottle-Filler Water Fountain</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/cleaning-station.jpg"><img src="docs/thumbs/cleaning-station.jpg" width="250" alt="Wipes and Spray Station"></a><br><sub><b>Wipes and Spray Station</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/hvls-fan.jpg"><img src="docs/thumbs/hvls-fan.jpg" width="250" alt="Large Ceiling Fan"></a><br><sub><b>Large Ceiling Fan</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/speakers.jpg"><img src="docs/thumbs/speakers.jpg" width="250" alt="Truss-Hung Speaker"></a><br><sub><b>Truss-Hung Speaker</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/foam-rollers.jpg"><img src="docs/thumbs/foam-rollers.jpg" width="250" alt="Foam Rollers on a Wall Rack"></a><br><sub><b>Foam Rollers on a Wall Rack</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/mats.jpg"><img src="docs/thumbs/mats.jpg" width="250" alt="Stretch Mats on a Rack"></a><br><sub><b>Stretch Mats on a Rack</b></sub></td>
<td align="center" valign="top" width="33%"><a href="docs/images/band-board.jpg"><img src="docs/thumbs/band-board.jpg" width="250" alt="Resistance Band Board"></a><br><sub><b>Resistance Band Board</b></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="docs/images/chalk-bowl.jpg"><img src="docs/thumbs/chalk-bowl.jpg" width="250" alt="Chalk Bowl on a Stand"></a><br><sub><b>Chalk Bowl on a Stand</b></sub></td>
</tr>
</table>

> This is an independent project. It is not affiliated with or endorsed by any equipment maker. No logos or brand names are used.

## Quick start

You need Node 20.19 or newer (22.12+ also works).

```bash
npm ci
npm run dev        # live viewer at http://localhost:5173
```

Pick a piece from the menu. The viewer has Studio and Gym floor environments, named camera views, a turntable, a controls panel for every moving part and a Finish panel (presets, per-slot type and colour).

```bash
npm run build      # dist/index.html: one self-contained file that opens straight from disk
```

URL parameters: `?asset=<id>&env=studio|gym&view=front|side|three-quarter|top|closeup&turntable=0|1&ui=0&finish=<preset name>`, plus `&<control key>=<value>` for any control the piece declares, for example `?asset=lat-pulldown&pull=0.6&selectedPlate=12`.

## Use one piece in your own three.js scene

Save this as `my-scene.html` in the project root and open it through `npm run dev` (for example `http://localhost:5173/my-scene.html`):

```html
<!doctype html>
<html>
<body style="margin:0; background:#222">
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createEnvironment } from './src/core/environment.js';
import { applyFinish } from './src/core/finish.js';
import { build } from './src/assets/olympic-incline-bench/index.js';

const renderer = new THREE.WebGLRenderer( { antialias: true } );
renderer.setSize( innerWidth, innerHeight );
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.append( renderer.domElement );

const scene = new THREE.Scene();
const env = createEnvironment( renderer, 'studio' );      // 'studio' or 'gym'
env.apply( scene, renderer );
scene.add( env.stage );

const piece = build( { finish: 'Platinum / Navy' } );     // metres, Y up, origin on the floor
scene.add( piece );
applyFinish( piece, { frame: '#c4471c' } );               // recolour live
piece.userData.setSeatPosition( 1 );                      // move a part, no rebuild
env.fit( new THREE.Box3().setFromObject( piece ).getBoundingSphere( new THREE.Sphere() ) );

const camera = new THREE.PerspectiveCamera( 35, innerWidth / innerHeight, 0.05, 100 );
camera.position.set( 2.6, 1.6, 3.2 );
const controls = new OrbitControls( camera, renderer.domElement );
controls.target.set( 0, 0.6, 0 );
renderer.setAnimationLoop( () => { controls.update(); renderer.render( scene, camera ); } );
</script>
</body>
</html>
```

`build( options )` takes the piece's options (see its `meta.json`) and returns the group. `createEnvironment` builds the studio (or gym) lighting and the reflection environment the metals need. Drop it if you light the scene yourself, but chrome and powder coat look flat without an environment map.

## Finishes

Every piece is tagged by slot (`frame`, `upholstery`, `metal`, `hardware`, `rubber`, `plastic`, `grip`, `accent`, plus extras such as the barbell's `shaft`). A slot is `{ type, color }`, with the general types `powderCoat paint ceramicCoat chrome zinc blackZinc bareSteel brass vinyl rubber uhmw gripTape` (a few pieces add their own, see [CONVENTIONS.md](CONVENTIONS.md)).

```js
import { build } from './src/assets/olympic-flat-bench/index.js';
import { applyFinish, getFinish } from './src/core/finish.js';

const bench = build( { finish: 'Stealth Black' } );               // preset at build time
applyFinish( bench, { frame: '#c4471c', metal: 'brass' } );       // live: colours change in place
applyFinish( bench, { preset: 'Platinum / Navy' } );              // or switch preset
getFinish( bench );                                                // { frame: { type, color }, ... }
```

Presets: Stealth Black, Platinum / Navy, Platinum / Black, Red / Black, White / Grey, Raw Steel, Competition (`src/core/finish-presets.js`).

## Moving parts

Moving parts are declared in each piece's `meta.json` under `controls`. A control marked `live` has a setter on `group.userData` that moves the part without rebuilding anything, so it is cheap enough to call every frame:

```js
const lat = build( {} );          // src/assets/lat-pulldown
lat.userData.setPull( 0.6 );      // 0 = at rest, 1 = full pull; the weight stack follows
```

Other controls are build options (units, detail level, style) and rebuild the piece. [CONVENTIONS.md](CONVENTIONS.md) documents controls, finishes, anchors for loading plates and the shared kits.

## Stills and motion

```bash
npx playwright install chromium     # once
npm run stills -- --asset power-rack --label demo
npm run stills -- --asset lat-pulldown --label pulled --opt pull=1 --views side
```

`tools/render-stills.mjs` starts its own Vite server, opens headless Chromium and writes `renders/<asset>/<label>/<env>-<view>.png`. It fails on a blank or black frame. `--opt key=value` sets build options and control values. `tools/render-motion.mjs` renders short clips of the moving parts and `tools/render-demo.mjs` renders the showreel frame by frame (both need `ffmpeg`). Their pages, `motion.html` and `demo.html`, and `scene.html` (a warehouse gym with the pieces placed in it) are development pages: open them through `npm run dev`, they are not part of the single-file build.

## Checks

```bash
npm run check:geometry      # watertight, winding, volume of the geometry kit
npm run check:finish        # finish slots, types and live changes on every piece
npm run check:mechanisms    # every control of every moving machine moves the right parts; arms, stacks and cables sweep clear
npm run check:fit           # bars on rests, plates on sleeves, collars, racks
```

The checks start their own server and headless Chromium where they need one.

## Project layout

```
index.html, motion.html,
demo.html                  viewer, motion viewer, showreel page
src/main.js                viewer UI, URL parameters, scripting API (window.__gym)
src/core/                  viewer, environments, post chain, camera views, finish system, bar fitting
src/materials/             material factories: powder coat, paint, chrome, zinc, rubber, knurl, gym floor
src/shaders/               shader injection helpers and GLSL library
src/geometry/              tubes, plates, lathe parts, bolts, nuts, washers, weld beads
src/assets/                registry (index.js) + one folder per piece (index.js, meta.json)
src/assets/_shared/        kits shared by pieces: lever arms, weight stacks, cables, plate loading
src/motion/, src/demo/     motion rigs, showreel timeline
tools/                     stills, motion, demo and finish-matrix renderers, the check scripts
concepts/                  AI-generated look references (not pictures of real products), see concepts/README.md
docs/images/, docs/thumbs/   the gallery stills and their thumbnails
CONVENTIONS.md             units, axes, piece layout, controls, finishes
EQUIPMENT.md               every piece, its size and what moves
```

## Licence

[MIT](LICENSE). The code, the models, the AI-generated pictures in `concepts/` and the stills in `docs/` are all released under the same licence.
