// Warehouse gym layout: building dimensions, zones and equipment slots.
// Data only (plus two tiny row helpers); the scene and the plan drawing both read it.
//
// World axes: metres, Y up. X runs along the building (west -27 .. east +27), Z across the span
// (north -15 .. south +15). Origin = centre of the slab.
// Slot: { id, asset, pos: [x, z], rot (deg, yaw), y?, finish?, options?, bar?, rest?, anim? }
//   rot: the asset's +Z (its front / approach side, CONVENTIONS.md) faces (sin rot, cos rot):
//   0 = faces south (+Z), 180 = north, 90 = east (+X), -90 = west.
//   y: defaults to the zone's floor top (slab 0, rubber 0.02, mezzanine 3.6 ...).

export const BUILDING = {
	length: 54, // X, 9 bays of 6 m
	span: 30, // Z, clear-span lattice trusses
	bay: 6,
	eaves: 8.6, // outer roof surface at the wall line
	pitchDeg: 6,
	trussBottom: 7.0, // underside of the bottom chord = clear height
	skin: 0.12, // outer skin to liner (insulated panel)
	plinth: 1.5, // exterior blockwork plinth
	dado: 2.4, // interior painted blockwork
	clerestory: [ 5.6, 7.0 ], // sill, head (long walls, every bay)
	mezzanine: { x: [ 19.0, 27.0 ], level: 3.6, slab: 0.25 },
	eastBlockWall: 19.0, // changing rooms + reception under the mezzanine
	receptionOpening: [ 2.6, 6.6 ], // z range of the opening in the x = 19 wall
	rollerDoor: { wall: 'south', x: [ - 24.5, - 19.5 ], height: 5.0, open: true },
	rollerDoorWest: { wall: 'west', z: [ 10.4, 14.4 ], height: 4.5, open: false },
	entrance: { wall: 'east', z: [ 8.4, 10.6 ], height: 2.4 },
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
	{ id: 'functional', name: 'Functional + rig', rect: [ - 26.8, - 18.2, - 14.8, 9.9 ], floor: 'rubber', note: 'rig on the west wall, platforms, GHD / reverse hyper, ground-base, conditioning kit' },
	{ id: 'turf', name: 'Turf sled lane', rect: [ - 26.8, 4.0, 10.3, 14.8 ], floor: 'turf', note: '30.8 x 4.5 m, 2 lanes, starts at the open roller door' },
	{ id: 'rack-row', name: 'Rack row', rect: [ - 17.6, 7.0, - 14.8, - 10.8 ], floor: 'platform', note: '8 power racks on inlaid platforms along the north wall' },
	{ id: 'cable', name: 'Cable + smith', rect: [ 7.4, 18.8, - 14.8, - 10.8 ], floor: 'rubber', note: 'cable crossover, smith machine, functional trainer' },
	{ id: 'benches', name: 'Olympic bench row', rect: [ - 17.6, - 2.0, - 8.8, - 5.9 ], floor: 'rubber', note: 'flat / incline / decline pairs + plate trees' },
	{ id: 'plate-loaded', name: 'Plate-loaded upper body', rect: [ - 17.6, - 2.0, - 5.3, 2.6 ], floor: 'rubber', note: '2 facing rows of 6 commercial-style machines' },
	{ id: 'selectorized', name: 'Selectorized upper body', rect: [ - 0.8, 9.6, - 8.8, 2.6 ], floor: 'concrete', note: '3 rows of 4; the lat pulldown is the hero' },
	{ id: 'free-weights', name: 'Dumbbells + free weights', rect: [ 11.0, 18.8, - 8.8, 2.6 ], floor: 'rubber', note: 'mirror wall on the east block, 2 DB racks, benches' },
	{ id: 'legs', name: 'Plate-loaded legs', rect: [ - 17.6, - 2.0, 4.4, 9.9 ], floor: 'rubber', note: 'leg press, hack, pendulum, V-squat, belt squat, hip thrust' },
	{ id: 'selectorized-legs', name: 'Selectorized legs', rect: [ - 0.8, 9.6, 4.4, 9.9 ], floor: 'concrete', note: '2 rows: extension / curls / hip + lever singles and calves' },
	{ id: 'conditioning', name: 'Conditioning', rect: [ 4.6, 11.0, 10.3, 14.8 ], floor: 'rubber', note: 'rowers, air bikes, ski ergs at the end of the turf' },
	{ id: 'stretch', name: 'Stretch + abs', rect: [ 11.4, 18.8, 6.8, 14.8 ], floor: 'rubber', note: 'mats, rollers, band board, ab bench' },
	{ id: 'cardio', name: 'Cardio mezzanine', rect: [ 19.2, 26.8, - 14.8, 4.4 ], floor: 'deck', note: 'deck at +3.6 m over the changing rooms, looking west over the gym' },
	{ id: 'reception', name: 'Reception (ground)', rect: [ 19.2, 26.8, 2.6, 14.8 ], floor: 'concrete', note: 'entrance doors on the east gable; opening into the gym at z 2.6..6.6' },
];

export const WALKWAYS = [
	{ name: 'Spine (east-west)', rect: [ - 18.2, 18.8, - 10.8, - 8.8 ] },
	{ name: 'Cross aisle', rect: [ - 18.2, 18.8, 2.6, 4.4 ] },
	{ name: 'Aisle A', rect: [ - 2.0, - 0.8, - 8.8, 9.9 ] },
	{ name: 'Aisle B', rect: [ 9.6, 11.0, - 8.8, 9.9 ] },
];

const slots = [];
const add = ( zone, asset, x, z, rot = 0, extra = {} ) => {

	const n = slots.filter( ( s ) => s.zone === zone ).length + 1;
	slots.push( { id: `${zone}-${String( n ).padStart( 2, '0' )}`, zone, asset, pos: [ + x.toFixed( 3 ), + z.toFixed( 3 ) ], rot, ...extra } );

};

const row = ( zone, assets, x0, step, z, rot, extra = {} ) => assets.forEach( ( a, i ) => a && add( zone, a, x0 + i * step, z, rot, extra ) );

// ---- rack row: 8 power racks facing the spine, bar on the J-cups; benches parked in 3 bays
for ( let i = 0; i < 8; i ++ ) add( 'rack-row', 'power-rack', - 16.1 + 3 * i, - 13.75, 0, { bar: 'mens20' } );
for ( const i of [ 1, 4, 6 ] ) add( 'rack-row', 'adjustable-bench', - 16.1 + 3 * i, - 11.75, 0 );
add( 'rack-row', 'chalk-bowl', - 17.3, - 11.6, 0 );
add( 'rack-row', 'chalk-bowl', 6.6, - 11.6, 0 );

// ---- cable + smith along the north wall
add( 'cable', 'cable-crossover', 10.2, - 13.2, 0 );
add( 'cable', 'smith-machine', 14.3, - 13.35, 0 );
add( 'cable', 'functional-trainer', 17.4, - 13.4, 0 );

// ---- Olympic bench row (uprights to the north, by the spine)
row( 'benches', [ 'olympic-flat-bench', 'olympic-flat-bench', 'olympic-incline-bench', 'olympic-incline-bench', 'olympic-decline-bench', 'olympic-decline-bench' ], - 16.2, 2.6, - 7.35, 0, { bar: 'mens20' } );
for ( const x of [ - 14.9, - 9.7, - 4.5 ] ) add( 'benches', 'plate-tree', x, - 7.35, 0 );

// ---- plate-loaded upper body: two facing rows
row( 'plate-loaded', [ 'iso-bench-press', 'iso-incline-press', 'iso-decline-press', 'iso-wide-chest', 'iso-shoulder-press', 'seated-dip' ], - 16.3, 2.6, - 3.9, 0 );
row( 'plate-loaded', [ 'iso-row', 'iso-high-row', 'iso-low-row', 'iso-front-pulldown', 'iso-dy-row', 't-bar-row' ], - 16.3, 2.6, 1.3, 180 );

// ---- selectorized upper body: 3 rows of 4
row( 'selectorized', [ 'lat-pulldown', 'seated-row', 'chest-press', 'shoulder-press' ], 0.4, 2.55, - 7.2, 0 );
slots.find( ( s ) => s.asset === 'lat-pulldown' ).anim = { control: 'pull', kind: 'rep' };
row( 'selectorized', [ 'pec-fly-rear-delt', 'assisted-dip-chin', 'biceps-curl', 'triceps-extension' ], 0.4, 2.55, - 3.0, 180 );
row( 'selectorized', [ 'ab-crunch', 'cable-column', 'cable-column', 'functional-trainer' ], 0.4, 2.55, 1.15, 0 );

// ---- free weights: dumbbell racks against the mirror wall, benches facing it
add( 'free-weights', 'dumbbell-rack', 18.25, - 5.9, - 90 );
add( 'free-weights', 'dumbbell-rack', 18.25, - 2.55, - 90 );
add( 'free-weights', 'kettlebell-rack', 18.4, 1.25, - 90 );
for ( const z of [ - 7.0, - 4.6, - 2.2, 0.2 ] ) add( 'free-weights', 'adjustable-bench', 16.0, z, - 90 );
add( 'free-weights', 'flat-utility-bench', 13.6, - 7.0, - 90 );
add( 'free-weights', 'flat-utility-bench', 13.6, - 4.6, - 90 );
add( 'free-weights', 'preacher-curl-bench', 13.6, - 1.9, - 90 );
add( 'free-weights', 'fixed-barbell-rack', 11.6, - 7.6, 90 );
add( 'free-weights', 'plate-tree', 11.6, - 4.9, 90 );
add( 'free-weights', 'barbell-storage', 11.6, - 3.2, 90 );
add( 'free-weights', 'bumper-rack', 11.75, - 1.4, 90 );
add( 'free-weights', 'cleaning-station', 11.4, 1.9, 90 );

// ---- plate-loaded legs (front to the cross aisle)
row( 'legs', [ 'leg-press-45', 'hack-squat', 'pendulum-squat', 'v-squat', 'belt-squat', 'glute-drive', 'seated-leg-press' ], - 16.4, 2.15, 7.15, 180 );

// ---- selectorized legs: two rows
row( 'selectorized-legs', [ 'leg-extension', 'seated-leg-curl', 'hip-abductor', 'hip-adductor', 'glute-kickback', 'back-extension-select' ], 0.1, 1.75, 5.55, 180 );
row( 'selectorized-legs', [ 'lying-leg-curl', 'iso-leg-extension', 'iso-kneeling-leg-curl', 'seated-calf', 'standing-calf' ], 0.4, 2.0, 8.85, 0 );

// ---- functional + rig (west end)
add( 'functional', 'rig', - 25.7, - 2.0, 90 );
add( 'functional', 'ghd', - 20.0, - 13.4, 0 );
add( 'functional', 'reverse-hyper', - 22.4, - 13.5, 0 );
add( 'functional', 'back-extension', - 24.8, - 13.6, 0 );
add( 'functional', 'battle-rope', - 22.6, - 11.2, 90 );
add( 'functional', 'bumper-rack', - 20.0, - 9.8, 0 );
add( 'functional', 'plyo-boxes-soft', - 19.2, - 8.6, - 90 );
add( 'functional', 'plyo-box-wood', - 23.6, - 9.2, 0 );
add( 'functional', 'plyo-box-wood', - 22.6, - 9.2, 0 );
add( 'functional', 'lifting-platform', - 21.2, - 5.0, 90 );
add( 'functional', 'lifting-platform', - 21.2, - 1.4, 90 );
add( 'functional', 'med-balls', - 19.0, - 3.0, - 90 );
add( 'functional', 'slam-balls', - 19.0, - 1.2, - 90 );
add( 'functional', 'sandbags', - 19.2, 0.6, - 90 );
add( 'functional', 'dip-station', - 19.4, 2.6, - 90 );
add( 'functional', 'landmine', - 23.4, 3.6, 90 );
add( 'functional', 'ground-base-combo', - 21.6, 4.6, 90 );
add( 'functional', 'ground-base-jammer', - 21.6, 7.6, 90 );
add( 'functional', 'farmers-handles', - 25.4, 5.0, 90 );
add( 'functional', 'yoke', - 25.2, 8.7, 90 );
add( 'functional', 'barbell-storage', - 19.0, 6.0, - 90 );
add( 'functional', 'climbing-rope', - 21.0, - 7.4, 0, { y: 1.9 } );
add( 'functional', 'gymnastic-rings', - 25.0, 0.6, 90, { y: 1.15 } );
add( 'functional', 'wall-ball-target', - 26.7, 7.0, 90, { y: 2.75 } );

// ---- turf lane
add( 'turf', 'sled', - 24.4, 11.5, 90 );
add( 'turf', 'sled', - 24.4, 13.6, 90 );
add( 'turf', 'agility-kit', - 4.0, 13.6, 90 );

// ---- conditioning
row( 'conditioning', [ 'rower', 'rower', 'rower' ], 5.3, 0.9, 12.55, 0 );
row( 'conditioning', [ 'air-bike', 'air-bike' ], 8.3, 0.9, 12.6, 0 );
add( 'conditioning', 'ski-erg', 10.2, 11.4, 0 );
add( 'conditioning', 'ski-erg', 10.2, 13.5, 0 );

// ---- stretch + abs
for ( const x of [ 12.3, 13.3, 14.3 ] ) for ( const z of [ 8.6, 11.4 ] ) add( 'stretch', 'mats', x, z, 0 );
add( 'stretch', 'ab-bench', 16.2, 8.6, 0 );
add( 'stretch', 'ab-bench', 16.2, 11.6, 0 );
add( 'stretch', 'foam-rollers', 18.6, 12.6, - 90 );
add( 'stretch', 'band-board', 18.7, 10.0, - 90 );
add( 'stretch', 'water-fountain', 18.7, 7.6, - 90 );

// ---- cardio mezzanine (front / console to the west, users look out over the gym)
for ( let i = 0; i < 8; i ++ ) add( 'cardio', 'treadmill', 20.6, - 13.8 + 1.4 * i, - 90 );
add( 'cardio', 'curved-treadmill', 20.6, - 2.4, - 90 );
add( 'cardio', 'curved-treadmill', 20.6, - 1.0, - 90 );
add( 'cardio', 'stair-climber', 20.4, 0.7, - 90 );
add( 'cardio', 'stair-climber', 20.4, 2.1, - 90 );
for ( let i = 0; i < 6; i ++ ) add( 'cardio', 'spin-bike', 23.2, - 13.9 + 1.0 * i, - 90 );
for ( let i = 0; i < 3; i ++ ) add( 'cardio', 'upright-bike', 23.2, - 7.4 + 1.0 * i, - 90 );
for ( let i = 0; i < 2; i ++ ) add( 'cardio', 'recumbent-bike', 23.4, - 4.0 + 1.1 * i, - 90 );
for ( let i = 0; i < 5; i ++ ) add( 'cardio', 'elliptical', 25.7, - 13.4 + 1.3 * i, - 90 );

// ---- reception (ground floor, under the deck)
add( 'reception', 'reception-desk', 24.4, 12.0, - 90 );
add( 'reception', 'lockers', 25.9, 4.2, - 90 );

// ---- overhead fittings (y = bottom of the item)
for ( const [ x, z ] of [ [ - 9, - 1.5 ], [ 3, - 1.5 ] ] ) slots.push( { id: `overhead-fan-${x}`, zone: 'overhead', asset: 'hvls-fan', pos: [ x, z ], rot: 0, y: 6.1 } );
for ( const [ x, z ] of [ [ - 15, - 9.8 ], [ 3, - 9.8 ], [ - 15, 3.5 ], [ 3, 3.5 ] ] ) slots.push( { id: `overhead-speaker-${x}-${z}`, zone: 'overhead', asset: 'speakers', pos: [ x, z ], rot: 0, y: 6.55 } );

export const SLOTS = slots;

export const zoneById = ( id ) => ZONES.find( ( z ) => z.id === id );

/** Floor top height for a slot (y override, else its zone's floor). */
export function slotY( s ) {

	if ( s.y !== undefined ) return s.y;
	const z = zoneById( s.zone );
	return z ? FLOORS[ z.floor ] ?? 0 : 0;

}
