// GYM3D demo reel: the edit as DATA. Every time is in BEATS of the music grid (src/demo/beats.js),
// so a new track re-times the whole reel with no edits here. A late piece slots in by adding one
// shot entry (or flipping `pending` off); shots are laid end to end in order.
//
// Shot fields (all beat values are RELATIVE to the shot's own first beat):
//   id, label          '<shot>' burn-in id (previews) and the on-screen piece name (plain bold upright)
//   asset, options     src/assets id + build() options (control values for non-live controls too)
//   bar                'mens20' | 'womens15': put the barbell on the host's default bar rest (core/fit.js)
//   beats              length in beats (4 = one bar); `at` (absolute beat) is optional: default = end of previous
//   gymAt              beat of the hard cut STUDIO -> GYM FLOOR (null = whole shot in `env`, default studio)
//   env                starting env (default 'studio')
//   spin               { angle, speed, atBeat }: the turntable shows `angle` (deg, 0 = front-on) at beat atBeat
//                        (default: the env cut, else 0) and turns at `speed` deg/s - straight through the env cut.
//                        { start, speed } = angle at the shot's first frame. ±35-60 deg reads best (3/4 views).
//   frame              { elev: deg, margin: fit multiplier (1 = swept volume just fits), lookY: 0..1 of the
//                        height, push: fractional dolly-in over the shot, shiftX: frame-widths to slide the subject }
//   finish             starting finish: preset name | 'Default' | finish spec
//   finishes           [{ at, preset }] on-beat finish swaps (hard switch on the beat frame)
//   set                { controlKey: value } held from the first frame (live setters / rebuild options)
//   motion             [{ key, from, to, v, ease }] live control moves: from beat `from` to beat `to` the control
//                        eases to v (ease: 'inOut' | 'out' | 'in' | 'linear' | 'snap')
//   plates             [{ at, mount: 'left'|'right'|'both'|<horn>|[<horn>, ...], weights: [45], slide: 0.5 }] each plate
//                        slides on along its sleeve and seats ON beat `at` (slide = beats of travel)
//   labelAt            beat the label appears (default 0); labels stay to the shot's end
//   labelGroup         shared label for a run of short shots (e.g. 'Olympic Bench'): it stays up while `label`
//                        (the suffix: 'Flat', 'Incline') swaps per shot - keeps the 0.375 s/word reading rule
//   pending            true = not built yet: skipped (kept so the edit plan reads in one place)
//
// Cards: { from, to (absolute beats), text, sub } drawn over the live shots underneath.

/** The ~8-10 s mechanics test - title, turntable, studio->gym cut, finish swap, smith bar on beats, plates, labels. */
export const TEST = {
	name: 'test',
	title: { from: 0, to: 6, text: 'GYM3D', sub: 'open-source three.js gym equipment' },
	shots: [
		{
			// title over the studio spin; cut to the gym UNDER the title on beat 4; plates seat on 6, 6.5, 7
			// once the title clears; finish swap on 8
			id: 'T01', label: 'Power Rack', asset: 'power-rack', bar: 'mens20', beats: 10, labelAt: 6,
			gymAt: 4, spin: { angle: - 100, speed: 20 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0.06 },
			finish: 'Default', finishes: [ { at: 8, preset: 'Competition' } ],
			plates: [ { at: 6, mount: 'both', weights: [ 45 ] }, { at: 6.5, mount: 'both', weights: [ 45 ] }, { at: 7, mount: 'both', weights: [ 25 ] } ],
		},
		{
			// plates seat on 1, the bar rides down / up / down onto beats 2, 3, 4, gym on 2, finish swap on 3
			id: 'T02', label: 'Smith Machine', asset: 'smith-machine', beats: 4,
			gymAt: 2, spin: { angle: - 45, speed: 20 }, frame: { elev: 12, margin: 0.98, lookY: 0.47, push: 0.06 },
			finish: 'Default', finishes: [ { at: 3, preset: 'Red / Black' } ],
			set: { barRotation: 'free', barHeight: 0.62 },
			motion: [
				{ key: 'barHeight', from: 1.4, to: 2, v: 0.16, ease: 'inOut' },
				{ key: 'barHeight', from: 2.4, to: 3, v: 0.62, ease: 'inOut' },
				{ key: 'barHeight', from: 3.4, to: 4, v: 0.16, ease: 'inOut' },
			],
			plates: [ { at: 1, mount: 'both', weights: [ 45 ] } ],
		},
	],
};

/** Style frames: one shot per piece; stills render each at one angle in BOTH envs. */
export const STYLE = {
	name: 'style',
	shots: [
		{
			id: 'SF1', label: 'Power Rack', asset: 'power-rack', bar: 'mens20', beats: 4, gymAt: 2,
			spin: { angle: - 42, speed: 24 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0 },
			plates: [ { at: - 1, mount: 'both', weights: [ 45 ] }, { at: - 1, mount: 'both', weights: [ 45 ] }, { at: - 1, mount: 'both', weights: [ 25 ] } ],
		},
		{
			id: 'SF2', label: 'Smith Machine', asset: 'smith-machine', beats: 4, gymAt: 2,
			spin: { angle: - 36, speed: 24 }, frame: { elev: 12, margin: 0.98, lookY: 0.47, push: 0 },
			set: { barRotation: 'free', barHeight: 0.55 },
			plates: [ { at: - 1, mount: 'both', weights: [ 45 ] }, { at: - 1, mount: 'both', weights: [ 25 ] } ],
		},
		{
			id: 'SF3', label: 'Cable Crossover', asset: 'cable-crossover', beats: 4, gymAt: 2,
			spin: { angle: - 32, speed: 24 }, frame: { elev: 11, margin: 0.96, lookY: 0.47, push: 0 },
			set: { pullBoth: 0.55 },
		},
		{
			// new pieces with real plates (plate-loading.js): leg press sled horns, plate tree horns
			id: 'SF4', label: 'Leg Press', asset: 'leg-press-45', beats: 4, gymAt: 2,
			spin: { angle: - 50, speed: 24 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0 },
			set: { handles: 'released', sledTravel: 0.4 },
			plates: [ { at: - 1, mount: [ 'sled-1', 'sled-2' ], weights: [ 45, 45 ] } ],
		},
		{
			id: 'SF5', labelGroup: 'Free Weights', label: 'Plate Tree', asset: 'plate-tree', beats: 4, gymAt: 2,
			spin: { angle: - 35, speed: 24 }, frame: { elev: 14, margin: 1.0, lookY: 0.47, push: 0 },
			plates: [ { at: - 1, mount: 'horn-1', weights: [ 45 ] }, { at: - 1, mount: 'horn-3', weights: [ 45 ] }, { at: - 1, mount: 'horn-4', weights: [ 25 ] }, { at: - 1, mount: 'horn-2', weights: [ 10 ] } ],
		},
	],
};

/**
 * The 60 s reel (`reel`): 22 bars = 88 beats at
 * 85 BPM = 62.1 s, exactly the music window. 17 shots / 19 catalogue pieces (barbell with
 * the rack + benches, dumbbells in their rack). Rack 3 bars; smith, leg press, crossover 2 bars; every other
 * piece 1 bar. EVERY piece change is on a bar line (layout() checks it). Each piece opens in the STUDIO and
 * hard-cuts to the GYM mid-spin; heroes open in a lighter finish and swap to darker / colour finishes on
 * beats; all 7 house presets appear. Runs (Benches, Plate-Loaded, Free Weights) share one group label.
 * 1-bar grammar: cut on the bar line, gym on beat 2, finish swap on beat 3, mechanism hits on the beats.
 */
const reps = ( key, beats, hi, lo, step = 2 ) => beats.flatMap( ( k ) => [
	{ key, from: k, to: k + step / 2, v: hi, ease: 'inOut' },
	{ key, from: k + step / 2, to: k + step, v: lo, ease: 'inOut' },
] );
const snaps = ( key, list ) => list.map( ( [ k, v ] ) => ( { key, from: k, to: k + 0.01, v, ease: 'snap' } ) );
const SPIN1 = { angle: - 42, speed: 22 }; // 1-bar shots: -55 deg at the cut in, -42 at the gym cut, -9 at the end
const F1 = { elev: 13, margin: 1.0, lookY: 0.47, push: 0.05 };

export const REEL = {
	name: 'reel',
	title: { from: 0, to: 6, text: 'GYM3D', sub: 'open-source three.js gym equipment' },
	// over the last shot (the final bar): title + sub land together-ish so the 4-word sub gets 2.5 s; the last
	// piece keeps its label under the card so every piece is named
	end: { text: 'GYM3D', sub: 'open-source three.js gym equipment', subDelay: 0.5, keepLabel: true, y: 0.36 },
	shots: [
		// bars 1-3 (beats 0-12): cold open under the title over the studio spin, gym on 4 (under the title),
		// plates seat 6 / 6.5 / 7 as the title clears, the drop on 8 = Red / Black, Competition on 10
		{
			id: 'S01', label: 'Power Rack', asset: 'power-rack', bar: 'mens20', beats: 12, labelAt: 6, gymAt: 4,
			spin: { angle: - 100, speed: 20 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0.08 },
			finish: 'Platinum / Black', finishes: [ { at: 8, preset: 'Red / Black' }, { at: 10, preset: 'Competition' } ],
			plates: [ { at: 6, mount: 'both', weights: [ 45 ] }, { at: 6.5, mount: 'both', weights: [ 45 ] }, { at: 7, mount: 'both', weights: [ 25 ] } ],
		},
		// bars 4-5 (12-20): plates seat on 1 / 2, the bar rides down and up on every beat from 3, gym on 4, swap on 6
		{
			id: 'S02', label: 'Smith Machine', asset: 'smith-machine', beats: 8, gymAt: 4,
			spin: { angle: - 45, speed: 20 }, frame: { elev: 12, margin: 1.0, lookY: 0.47, push: 0.06 },
			finish: 'White / Grey', finishes: [ { at: 6, preset: 'Stealth Black' } ],
			set: { barRotation: 'free', barHeight: 0.62 },
			motion: [ 2, 3, 4, 5, 6, 7 ].map( ( k ) => ( { key: 'barHeight', from: k + 0.4, to: k + 1, v: k % 2 ? 0.62 : 0.16, ease: 'inOut' } ) ),
			plates: [ { at: 1, mount: 'both', weights: [ 45 ] }, { at: 2, mount: 'both', weights: [ 25 ] } ],
		},
		// bars 6-7 (20-28): 45s onto the sled horns on 1 / 1.5, the release handles swing open on 2 (sled machines
		// release first), sled reps hit 3-8, gym on 4, swap on 6
		{
			id: 'S03', label: 'Leg Press', asset: 'leg-press-45', beats: 8, gymAt: 4,
			spin: { angle: - 50, speed: 20 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0.06 },
			finish: 'Platinum / Navy', finishes: [ { at: 6, preset: 'Competition' } ],
			set: { handles: 'locked' },
			motion: [ ...snaps( 'handles', [ [ 2, 'released' ] ] ), ...reps( 'sledTravel', [ 2, 4, 6 ], 0.75, 0 ).map( ( m, i ) => ( i === 0 ? { ...m, from: 2.1 } : m ) ) ],
			plates: [ { at: 1, mount: [ 'sled-1', 'sled-2' ], weights: [ 45 ] }, { at: 1.5, mount: [ 'sled-1', 'sled-2' ], weights: [ 45 ] } ],
		},
		// bars 8-9 (28-36): left handle out + in, then the right, then both twice; gym on 4, swap on 6
		{
			id: 'S04', label: 'Cable Crossover', asset: 'cable-crossover', beats: 8, gymAt: 4,
			spin: { angle: - 32, speed: 20 }, frame: { elev: 11, margin: 1.0, lookY: 0.47, push: 0.05 },
			finish: 'White / Grey', finishes: [ { at: 6, preset: 'Red / Black' } ],
			motion: [ ...reps( 'pullL', [ 0, 4, 6 ], 0.8, 0.05 ), ...reps( 'pullR', [ 2, 4, 6 ], 0.8, 0.05 ) ],
		},
		// bar 10 (36-40): lat pulldown reps hit every beat, gym on 2, swap on 3
		{
			id: 'S05', label: 'Lat Pulldown', asset: 'lat-pulldown', beats: 4, gymAt: 2, spin: { angle: - 40, speed: 22 }, frame: F1,
			finish: 'Default', finishes: [ { at: 3, preset: 'Stealth Black' } ],
			motion: reps( 'pull', [ 0, 2 ], 1, 0 ),
		},
		// bars 11-14 (40-56): BENCHES run, one group label. The olympic benches carry the bar and a plate per side
		// seats on beat 1
		{ id: 'S06', labelGroup: 'Benches', label: 'Olympic Flat', asset: 'olympic-flat-bench', bar: 'mens20', beats: 4, gymAt: 2,
			spin: SPIN1, frame: F1, finish: 'White / Grey', finishes: [ { at: 3, preset: 'Platinum / Navy' } ],
			plates: [ { at: 1, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'S07', labelGroup: 'Benches', label: 'Olympic Incline', asset: 'olympic-incline-bench', bar: 'mens20', beats: 4, gymAt: 2,
			spin: SPIN1, frame: F1, finish: 'Default', finishes: [ { at: 3, preset: 'Red / Black' } ],
			plates: [ { at: 1, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'S08', labelGroup: 'Benches', label: 'Olympic Decline', asset: 'olympic-decline-bench', bar: 'mens20', beats: 4, gymAt: 2,
			spin: SPIN1, frame: F1, finish: 'Raw Steel', finishes: [ { at: 3, preset: 'Competition' } ],
			plates: [ { at: 1, mount: 'both', weights: [ 45 ] } ] },
		// the back snaps to a new angle on every beat
		{ id: 'S09', labelGroup: 'Benches', label: 'Adjustable', asset: 'adjustable-bench', beats: 4, gymAt: 2,
			spin: { angle: - 50, speed: 22 }, frame: { ...F1, elev: 14, margin: 1.05 }, finish: 'Default', finishes: [ { at: 3, preset: 'White / Grey' } ],
			set: { backAngle: 0 }, motion: snaps( 'backAngle', [ [ 1, 30 ], [ 2, 60 ], [ 3, 75 ] ] ) },
		// bars 15-18 (56-72): PLATE-LOADED run. Hack squat: 45s slide onto the sled horns, the handles release on 1,
		// sled reps hit 2 / 3 / 4. Lever machines: a 45 per arm seats on 0.5 / 1, then one arm, then the other
		{ id: 'S10', labelGroup: 'Plate-Loaded', label: 'Hack Squat', asset: 'hack-squat', beats: 4, gymAt: 2,
			spin: { angle: - 50, speed: 22 }, frame: F1, finish: 'Default', finishes: [ { at: 3, preset: 'Red / Black' } ],
			set: { handles: 'locked' },
			motion: [ ...snaps( 'handles', [ [ 1, 'released' ] ] ), { key: 'sledTravel', from: 1.1, to: 2, v: 0.7, ease: 'inOut' },
				{ key: 'sledTravel', from: 2, to: 3, v: 0, ease: 'inOut' }, { key: 'sledTravel', from: 3, to: 4, v: 0.7, ease: 'inOut' } ],
			plates: [ { at: 0.5, mount: [ 'sled-1', 'sled-2' ], weights: [ 45 ] }, { at: 1, mount: [ 'sled-1', 'sled-2' ], weights: [ 45 ] } ] },
		{ id: 'S11', labelGroup: 'Plate-Loaded', label: 'Iso Row', asset: 'iso-row', beats: 4, gymAt: 2,
			spin: { angle: - 50, speed: 22 }, frame: F1, finish: 'Platinum / Navy', finishes: [ { at: 3, preset: 'Competition' } ],
			motion: [ ...reps( 'armLeft', [ 1 ], 0.9, 0 ), ...reps( 'armRight', [ 2 ], 0.9, 0 ) ],
			plates: [ { at: 0.5, mount: 'arm-left', weights: [ 45 ] }, { at: 1, mount: 'arm-right', weights: [ 45 ] } ] },
		{ id: 'S12', labelGroup: 'Plate-Loaded', label: 'Iso Bench', asset: 'iso-bench-press', beats: 4, gymAt: 2,
			spin: { angle: - 50, speed: 22 }, frame: F1, finish: 'White / Grey', finishes: [ { at: 3, preset: 'Red / Black' } ],
			motion: [ ...reps( 'armLeft', [ 1 ], 0.9, 0 ), ...reps( 'armRight', [ 2 ], 0.9, 0 ) ],
			plates: [ { at: 0.5, mount: 'arm-left', weights: [ 45 ] }, { at: 1, mount: 'arm-right', weights: [ 45 ] } ] },
		{ id: 'S13', labelGroup: 'Plate-Loaded', label: 'Iso Shoulder', asset: 'iso-shoulder-press', beats: 4, gymAt: 2,
			spin: { angle: - 50, speed: 22 }, frame: F1, finish: 'Raw Steel', finishes: [ { at: 3, preset: 'Stealth Black' } ],
			motion: [ ...reps( 'armLeft', [ 1 ], 0.9, 0 ), ...reps( 'armRight', [ 2 ], 0.9, 0 ) ],
			plates: [ { at: 0.5, mount: 'arm-left', weights: [ 45 ] }, { at: 1, mount: 'arm-right', weights: [ 45 ] } ] },
		// bars 19-21 (72-84): FREE WEIGHTS. Dumbbell heads recolour on the beats, the plate line-up recolours,
		// plates seat on the tree's horns on the half beats
		{ id: 'S14', labelGroup: 'Free Weights', label: 'Dumbbells', asset: 'dumbbell-rack', beats: 4, gymAt: 2,
			spin: { angle: - 36, speed: 22 }, frame: { ...F1, elev: 16 }, finish: 'Default',
			motion: snaps( 'headColor', [ [ 1, 'red' ], [ 2, 'blue' ], [ 3, 'grey' ] ] ) },
		{ id: 'S15', labelGroup: 'Free Weights', label: 'Iron Plates', asset: 'iron-plates', options: { set: 'lineup' }, beats: 4, gymAt: 2,
			spin: { angle: - 30, speed: 24 }, frame: { elev: 14, margin: 1.0, lookY: 0.47, push: 0.03 },
			motion: snaps( 'plateColor', [ [ 1, 'coded' ], [ 3, 'red' ] ] ) },
		{ id: 'S16', labelGroup: 'Free Weights', label: 'Plate Tree', asset: 'plate-tree', beats: 4, gymAt: 2,
			spin: { angle: - 35, speed: 22 }, frame: { elev: 14, margin: 1.0, lookY: 0.47, push: 0.04 },
			finish: 'Default', finishes: [ { at: 3, preset: 'Competition' } ],
			plates: [ { at: 0.5, mount: 'horn-1', weights: [ 45 ] }, { at: 1, mount: 'horn-3', weights: [ 45 ] }, { at: 1.5, mount: 'horn-4', weights: [ 25 ] }, { at: 2.5, mount: 'horn-2', weights: [ 10 ] } ] },
		// bar 22 (84-88): lifting platform under the end card (card in the upper half, the platform framed low)
		{
			id: 'S17', label: 'Lifting Platform', asset: 'lifting-platform', beats: 4, gymAt: 2,
			spin: { angle: - 30, speed: 16 }, frame: { elev: 24, margin: 1.0, lookY: 0.47, push: 0.03, shiftY: 0.42 },
			finish: 'Platinum / Black',
		},
	],
};

/**
 * Reel 4 (`reel4`): faster, mix-and-match. 26 bars at ~110 BPM. Cuts on beats and half-beats, flash bursts of 1/8-beat shots, grid walls, line-ups, flat-lays,
 * finish flicks, match cuts. This timeline covers bars 1-9 (beats 0-36).
 * Shot kinds: (none) = one piece as in `reel` | 'grid' = mosaic wall | 'scene' = several pieces in one scene (main.js).
 */
const P7 = [ 'Stealth Black', 'Platinum / Navy', 'Red / Black', 'White / Grey', 'Competition', 'Platinum / Black', 'Raw Steel' ];
const T = ( asset, label, extra = {} ) => ( { asset, label, ...extra } );
// the WALL: every finished piece, one row per family (rows read left to right)
const WALL = [
	// row 1: racks + big machines
	T( 'power-rack', 'Power Rack' ), T( 'smith-machine', 'Smith' ), T( 'cable-crossover', 'Crossover' ), T( 'lat-pulldown', 'Lat Pulldown' ),
	T( 'leg-press-45', 'Leg Press' ), T( 'hack-squat', 'Hack Squat', { set: { load: 'working' } } ), T( 'lifting-platform', 'Platform' ),
	T( 'plate-tree', 'Plate Tree', { set: { load: 'catalogue' } } ),
	// row 2: plate-loaded levers
	T( 'iso-row', 'Iso Row', { set: { load: 1 } } ), T( 'iso-bench-press', 'Iso Bench', { set: { load: 1 } } ), T( 'iso-shoulder-press', 'Iso Shoulder', { set: { load: 1 } } ),
	T( 'iso-incline-press', 'Iso Incline', { set: { load: 1 } } ), T( 'iso-decline-press', 'Iso Decline', { set: { load: 1 } } ), T( 'iso-high-row', 'Iso High Row', { set: { load: 1 } } ),
	T( 'iso-front-pulldown', 'Front Pulldown', { set: { load: 1 } } ), T( 'pendulum-squat', 'Pendulum', { set: { load: 'working' } } ),
	// row 3: benches + cardio (running)
	T( 'olympic-flat-bench', 'Flat Bench' ), T( 'olympic-incline-bench', 'Incline Bench' ), T( 'olympic-decline-bench', 'Decline Bench' ), T( 'adjustable-bench', 'Adjustable', { set: { backAngle: 45 } } ),
	T( 'treadmill', 'Treadmill', { set: { speed: 8 }, loop: [ 'beltPhase' ] } ), T( 'rower', 'Rower', { set: { strokeRate: 28 }, loop: [ 'stroke' ] } ),
	T( 'air-bike', 'Air Bike', { set: { cadence: 80 }, loop: [ 'crank' ] } ), T( 'stair-climber', 'Stair Climber', { set: { stepRate: 90 }, loop: [ 'stairPhase' ] } ),
	// row 4: bars (safety squat, multi-grip, technique, storage)
	T( 'olympic-barbell', 'Barbell' ), T( 'ez-curl-bar', 'EZ Bar' ), T( 'trap-bar', 'Trap Bar', { set: { load: 'kg:20' } } ), T( 'safety-squat-bar', 'Safety Squat Bar' ),
	T( 'multi-grip-bar', 'Multi-Grip Bar' ), T( 'technique-bar', 'Technique Bar' ), T( 'fixed-barbells', 'Fixed Barbell' ), T( 'fixed-barbell-rack', 'Barbell Tree' ),
	// row 5: storage, dumbbells, plates, collars
	T( 'barbell-storage', 'Bar Storage', { set: { load: 'showcase' } } ), T( 'dumbbells', 'Dumbbell' ), T( 'dumbbell-rack', 'Dumbbell Rack' ), T( 'iron-plates', 'Iron Plate' ),
	T( 'bumper-plates', 'Bumper' ), T( 'change-plates', 'Change Plates', { set: { set: 'pairs' } } ), T( 'collars', 'Collars', { set: { set: 'trio' } } ), T( 'bumper-rack', 'Bumper Rack' ),
];
const ISO7 = [ 'iso-row', 'iso-bench-press', 'iso-shoulder-press', 'iso-incline-press', 'iso-decline-press', 'iso-high-row', 'iso-front-pulldown' ];
const BENCH_SPIN = { start: - 62, speed: 34 }; // shared by the bench match-cut chain (spinFrom V06)
const flash = ( id, asset, focus, extra = {} ) => ( { id, asset, beats: 0.125, spin: { start: - 50 + 40 * ( id.charCodeAt( id.length - 1 ) % 3 ), speed: 70 },
	frame: { elev: 14, margin: 0.42, focus, push: 0 }, ...extra } );

export const REEL4 = {
	name: 'reel4',
	barLines: false, // cuts on beats and half-beats
	title: { from: 8, to: 14, text: 'GYM3D', sub: 'open-source three.js gym equipment' },
	shots: [
		// bars 1-3 (0-12): the WALL builds tile by tile through the 2 quiet bars (first tile on frame 0), every tile
		// turning; the drop (8) slams the title on and a finish wave sweeps the wall diagonally on every beat
		{ id: 'V01', kind: 'grid', beats: 12, cols: 8, rows: 5, gap: 6, tiles: WALL, // 40 pieces
			spin: { start: - 38, speed: 34, spread: 60 }, frame: { elev: 16, margin: 1.0, lookY: 0.47, push: 0.04 }, env: 'studio',
			build: { from: 0, to: 7.5, curve: 0.8, step: 0.125 }, // a tile every ~4 f at the start
			waves: [ { from: 8, to: 12, every: 0.125, lag: 1, hold: 8, presets: P7, offset: true } ] },
		// bar 4 (12-16): power rack hero, plates slam 45 / 45 / 25 under the title, gym on 14, swap on 15
		{ id: 'V02', label: 'Power Rack', asset: 'power-rack', bar: 'mens20', beats: 4, labelAt: 2, gymAt: 2,
			spin: { angle: - 55, speed: 30 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0.08 },
			finish: 'Platinum / Black', finishes: [ { at: 3, preset: 'Red / Black' } ],
			plates: [ { at: 0.5, mount: 'both', weights: [ 45 ] }, { at: 1, mount: 'both', weights: [ 45 ] }, { at: 1.5, mount: 'both', weights: [ 25 ] } ] },
		// bar 5 (16-19.5): FINISH FLICK, the smith through all 7 house finishes on the 8ths, bar reps on the beats
		{ id: 'V03', label: 'Smith Machine', asset: 'smith-machine', beats: 3.5, gymAt: 2,
			spin: { angle: - 45, speed: 26 }, frame: { elev: 12, margin: 1.0, lookY: 0.47, push: 0.06 },
			finish: 'White / Grey', finishes: P7.filter( ( p ) => p !== 'White / Grey' ).map( ( preset, k ) => ( { at: 0.5 + 0.5 * k, preset } ) ),
			set: { barRotation: 'free', barHeight: 0.62 },
			motion: [ 0, 1, 2 ].map( ( k ) => ( { key: 'barHeight', from: k + 0.4, to: k + 1, v: k % 2 ? 0.62 : 0.16, ease: 'inOut' } ) ),
			plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		// 19.5-20: FLASH burst, 4 macro details x 1/8 beat
		flash( 'V04a', 'leg-press-45', [ 0.85, 0.62, 0.45 ], { finish: 'Red / Black' } ),
		flash( 'V04b', 'dumbbell-rack', [ 0.5, 0.75, 0.6 ], { set: { headColor: 'blue' } } ),
		flash( 'V04c', 'plate-tree', [ 0.5, 0.72, 0.5 ], { set: { load: 'catalogue' }, finish: 'Competition' } ),
		flash( 'V04d', 'cable-crossover', [ 0.12, 0.92, 0.5 ], { finish: 'Platinum / Navy' } ),
		// bar 6 (20-24): ISO LINE-UP in the gym, one plate per arm, every machine its own finish; the camera tracks the
		// row while the arms rep in a wave on the half-beats
		{ id: 'V05', kind: 'scene', label: 'Iso Line-Up', beats: 4, env: 'gym', arrange: 'row', gap: 0.45,
			view: - 26, frame: { elev: 11, margin: 0.52, lookY: 0.66, push: 0.04 }, pan: [ - 3.4, 3.9 ],
			items: ISO7.map( ( asset, k ) => ( { asset, set: { load: 1 }, finish: P7[ k ],
				motion: [ { key: 'armsBoth', from: 0.25 + 0.45 * k, to: 0.75 + 0.45 * k, v: 0.9, ease: 'inOut' }, { key: 'armsBoth', from: 0.75 + 0.45 * k, to: 1.25 + 0.45 * k, v: 0, ease: 'inOut' } ] } ) ) },
		// bar 7 (24-28): BENCH MATCH CUTS, one beat each, the same angle and spin carried through, studio / gym flip
		{ id: 'V06', labelGroup: 'Benches', label: 'Flat', asset: 'olympic-flat-bench', bar: 'mens20', beats: 1, spin: BENCH_SPIN,
			frame: { elev: 14, margin: 1.0, lookY: 0.45, push: 0.03 }, finish: 'Red / Black', plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'V07', labelGroup: 'Benches', label: 'Incline', asset: 'olympic-incline-bench', bar: 'mens20', beats: 1, spinFrom: 'V06', env: 'gym',
			frame: { elev: 14, margin: 1.0, lookY: 0.45, push: 0.03 }, finish: 'Platinum / Navy', plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'V08', labelGroup: 'Benches', label: 'Decline', asset: 'olympic-decline-bench', bar: 'mens20', beats: 1, spinFrom: 'V06',
			frame: { elev: 14, margin: 1.0, lookY: 0.45, push: 0.03 }, finish: 'Competition', plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'V09', labelGroup: 'Benches', label: 'Adjustable', asset: 'adjustable-bench', beats: 1, spinFrom: 'V06', env: 'gym',
			frame: { elev: 14, margin: 1.05, lookY: 0.45, push: 0.03 }, finish: 'White / Grey', set: { backAngle: 0 }, motion: [ { key: 'backAngle', from: 0.5, to: 0.51, v: 60, ease: 'snap' } ] },
		// bar 8 (28-32): CARDIO side by side, all running, the camera drifts round
		{ id: 'V10', kind: 'scene', label: 'Cardio', beats: 4, env: 'gym', arrange: 'row', gap: 0.55,
			view: - 20, orbit: 7, frame: { elev: 12, margin: 0.98, lookY: 0.55, push: 0.08 },
			items: [
				{ asset: 'treadmill', set: { speed: 9 }, loop: [ 'beltPhase' ], finish: 'Red / Black' },
				{ asset: 'rower', set: { strokeRate: 30 }, loop: [ 'stroke' ], gap: 0.8, finish: 'White / Grey' },
				{ asset: 'air-bike', set: { cadence: 85 }, loop: [ 'crank' ], gap: 0.8, finish: 'Platinum / Navy' },
				{ asset: 'stair-climber', set: { stepRate: 100 }, loop: [ 'stairPhase' ], finish: 'Competition' },
			] },
		// bar 9 (32-36): FLAT-LAY, top-down on the gym floor: plates lie flat by family, collars + change plates,
		// each family drops in on a half-beat; the camera turns slowly overhead
		{ id: 'V11', kind: 'scene', label: 'Plates and Collars', beats: 4, env: 'gym', arrange: 'rows', gap: 0.18, rowGap: 0.22,
			view: - 8, orbit: 7, frame: { elev: 88, margin: 1.3, lookY: 0.5, push: 0.06 }, // no shiftY: an off-axis aim would swing round the orbit
			items: [
				{ asset: 'bumper-plates', set: { set: 'lineup' }, rot: [ - 90, 0, 0 ], row: 0, at: 0 },
				{ asset: 'iron-plates', set: { set: 'lineup', plateColor: 'coded' }, rot: [ - 90, 0, 0 ], row: 1, at: 0.5 },
				{ asset: 'change-plates', set: { set: 'lineup' }, rot: [ - 90, 0, 0 ], row: 2, at: 1 },
				{ asset: 'collars', set: { set: 'trio' }, row: 2, at: 1.5 },
				{ asset: 'dumbbells', row: 2, at: 2 },
			] },
	],
};

/**
 * Reel 5 (`reel5`): the full-length reel, built for fast, readable showreels. 26 bars = 104 beats at 110 BPM = 56.7 s. Bursts of details against
 * long holds, grids as short hits, match-cut families, near-still line-ups with a name under each piece, and one
 * rising camera over every piece on the floor before a short end card. Studio / gym alternates across the cuts.
 * macro(): frame.aimAt = the detail (m, in the piece's own space), frame.span = metres across the frame there.
 */
const macro = ( id, asset, beats, aimAt, span, start, extra = {} ) => ( { id, asset, beats, spin: { start, speed: extra.speed ?? 26 },
	frame: { elev: extra.elev ?? 12, aimAt, span, push: 0.06 }, ...extra } );
const COLD = [
	// [ id, asset, aim, span, start angle, extra ]: the cold open, then the same eight again as the reprise
	[ 'olympic-flat-bench', [ 0.86, 1.1, - 0.4 ], 1.25, - 60, { bar: 'mens20', finish: 'Red / Black' } ],
	[ 'cable-crossover', [ - 1.45, 2.02, 0.13 ], 0.95, 30, { finish: 'White / Grey', env: 'gym', elev: 4 } ],
	[ 'air-bike', [ 0, 0.56, 0.32 ], 1.05, - 58, { set: { cadence: 80 }, loop: [ 'crank' ], finish: 'Competition' } ],
	[ 'lat-pulldown', [ 0.04, 1.12, - 0.28 ], 0.95, - 76, { env: 'gym', finish: 'Platinum / Navy', set: { pull: 0.7 } } ],
	[ 'kettlebells', [ 0, 0.16, 0 ], 0.42, - 30, { set: { bodyColor: 'coded' } } ],
	[ 'iso-bench-press', [ 0.42, 1.36, 0.36 ], 1.15, - 40, { set: { load: 1 }, env: 'gym', finish: 'Red / Black' } ],
	[ 'stair-climber', [ 0, 0.75, 0.2 ], 1.3, - 34, { set: { stepRate: 110 }, loop: [ 'stairPhase' ], finish: 'White / Grey' } ],
	[ 'safety-squat-bar', [ 0.1, 0.12, 0.2 ], 0.85, - 36, { env: 'gym', elev: 22 } ],
];
const cold = ( id, k, beats, extra = {} ) => {

	const [ asset, aim, span, start, e ] = COLD[ k ];
	return macro( id, asset, beats, aim, span, start, { ...e, ...extra } );

};

const repArms = ( k, n = 3 ) => [ 0, 1 ].flatMap( ( r ) => { // arms rep in a wave along the row, twice

	const a = 0.25 + ( 0.5 * k ) % 1.5 + r * 2;
	return a + 1 > n ? [] : [ { key: 'armsBoth', from: a, to: a + 0.5, v: 0.9, ease: 'inOut' }, { key: 'armsBoth', from: a + 0.5, to: a + 1, v: 0, ease: 'inOut' } ];

} );
const iso = ( asset, tag, k, n ) => ( { asset, tag, set: { load: 1 }, finish: P7[ k ], motion: repArms( k, n ) } );
const MATCH = { elev: 14, margin: 1.0, lookY: 0.45, push: 0.03 };
const bar5 = ( id, label, asset, beats, env, extra = {} ) => ( { id, labelGroup: 'Bars', label, asset, beats, env, spinFrom: id === 'S27' ? undefined : 'S27',
	spin: { start: - 24, speed: 9 }, frame: { elev: 20, margin: 1.05, lookY: 0.5, push: 0.03 }, ...extra } );
// every finished piece: the wall (9 x 5) and the gym floor of the finale
const WALL5 = [
	...WALL.slice( 0, 4 ), T( 'shoulder-press', 'Shoulder Press' ), ...WALL.slice( 4, 8 ),
	...WALL.slice( 8, 16 ), T( 'kettlebell-rack', 'Kettlebell Rack' ),
	...WALL.slice( 16, 24 ), T( 'landmine', 'Landmine' ),
	...WALL.slice( 24, 32 ), T( 'kettlebells', 'Kettlebell' ),
	...WALL.slice( 32, 40 ), T( 'military-bench', 'Military Bench' ),
].map( ( t, i ) => ( { ...t, finish: P7[ ( i * 3 ) % 7 ] } ) );
const loopOf = { treadmill: [ 'beltPhase' ], rower: [ 'stroke' ], 'air-bike': [ 'crank' ], 'stair-climber': [ 'stairPhase' ] };
const FLOOR = [
	// row 0 = the back wall, last row = nearest the camera
	[ 'power-rack', 'smith-machine', 'cable-crossover', 'lat-pulldown', 'shoulder-press', 'stair-climber' ],
	ISO7,
	[ 'leg-press-45', 'hack-squat', 'pendulum-squat', 'lifting-platform', 'treadmill', 'rower', 'air-bike', 'plate-tree', 'barbell-storage' ],
	[ 'olympic-flat-bench', 'olympic-incline-bench', 'olympic-decline-bench', 'military-bench', 'adjustable-bench', 'fixed-barbell-rack', 'dumbbell-rack', 'kettlebell-rack' ],
	[ 'olympic-barbell', 'trap-bar', 'safety-squat-bar', 'multi-grip-bar', 'technique-bar', 'ez-curl-bar', 'fixed-barbells' ],
	[ 'bumper-rack', 'iron-plates', 'bumper-plates', 'change-plates', 'collars', 'dumbbells', 'landmine', 'kettlebells' ],
];
const floorSet = { 'hack-squat': { load: 'working' }, 'pendulum-squat': { load: 'working' }, 'plate-tree': { load: 'catalogue' }, 'adjustable-bench': { backAngle: 45 }, 'iron-plates': { set: 'lineup', plateColor: 'coded' },
	'bumper-plates': { set: 'lineup' }, 'change-plates': { set: 'lineup' }, collars: { set: 'trio' }, kettlebells: { set: 'lineup', bodyColor: 'coded' }, 'trap-bar': { load: 'kg:20' },
	treadmill: { speed: 8 }, rower: { strokeRate: 28 }, 'air-bike': { cadence: 80 }, 'stair-climber': { stepRate: 90 } };
const floorMotion = { 'lat-pulldown': reps( 'pull', [ 1, 3, 5, 7 ], 1, 0 ), 'cable-crossover': reps( 'pullBoth', [ 0, 2, 4, 6, 8 ], 0.8, 0.05 ), 'shoulder-press': reps( 'press', [ 0, 2, 4, 6, 8 ], 0.9, 0 ) };

export const REEL5 = {
	name: 'reel5',
	barLines: false,
	title: { from: 8, to: 12, text: 'GYM3D', sub: 'open-source three.js gym equipment', subDelay: 0.5 },
	end: { text: 'GYM3D', sub: 'open-source three.js gym equipment', subDelay: 0.5, y: 0.5 },
	shots: [
		// beats 0-8, the two quiet bars: eight details, each shorter than the last. A plate lands in the first 0.14 s
		cold( 'S01', 0, 2, { plates: [ { at: 0.25, slide: 0.25, mount: 'both', weights: [ 45 ] }, { at: 1, mount: 'both', weights: [ 45 ] }, { at: 1.5, mount: 'both', weights: [ 25 ] } ] } ),
		cold( 'S02', 1, 1.5, { motion: reps( 'pullBoth', [ 0 ], 0.8, 0.05, 1.5 ) } ),
		cold( 'S03', 2, 1 ),
		cold( 'S04', 3, 1, { set: { pull: 0.5 }, motion: reps( 'pull', [ 0 ], 0.85, 0.5, 1 ) } ),
		cold( 'S05', 4, 0.75 ), cold( 'S06', 5, 0.75, { motion: reps( 'armsBoth', [ 0 ], 0.5, 0, 0.75 ) } ), cold( 'S07', 6, 0.5 ), cold( 'S08', 7, 0.5 ),
		// 8-16, the drop: title over the power rack (as in `reel`), gym as the title clears, plates on the beats
		{ id: 'S09', label: 'Power Rack', asset: 'power-rack', bar: 'mens20', beats: 8, labelAt: 4, gymAt: 4,
			spin: { angle: - 55, speed: 20 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0.08 },
			finish: 'Platinum / Black', finishes: [ { at: 7, preset: 'Red / Black' } ],
			plates: [ { at: 4.5, mount: 'both', weights: [ 45 ] }, { at: 5, mount: 'both', weights: [ 45 ] }, { at: 6, mount: 'both', weights: [ 25 ] } ] },
		// 16-18, GRID HIT 1: every piece at once, a finish wave on the half beats
		{ id: 'S10', kind: 'grid', beats: 2, cols: 9, rows: 5, gap: 6, tiles: WALL5, tileLabels: false, spin: { start: - 38, speed: 34, spread: 40 }, frame: { elev: 16, margin: 1.0, lookY: 0.47, push: 0.04 },
			envPattern: 'checker', waves: [ { from: 0.5, to: 2.5, every: 0.125, lag: 0.5, hold: 8, presets: P7, offset: true } ] },
		// 18-24: smith, bar reps on the beats, then one pose through the finishes on the half beats
		{ id: 'S11', label: 'Smith Machine', asset: 'smith-machine', beats: 6, gymAt: 2,
			spin: { angle: - 45, speed: 20 }, frame: { elev: 12, margin: 1.0, lookY: 0.47, push: 0.06 },
			finish: 'White / Grey', finishes: [ 'Platinum / Navy', 'Raw Steel', 'Competition', 'Platinum / Black', 'Red / Black', 'Stealth Black' ].map( ( preset, k ) => ( { at: 3 + 0.5 * k, preset } ) ),
			set: { barRotation: 'free', barHeight: 0.62 },
			motion: [ 0, 1, 2, 3, 4, 5 ].map( ( k ) => ( { key: 'barHeight', from: k + 0.4, to: k + 1, v: k % 2 ? 0.62 : 0.16, ease: 'inOut' } ) ),
			plates: [ { at: 0.5, mount: 'both', weights: [ 45 ] }, { at: 1, mount: 'both', weights: [ 25 ] } ] },
		// 24-32: CABLES. Detail, whole, name; detail, whole, name
		macro( 'S12', 'cable-crossover', 0.5, [ 1.45, 2.02, 0.13 ], 1.1, - 30, { elev: 4, finish: 'Red / Black', motion: reps( 'pullBoth', [ 0 ], 0.5, 0.3, 1 ) } ),
		{ id: 'S13', label: 'Cable Crossover', asset: 'cable-crossover', beats: 4, env: 'gym', spin: { start: - 34, speed: 18 }, frame: { elev: 11, margin: 1.0, lookY: 0.47, push: 0.05 },
			finish: 'Red / Black', motion: reps( 'pullBoth', [ 0.5, 2.5 ], 0.8, 0.05 ) },
		macro( 'S14', 'lat-pulldown', 0.5, [ 0.04, 0.9, - 0.28 ], 1.0, - 76, { finish: 'Platinum / Navy', motion: reps( 'pull', [ 0 ], 0.8, 0, 1 ) } ),
		{ id: 'S15', label: 'Lat Pulldown', asset: 'lat-pulldown', beats: 1.5, env: 'gym', spin: { start: - 46, speed: 22 }, frame: F1, finish: 'Platinum / Navy', motion: reps( 'pull', [ 0.5 ], 1, 0, 1 ) },
		{ id: 'S16', label: 'Shoulder Press', asset: 'shoulder-press', beats: 1.5, spinFrom: 'S15', frame: F1, finish: 'Competition', motion: reps( 'press', [ 0.5 ], 0.9, 0, 1 ) },
		// 32.5-40: ISO line-ups, named, the camera nearly holding
		macro( 'S17', 'iso-incline-press', 0.5, [ 0.5, 1.3, 0.3 ], 1.3, - 30, { env: 'gym', set: { load: 1 }, finish: 'White / Grey', motion: reps( 'armsBoth', [ 0 ], 0.5, 0, 1 ) } ),
		{ id: 'S18', kind: 'scene', label: 'Iso-Lateral', beats: 4, env: 'gym', arrange: 'row', gap: 0.5, view: - 14, orbit: 3, frame: { elev: 9, margin: 1.03, lookY: 0.3, push: 0.04 },
			items: [ iso( 'iso-row', 'Row', 4, 4 ), iso( 'iso-bench-press', 'Bench', 2, 4 ), iso( 'iso-shoulder-press', 'Shoulder', 1, 4 ), iso( 'iso-incline-press', 'Incline', 3, 4 ) ] },
		{ id: 'S19', kind: 'scene', label: 'Iso-Lateral', beats: 3, env: 'studio', arrange: 'row', gap: 0.5, view: 14, orbit: - 3, frame: { elev: 9, margin: 1.09, lookY: 0.26, push: 0.04 },
			items: [ iso( 'iso-decline-press', 'Decline', 0, 3 ), iso( 'iso-high-row', 'High Row', 2, 3 ), iso( 'iso-front-pulldown', 'Pulldown', 5, 3 ) ] },
		// 40-48: SLEDS, then GRID HITS 2 and 3: one machine, one pose, every finish
		{ id: 'S20', label: 'Leg Press', asset: 'leg-press-45', beats: 4, env: 'gym', spin: { start: - 58, speed: 18 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0.06 },
			finish: 'Platinum / Navy', set: { handles: 'locked' },
			motion: [ ...snaps( 'handles', [ [ 1, 'released' ] ] ), { key: 'sledTravel', from: 1.1, to: 2, v: 0.75, ease: 'inOut' }, { key: 'sledTravel', from: 2, to: 3, v: 0, ease: 'inOut' }, { key: 'sledTravel', from: 3, to: 4, v: 0.75, ease: 'inOut' } ],
			plates: [ { at: 0.5, mount: [ 'sled-1', 'sled-2' ], weights: [ 45 ] }, { at: 1, mount: [ 'sled-1', 'sled-2' ], weights: [ 45 ] } ] },
		{ id: 'S21', label: 'Hack Squat', asset: 'hack-squat', beats: 1.5, spin: { start: - 50, speed: 22 }, frame: { ...F1, margin: 1.03 }, finish: 'Red / Black', set: { handles: 'released', load: 'working' }, motion: reps( 'sledTravel', [ 0 ], 0.7, 0, 1.5 ) },
		{ id: 'S22', label: 'Pendulum', asset: 'pendulum-squat', beats: 1, env: 'gym', spinFrom: 'S21', frame: F1, finish: 'Competition', set: { load: 'working', swing: 0 }, motion: [ { key: 'swing', from: 0, to: 1, v: 0.8, ease: 'inOut' } ] },
		{ id: 'S23', kind: 'grid', beats: 0.5, cols: 2, rows: 2, gap: 8, tileLabels: false, spin: { start: - 34, speed: 22, spread: 0 }, frame: { ...F1, margin: 0.92 }, envPattern: 'checker',
			tiles: [ 'Competition', 'Platinum / Navy', 'Red / Black', 'White / Grey' ].map( ( finish ) => T( 'pendulum-squat', 'Pendulum', { finish, set: { load: 'working', swing: 0.6 } } ) ) },
		{ id: 'S24', kind: 'grid', beats: 1.5, cols: 3, rows: 3, gap: 8, tileLabels: false, spin: { start: - 28, speed: 22, spread: 0 }, frame: { ...F1, margin: 0.92 }, envPattern: 'checker',
			tiles: [ 'White / Grey', 'Red / Black', 'Platinum / Navy', 'Stealth Black', 'Competition', 'Raw Steel', 'Platinum / Black', 'Platinum / Navy', 'Red / Black' ].map( ( finish ) => T( 'pendulum-squat', 'Pendulum', { finish, set: { load: 'working', swing: 0.6 } } ) ) },
		// 48-54: BENCHES, match cuts: same place, same angle, studio / gym flip
		{ id: 'S25', labelGroup: 'Benches', label: 'Flat', asset: 'olympic-flat-bench', bar: 'mens20', beats: 1.5, spin: { start: - 60, speed: 22 }, frame: MATCH, finish: 'Red / Black', plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'S25b', labelGroup: 'Benches', label: 'Incline', asset: 'olympic-incline-bench', bar: 'mens20', beats: 1, spinFrom: 'S25', env: 'gym', frame: MATCH, finish: 'Platinum / Navy', plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'S25c', labelGroup: 'Benches', label: 'Decline', asset: 'olympic-decline-bench', bar: 'mens20', beats: 1, spinFrom: 'S25', frame: MATCH, finish: 'Competition', plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'S25d', labelGroup: 'Benches', label: 'Military', asset: 'military-bench', bar: 'mens20', beats: 1, spinFrom: 'S25', env: 'gym', frame: MATCH, finish: 'Raw Steel', plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
		{ id: 'S25e', labelGroup: 'Benches', label: 'Adjustable', asset: 'adjustable-bench', beats: 1.5, spinFrom: 'S25', frame: { ...MATCH, margin: 1.05 }, finish: 'White / Grey', set: { backAngle: 0 }, motion: snaps( 'backAngle', [ [ 0.5, 30 ], [ 1, 60 ] ] ) },
		// 54-60: CARDIO. Two details, then all four running side by side
		macro( 'S26a', 'rower', 0.5, [ - 0.15, 0.62, 0.95 ], 0.95, 62, { set: { strokeRate: 30 }, loop: [ 'stroke' ], finish: 'Red / Black' } ),
		macro( 'S26b', 'treadmill', 0.5, [ 0, 0.3, 0.1 ], 1.5, - 150, { env: 'gym', elev: 24, set: { speed: 10 }, loop: [ 'beltPhase' ], finish: 'Competition' } ),
		{ id: 'S26', kind: 'scene', label: 'Cardio', beats: 5, env: 'gym', arrange: 'row', gap: 0.7, view: - 22, orbit: 5, frame: { elev: 12, margin: 1.03, lookY: 0.28, push: 0.06 },
			items: [
				{ asset: 'treadmill', tag: 'Treadmill', set: { speed: 9 }, loop: [ 'beltPhase' ], finish: 'Red / Black' },
				{ asset: 'rower', tag: 'Rower', set: { strokeRate: 30 }, loop: [ 'stroke' ], finish: 'White / Grey' },
				{ asset: 'air-bike', tag: 'Air Bike', set: { cadence: 85 }, loop: [ 'crank' ], finish: 'Platinum / Navy' },
				{ asset: 'stair-climber', tag: 'Stairs', set: { stepRate: 100 }, loop: [ 'stairPhase' ], finish: 'Competition' },
			] },
		// 60-71: BARS, match cuts on one line across the frame, then the landmine
		bar5( 'S27', 'Olympic', 'olympic-barbell', 1.5, 'studio' ), bar5( 'S27b', 'Curl', 'ez-curl-bar', 1, 'gym' ), bar5( 'S27c', 'Trap', 'trap-bar', 1, 'studio' ),
		bar5( 'S27d', 'Safety Squat', 'safety-squat-bar', 1.5, 'gym' ), bar5( 'S27e', 'Multi-Grip', 'multi-grip-bar', 1, 'studio' ), bar5( 'S27f', 'Technique', 'technique-bar', 1, 'gym' ),
		bar5( 'S27g', 'Fixed', 'fixed-barbells', 1.5, 'studio', { options: { set: 'all' }, frame: { elev: 20, margin: 1.1, lookY: 0.5, push: 0.03 } } ),
		{ id: 'S28', label: 'Landmine', asset: 'landmine', beats: 2.5, env: 'gym', spin: { start: - 36, speed: 18 }, frame: { elev: 13, margin: 1.03, lookY: 0.4, push: 0.05 }, set: { load: '20', yaw: 0, pitch: 12 },
			motion: [ { key: 'pitch', from: 0, to: 1, v: 48, ease: 'inOut' }, { key: 'pitch', from: 1, to: 2, v: 12, ease: 'inOut' } ] },
		// 71-78: STORAGE. Heads recolour in one pose; then the rest side by side
		{ id: 'S29', label: 'Dumbbell Rack', asset: 'dumbbell-rack', beats: 1.5, spin: { start: - 34, speed: 18 }, frame: { ...F1, elev: 16 }, motion: snaps( 'headColor', [ [ 0.5, 'red' ], [ 1, 'blue' ] ] ) },
		{ id: 'S30', label: 'Kettlebell Rack', asset: 'kettlebell-rack', beats: 1.5, env: 'gym', spinFrom: 'S29', frame: { ...F1, elev: 16 }, finish: 'Platinum / Black' },
		{ id: 'S31', kind: 'scene', label: 'Storage', beats: 4, env: 'studio', arrange: 'row', gap: 0.45, view: - 18, orbit: 4, frame: { elev: 12, margin: 1.02, lookY: 0.28, push: 0.05 },
			items: [ { asset: 'plate-tree', tag: 'Plates', set: { load: 'catalogue' }, finish: 'Competition' }, { asset: 'fixed-barbell-rack', tag: 'Fixed Bars', finish: 'Red / Black' },
				{ asset: 'barbell-storage', tag: 'Barbells', set: { load: 'showcase' }, finish: 'Platinum / Navy' }, { asset: 'bumper-rack', tag: 'Bumpers', finish: 'Stealth Black' } ] },
		// 78-88: FREE WEIGHTS
		{ id: 'S32', label: 'Iron Plates', asset: 'iron-plates', options: { set: 'lineup' }, beats: 2, env: 'gym', spin: { start: - 30, speed: 18 }, frame: { elev: 14, margin: 1.0, lookY: 0.47, push: 0.03 }, motion: snaps( 'plateColor', [ [ 1, 'coded' ] ] ) },
		{ id: 'S33', label: 'Kettlebells', asset: 'kettlebells', options: { set: 'lineup' }, beats: 1.5, spin: { start: - 26, speed: 18 }, frame: { elev: 14, margin: 1.0, lookY: 0.47, push: 0.03 }, motion: snaps( 'bodyColor', [ [ 0.5, 'coded' ] ] ) },
		{ id: 'S34', label: 'Dumbbells', asset: 'dumbbells', options: { set: 'bands' }, beats: 1, env: 'gym', spinFrom: 'S33', frame: { elev: 14, margin: 1.0, lookY: 0.47, push: 0.03 }, motion: snaps( 'headColor', [ [ 0.5, 'red' ] ] ) },
		{ id: 'S35', kind: 'scene', label: 'Flat-Lay', beats: 4, env: 'gym', arrange: 'rows', gap: 0.12, rowGap: 0.34, view: - 8, orbit: 4, tagDy: 10, frame: { elev: 50, margin: 1.34, lookY: 0.5, push: 0.05, shiftY: - 0.22 },
			items: [
				{ asset: 'bumper-plates', tag: 'Bumper Plates', set: { set: 'lineup' }, rot: [ - 90, 0, 0 ], row: 0 },
				{ asset: 'change-plates', tag: 'Change Plates', set: { set: 'lineup' }, rot: [ - 90, 0, 0 ], row: 1, at: 0.5 },
				{ asset: 'collars', tag: 'Collars', set: { set: 'trio' }, row: 1, at: 1 },
			] },
		{ id: 'S36', label: 'Lifting Platform', asset: 'lifting-platform', beats: 1.5, env: 'gym', spin: { start: - 34, speed: 16 }, frame: { elev: 26, margin: 1.0, lookY: 0.47, push: 0.03 }, finish: 'Platinum / Black' },
		// 88-98: THE WHOLE FLOOR, one rising camera over every piece, the machines working
		{ id: 'S37', kind: 'scene', label: 'The Full Set', beats: 10, env: 'gym', arrange: 'rows', gap: 0.55, rowGap: 0.75, crop: 'crane', fog: [ 24, 60 ],
			crane: { az: [ - 22, - 6 ], elev: [ 11, 50 ], dist: [ 16, 26.5 ], aim: [ [ 0.3, 0.5, 1.5 ], [ 0, 0, 1.3 ] ] },
			items: FLOOR.flatMap( ( r, row ) => r.map( ( asset, k ) => ( { asset, row, gap: row > 3 ? 0.35 : undefined, set: { ...( ISO7.includes( asset ) ? { load: 1 } : {} ), ...( floorSet[ asset ] ?? {} ) }, finish: P7[ ( k + row * 2 ) % 7 ], loop: loopOf[ asset ],
				motion: ISO7.includes( asset ) ? [ 0, 2, 4, 6, 8 ].flatMap( ( b ) => reps( 'armsBoth', [ b + ( k % 2 ) ], 0.9, 0 ) ).filter( ( m ) => m.to <= 10 ) : floorMotion[ asset ] } ) ) ) },
		// 98-100: the reprise, the cold open again, faster and faster
		...COLD.map( ( c, k ) => cold( `S38${'abcdefgh'[ k ]}`, k, [ 0.5, 0.375, 0.25, 0.25, 0.1875, 0.1875, 0.125, 0.125 ][ k ], k === 0 ? { env: 'gym', plates: [ { at: 0, mount: 'both', weights: [ 45, 45, 25 ] } ] } : { env: 'gym', ...( { 1: { finish: 'Red / Black' }, 6: { finish: 'Stealth Black' } }[ k ] ?? {} ) } ) ), // gym and dark finishes only: bright / dark flips this fast would strobe
		// 100-104: end card over the loaded rack from the opening
		{ id: 'S39', asset: 'power-rack', bar: 'mens20', beats: 4, env: 'gym', spin: { start: - 40, speed: 14 }, frame: { elev: 13, margin: 1.0, lookY: 0.47, push: 0.05 }, finish: 'Red / Black',
			plates: [ { at: 0, mount: 'both', weights: [ 45 ] }, { at: 0.5, mount: 'both', weights: [ 45 ] }, { at: 1, mount: 'both', weights: [ 25 ] } ] },
	],
};

/**
 * Smith timing test (`smith6a`, `smith6b`): the smith alone, 12 beats = 6.5 s.
 * One rep = 4 beats (2.2 s): 2 beats down, 1.5 up, half a beat held at the top; 0.65 m of bar travel. `reel4` took 1 beat
 * per stroke with a colour every half beat. A = a colour every 2 beats (bottom and top of each rep), B = one per rep.
 * The gym cut lands on a colour change, so only one thing changes at a time.
 */
const slowReps = ( key, n, hi, lo ) => Array.from( { length: n }, ( _, k ) => [
	{ key, from: 4 * k, to: 4 * k + 2, v: lo, ease: 'inOut' },
	{ key, from: 4 * k + 2, to: 4 * k + 3.5, v: hi, ease: 'inOut' },
] ).flat();
const smith6 = ( id, finish, finishes ) => ( { name: `smith ${id}`, barLines: false, shots: [
	{ id, label: 'Smith Machine', asset: 'smith-machine', beats: 12, gymAt: 4,
		spin: { angle: - 40, speed: 13 }, frame: { elev: 12, margin: 1.0, lookY: 0.47, push: 0.06 },
		finish, finishes, set: { barRotation: 'free', barHeight: 0.62 }, motion: slowReps( 'barHeight', 3, 0.62, 0.25 ),
		plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] },
] } );
export const SMITH6A = smith6( 'A', 'White / Grey', [ 'Platinum / Navy', 'Red / Black', 'Competition', 'Platinum / Black', 'White / Grey' ].map( ( preset, k ) => ( { at: 2 + 2 * k, preset } ) ) );
export const SMITH6B = smith6( 'B', 'White / Grey', [ { at: 4, preset: 'Red / Black' }, { at: 8, preset: 'Platinum / Navy' } ] );

/**
 * Equipment change test (`mix3`, in the `smith6a` style): a new machine on every beat 1. One bar each: the
 * machine changes on beat 1, its colour on beat 3 at the bottom of the rep, one full rep per bar. Same framing and
 * turn for every piece; studio / gym alternates with the machine, so each beat carries one change.
 */
const solo6 = ( id, label, asset, env, [ a, b ], extra ) => ( { id, label, asset, beats: 4, env, spin: { start: - 52, speed: 13 },
	frame: { elev: 12, margin: 1.0, lookY: 0.47, push: 0.04 }, finish: a, finishes: [ { at: 2, preset: b } ], ...extra } );
export const MIX3 = { name: 'mix3', barLines: false, shots: [
	solo6( 'M1', 'Functional Trainer', 'functional-trainer', 'studio', [ 'Platinum / Navy', 'Red / Black' ], {
		set: { pullBoth: 0, selectedPlateL: 7, selectedPlateR: 7, pullDirectionL: 32, pullDirectionR: 32, pullPitchL: - 30, pullPitchR: - 30 }, motion: slowReps( 'pullBoth', 1, 0, 0.72 ) } ),
	solo6( 'M2', 'Leg Press', 'leg-press-45', 'gym', [ 'White / Grey', 'Competition' ], {
		set: { handles: 'released', sledTravel: 0 }, motion: slowReps( 'sledTravel', 1, 0, 0.75 ), plates: [ { at: 0, mount: [ 'sled-1', 'sled-2' ], weights: [ 45, 45 ] } ] } ),
	// 27.5 strokes a minute = exactly one stroke per bar at 110 BPM
	solo6( 'M3', 'Rower', 'rower', 'studio', [ 'Red / Black', 'Platinum / Navy' ], { set: { strokeRate: 27.5 }, loop: [ 'stroke' ] } ),
] };

/**
 * Reel 6 opening section: bars 1-27 = 108 beats = 58.9 s (ten machines, the muscle groups and the grid ending follow it). The grid and title of `reel4` with all 53 pieces, five machines one per bar in the `smith6a` style, then the cardio of `reel5`, bars and
 * accessories group scenes under the same timing rules. Sets alternate shot by shot, always on a piece change.
 */
// 9 x 6: the 53 pieces by family, plus a bumper-loaded bar in the spare tile
const W4 = Object.fromEntries( WALL5.map( ( { finish, ...t } ) => [ t.asset, t ] ) ); // `reel4` tiles start in their own default finish
const WALL6 = [
	// row 1: racks, cables, floor stations
	W4[ 'power-rack' ], W4[ 'smith-machine' ], W4[ 'cable-crossover' ], T( 'functional-trainer', 'Functional' ), T( 'cable-column', 'Cable Column' ), W4[ 'lat-pulldown' ],
	T( 'ground-base-jammer', 'Jammer', { set: { load: 1 } } ), W4.landmine, W4[ 'lifting-platform' ],
	// row 2: plate-loaded levers and sleds
	...ISO7.map( ( a ) => W4[ a ] ), W4[ 'leg-press-45' ], W4[ 'hack-squat' ],
	// row 3: pendulum, stack machines, cardio (running)
	W4[ 'pendulum-squat' ], W4[ 'shoulder-press' ], T( 'biceps-curl', 'Biceps Curl' ), T( 'triceps-extension', 'Triceps' ), T( 'ab-crunch', 'Ab Crunch' ),
	W4.treadmill, W4.rower, W4[ 'air-bike' ], W4[ 'stair-climber' ],
	// row 4: benches, storage
	W4[ 'olympic-flat-bench' ], W4[ 'olympic-incline-bench' ], W4[ 'olympic-decline-bench' ], W4[ 'military-bench' ], W4[ 'adjustable-bench' ], T( 'preacher-curl-bench', 'Preacher' ), T( 'ab-bench', 'Ab Bench' ),
	W4[ 'plate-tree' ], W4[ 'barbell-storage' ],
	// row 5: bars
	W4[ 'olympic-barbell' ], W4[ 'ez-curl-bar' ], W4[ 'trap-bar' ], W4[ 'safety-squat-bar' ], W4[ 'multi-grip-bar' ], W4[ 'technique-bar' ], W4[ 'fixed-barbells' ], W4[ 'fixed-barbell-rack' ],
	T( 'bumper-plates', 'Loaded Bar', { set: { set: 'bar' } } ),
	// row 6: free weights, plates, collars
	W4.dumbbells, W4[ 'dumbbell-rack' ], W4.kettlebells, W4[ 'kettlebell-rack' ], W4[ 'iron-plates' ], W4[ 'bumper-plates' ], W4[ 'bumper-rack' ], W4[ 'change-plates' ], W4.collars,
];
const LONG6 = [ 'olympic-barbell', 'ez-curl-bar', 'trap-bar', 'safety-squat-bar', 'multi-grip-bar', 'technique-bar', 'barbell-storage' ]; // long bars touched the edge of the narrower tiles
const bar6 = ( id, label, asset, beats, env, extra = {} ) => ( { ...bar5( id, label, asset, beats, env, extra ), finish: 'Platinum / Black', spinFrom: id === 'B1' ? undefined : 'B1' } );
const onRest = ( it, asset, plates, o = {} ) => ( { ...it, bar: { asset, plates, units: 'lb', collar: 'spring', ...o } } );
const stagger = ( items, dz, gap ) => items.map( ( it, i ) => ( { dz: i % 2 ? dz : - dz, gap, ...it } ) );
// Equipment is shown ready to use: the right loaded bar on every bench, plates on every plate-loaded machine.
// GROUPS: 3 or 4 machines of one muscle group in one shot, one colour per group, one slow rep together
const gp = ( asset, tag, key, hi = 1, set = {}, lo = 0 ) => ( { asset, tag, rot: [ 0, - 40, 0 ], set: key ? { [ key ]: lo, ...set } : set, motion: key ? slowReps( key, 1, lo, hi ) : undefined } );
const group6 = ( id, label, env, [ a, b ], items, extra = {} ) => ( { id, kind: 'scene', label, beats: 4, env, arrange: 'row', gap: 0.35, pack: 0.2, tagRow: true, tagDy: 24, view: - 5, orbit: 4,
	frame: { elev: 13, margin: 0.98, lookY: 0.38, push: 0.04 }, items: items.map( ( it ) => ( { ...it, finish: a, finishes: [ { at: 2, preset: b } ] } ) ), ...extra } );
export const GROUPS6 = { name: 'groups6', barLines: false, shots: [
	group6( 'GC', 'Chest', 'studio', [ 'Stealth Black', 'Platinum / Black' ], stagger( [ gp( 'iso-incline-press', 'Incline Press', 'armsBoth', 1, { load: 2 } ), gp( 'iso-bench-press', 'Bench Press', 'armsBoth', 1, { load: 2 } ),
		gp( 'iso-decline-press', 'Decline Press', 'armsBoth', 1, { load: 2 } ), onRest( gp( 'olympic-flat-bench', 'Flat Bench' ), 'olympic-barbell', [ 45, 45 ] ) ], 0.5, - 0.3 ) ),
	group6( 'GB', 'Back', 'gym', [ 'White / Grey', 'Raw Steel' ], stagger( [ { ...gp( 'lat-pulldown', 'Lat Pulldown', 'pull', 1, { selectedPlate: 10 } ), gap: 0 }, gp( 'iso-front-pulldown', 'Front Pulldown', 'armsBoth', 1, { load: 2 } ),
		gp( 'iso-high-row', 'High Row', 'armsBoth', 1, { load: 2 } ), gp( 'iso-row', 'Row', 'armsBoth', 1, { load: 2 } ) ], 0.5, - 0.3 ) ),
	group6( 'GL', 'Legs', 'studio', [ 'Platinum / Black', 'Stealth Black' ], stagger( [ { ...gp( 'leg-press-45', 'Leg Press', 'sledTravel', 0.8, { handles: 'released' } ), load: [ { mount: [ 'sled-1', 'sled-2' ], weights: [ 45, 45 ] } ] }, gp( 'hack-squat', 'Hack Squat', 'sledTravel', 0.8, { handles: 'released', load: 'working' } ),
		{ ...gp( 'pendulum-squat', 'Pendulum Squat', 'swing', 0.05, { load: 'working' }, 1 ), dz: - 1.3 }, gp( 'leg-extension', 'Leg Extension', 'extension', 0.95, { selectedPlate: 10 } ) ], 0.5, - 0.3 ) ),
	group6( 'GS', 'Shoulders', 'gym', [ 'Raw Steel', 'White / Grey' ], stagger( [ gp( 'shoulder-press', 'Shoulder Press', 'press', 0.95, { selectedPlate: 8 } ), gp( 'iso-shoulder-press', 'Iso Press', 'armsBoth', 1, { load: 2 } ), onRest( gp( 'military-bench', 'Military Press' ), 'olympic-barbell', [ 45 ] ) ], 0.3, - 0.15 ) ),
	group6( 'GA', 'Arms', 'studio', [ 'Stealth Black', 'Platinum / Navy' ], stagger( [ gp( 'biceps-curl', 'Biceps Curl', 'curl', 0.9, { handleAngle: 48, selectedPlate: 8 } ), gp( 'triceps-extension', 'Triceps', 'extension', 0.9, { selectedPlate: 8 } ), onRest( gp( 'preacher-curl-bench', 'Preacher Curl' ), 'ez-curl-bar', [ 10 ] ) ], 0.3, - 0.1 ) ),
] };
// Four-machine groups:
// LINE = one straight row, even gaps; ARC = inner two set back the same, outer two forward, all turned in towards the middle
const four = ( name, gap, dz, turn ) => ( { name, barLines: false, shots: GROUPS6.shots.slice( 0, 3 ).map( ( s ) => ( { ...s,
	items: s.items.map( ( { dz: _z, gap: _g, ...it }, i ) => ( { ...it, gap, dz: dz[ i ], rot: [ 0, - 40 + turn[ i ], 0 ] } ) ) } ) ) } );
export const GROUPS6L = four( 'groups6line', - 0.1, [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ] );
/** Switches of the `reel6` timeline. Change a value here, or ORDER6 below, and render again. */
const PICKS6 = {
	bars: 'mixed', // 'mixed' | 'studio'
	accessories: 'studio', // 'studio' | 'gym'
	smith: 'Platinum / Black', // second colour: 'Platinum / Black' | 'Raw Steel'
};
/** Every `reel6` shot, used or not. ORDER6 says which are used, and when: shots lie end to end, so the beats follow from it. */
const SHOTS6 = [
		// beats 0-12: V01 of `reel4`, every field the same but the tiles and the grid size
		{ ...REEL4.shots[ 0 ], id: 'G1', cols: 9, rows: 6, tiles: WALL6.map( ( t ) => ( LONG6.includes( t.asset ) || t.label === 'Loaded Bar' ? { ...t, frame: { margin: 1.1 } } : t ) ) },
		// one machine per bar, the colour once, on beat 3
		solo6( 'M1', 'Power Rack', 'power-rack', 'studio', [ 'Stealth Black', 'Raw Steel' ], { bar: 'mens20', labelAt: 2,
			plates: [ { at: 0.5, mount: 'both', weights: [ 45 ] }, { at: 1, mount: 'both', weights: [ 45 ] }, { at: 1.5, mount: 'both', weights: [ 25 ] } ] } ),
		solo6( 'M2', 'Smith Machine', 'smith-machine', 'gym', [ 'White / Grey', PICKS6.smith ], {
			set: { barRotation: 'free', barHeight: 0.62 }, motion: slowReps( 'barHeight', 1, 0.62, 0.25 ), plates: [ { at: 0, mount: 'both', weights: [ 45 ] } ] } ),
		{ ...MIX3.shots[ 0 ], id: 'M3', spin: { start: - 36, speed: 13 }, finish: 'Raw Steel', finishes: [ { at: 2, preset: 'Stealth Black' } ] },
		{ ...MIX3.shots[ 1 ], id: 'M4', finish: 'White / Grey', finishes: [ { at: 2, preset: 'Platinum / Black' } ] },
		solo6( 'M5', 'Biceps Curl', 'biceps-curl', 'studio', [ 'Raw Steel', 'Platinum / Navy' ], {
			set: { handleAngle: 48, curl: 0, selectedPlate: 8 }, motion: slowReps( 'curl', 1, 0, 0.9 ) } ),
		// `reel5` shot S26, all running; the rower takes one stroke per bar
		{ id: 'C1', kind: 'scene', label: 'Cardio', beats: 8, env: 'gym', arrange: 'row', gap: 0.7, view: - 22, orbit: 4, frame: { elev: 12, margin: 1.03, lookY: 0.28, push: 0.06 },
			items: [
				{ asset: 'treadmill', tag: 'Treadmill', set: { speed: 9 }, loop: [ 'beltPhase' ], finish: 'Stealth Black' },
				{ asset: 'rower', tag: 'Rower', set: { strokeRate: 27.5 }, loop: [ 'stroke' ], finish: 'White / Grey' },
				{ asset: 'air-bike', tag: 'Air Bike', set: { cadence: 85 }, loop: [ 'crank' ], finish: 'Red / Black' },
				{ asset: 'stair-climber', tag: 'Stairs', set: { stepRate: 100 }, loop: [ 'stairPhase' ], finish: 'Platinum / Black' },
			] },
		// five more machines, one per bar, same rules
		solo6( 'M6', 'Iso Bench Press', 'iso-bench-press', 'gym', [ 'White / Grey', 'Raw Steel' ], { set: { load: 2, storage: true, armsBoth: 0 }, motion: slowReps( 'armsBoth', 1, 0, 1 ) } ),
		solo6( 'M7', 'Lat Pulldown', 'lat-pulldown', 'gym', [ 'White / Grey', 'Raw Steel' ], { set: { pull: 0, selectedPlate: 10 }, motion: slowReps( 'pull', 1, 0, 1 ) } ),
		solo6( 'M8', 'Hack Squat', 'hack-squat', 'studio', [ 'Platinum / Black', 'Stealth Black' ], { set: { handles: 'released', load: 'working', sledTravel: 0 }, motion: slowReps( 'sledTravel', 1, 0, 0.8 ) } ),
		solo6( 'M9', 'Shoulder Press', 'shoulder-press', 'gym', [ 'Raw Steel', 'White / Grey' ], { set: { press: 0, selectedPlate: 8 }, motion: slowReps( 'press', 1, 0, 0.95 ) } ),
		solo6( 'M10', 'Cable Crossover', 'cable-crossover', 'studio', [ 'Stealth Black', 'Raw Steel' ], { spin: { start: - 34, speed: 13 }, set: { pullBoth: 0, selectedPlateL: 8, selectedPlateR: 8 }, motion: slowReps( 'pullBoth', 1, 0, 0.9 ) } ),
		// `reel5` shot S27 chain, one bar per beat on the same line, the fixed set held for two
		bar6( 'B1', 'Olympic', 'olympic-barbell', 1, 'studio' ), bar6( 'B2', 'Curl', 'ez-curl-bar', 1, 'gym' ), bar6( 'B3', 'Trap', 'trap-bar', 1, 'studio' ),
		bar6( 'B4', 'Safety Squat', 'safety-squat-bar', 1, 'gym' ), bar6( 'B5', 'Multi-Grip', 'multi-grip-bar', 1, 'studio' ), bar6( 'B6', 'Technique', 'technique-bar', 1, 'gym' ),
		bar6( 'B7', 'Fixed', 'fixed-barbells', 2, 'studio', { options: { set: 'all' }, frame: { elev: 20, margin: 1.1, lookY: 0.5, push: 0.03 } } ),
		// five more machines, one per bar
		solo6( 'M11', 'Leg Extension', 'leg-extension', 'gym', [ 'White / Grey', 'Raw Steel' ], { set: { extension: 0, selectedPlate: 10 }, motion: slowReps( 'extension', 1, 0, 0.95 ) } ),
		// the pendulum rests at the bottom, on its stop (swing 1): up first, then back down
		solo6( 'M12', 'Pendulum Squat', 'pendulum-squat', 'gym', [ 'Raw Steel', 'Red / Black' ], { set: { load: 'working', storage: true, swing: 1 }, motion: slowReps( 'swing', 1, 1, 0.05 ) } ),
		solo6( 'M13', 'Iso High Row', 'iso-high-row', 'gym', [ 'Raw Steel', 'White / Grey' ], { set: { load: 2, armsBoth: 0 }, motion: slowReps( 'armsBoth', 1, 0, 1 ) } ),
		solo6( 'M14', 'Ground-Base Jammer', 'ground-base-jammer', 'gym', [ 'White / Grey', 'Competition' ], { set: { load: 2, storage: true, armsBoth: 0 }, motion: slowReps( 'armsBoth', 1, 0, 1 ) } ),
		solo6( 'M15', 'Ab Crunch', 'ab-crunch', 'gym', [ 'White / Grey', 'Raw Steel' ], { set: { crunch: 0, selectedPlate: 8 }, motion: slowReps( 'crunch', 1, 0, 0.95 ) } ),
		// `reel5` shot S35 widened to every accessory family, one family per beat
		{ id: 'A1', kind: 'scene', label: 'Accessories', beats: 8, env: PICKS6.accessories, arrange: 'rows', gap: 0.3, rowGap: 0.42, view: - 8, orbit: 3, tagDy: 8, contact: [ 0.6, 0.45, 0.7 ], hideLamps: true,
			frame: { elev: 50, margin: 1.2, lookY: 0.5, push: 0.04, shiftY: - 0.14 },
			items: [
				{ asset: 'kettlebells', tag: 'Kettlebells', set: { set: 'lineup', bodyColor: 'grey' }, row: 0, at: 5 },
				{ asset: 'change-plates', tag: 'Change Plates', set: { set: 'lineup' }, rot: [ - 90, 0, 0 ], row: 0, at: 2 },
				{ asset: 'bumper-plates', tag: 'Bumper Plates', set: { set: 'lineup', plateColor: 'black' }, rot: [ - 90, 0, 0 ], row: 1 },
				{ asset: 'dumbbells', tag: 'Dumbbells', set: { set: 'bands', headColor: 'black' }, row: 1, at: 4 },
				{ asset: 'iron-plates', tag: 'Iron Plates', set: { set: 'lineup', plateColor: 'grey' }, rot: [ - 90, 0, 0 ], row: 2, at: 1 },
				{ asset: 'collars', tag: 'Collars', set: { set: 'trio' }, finish: 'Platinum / Black', row: 2, at: 3 },
			] },
		// the five muscle groups (chest, back, legs in a straight row)
		...GROUPS6L.shots, ...GROUPS6.shots.slice( 3 ),
];
// the ending: the opening's wall, complete from its first frame; the same wave, starting with the title
{

	const { build, waves, ...wall } = SHOTS6.find( ( s ) => s.id === 'G1' );
	SHOTS6.push( { ...wall, id: 'E1', beats: 8, waves: waves.map( ( w ) => ( { ...w, from: 1, to: 8 } ) ) } );

}
const ORDER6 = [
	'G1', // 0-12 opening
	'M1', 'M2', 'M3', 'M4', 'M5', // 12-32 rack, smith, functional trainer, leg press, biceps curl
	'C1', // 32-40 cardio
	'GC', 'GB', // 40-48 chest, back
	'M10', 'M6', // 48-56 crossover, iso bench
	'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', // 56-64 bars
	'GS', 'M8', 'M12', 'GL', 'M14', 'GA', // 64-88 shoulders, hack squat, pendulum, legs, jammer, arms
	'M15', 'A1', 'E1', // 88-108 ab crunch, accessories, ending
	// not used, they are in the groups: 'M7' lat pulldown, 'M9' shoulder press, 'M11' leg extension, 'M13' iso high row
];
const bars6 = ( s ) => ( /^B\d$/.test( s.id ) && PICKS6.bars === 'studio' ? { ...s, env: 'studio' } : s );
export const REEL6 = {
	name: 'reel6',
	barLines: false, // the bars cut on the beat; everything else starts on a bar line
	title: { from: 8, to: 14, text: 'GYM3D', sub: 'open-source three.js gym equipment' }, // as in `reel4`
	end: { text: 'GYM3D', sub: 'open-source three.js gym equipment', delay: 1, subDelay: 0, slam: true }, // beat 2 of E1, to the last frame
	shots: ORDER6.map( ( id ) => bars6( SHOTS6.find( ( s ) => s.id === id ) ) ),
};

/** The alternative for each switch above, for side-by-side clips: every bar in the studio, accessories in the gym, Smith ending in Raw Steel. */
export const REEL6ALT = { ...REEL6, name: 'reel6alt', shots: REEL6.shots.map( ( s ) => ( /^B\d$/.test( s.id ) ? { ...s, env: 'studio' } : s.id === 'A1' ? { ...s, env: 'gym' } : s.id === 'M2' ? { ...s, finishes: [ { at: 2, preset: 'Raw Steel' } ] } : s ) ) };

export const TIMELINES = { groups6: GROUPS6, groups6line: GROUPS6L, test: TEST, style: STYLE, reel: REEL, reel4: REEL4, reel5: REEL5, smith6a: SMITH6A, smith6b: SMITH6B, mix3: MIX3, reel6: REEL6, reel6alt: REEL6ALT };
