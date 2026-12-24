// Turns a gym data file (src/gyms/<name>.js) into a plan the engine and the checks can use, and finds what is wrong with it.
//   const plan = createPlan( data, ASSETS );   // { room, zones, slots, theme, mood, shots, problems }
//   problems: [ { level: 'error' | 'warning', where, text } ]; slots with an error are left out of plan.slots
// Pure data: no scene, no geometry. The format is described in the starter file (npm run new-gym) and in .claude/skills/build-a-gym.
//
// World axes: metres, origin in the middle of the floor. +X east, +Z south, Y up. rot 0 = the piece's front faces south.
import { FINISH_TYPES, STANDARD_SLOTS } from '../core/finish.js';
import { PRESET_NAMES, findPreset, lockFinishSpec, presetSlotsFor } from '../core/finish-presets.js';
import { MOTION, RACK_POSE, READY } from './ready.js';

export const WALLS = [ 'north', 'south', 'east', 'west' ];
export const LOOKS = {
	walls: [ 'plaster', 'block', 'brick', 'panel' ],
	floor: [ 'concrete', 'rubber', 'wood' ],
	ceiling: [ 'plaster', 'tiles', 'joists', 'black' ],
	zone: [ 'rubber', 'platform', 'turf', 'wood' ],
};
export const ZONE_TOP = { rubber: 0.02, platform: 0.03, turf: 0.02, wood: 0.02 }; // height of a floor patch
export const MOODS = [ 'day', 'bright', 'evening' ];
export const MAX_ROOM = 25; // metres: the volume the soft light is baked in (src/scene/warehouse/gi.js)

// ---------------------------------------------------------------------------------------------- closest name
function distance( a, b ) {

	let row = Array.from( { length: b.length + 1 }, ( _, i ) => i );
	for ( let i = 1; i <= a.length; i ++ ) {

		const next = [ i ];
		for ( let j = 1; j <= b.length; j ++ ) next[ j ] = Math.min( row[ j ] + 1, next[ j - 1 ] + 1, row[ j - 1 ] + ( a[ i - 1 ] === b[ j - 1 ] ? 0 : 1 ) );
		row = next;

	}

	return row[ b.length ];

}

/** The name in `list` closest to `name`: by spelling, with a bonus for whole words in common ('bench-flat' finds 'olympic-flat-bench'). */
export function closest( name, list ) {

	const n = String( name ).toLowerCase(), words = n.split( /[^a-z0-9]+/ ).filter( Boolean );
	const score = ( s ) => distance( n, s.toLowerCase() ) - 4 * words.filter( ( w ) => s.toLowerCase().split( /[^a-z0-9]+/ ).includes( w ) ).length;
	return [ ...list ].sort( ( a, b ) => score( a ) - score( b ) )[ 0 ];

}

const orClosest = ( v, list ) => `did you mean "${closest( v, list )}"? (${list.length <= 24 ? list.join( ', ' ) : 'all ids are in EQUIPMENT.md'})`;

// ---------------------------------------------------------------------------------------------- finishes
const FREE_KIT = new Set( [ 'olympic-barbell', 'ez-curl-bar', 'trap-bar', 'safety-squat-bar', 'multi-grip-bar', 'technique-bar', 'fixed-barbells', 'dumbbells', 'kettlebells', 'iron-plates', 'bumper-plates', 'change-plates', 'collars', 'lifting-platform' ] );

/**
 * Finish of one piece: the gym's theme, then the slot's own finish on top. A preset is spelled out slot by slot, so the
 * plates on a machine keep their own colours. Bars, plates, bells and platforms only change when the slot asks for it.
 */
export function finishFor( theme, own, id, meta ) {

	const out = {};
	const has = ( slot ) => slot in ( meta?.finishSlots ?? {} ) || slot in STANDARD_SLOTS;
	const typesOf = ( slot ) => meta?.finishSlots?.[ slot ]?.types ?? STANDARD_SLOTS[ slot ]?.types;
	const put = ( spec ) => {

		if ( ! spec ) return;
		const { preset, ...slots } = typeof spec === 'string' ? { preset: spec } : spec;
		if ( preset ) {

			const { preset: _, ...locked } = lockFinishSpec( { preset }, meta );
			Object.assign( out, presetSlotsFor( preset, meta, typesOf ), locked );

		}

		Object.assign( out, slots );

	};

	if ( ! FREE_KIT.has( id ) ) put( theme );
	put( own );
	const spec = {};
	for ( const [ slot, v ] of Object.entries( out ) ) {

		if ( ! has( slot ) ) continue;
		const p = v && typeof v === 'object' ? { ...v } : v in FINISH_TYPES ? { type: v } : { color: v };
		if ( p.type && ! typesOf( slot )?.includes( p.type ) ) delete p.type;
		spec[ slot ] = { metalness: null, ...p }; // a new colour does not keep the flake of the default one

	}

	return spec;

}

function finishProblems( spec, id, meta ) {

	if ( spec == null ) return [];
	const { preset, ...slots } = typeof spec === 'string' ? { preset: spec } : spec;
	const out = [];
	if ( preset !== undefined && ! findPreset( preset ) ) out.push( `unknown finish preset "${preset}", ${orClosest( preset, PRESET_NAMES )}` );
	const names = [ ...new Set( [ ...Object.keys( STANDARD_SLOTS ), ...Object.keys( meta?.finishSlots ?? {} ) ] ) ];
	if ( id ) for ( const k of Object.keys( slots ) ) if ( ! names.includes( k ) ) out.push( `${id} has no finish slot "${k}", ${orClosest( k, names )}` );
	return out;

}

// ---------------------------------------------------------------------------------------------- options and motion
export function controlsOf( meta ) {

	const c = meta.controls ?? [];
	return Array.isArray( c ) ? c : Object.entries( c ).map( ( [ key, v ] ) => ( { key, ...v } ) );

}

/** Text for every option value a control does not allow. Keys no control names are left to checkOptionKeys. */
function optionProblems( options, meta ) {

	const out = [];
	for ( const c of controlsOf( meta ) ) {

		const v = options[ c.key ];
		if ( v === undefined ) continue;
		if ( c.values && ! c.values.some( ( x ) => String( x ) === String( v ) ) ) out.push( `option ${c.key}: ${JSON.stringify( v )} is not one of ${c.values.map( ( x ) => JSON.stringify( x ) ).join( ', ' )}` );
		else if ( c.min !== undefined && ( typeof v !== 'number' || v < c.min || v > c.max ) ) out.push( `option ${c.key}: ${JSON.stringify( v )} is outside ${c.min} .. ${c.max}` );
		else if ( c.type === 'bool' && typeof v !== 'boolean' ) out.push( `option ${c.key}: ${JSON.stringify( v )} must be true or false` );

	}

	return out;

}

/** Keys build() does not know, found by building the piece once and watching what it reads. Only pieces with a key no control names are built. */
export function unknownOptions( options, asset ) {

	const known = new Set( controlsOf( asset.meta ).map( ( c ) => c.key ) );
	const odd = Object.keys( options ).filter( ( k ) => ! known.has( k ) );
	if ( ! odd.length ) return [];
	const root = asset.build( new Proxy( {}, { get: ( _, k ) => ( typeof k === 'string' && known.add( k ), undefined ), has: ( _, k ) => ( known.add( k ), false ) } ) );
	for ( const k of Object.keys( root.userData.options ?? {} ) ) known.add( k );
	known.delete( 'finish' );
	return odd.filter( ( k ) => ! known.has( k ) ).map( ( k ) => `unknown option "${k}", ${orClosest( k, [ ...known ] )}` );

}

/** anim: true | 'control' | { control, lo, hi, period, phase } -> what equipment.js plays. n = running number, so neighbours are out of step. */
function motionOf( anim, id, meta, options, n ) {

	const own = MOTION[ id ], ask = typeof anim === 'string' ? { control: anim } : anim === true ? {} : anim;
	const live = controlsOf( meta ).filter( ( c ) => c.live && ( c.animate === 'rep' || c.animate === 'loop' ) );
	if ( own === false || ! live.length ) return { problem: 'it has no motion to play' };
	const c = ask.control ? live.find( ( x ) => x.key === ask.control ) : live[ 0 ];
	if ( ! c ) return { problem: `no motion "${ask.control}", ${orClosest( ask.control, live.map( ( x ) => x.key ) )}` };
	const phase = ask.phase ?? + ( ( n * 0.618 + 0.13 ) % 1 ).toFixed( 4 ), set = c.requires;
	if ( c.animate === 'loop' ) {

		const speed = c.rateKey ? options[ c.rateKey ] ?? controlsOf( meta ).find( ( x ) => x.key === c.rateKey )?.default ?? 1 : 1;
		return { anim: { control: c.key, kind: 'loop', rate: ask.rate ?? ( c.rate ?? 1 ) * speed, phase, set } };

	}

	const d = own && ( ! ask.control || ask.control === live[ 0 ].key ) ? own : {};
	return { anim: { kind: 'rep', lo: c.min, hi: c.min + ( c.max - c.min ) * 0.95, period: 4.4 * ( 0.94 + 0.12 * ( ( n * 0.382 ) % 1 ) ), ...d, ...ask, control: c.key, phase, set } };

}

// ---------------------------------------------------------------------------------------------- the plan
const num = ( v ) => typeof v === 'number' && Number.isFinite( v );
const point = ( v, n ) => Array.isArray( v ) && v.length === n && v.every( num );

const SLOT_KEYS = [ 'asset', 'pos', 'rot', 'y', 'finish', 'options', 'load', 'bar', 'anim', 'empty', 'id' ];
const TOP_KEYS = [ 'name', 'room', 'zones', 'theme', 'mood', 'equipment', 'shots' ];
const ROOM_KEYS = [ 'length', 'width', 'height', 'walls', 'floor', 'ceiling', 'doors', 'windows', 'mirrors', 'strips', 'lights' ];

export function createPlan( data, ASSETS ) {

	const problems = [];
	const add = ( level, where, text ) => problems.push( { level, where, text } );
	const error = ( w, t ) => add( 'error', w, t ), warn = ( w, t ) => add( 'warning', w, t );
	const keys = ( o, list, where ) => {

		for ( const k of Object.keys( o ?? {} ) ) if ( ! list.includes( k ) ) error( where, `unknown field "${k}", ${orClosest( k, list )}` );

	};

	const oneOf = ( v, list, where ) => {

		if ( list.includes( v ) ) return v;
		error( where, `"${v}" is not known, ${orClosest( v, list )}` );
		return list[ 0 ];

	};

	keys( data, TOP_KEYS, 'gym' );

	// ---- room
	const r = data.room ?? {}, ids = Object.keys( ASSETS ).filter( ( i ) => ! i.startsWith( '_' ) );
	keys( r, ROOM_KEYS, 'room' );
	const size = {};
	for ( const [ k, lo, hi, d ] of [ [ 'length', 2, MAX_ROOM, 8 ], [ 'width', 2, MAX_ROOM, 6 ], [ 'height', 2.2, 8, 3 ] ] ) {

		size[ k ] = num( r[ k ] ) ? Math.min( hi, Math.max( lo, r[ k ] ) ) : d;
		if ( size[ k ] !== r[ k ] ) error( 'room', `${k}: ${r[ k ]} must be a number of metres from ${lo} to ${hi}` );

	}

	const look = ( v, list, d, where ) => {

		const o = typeof v === 'string' ? { look: v } : { ...v };
		o.look = o.look === undefined ? d : oneOf( o.look, list, where );
		return o;

	};

	const { north, south, east, west, ...all } = typeof r.walls === 'string' ? { look: r.walls } : r.walls ?? {};
	const walls = {};
	for ( const [ side, own ] of Object.entries( { north, south, east, west } ) ) walls[ side ] = look( { ...all, ...( typeof own === 'string' ? { look: own } : own ) }, LOOKS.walls, 'plaster', `room.walls.${side}` );
	const holes = ( list, kind, d ) => ( list ?? [] ).map( ( h, i ) => {

		const where = `room.${kind}[${i}]`, o = { at: 0, sill: 0, ...d, ...h };
		o.wall = oneOf( o.wall, WALLS, where );
		const run = o.wall === 'north' || o.wall === 'south' ? size.length : size.width;
		if ( Math.abs( o.at ) + o.width / 2 > run / 2 - 0.05 ) error( where, `${o.width} m wide at ${o.at} does not fit in the ${o.wall} wall (${run} m, middle = 0)` );
		if ( o.sill + o.height > size.height - 0.05 ) error( where, `its top is at ${( o.sill + o.height ).toFixed( 2 )} m, the ceiling at ${size.height} m` );
		return o;

	} );
	const room = {
		...size, walls,
		floor: look( r.floor, LOOKS.floor, 'concrete', 'room.floor' ),
		ceiling: look( r.ceiling, LOOKS.ceiling, 'plaster', 'room.ceiling' ),
		doors: holes( r.doors, 'doors', { width: 1.0, height: 2.1, kind: 'solid' } ),
		windows: holes( r.windows, 'windows', { width: 1.8, height: 1.2, sill: 0.95 } ),
		mirrors: holes( r.mirrors, 'mirrors', { width: 3, height: 1.8, sill: 0.35 } ),
		strips: ( r.strips ?? [] ).map( ( s, i ) => ( { y: size.height - 0.25, color: '#ffffff', ...s, wall: oneOf( s.wall, WALLS, `room.strips[${i}]` ) } ) ),
		lights: r.lights,
	};
	for ( const [ i, d ] of room.doors.entries() ) oneOf( d.kind, [ 'solid', 'glass', 'garage' ], `room.doors[${i}].kind` );
	if ( ! room.doors.length ) warn( 'room', 'no door: the walkway check starts from the largest free area' );

	// ---- floor patches
	const zones = ( data.zones ?? [] ).flatMap( ( z, i ) => {

		const where = `zones[${i}]`;
		if ( ! point( z.rect, 4 ) || z.rect[ 0 ] >= z.rect[ 1 ] || z.rect[ 2 ] >= z.rect[ 3 ] ) return error( where, 'rect must be [ x0, x1, z0, z1 ] with x0 < x1 and z0 < z1' ), [];
		const [ x0, x1, z0, z1 ] = z.rect, L = size.length / 2 + 0.001, W = size.width / 2 + 0.001;
		if ( x0 < - L || x1 > L || z0 < - W || z1 > W ) error( where, `rect reaches outside the ${size.length} x ${size.width} m room` );
		const floor = oneOf( z.floor, LOOKS.zone, where );
		return [ { ...z, floor, top: ZONE_TOP[ floor ] } ];

	} );
	const floorAt = ( x, z ) => zones.reduce( ( y, q ) => ( x >= q.rect[ 0 ] && x <= q.rect[ 1 ] && z >= q.rect[ 2 ] && z <= q.rect[ 3 ] ? Math.max( y, q.top ) : y ), 0 );

	for ( const t of finishProblems( data.theme ) ) error( 'theme', t );
	const theme = typeof data.theme === 'string' ? { preset: data.theme } : { ...data.theme };
	const mood = typeof data.mood === 'string' ? { name: data.mood } : { name: 'day', ...data.mood };
	mood.name = oneOf( mood.name, MOODS, 'mood' );

	// ---- equipment
	const slots = [];
	let moving = 0;
	( data.equipment ?? [] ).forEach( ( e, i ) => {

		const id = e.id ?? `#${i + 1} ${e.asset}`, before = problems.length;
		keys( e, SLOT_KEYS, id );
		const A = ids.includes( e.asset ) ? ASSETS[ e.asset ] : null;
		if ( ! A ) return error( id, `unknown piece "${e.asset}", did you mean "${closest( e.asset, ids )}"? (all ids are in EQUIPMENT.md)` );
		if ( ! point( e.pos, 2 ) ) return error( id, `pos must be [ x, z ] in metres, not ${JSON.stringify( e.pos )}` );
		if ( e.rot !== undefined && ! num( e.rot ) ) return error( id, `rot must be degrees, not ${JSON.stringify( e.rot )}` );

		const ready = e.load === 'ready' ? READY[ e.asset ] : {};
		if ( ! ready ) return error( id, `load: 'ready' does nothing here: ${e.asset} carries no weights` );
		if ( typeof e.load === 'string' && e.load !== 'ready' ) return error( id, `load must be 'ready' or [ { mounts, plates } ], not "${e.load}"` );
		const options = { ...ready.options, ...e.options };
		for ( const t of [ ...optionProblems( options, A.meta ), ...unknownOptions( options, A ) ] ) error( id, t );
		for ( const t of finishProblems( e.finish, e.asset, A.meta ) ) error( id, t );

		let bar = e.bar === false ? undefined : e.bar ?? ready.bar;
		if ( bar ) {

			bar = { asset: 'olympic-barbell', collar: 'spring', ...( bar === true ? {} : bar ) };
			const B = ids.includes( bar.asset ) ? ASSETS[ bar.asset ] : null;
			if ( ! B ) return error( id, `unknown bar "${bar.asset}", did you mean "${closest( bar.asset, ids.filter( ( k ) => /bar/.test( k ) ) )}"?` );
			const iron = [ 'rubber', 'urethane' ].includes( bar.material );
			bar.material ??= bar.units === 'lb' ? 'rubber' : 'bumper';
			bar.units ??= iron ? 'lb' : 'kg';
			bar.seat ??= e.asset === 'lifting-platform';
			bar.options = { ...( e.asset === 'power-rack' ? RACK_POSE[ bar.asset ] : {} ), ...bar.options };
			if ( ! bar.collar ) delete bar.collar;
			for ( const t of [ ...optionProblems( bar.options, B.meta ), ...unknownOptions( bar.options, B ) ] ) error( id, `bar: ${t}` );

		}

		const load = Array.isArray( e.load ) ? e.load : e.load ? [ e.load ].filter( ( l ) => typeof l === 'object' ) : [];
		const s = { id, index: i, asset: e.asset, pos: e.pos.slice(), rot: e.rot ?? 0, finish: e.finish, options, load: load.length ? load : ready.load, bar, empty: e.empty };
		for ( const [ k, l ] of ( s.load ?? [] ).entries() ) if ( ! Array.isArray( l.mounts ) || ! Array.isArray( l.plates ) ) return error( id, `load[${k}] needs mounts: [ names ] and plates: [ weights ]` );
		if ( e.anim ) {

			const m = motionOf( e.anim, e.asset, A.meta, options, moving );
			if ( m.problem ) warn( id, `anim: ${m.problem}` );
			else {

				moving ++;
				s.anim = m.anim;

			}

		}

		s.y = e.y ?? floorAt( ...e.pos );
		s.autoY = e.y === undefined; // wall and ceiling pieces then go to their mounting height (build.js)
		if ( ! problems.slice( before ).some( ( p ) => p.level === 'error' ) ) slots.push( s );

	} );
	if ( ! data.equipment?.length ) warn( 'equipment', 'the list is empty' );

	const shots = {};
	for ( const [ k, s ] of Object.entries( data.shots ?? {} ) ) {

		if ( ! point( s.pos, 3 ) || ! point( s.look, 3 ) ) error( `shots.${k}`, 'needs pos: [ x, y, z ] and look: [ x, y, z ]' );
		else shots[ k ] = { fov: 55, label: k, ...s };

	}

	const L = size.length / 2, W = size.width / 2;
	if ( ! Object.keys( shots ).length ) for ( const [ k, sx, sz ] of [ [ 'south-east', 1, 1 ], [ 'south-west', - 1, 1 ], [ 'north-east', 1, - 1 ] ] ) shots[ k ] = { pos: [ sx * ( L - 0.4 ), Math.min( 1.75, size.height - 0.5 ), sz * ( W - 0.4 ) ], look: [ - sx * L * 0.4, 0.8, - sz * W * 0.4 ], fov: 65, label: `From the ${k}` };
	return { name: data.name ?? 'My gym', room, zones, theme, mood, slots, shots, problems, floorAt, finish: ( own, id, meta ) => finishFor( theme, own === 'house' ? null : own, id, meta ) };

}
