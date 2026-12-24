// Warehouse gym layout: building dimensions, zones, walkways, fittings and every equipment slot.
// Data only; the scene, the clearance check and the tour all read it. SLOTS is the single source of positions.
//
// World axes: metres, Y up. X runs along the building (west -21 .. east +21), Z across the span
// (north -13 .. south +13). Origin = centre of the slab.
// Slot: { id, zone, asset, pos: [x, z], rot, y?, finish, options, load?, bar?, anim?, hero? }
//   rot     deg yaw; the asset's +Z (front / approach side) faces (sin rot, cos rot):
//           0 = faces south (+Z), 180 = north, 90 = east (+X), -90 = west
//   y       defaults to the zone's floor top
//   finish  name of a scene finish (finishes.js) or a house preset
//   options build() options (they carry the plate load of machines that have one: load, storage)
//   load    { mounts: [names], plates: [...], units, material } for hosts loaded through plate-loading.js; storage pegs
//           are mounts 'peg-<n>-left|right', n from the floor up (equipment.js)
//   pegs    the same as load, for plates that are equal on many slots: drawn once for all of them
//   bar     { asset, options, rest, plates: [one side, inner first], units, material, collar } on the host's rest
//   anim    { control, kind: 'rep', lo, hi, period, phase } or { control, kind: 'loop', rate, phase }
//   hero    pieces worth a close pass
export const BUILDING = {
	length: 42, // X, 7 bays of 6 m
	span: 26, // Z, clear-span lattice trusses
	bay: 6,
	eaves: 8.4, // outer roof surface at the wall line
	pitchDeg: 6,
	trussBottom: 6.9, // underside of the bottom chord = clear height
	skin: 0.12, // outer skin to liner (insulated panel)
	plinth: 1.5, // exterior blockwork plinth
	dado: 2.4, // interior painted blockwork
	clerestory: [ 5.4, 6.8 ], // sill, head (long walls, every bay)
	mezzanine: { x: [ 13.2, 21.0 ], level: 3.6, slab: 0.25 },
	eastBlockWall: 13.2, // changing rooms + reception under the mezzanine
	mirror: [ - 8.6, 0.2 ], // z range of the mirror on that wall
	receptionOpening: [ 2.8, 6.8 ], // z range of the opening in it
	rollerDoor: { wall: 'south', x: [ - 20.0, - 15.5 ], height: 4.6, open: true },
	entrance: { wall: 'east', z: [ 5.2, 7.4 ], height: 2.4 },
	stairVoid: [ 14.6, 19.8, 10.5, 12.2 ], // x0 x1 z0 z1 of the stair hole in the deck
	sign: { wall: 'west', text: 'GYM3D', y: 4.1, height: 2.0, z: 0 },
};

export const ridgeHeight = () => BUILDING.eaves + ( BUILDING.span / 2 ) * Math.tan( BUILDING.pitchDeg * Math.PI / 180 );

// floor finishes: top heights
export const FLOORS = {
	concrete: 0.0,
	rubber: 0.02,
	platform: 0.03,
	turf: 0.02,
	deck: 3.62, // mezzanine rubber on a 3.6 m slab
};

// zones: rect = [x0, x1, z0, z1]
export const ZONES = [
	{ id: 'platforms', name: 'Lifting platforms', rect: [ - 20.4, - 17.7, - 12.3, 9.6 ], floor: 'rubber', note: '4 platforms under the GYM3D wall, bumper racks between them, ground-base jammer, kettlebells by the door' },
	{ id: 'rack-row', name: 'Rack row', rect: [ - 16.6, 2.5, - 12.3, - 9.1 ], floor: 'platform', note: '7 power racks on inlaid platforms along the north wall, every one with a loaded bar' },
	{ id: 'cable', name: 'Cable + smith', rect: [ 2.5, 13.0, - 12.3, - 9.1 ], floor: 'rubber', note: 'smith machine, functional trainer, cable crossover' },
	{ id: 'benches', name: 'Olympic bench row', rect: [ - 13.8, 7.0, - 7.1, - 5.2 ], floor: 'rubber', note: 'flat, incline, military, decline, twice; bars loaded; faces the rack row' },
	{ id: 'plate-loaded', name: 'Plate-loaded upper body', rect: [ - 13.8, 7.0, - 5.2, - 2.9 ], floor: 'rubber', note: '9 iso-lateral machines and 2 plate trees, faces the selectorized row' },
	{ id: 'selectorized', name: 'Selectorized upper body', rect: [ - 13.8, 7.0, - 0.85, 0.8 ], floor: 'rubber', note: 'lat pulldown, shoulder press, biceps, triceps, abs' },
	{ id: 'selectorized-legs', name: 'Selectorized legs', rect: [ - 13.8, 7.0, 0.8, 2.55 ], floor: 'rubber', note: 'leg extension, seated and lying leg curls' },
	{ id: 'legs', name: 'Plate-loaded legs', rect: [ - 13.8, 7.0, 4.75, 7.4 ], floor: 'rubber', note: 'leg press, hack squat, pendulum squat in pairs + plate trees; faces the cross aisle' },
	{ id: 'turf', name: 'Turf lane', rect: [ - 14.4, 8.2, 7.75, 12.25 ], floor: 'turf', note: '22.6 x 4.5 m red turf from the open roller door, landmine at the far end' },
	{ id: 'free-weights', name: 'Dumbbells + free weights', rect: [ 9.6, 13.1, - 8.7, 2.6 ], floor: 'rubber', note: 'mirror wall, 3 dumbbell racks, benches, fixed bars, preacher bench with the EZ bar' },
	{ id: 'stretch', name: 'Stretch + abs', rect: [ 8.7, 13.0, 7.4, 12.25 ], floor: 'rubber', note: 'mats, rollers, bands, ab benches, cable columns' },
	{ id: 'cardio', name: 'Cardio mezzanine', rect: [ 13.4, 20.4, - 12.3, 10.3 ], floor: 'deck', note: 'deck at +3.6 m: treadmills and stair climbers look west over the gym, rowers and air bikes behind' },
	{ id: 'reception', name: 'Reception (ground)', rect: [ 13.4, 20.4, 2.0, 12.3 ], floor: 'concrete', note: 'glazed entrance on the east gable, lockers, desk; opening into the gym at z 2.8..6.8' },
];

// clear camera and people routes: nothing stands in these (tools/warehouse/check-layout.mjs), at least 1.8 m wide
export const WALKWAYS = [
	{ name: 'Door', rect: [ - 17.7, - 15.5, 7.4, 13.0 ] },
	{ name: 'West aisle', rect: [ - 17.4, - 15.0, - 8.9, 7.75 ] },
	{ name: 'Rack aisle', rect: [ - 17.4, 9.2, - 9.05, - 7.15 ] },
	{ name: 'Machine aisle', rect: [ - 15.0, 9.2, - 2.85, - 0.9 ] },
	{ name: 'Cross aisle', rect: [ - 15.0, 13.2, 2.65, 4.7 ] },
	{ name: 'East aisle', rect: [ 8.0, 9.8, - 9.0, 7.3 ] },
	{ name: 'Mezzanine aisle', rect: [ 15.8, 17.6, - 12.0, 10.2 ] },
];

// fittings of the building that carry small kit: display plinths at the ends of the machine islands,
// where the aisles turn. top = height of the shelf the kit stands on.
export const PLINTHS = [
	{ id: 'plinth-1', pos: [ - 14.35, - 5.0 ], rot: - 90, size: [ 2.8, 0.5 ], top: 0.5 }, // bumper plates
	{ id: 'plinth-2', pos: [ 7.6, - 5.0 ], rot: 90, size: [ 2.8, 0.5 ], top: 0.5 }, // iron plates
	{ id: 'plinth-3', pos: [ - 14.35, 0.85 ], rot: - 90, size: [ 2.9, 0.5 ], top: 0.5 }, // kettlebells
	{ id: 'plinth-4', pos: [ 7.6, 0.85 ], rot: 90, size: [ 3.3, 0.5 ], top: 0.75 }, // collars, change plates, fixed bar
];

const slots = [];
const count = {};
const add = ( zone, asset, x, z, rot = 0, extra = {} ) => {

	count[ zone ] = ( count[ zone ] ?? 0 ) + 1;
	slots.push( { id: `${zone}-${String( count[ zone ] ).padStart( 2, '0' )}-${asset}`, zone, asset, pos: [ + x.toFixed( 3 ), + z.toFixed( 3 ) ], rot, finish: 'house', options: {}, ...extra } );
	return slots[ slots.length - 1 ];

};

// ---- motion helpers. Phases are fixed numbers (golden-ratio steps): no two neighbours move together.
let nRep = 0;
const rep = ( control, period = 4.4, lo = 0, hi = 1, o = {} ) => ( { control, kind: 'rep', lo, hi, period: + ( period * ( 0.94 + 0.12 * ( ( nRep * 0.382 ) % 1 ) ) ).toFixed( 3 ), phase: + ( ( nRep ++ * 0.618 + 0.13 ) % 1 ).toFixed( 4 ), ...o } );
const loop = ( control, rate, phase = 0, o = {} ) => ( { control, kind: 'loop', rate, phase, ...o } );

// ---- loads
const KG = { units: 'kg', material: 'bumper' };
const bar = ( plates, o = {} ) => ( { asset: 'olympic-barbell', options: { variant: 'mens20' }, plates, ...KG, collar: 'leverClamp', ...o } );
const iron = ( plates, o = {} ) => bar( plates, { units: 'lb', material: 'rubber', collar: 'spring', ...o } );

// ---- rack row: 7 power racks facing the rack aisle, loaded bars on the J-cups; benches in 3 bays
const pegs = ( n, plates, o ) => ( { mounts: [ `peg-${n}-left`, `peg-${n}-right` ], plates, ...o } );
const RACK_PEGS = [ pegs( 1, [ 25, 20 ], KG ), pegs( 2, [ 15, 10 ], KG ) ];
const RACK_X = ( i ) => - 15.2 + 2.75 * i;
[
	{ bar: bar( [ 25, 20 ] ) },
	{ bar: bar( [ 25, 25, 10 ] ), finish: 'red' },
	{ bar: { asset: 'safety-squat-bar', options: { pose: 'upright' }, plates: [ 20, 15 ], ...KG, collar: 'spring' } },
	{ bar: bar( [ 20, 15, 10 ] ), finish: 'red' },
	{ bar: { asset: 'multi-grip-bar', options: { tilt: 90 }, plates: [ 20, 10 ], ...KG, collar: 'spring' } },
	{ bar: bar( [ 25, 15 ] ), finish: 'red' },
	{ bar: bar( [ 25, 25, 25, 20 ] ), hero: true },
].forEach( ( e, i ) => add( 'rack-row', 'power-rack', RACK_X( i ), - 11.45, 0, { pegs: RACK_PEGS, ...e } ) );
for ( const [ i, a ] of [ [ 1, 45 ], [ 3, 30 ], [ 5, 60 ] ] ) add( 'rack-row', 'adjustable-bench', RACK_X( i ), - 9.95, 0, { options: { backAngle: a } } );
add( 'rack-row', 'chalk-bowl', RACK_X( 0 ) + 1.375, - 9.6, 0 );
add( 'rack-row', 'chalk-bowl', RACK_X( 4 ) + 1.375, - 9.6, 0 );

// ---- cable + smith along the north wall
add( 'cable', 'smith-machine', 4.15, - 11.4, 0, { options: { barRotation: 'free' }, load: [ { mounts: [ 'left', 'right' ], plates: [ 45, 25 ] }, pegs( 1, [ 45, 45 ] ), pegs( 2, [ 25, 25 ] ), pegs( 3, [ 45 ] ), pegs( 4, [ 10, 10, 5 ] ) ], anim: rep( 'barHeight', 4.8, 0.3, 0.86 ), hero: true } );
add( 'cable', 'functional-trainer', 6.75, - 11.55, 0, { anim: rep( 'pullBoth', 4.6, 0, 0.6 ) } );
add( 'cable', 'cable-crossover', 10.35, - 11.6, 0, { finish: 'red', anim: rep( 'pullBoth', 4.8, 0, 0.75 ), hero: true } );

// ---- Olympic bench row, faces the rack aisle (lifter's head end to the south)
[
	[ 'olympic-flat-bench', bar( [ 25, 15 ] ) ], [ 'olympic-incline-bench', bar( [ 20, 15 ] ) ],
	[ 'military-bench', bar( [ 20, 10 ] ) ], [ 'olympic-decline-bench', bar( [ 25, 20 ] ) ],
	[ 'olympic-flat-bench', iron( [ 45, 45 ] ) ], [ 'olympic-incline-bench', iron( [ 45, 25 ] ) ],
	[ 'military-bench', iron( [ 45, 10 ] ) ], [ 'olympic-decline-bench', iron( [ 45, 45 ] ) ],
].forEach( ( [ a, b ], i ) => add( 'benches', a, - 12.55 + 2.58 * i, - 6.2, 180, { bar: b, finish: i === 5 ? 'red' : 'house' } ) );

// ---- plate-loaded upper body, faces the machine aisle
const L2 = { load: 2, storage: true };
[
	[ 'iso-bench-press', 1.80 ], [ 'iso-incline-press', 1.50 ], [ 'iso-decline-press', 1.80 ], [ 'iso-shoulder-press', 1.62 ], [ 'plate-tree', 1.10 ],
	[ 'iso-row', 1.36 ], [ 'iso-high-row', 1.54 ], [ 'iso-front-pulldown', 1.34 ], [ 'plate-tree', 1.10 ], [ 'iso-bench-press', 1.80 ], [ 'iso-incline-press', 1.50 ], [ 'iso-row', 1.36 ],
].reduce( ( x, [ a, w ], i ) => {

	const gap = 0.26, c = x + w / 2;
	if ( a === 'plate-tree' ) add( 'plate-loaded', a, c, - 4.3, 0, { options: { load: 'catalogue' } } );
	else add( 'plate-loaded', a, c, - 3.95, 0, { options: a === 'iso-row' ? { load: 2 } : { ...L2 }, finish: a === 'iso-shoulder-press' || i === 9 ? 'red' : i > 9 ? 'platinum' : 'house', anim: rep( 'armsBoth', 4.4, 0, 0.96 ), hero: i < 8 } );
	return x + w + gap;

}, - 13.7 );

// ---- selectorized upper body, faces the machine aisle from the south
[ 'lat-pulldown', 'shoulder-press', 'biceps-curl', 'triceps-extension', 'ab-crunch', 'lat-pulldown', 'shoulder-press', 'biceps-curl', 'triceps-extension', 'ab-crunch' ].forEach( ( a, i ) => {

	const c = { 'lat-pulldown': rep( 'pull', 4.2, 0, 0.96 ), 'shoulder-press': rep( 'press', 4.4, 0, 0.95 ), 'biceps-curl': rep( 'curl', 4.0, 0, 0.95, { set: { handleAngle: 48 } } ), 'triceps-extension': rep( 'extension', 4.0, 0, 0.95, { set: { handleAngle: 36 } } ), 'ab-crunch': rep( 'crunch', 4.2, 0, 0.92 ) }[ a ];
	add( 'selectorized', a, - 12.7 + 2.05 * i, a === 'triceps-extension' ? 0.1 : 0.02, 180, { anim: c, finish: i >= 5 ? 'platinum' : 'house', hero: i === 0 } );

} );

// ---- selectorized legs, faces the cross aisle
[ 'leg-extension', 'seated-leg-curl', 'lying-leg-curl', 'leg-extension', 'seated-leg-curl', 'lying-leg-curl', 'leg-extension', 'seated-leg-curl', 'lying-leg-curl' ].forEach( ( a, i ) => {

	const c = a === 'leg-extension' ? rep( 'extension', 4.2, 0, 0.95 ) : rep( 'curl', 4.2, 0, 0.95 );
	add( 'selectorized-legs', a, - 12.5 + 2.25 * i, 1.68, 0, { anim: c, finish: i >= 3 && i < 6 ? 'red' : 'house' } );

} );

// ---- plate-loaded legs, faces the cross aisle from the south
[
	[ 'leg-press-45', 2.1 ], [ 'plate-tree', 1.1 ], [ 'hack-squat', 1.95 ], [ 'pendulum-squat', 1.95 ],
	[ 'leg-press-45', 2.1 ], [ 'plate-tree', 1.1 ], [ 'hack-squat', 1.95 ], [ 'pendulum-squat', 1.95 ],
].reduce( ( x, [ a, w ], i ) => {

	const gap = 0.62, c = x + w / 2;
	const o = {
		'leg-press-45': { options: { handles: 'released' }, load: [ { mounts: [ 'sled-1', 'sled-2' ], plates: [ 45, 45, 45, 45 ] }, { mounts: [ 'sled-3', 'sled-4' ], plates: [ 45, 45, 45 ] }, { mounts: [ 'storage-1', 'storage-3' ], plates: [ 45, 45, 45 ] }, { mounts: [ 'storage-2', 'storage-4' ], plates: [ 25, 25, 10 ] } ], anim: rep( 'sledTravel', 5.0, 0.02, 0.86 ), hero: i === 0 },
		'hack-squat': { options: { handles: 'released', load: 'working' }, anim: rep( 'sledTravel', 5.0, 0.02, 0.86 ), hero: i === 2 },
		'pendulum-squat': { options: { load: 'working', storage: true }, anim: rep( 'swing', 5.0, 0.12, 1, { from: 'hi' } ), hero: i === 3 },
		'plate-tree': { options: { load: 'catalogue' } },
	}[ a ];
	add( 'legs', a, c, a === 'plate-tree' ? 5.6 : 6.05, 180, { ...o, finish: i === 2 || i === 4 ? 'red' : 'house' } );
	return x + w + gap;

}, - 13.65 );

// ---- lifting platforms under the west wall, bars on the floor on their plates
const onFloor = ( asset, options, plates, o = {} ) => ( { asset, options, plates, ...KG, seat: true, collar: 'leverClamp', ...o } );
[
	[ - 9.4, onFloor( 'olympic-barbell', { variant: 'mens20' }, [ 25, 25, 20, 10 ], { collar: 'competition' } ) ],
	[ - 5.7, onFloor( 'trap-bar', {}, [ 25, 20, 15 ] ) ],
	[ - 2.0, onFloor( 'olympic-barbell', { variant: 'womens15' }, [ 20, 15, 10 ], { collar: 'competition' } ) ],
	[ 1.7, onFloor( 'technique-bar', {}, [ 10 ], { collar: 'spring' } ) ],
].forEach( ( [ z, b ], i ) => add( 'platforms', 'lifting-platform', - 19.0, z, 90, { bar: b, hero: i === 0 } ) );
for ( const z of [ - 7.55, - 3.85, - 0.15 ] ) add( 'platforms', 'bumper-rack', - 19.75, z, 90, { options: { load: 'colour' } } );
add( 'platforms', 'ground-base-jammer', - 19.1, 4.6, 90, { finish: 'red', options: { ...L2 }, anim: rep( 'armsBoth', 4.6, 0, 0.95 ), hero: true } );
add( 'platforms', 'kettlebell-rack', - 19.95, 7.75, 90, { options: { load: 'set' }, hero: true } );
add( 'platforms', 'barbell-storage', - 19.9, - 11.6, 0, { options: { load: 'showcase' } } );
add( 'platforms', 'barbell-storage', - 19.15, - 11.6, 0, { options: { load: 'olympic' } } );
add( 'platforms', 'chalk-bowl', - 18.35, - 11.65, 0 );
add( 'platforms', 'cleaning-station', - 20.05, 3.25, 90 );

// ---- free weights: dumbbell racks against the mirror, benches facing it
[ 'lb-5-50', 'lb-55-100', 'lb-105-150' ].forEach( ( load, i ) => add( 'free-weights', 'dumbbell-rack', 12.78, - 7.25 + 2.55 * i, - 90, { options: { load }, hero: i === 1 } ) );
for ( const [ i, z ] of [ - 7.6, - 5.7, - 3.8, - 1.9 ].entries() ) add( 'free-weights', 'adjustable-bench', 10.75, z, - 90, { options: { backAngle: [ 30, 45, 75, 0 ][ i ] }, finish: i === 1 ? 'red' : 'house' } );
for ( const [ i, z ] of [ - 6.65, - 2.85 ].entries() ) for ( const s of [ - 1, 1 ] ) add( 'free-weights', 'dumbbells', 10.75, z + 0.16 * s, i ? 4 * s : - 6 * s, { options: { weight: i ? 80 : 55 } } );
add( 'free-weights', 'preacher-curl-bench', 10.7, 0.15, - 90, { bar: { asset: 'ez-curl-bar', options: {}, plates: [ 10 ], ...KG, collar: 'spring' }, hero: true } );
add( 'free-weights', 'fixed-barbell-rack', 12.3, 1.35, - 90 );

// ---- display plinths (the kit's zone gives no height: y = the plinth's top)
const on = ( p, asset, u, rot, options, extra = {} ) => {

	const a = p.rot * Math.PI / 180, x = p.pos[ 0 ] + Math.cos( a ) * u, z = p.pos[ 1 ] - Math.sin( a ) * u;
	add( 'display', asset, x, z, p.rot + rot, { y: p.top, options, plinth: p.id, ...extra } );

};
on( PLINTHS[ 0 ], 'bumper-plates', 0, 0, { set: 'lineup' }, { hero: true } );
on( PLINTHS[ 1 ], 'iron-plates', 0, 0, { set: 'lineup', units: 'kg' } );
on( PLINTHS[ 2 ], 'kettlebells', 0, 0, { set: 'lineup' }, { hero: true } );
on( PLINTHS[ 3 ], 'collars', - 1.38, 0, { set: 'trio' }, { hero: true } );
on( PLINTHS[ 3 ], 'change-plates', - 0.47, 0, { set: 'lineup' } );
on( PLINTHS[ 3 ], 'fixed-barbells', 0.93, 0, { weight: 20 } );

// ---- turf lane: open for the camera; landmine at the far end
add( 'turf', 'landmine', 7.5, 10.0, - 90, { options: { load: '20', yaw: 0, pitch: 14 }, anim: rep( 'pitch', 4.8, 14, 42 ), hero: true } );

// kit along the wall edge of the turf: the lane itself stays open
const EDGE = 11.95;
add( 'turf', 'kettlebell-rack', - 9.0, EDGE, 180, { options: { load: 'set' } } );
add( 'turf', 'bumper-rack', - 6.6, EDGE, 180, { options: { load: 'colour' } } );
add( 'turf', 'adjustable-bench', - 3.2, EDGE - 0.1, 90, { finish: 'red', options: { backAngle: 45 } } );
for ( const s of [ - 1, 1 ] ) add( 'turf', 'dumbbells', - 1.75 + 0.16 * s, EDGE - 0.15, 90 + 4 * s, { options: { weight: 55 } } );
add( 'turf', 'bumper-rack', 0.6, EDGE, 180, { options: { load: 'colour' } } );
add( 'turf', 'foam-rollers', 2.9, EDGE, 180 );

// ---- stretch + abs
add( 'stretch', 'mats', 12.4, 7.95, - 90 );
add( 'stretch', 'foam-rollers', 12.75, 9.35, - 90 );
add( 'stretch', 'band-board', 12.8, 10.75, - 90 );
for ( const x of [ 9.5, 10.75 ] ) add( 'stretch', 'ab-bench', x, 8.45, 180, { options: { backAngle: x > 10 ? 25 : 15 } } );
for ( const z of [ 9.75, 10.55 ] ) add( 'stretch', 'mats', 11.35, z, 0, { options: { layout: 'flat' } } );
add( 'stretch', 'cable-column', 9.55, 11.6, 180, { anim: rep( 'pull', 4.4, 0, 0.45 ) } );
add( 'stretch', 'water-fountain', 12.7, 12.0, 180 );

// ---- cardio mezzanine (consoles to the west, users look out over the gym)
for ( let i = 0; i < 9; i ++ ) add( 'cardio', 'treadmill', 14.65, - 11.55 + 1.2 * i, - 90, { anim: loop( 'beltPhase', 0.7294 ), hero: i === 0 } );
for ( let i = 0; i < 4; i ++ ) add( 'cardio', 'stair-climber', 14.45, - 0.55 + 1.2 * i, - 90, { anim: loop( 'stairPhase', 0.8, i * 0.29 % 1 ), finish: i === 1 ? 'red' : 'house' } );
for ( let i = 0; i < 5; i ++ ) add( 'cardio', 'rower', 18.95, - 11.6 + 1.05 * i, - 90, { anim: loop( 'stroke', 24 / 60, i * 0.618 % 1 ), hero: i === 0 } );
for ( let i = 0; i < 6; i ++ ) add( 'cardio', 'air-bike', 18.5, - 5.9 + 1.1 * i, - 90, { anim: loop( 'crank', 70 / 60, i * 0.618 % 1 ), finish: i % 3 === 1 ? 'red' : 'house' } );
for ( const z of [ 1.6, 2.4, 3.2 ] ) add( 'cardio', 'mats', 18.7, z, 0, { options: { layout: 'flat' } } );
add( 'cardio', 'cleaning-station', 20.1, 4.2, - 90 );
add( 'cardio', 'water-fountain', 20.05, 5.2, - 90 );

// ---- reception (ground floor, under the deck)
for ( let i = 0; i < 4; i ++ ) add( 'reception', 'lockers', 14.35 + 1.26 * i, 2.35, 0, { finish: 'red', ...( i === 1 ? { options: { door: '3', open: 0.6 } } : {} ) } );
add( 'reception', 'reception-desk', 16.7, 9.0, 180, { hero: true } );
add( 'reception', 'water-fountain', 19.6, 2.3, 0 );

// ---- overhead fittings (y = bottom of the item)
for ( const [ i, [ x, z ] ] of [ [ - 6, - 1.0 ], [ 6.0, 1.0 ] ].entries() ) add( 'overhead', 'hvls-fan', x, z, 0, { y: 5.32, anim: loop( 'spin', 24 / 60, i * 0.13 ), hero: ! i } );
for ( const [ x, z, r ] of [ [ - 15, - 6.3, 45 ], [ - 3, - 6.3, 0 ], [ 9, - 6.3, - 45 ], [ - 15, 6.3, 135 ], [ - 3, 6.3, 180 ], [ 9, 6.3, - 135 ] ] ) add( 'overhead', 'speakers', x, z, r, { y: 6.42 } );
add( 'overhead', 'speakers', 17.65, - 5.2, 0, { y: 5.9 } ); // over the deck aisle, on a drop pole (building.js)

export const SLOTS = slots;

export const zoneById = ( id ) => ZONES.find( ( z ) => z.id === id );

/** Floor top height for a slot (y override, else its zone's floor). */
export function slotY( s ) {

	if ( s.y !== undefined ) return s.y;
	const z = zoneById( s.zone );
	return z ? FLOORS[ z.floor ] ?? 0 : 0;

}
