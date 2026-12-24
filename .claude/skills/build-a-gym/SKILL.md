---
name: build-a-gym
description: Build a complete, furnished 3D gym from the GYM3D equipment catalogue - room, floor, light, equipment, weights, colours and camera shots - as one data file in src/gyms, then check it and render stills. Use for "make me a gym", "a 10 x 8 m hotel gym in navy", "lay out my home gym", "add a cable machine to my gym", "recolour the gym" or "show my gym from the door".
---

# Build a gym

From a request to a finished, checked gym. A gym is one file, `src/gyms/<name>.js`; the page `gym.html?gym=<name>` builds the room, the light and the equipment from it. You only write that file. Do not change the engine (`src/gym`) or the pieces (`src/assets`) to make a gym work.

## 1. Settle what is wanted
Needed: room size, what the gym is for, colours. Ask only for what is missing and cannot be chosen sensibly, in one message. Otherwise choose and say what you chose:

| Not said | Take |
| --- | --- |
| Room size | home 6 x 6, hotel 10 x 8, studio 14 x 10 (largest possible: 25 x 25 m) |
| Height | 2.75 m home, 3 m hotel, 3.7 m studio. A power rack needs 2.6 m, a cable column 2.9 m |
| Doors, windows | one door on the south wall, daylight from the same side |
| Pieces | see the mixes in step 3 |

## 2. Start the file
```
npm install
npm run new-gym -- <name> --size 10x8 --height 3
npm run new-gym -- <name> --from strength-studio      (or copy one of the examples)
```
The name uses small letters, digits and dashes. The starter is a working gym with every field explained; change it, do not start from an empty file. Read `src/gyms/strength-studio.js` once: it shows a finished layout.

## 3. Choose the pieces
Read the table in `EQUIPMENT.md`: id, size (width x depth x height) and moving parts. Use only ids that are in it. Options of a piece are the `controls` in `src/assets/<id>/meta.json`.

- **Home**: one rack, one bench, plates, dumbbells or kettlebells, one cardio piece.
- **Hotel**: 2-4 cardio, dumbbell rack with 1-2 adjustable benches, one cable machine (`functional-trainer`), mats, water, wipes. No loose barbells.
- **Physio, rehab**: open floor first; mats, foam rollers, bands, light dumbbells, one `functional-trainer`, one adjustable bench, one easy cardio piece. No loose barbells.
- **Strength**: racks in a row on platforms, dumbbell wall, plate-loaded machines, a tree for plates.
- Count: 1 piece per 3 to 6 m2 of floor. An emptier room with clear ways looks better than a full one.

## 4. Place them
Metres. `[ 0, 0 ]` is the middle of the floor, x runs east, z runs south. `pos` is the middle of the piece's footprint.

| Against the wall | rot | the coordinate towards the wall |
| --- | --- | --- |
| north | 0 | z = -width/2 + depth/2 + 0.08 |
| south | 180 | z = width/2 - depth/2 - 0.08 |
| west | 90 | x = -length/2 + depth/2 + 0.08 |
| east | -90 | x = length/2 - depth/2 - 0.08 |

The front is the side a person walks up to; on cardio it is the end with the console, so the user looks the way of `rot`: a treadmill that looks out of the south window has rot 0. A bench on its own may face any way; in front of a dumbbell rack, turn it so that the user sits with the rack within reach and looks into the room or the mirror. `depth` is the second number of the size. A piece turned by 90 or -90 takes its width along z.

| Leave free | Metres |
| --- | --- |
| Walkway between two rows, and from the door to every piece | 0.9 at least, 1.2 is comfortable |
| Between machines side by side | 0.5 to 0.8 |
| Centre to centre of racks in a row (the bar is 2.2 m long) | 2.8 to 3.0 |
| In front of a dumbbell rack, before the first bench | 1.0 |
| In front of a cable machine | 1.5 |
| Behind a treadmill | 1.5 |
| Behind a rower, in front of a bench | 0.6 |

Heavy pieces go along the walls, open floor in the middle, cardio towards the windows. Mirrors go behind the dumbbells, `sill` above the rack (about 1.0 m), and end before the next tall machine. Keep racks, tall machines and mirrors away from windows and doors. Put rubber under free weights, a platform under each rack (2.5 x 3.1 m), turf as a lane at least 1.5 m wide.

Floor pieces that stand at a wall (`cleaning-station`, `mats`) follow the table above. Wall pieces (`band-board`, `foam-rollers`, `water-fountain`) and ceiling pieces (`speakers`, `hvls-fan`, 7.3 m wide) find their own height; you give the position at the wall.

## 5. Load them
Equipment that takes weights is shown loaded.
- `load: 'ready'` puts the usual bar and plates on: racks, olympic benches, Smith machine, leg press, hack squat, iso-lateral machines, plate tree, lifting platform.
- Your own: `load: [ { mounts: [ 'peg-1-left', 'peg-1-right' ], plates: [ 20, 15 ], units: 'kg', material: 'bumper' } ]`. A wrong mount name is answered with the real ones.
- Bar: `bar: { asset: 'olympic-barbell', plates: [ 20, 10 ] }` (per side, inside first). `rest: 'jcup-8'` chooses the height in a rack. `bar: false` leaves it out.
- Meant to be empty: `empty: true`.

## 6. Colour and light
- `theme` is a preset (`Stealth Black`, `Platinum / Navy`, `Platinum / Black`, `Red / Black`, `White / Grey`, `Raw Steel`, `Competition`) or `{ preset, frame, upholstery, accent }` with your own colours. Plates, bars and bells keep their own; give a slot its own `finish` to change one piece.
- One strong colour is enough: repeat the pad colour in the lower wall (`dado`) and keep the rest neutral. The room brings colour out, so choose strong and dark colours greyer and one step darker than you want to see them: navy `#1d2a40`, green `#2b3a34`, red `#7a1a1c`, brick `#6a5448`. Choose pale colours greyer but as light as you want them, or they turn out too deep: sage `#9aa890`.
- `mood`: `day` (sun through the largest opening), `bright` (even, commercial), `evening` (dim and warm, good with `strips`).

## 7. Check, look, fix
```
npm run check:gym -- <name> --map
```
Errors (unknown piece or option, through a wall, in another piece) must be gone. The message says how far to move. Read the warnings: narrow ways and empty machines are usually real mistakes. The map shows the room as text with the walkways dotted.
```
npm run gym:stills -- <name>
```
This writes one picture per shot and `plan.png` to `renders/gyms/<name>/`. **Open every picture and look at it**, the plan first (orange boxes are the pieces, the tick shows the way they face):
- Does every piece face the room, and does the user of each machine have space?
- Is something large blocking a shot, or cut off at the edge? Move the camera, not the gym. A good shot stands in a corner or a doorway at 1.5 to 1.7 m, looks at 0.8 to 1.0 m, `fov` 55 to 70.
- Is a wall bare, or a corner crammed? Are the colours what was asked for?
- Fix, check, render again. Two or three rounds are normal. `--shots wide` renders one shot only.

The first render takes a minute or two, longer without a graphics card.

## 8. Hand over
Say: the file, how to open it (`npm run dev`, then `http://localhost:5173/gym.html?gym=<name>`), the check result, the stills, what you chose yourself, and remaining warnings. Mention **Edit** in the page: click a piece, arrow keys move it, R turns it, **Copy layout** gives the new `equipment` list for the file.

## The data file
```js
export default {
	name: 'Hotel gym',
	room: {
		length: 10, width: 8, height: 3,                 // east-west, north-south, up
		walls: { look, color, dado: { height, color }, north: { look, color } },  // look: plaster block brick panel
		floor: 'concrete',                               // concrete rubber wood, or { look, color }
		ceiling: 'tiles',                                // plaster tiles joists black, or { look, color }
		doors: [ { wall: 'south', at: 0, width: 1, height: 2.1, kind: 'glass' } ],   // solid glass garage (open: 0 .. 1)
		windows: [ { wall: 'south', at: 3, width: 2, height: 1.2, sill: 1 } ],       // at: middle of the opening along the wall, 0 = middle of the wall; x on north and south walls, z on east and west
		mirrors: [ { wall: 'east', at: 0, width: 3, height: 1.6, sill: 1 } ],
		strips: [ { wall: 'north', y: 2.6, color: '#fff1dc', from: -4, to: 4 } ],    // light lines
		lights: { rows: 3 },                             // or false, or [ [ x0, z0, x1, z1 ], ... ]
	},
	zones: [ { floor: 'rubber', rect: [ x0, x1, z0, z1 ], color } ],                 // rubber platform turf wood; turf has lane lines unless lines: false
	theme: 'Platinum / Navy',
	mood: 'day',
	equipment: [ {
		asset: 'power-rack', pos: [ x, z ], rot: 0,      // the three every piece has
		options: { }, finish: { frame: '#c4471c' },      // of this piece only
		load: 'ready', bar: { }, empty: false,
		anim: true,                                      // let it run; or the key of one control
		y: 0,                                            // height, only to override the automatic one
		id: 'my rack',                                   // name used in messages
	} ],
	shots: { wide: { pos: [ x, y, z ], look: [ x, y, z ], fov: 62, label: 'From the door' } },
};
```
