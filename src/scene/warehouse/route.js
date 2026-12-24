// The tour's camera route (data). The maths is in src/tour/camera.js.
import { SLOTS } from './layout.js';

// The tour is timed in bars at 110 BPM: one bar = 2.1818 s. Bar 2 = through the door, bar 38 = the sign.
const BAR = 240 / 110;

// x east, y up, z south. Way points with t are timing marks; the others only shape the path.
export const FILM = {
	duration: 84,
	path: [
		{ t: 0, p: [ - 16.4, 1.5, 21.5 ], note: 'yard, moving' },
		{ p: [ - 16.6, 1.7, 14.5 ] },
		{ t: 2 * BAR, p: [ - 16.6, 1.75, 11.4 ], note: 'inside' },
		{ p: [ - 16.3, 1.6, 7.2 ] },
		{ t: 9.8, p: [ - 14.4, 1.5, 3.8 ], note: 'cross aisle' },
		{ p: [ - 9.5, 1.45, 3.45 ] },
		{ p: [ - 3.0, 1.5, 3.55 ] },
		{ t: 19.6, p: [ 4.6, 1.55, 3.9 ], note: 'end of the leg rows' },
		{ p: [ 7.6, 1.6, 5.0 ] },
		{ p: [ 9.8, 1.6, 6.0 ] },
		{ t: 24.9, p: [ 11.95, 1.6, 5.6 ], note: 'stretch + reception' },
		{ p: [ 12.0, 1.55, 4.0 ] },
		{ p: [ 11.0, 1.45, 3.3 ] },
		{ t: 30.0, p: [ 9.6, 1.4, 2.65 ], note: 'small kit on the plinth' },
		{ p: [ 9.15, 1.4, 1.0 ] },
		{ t: 32.4, p: [ 9.0, 1.45, - 0.6 ], note: 'into the machine aisle' },
		{ p: [ 6.6, 1.45, - 1.85 ] },
		{ t: 39.1, p: [ - 2.2, 1.5, - 1.8 ], note: 'machine aisle' },
		{ p: [ - 8.0, 1.45, - 1.75 ] },
		{ t: 45.2, p: [ - 13.6, 1.5, - 2.0 ], note: 'end of the press row' },
		{ p: [ - 16.3, 1.5, - 2.75 ] },
		{ p: [ - 17.1, 1.5, - 5.0 ] },
		{ p: [ - 16.4, 1.55, - 7.2 ] },
		{ t: 51.1, p: [ - 14.4, 1.6, - 8.1 ], note: 'platforms, into the rack aisle' },
		{ p: [ - 9.0, 1.5, - 8.2 ] },
		{ p: [ - 2.0, 1.45, - 8.0 ] },
		{ t: 60.6, p: [ 5.0, 1.5, - 8.1 ], note: 'smith + cables' },
		{ p: [ 8.7, 1.5, - 7.0 ] },
		{ t: 65.8, p: [ 9.0, 1.5, - 2.6 ], note: 'dumbbells + mirror' },
		{ p: [ 9.1, 2.4, 1.6 ] },
		{ t: 71.2, p: [ 11.2, 4.7, 4.9 ], note: 'rise to the deck' },
		{ p: [ 14.4, 5.55, 5.5 ] },
		{ p: [ 16.9, 5.4, 2.9 ] },
		{ t: 77.4, p: [ 16.8, 5.4, - 2.4 ], note: 'cardio deck' },
		{ p: [ 15.9, 5.65, - 5.2 ] },
		{ p: [ 13.6, 5.65, - 6.0 ] },
		{ p: [ 11.4, 5.2, - 5.0 ] },
		{ t: 84, p: [ 9.0, 4.85, - 3.4 ], note: 'wide, the sign' },
	],
	// h = compass heading (0 north, 90 east, may go negative or past 360), p = tilt; held from t0 to t1
	aim: [
		{ t0: 0, t1: 2.0, h: 356, p: 3 },
		{ t0: 4.4, t1: 6.2, h: 328, p: - 3 }, // kettlebells, jammer, platforms, sign
		{ t0: 10.0, t1: 11.8, h: 412, p: - 7 }, // selectorized legs
		{ t0: 14.8, t1: 19.0, h: 482, p: - 7 }, // plate-loaded legs
		{ t0: 20.2, t1: 21.4, h: 492, p: - 8 }, // stretch, landmine
		{ t0: 23.4, t1: 24.2, h: 460, p: - 5 }, // reception, lockers
		{ t0: 30.8, t1: 30.9, h: 280, p: - 15 }, // small kit
		{ t0: 32.8, t1: 34.5, h: 236, p: - 8 }, // selectorized
		{ t0: 37.0, t1: 44.4, h: 301, p: - 7 }, // presses (colour change)
		{ t0: 45.9, t1: 47.7, h: 284, p: - 13 }, // platforms, sign
		{ t0: 54.4, t1: 56.3, h: 466, p: - 7 }, // through the racks to the benches
		{ t0: 58.6, t1: 60.8, h: 411, p: - 3 }, // racks, smith, cables
		{ t0: 63.4, t1: 66.0, h: 466, p: - 8 }, // dumbbells, mirror
		{ t0: 67.0, t1: 67.5, h: 478, p: - 5 }, // preacher, fixed bars
		{ t0: 70.4, t1: 71.6, h: 416, p: 1 }, // stair climbers, rising
		{ t0: 74.0, t1: 77.0, h: 366, p: - 6 }, // the deck
		{ t0: 81.6, t1: 84, h: 275, p: - 7 }, // the whole gym
	],
	smooth: { aim: 0.7 },
	lens: [ { t: 0, fov: 52 }, { t: 25.7, fov: 52 }, { t: 27.7, fov: 42 }, { t: 29.8, fov: 42 }, { t: 31.2, fov: 45.5 }, { t: 34.2, fov: 46 }, { t: 37, fov: 52 }, { t: 44.6, fov: 52 }, { t: 46.8, fov: 48.5 }, { t: 50, fov: 52 }, { t: 76, fov: 54 }, { t: 84, fov: 50 } ],
	titles: ( info ) => [
		{ kind: 'title', t0: 1.1, t1: 4.95, sub: `${info.pieces} pieces of gym equipment, built in code` },
	],
	// live colour change along the press row: west ahead of the camera, then back towards it
	sweep: {
		ids: SLOTS.filter( ( s ) => s.zone === 'plate-loaded' && s.pos[ 0 ] < - 2.6 && s.asset !== 'plate-tree' && s.asset !== 'iso-row' ).map( ( s ) => s.id ),
		preset: 'Platinum / Navy', soft: 0.35,
		out: { t0: 18 * BAR, t1: 18 * BAR + 1.7, x0: - 2.6, x1: - 14.2 }, back: { t0: 19.5 * BAR, t1: 19.5 * BAR + 1.6, x0: - 14.2, x1: - 2.6 },
	},
	door: 2 * BAR, // the camera crosses the door sill: a good place for a hit in the music
};
