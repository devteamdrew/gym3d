// What "loaded and ready to use" means for every piece that carries weight, and how each machine moves.
// A slot that says load: 'ready' gets the entry of its piece; anything the slot spells out itself wins.
//   READY[ id ] = { bar?, load?, options? }     the same fields a slot has (see plan.js)
//   MOTION[ id ] = { control?, lo?, hi?, period?, from? } | false     differences from the defaults in plan.js; false = nothing to animate

const both = ( mount, plates, o ) => ( { mounts: [ `${mount}-left`, `${mount}-right` ], plates, ...o } );
const KG = { units: 'kg', material: 'bumper' };
const ISO = { options: { load: 2, storage: true } };
const bench = ( ...plates ) => ( { bar: { asset: 'olympic-barbell', plates } } );

export const READY = {
	'power-rack': { bar: { asset: 'olympic-barbell', plates: [ 20, 15 ] }, load: [ both( 'peg-1', [ 25, 20 ], KG ), both( 'peg-2', [ 15, 10 ], KG ) ] },
	'half-rack': {}, // opens with a loaded bar and full storage pegs
	'smith-machine': { load: [ { mounts: [ 'left', 'right' ], plates: [ 45, 25 ] }, both( 'peg-1', [ 45, 45 ] ), both( 'peg-2', [ 25, 25 ] ), both( 'peg-3', [ 45 ] ), both( 'peg-4', [ 10, 10 ] ) ] },
	'lifting-platform': { bar: { asset: 'olympic-barbell', plates: [ 25, 20 ], collar: 'competition' } },
	'olympic-flat-bench': bench( 20, 15 ),
	'olympic-incline-bench': bench( 20, 10 ),
	'olympic-decline-bench': bench( 20, 15 ),
	'military-bench': bench( 20 ),
	'preacher-curl-bench': { bar: { asset: 'ez-curl-bar', plates: [ 10 ] } },
	'iso-bench-press': ISO,
	'iso-incline-press': ISO,
	'iso-decline-press': ISO,
	'iso-shoulder-press': ISO,
	'iso-high-row': ISO,
	'iso-front-pulldown': ISO,
	'iso-row': { options: { load: 2 } },
	'ground-base-jammer': ISO,
	'leg-press-45': { load: [ { mounts: [ 'sled-1', 'sled-2', 'sled-3', 'sled-4' ], plates: [ 45, 45, 45 ] }, { mounts: [ 'storage-1', 'storage-3' ], plates: [ 45, 45 ] }, { mounts: [ 'storage-2', 'storage-4' ], plates: [ 25, 25, 10 ] } ] },
	'hack-squat': { options: { load: 'working' } },
	'pendulum-squat': { options: { load: 'working', storage: true } },
	'plate-tree': { options: { load: 'catalogue' } },
	landmine: { options: { load: '20', pitch: 14 } },
	// these open full; listed so a slot that empties them is noticed
	'dumbbell-rack': {}, 'kettlebell-rack': {}, 'bumper-rack': {}, 'barbell-storage': {}, 'fixed-barbell-rack': {},
};

/** Option values that mean "nothing on it". */
const EMPTY = { load: [ 'none', 'empty', 0, '0', '' ], barbell: [ 'none' ], loaded: [ false ] };

/** Bars that need another pose to rest in a rack. */
export const RACK_POSE = { 'safety-squat-bar': { pose: 'upright' }, 'multi-grip-bar': { tilt: 90 } };

export const MOTION = {
	'smith-machine': { lo: 0.3, hi: 0.86, period: 4.8 },
	'functional-trainer': { hi: 0.6 },
	'cable-crossover': { hi: 0.75, period: 4.8 },
	'cable-column': { hi: 0.45 },
	'leg-press-45': { lo: 0.02, hi: 0.86, period: 5 },
	'hack-squat': { lo: 0.02, hi: 0.86, period: 5 },
	'pendulum-squat': { lo: 0.12, hi: 1, from: 'hi', period: 5 },
	landmine: { lo: 14, hi: 42, period: 4.8 },
	// parts you set once, not machines that run
	lockers: false, 'cleaning-station': false, speakers: false, 'preacher-curl-bench': false,
};

/** Why a slot stands there without its weights, or null. `s` is the slot as built, `d` its options with the piece's defaults. */
export function unloaded( s, d ) {

	const r = READY[ s.asset ];
	if ( ! r || s.empty ) return null;
	for ( const [ k, v ] of Object.entries( EMPTY ) ) if ( k in d && v.includes( d[ k ] ) && ! s.bar && ! s.load?.length ) return `${k}: ${JSON.stringify( d[ k ] )} leaves it empty`;
	if ( ( r.bar || r.load ) && ! s.bar && ! s.load?.length ) return r.bar ? 'it has no bar' : 'it has no plates';
	return null;

}
