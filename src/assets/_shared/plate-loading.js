// Shared plate loading: put Olympic plates (src/assets/iron-plates) on anything that holds
// them - barbell sleeves, Smith machine sleeves, leg press sled and storage horns, plate-tree
// horns - through one "plate mount" contract (CONVENTIONS.md, Anchors > Plate mounts).
//
// ---------------------------------------------------------------------------------------
// MOUNT (what every adapter returns)
//   {
//     name,            unique per host: barbell / smith 'left' | 'right', horns their anchor name
//     kind,            'sleeve' | 'sled' | 'storage' | ...
//     host,            the asset root the mount belongs to
//     follow,          the Object3D the plates are parented to, so they move with it: the host
//                      root for fixed mounts, the sled group (leg press) or the bar carriage (smith)
//                      or the sleeve group (barbell, sleeves spin) for moving ones
//     start,           Vector3 in follow's frame: the axis point ON THE STOP FACE (collar /
//                      bumper face) the first plate's inner face sits against
//     end,             Vector3 in follow's frame: the free tip of the sleeve / horn on the axis
//     axis,            unit Vector3 in follow's frame, start -> end
//     length,          usable length |end - start| (m)
//     diameter,        bore class (0.05 = Olympic 2 in)
//     sleeveDiameter,  actual sleeve / horn diameter (the plate bore must clear it)
//     maxPlate,        largest plate diameter the mount takes (m), or null (plate tree horns)
//     minPlate, smallest plate diameter, or null: slot cradles where plates rest on rails
//                      (bumper-rack: 450 mm only); smaller plates are refused 'too-small'
//     anchor,          the host's own anchor record (read-only)
//   }
//
// ADAPTERS (host anchors -> mounts; hosts keep their own anchor formats)
//   barbellMounts( bar )   userData.barSpec: the stop face is the outermost bar section wider
//                          than the plate bore before the loadable sleeve (the collar's shoulder
//                          ring, sleeveStart + 1 mm on the house bar); follow = 'sleeve-left|right'
//   smithMounts( smith )   userData.anchors.plateSleeves.left|right (asset space, live);
//                          follow = userData.parts.bar (the moving bar carriage)
//   hornMounts( host )     userData.anchors.plateHorns (leg press, plate tree): kind 'sled' horns
//                          use their `local` frame in anchors.sled; storage horns the host root;
//                          plate-tree `maxPlate` is carried over
//   mountsOf( host )       picks the adapter; getMount( host, name ) one mount by name
//
// LOADING
//   loadPlates( mount, weights, options ) -> result
//     weights: [45, 45, 25] or [{ weight, units, material }], loaded IN ORDER from the stop face
//     outward, flush (each plate's inner face on the previous plate's outer face; options.gap adds a
//     gap). Calling it again on the same mount continues the stack. Checks per plate: the bore
//     clears the sleeve, the diameter <= mount.maxPlate, the stack fits the usable length.
//     options: units ('lb'), material ('rubber'), detail ('high'|'low'|'far'), finish (the plates'
//       own finish spec, independent of the host's), plateColor, numbers, spin ('random' (seeded
//       per mount + plate) | radians), gap (0), overflow: 'report' (default: load what fits, stop at
//       the first plate that does not, list the rest) | 'refuse' (load nothing if any plate fails) |
//       'throw'.
//     result: { ok, group (the stack's finished plate group), pivot, mount, added: [specs],
//       rejected: [{ weight, units, reason: 'overflow' | 'too-large' | 'bore' }], plates: [{ spec,
//       offset }] (whole stack), used (m), free (m), total: { lb, kg, count } (whole stack),
//       addedTotal }
//   unloadPlates( mount, count = all ) -> { removed: [specs], total, used }: takes plates off the
//     free end (reverse order of loading), rebuilds or removes the stack group.
//   loadOnto( host, { [mountName]: weights }, options ) -> { results, total }
//   stackOf( mount ), stacksOf( host ), syncPlates( host ) (re-reads live anchors for mounts
//     whose host had no moving object to follow; not needed for the four house hosts) COLLARS: addCollar( mount, 'spring' | 'leverClamp' | 'competition', { detail, finish, open,
//     spin } ) clamps a collar on the sleeve outside the last plate (stack.collar = { type, spec,
//     offset, group }); loadPlates( ..., { collar: type } ) does it after loading; a collared sleeve
//     keeps the collar's width free when more plates load and the collar slides out / back in with
//     loadPlates / unloadPlates. removeCollar( mount ), collarOf( mount ), collarsOf( host ). plateRadiusOf( item ), maxPlateRadius( host ): exact plate radii (not Box3 of spun instances).
//
// Structure: follow -> pivot ('plate-mount <name>', at start, +Z = axis) -> plate group
// (createPlateInstances: one InstancedMesh per distinct plate and part, own initFinish).
// A plate i sits at pivot-local (0, 0, offset_i + T_i / 2), spun about its axis.
import * as THREE from 'three';
import { plateSpec, createPlateInstances, plateFrame, LB } from '../iron-plates/index.js';
import { disposeFinish, followHostFinish } from '../../core/finish.js';
import { BUMPER_FAMILIES } from '../bumper-plates/plates.js';
import { collarSpec, createCollar, COLLAR_TYPES } from '../collars/collars.js';

export { COLLAR_TYPES, collarSpec };

// ------------------------------------------------------------------------------- plate families
// (additive) Plates other than the iron grip plates load through the same API: an item's
// `material` picks its FAMILY. 'rubber' | 'urethane' (and anything unknown) = iron-plates, exactly
// as before; bumper / change plates register their own family below. A family is
//   { name, owns( material ) -> bool, spec( weight, units, material ) -> spec, instances( items,
//     transforms, o ) -> finished Group (like createPlateInstances), envelope?( spec ) -> bands }
// where spec carries at least { key, weight, units, material, massKg, D, R, T, bore, rb } (metres).
const IRON_FAMILY = Object.freeze( {
	name: 'iron', owns: ( m ) => m == null || m === 'rubber' || m === 'urethane',
	spec: ( w, u, m ) => plateSpec( w, u, m ), instances: ( items, mats, o ) => createPlateInstances( items, mats, o ),
} );
const FAMILIES = [];

/** Register a plate family (later registrations win over earlier ones; iron is the fallback). */
export function registerPlateFamily( family ) {

	const i = FAMILIES.findIndex( ( f ) => f.name === family.name );
	if ( i >= 0 ) FAMILIES.splice( i, 1 );
	FAMILIES.unshift( family );
	return family;

}

for ( const f of BUMPER_FAMILIES ) registerPlateFamily( f ); // 'bumper' (colour-coded), 'bumper-black'

/** The family that owns a plate material ('rubber', 'urethane', 'bumper', 'change', ...). */
export function plateFamilyOf( material ) {

	return FAMILIES.find( ( f ) => f.owns( material ) ) ?? IRON_FAMILY;

}

/** Spec of one plate item (weight | { weight, units, material }) through its family. */
export function plateSpecOf( item, units = 'lb', material = 'rubber' ) {

	const it = typeof item === 'object' && item !== null ? item : { weight: item };
	const m = it.material ?? material;
	return plateFamilyOf( m ).spec( it.weight, it.units ?? units, m );

}

export const OLYMPIC_BORE = 0.0504;
const EPS = 1e-6;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const Z = V( 0, 0, 1 );

/** Express a host-space point + direction in `follow`'s frame (world matrices are updated). */
function toFollow( host, follow, p, d ) {

	host.updateWorldMatrix( true, true );
	if ( follow === host ) return { p: p.clone(), d: d.clone().normalize() };
	const w = host.localToWorld( p.clone() );
	const wd = d.clone().transformDirection( host.matrixWorld );
	const inv = follow.matrixWorld.clone().invert();
	return { p: w.applyMatrix4( inv ), d: wd.transformDirection( inv ).normalize() };

}

function makeMount( o ) {

	const axis = o.axis ?? o.end.clone().sub( o.start ).normalize();
	return {
		name: o.name, kind: o.kind ?? 'sleeve', host: o.host, follow: o.follow ?? o.host,
		start: o.start.clone(), end: o.end.clone(), axis: axis.clone().normalize(),
		length: o.length ?? o.start.distanceTo( o.end ),
		diameter: o.diameter ?? 0.05, sleeveDiameter: o.sleeveDiameter ?? o.diameter ?? 0.05,
		maxPlate: o.maxPlate ?? null, minPlate: o.minPlate ?? null, anchor: o.anchor ?? null, live: o.live ?? null,
	};

}

// ------------------------------------------------------------------------------- adapters
/** Barbell (userData.barSpec): one mount per sleeve, plates follow the spinning sleeve groups. */
export function barbellMounts( bar, o = {} ) {

	const b = bar.userData.barSpec;
	if ( ! b ) return [];
	const rBore = ( o.bore ?? OLYMPIC_BORE ) / 2;
	let stop = b.sleeveStart;
	for ( const [ , x1, r ] of b.sections ?? [] ) if ( r > rBore && x1 <= b.sleeveEnd - 0.01 ) stop = Math.max( stop, x1 );
	return [ [ 'left', - 1 ], [ 'right', 1 ] ].map( ( [ side, s ] ) => {

		const follow = bar.getObjectByName( `sleeve-${side}` ) ?? bar;
		const a = toFollow( bar, follow, V( s * stop, b.axisY, 0 ), V( s, 0, 0 ) );
		const e = toFollow( bar, follow, V( s * b.sleeveEnd, b.axisY, 0 ), V( s, 0, 0 ) );
		return makeMount( {
			name: side, kind: 'sleeve', host: bar, follow, start: a.p, end: e.p, axis: a.d,
			length: b.sleeveEnd - stop, diameter: 0.05, sleeveDiameter: 2 * b.sleeveRadius,
			anchor: { stop, sleeveStart: b.sleeveStart, sleeveEnd: b.sleeveEnd },
		} );

	} );

}

/** Smith machine (anchors.plateSleeves, live asset-space): plates follow userData.parts.bar. */
export function smithMounts( smith ) {

	const S = smith.userData.anchors?.plateSleeves;
	if ( ! S ) return [];
	const bar = smith.userData.parts?.bar ?? null;
	return [ 'left', 'right' ].filter( ( k ) => S[ k ] ).map( ( side ) => {

		const a = S[ side ];
		const follow = bar ?? smith;
		const st = toFollow( smith, follow, a.innerCollarFace ?? a.start, a.axis );
		const en = toFollow( smith, follow, a.end, a.axis );
		return makeMount( {
			name: side, kind: 'sleeve', host: smith, follow, start: st.p, end: en.p, axis: st.d,
			length: a.length, diameter: a.diameter ?? 0.05, sleeveDiameter: a.sleeveDiameter ?? a.diameter ?? 0.05, anchor: a,
			live: bar ? null : () => ( { start: a.innerCollarFace ?? a.start, axis: a.axis } ),
		} );

	} );

}

/** Horn hosts (anchors.plateHorns): leg press (sled + storage) and plate tree. */
export function hornMounts( host ) {

	const H = host.userData.anchors?.plateHorns;
	if ( ! H ) return [];
	const sled = host.userData.anchors?.sled ?? null;
	return H.map( ( h ) => {

		const onSled = h.parent === 'sled' && sled && h.local;
		const follow = onSled ? sled : host;
		const start = onSled ? h.local.start : h.start, end = onSled ? h.local.end : h.end;
		return makeMount( {
			name: h.name, kind: h.kind ?? 'storage', host, follow, start, end,
			axis: end.clone().sub( start ).normalize(), length: h.length ?? start.distanceTo( end ),
			diameter: h.diameter ?? 0.05, sleeveDiameter: h.sleeveDiameter ?? h.diameter ?? 0.05,
			maxPlate: h.maxPlate ?? null, minPlate: h.minPlate ?? null, anchor: h,
		} );

	} );

}

/** Every plate mount a host publishes (barbell, smith, horn hosts). */
export function mountsOf( host ) {

	if ( host.userData.barSpec ) return barbellMounts( host );
	if ( host.userData.anchors?.plateSleeves ) return smithMounts( host );
	if ( host.userData.anchors?.plateHorns ) return hornMounts( host );
	return [];

}

export function getMount( host, name ) {

	const m = mountsOf( host ).find( ( x ) => x.name === name );
	if ( ! m ) throw new Error( `plate-loading: "${host.name}" has no plate mount "${name}" (have: ${mountsOf( host ).map( ( x ) => x.name ).join( ', ' )})` );
	return m;

}

// ------------------------------------------------------------------------------- stacks
const stackKey = ( m ) => `${m.host.uuid}|${m.name}`;

function stacks( follow ) {

	return ( follow.userData.plateStacks ??= {} );

}

/** Current stack on a mount (or null). */
export function stackOf( mount ) {

	return stacks( mount.follow )[ stackKey( mount ) ] ?? null;

}

/** Every stack loaded on a host (all its follow objects). */
export function stacksOf( host ) {

	const out = [];
	host.traverse( ( o ) => {

		if ( o.userData.plateStacks ) for ( const s of Object.values( o.userData.plateStacks ) ) if ( s.mount.host === host ) out.push( s );

	} );
	return out;

}

function hashSpin( name, i ) {

	let h = 2166136261;
	for ( const c of `${name}#${i}` ) h = Math.imul( h ^ c.charCodeAt( 0 ), 16777619 );
	return ( ( h >>> 0 ) / 4294967296 ) * Math.PI * 2;

}

function totals( plates ) {

	const kg = plates.reduce( ( a, p ) => a + p.spec.massKg, 0 );
	return { kg: + kg.toFixed( 3 ), lb: + ( kg / LB ).toFixed( 2 ), count: plates.length };

}

function rebuild( stack ) {

	const { mount, plates, options: o } = stack;
	if ( stack.group ) {

		stack.group.removeFromParent();
		for ( const x of stack.group.userData.plateFamilies ? stack.group.children.slice() : [ stack.group ] ) disposeFinish( x );
		stack.group = null;

	}

	if ( ! plates.length ) {

		dropIfEmpty( stack ); // a collar alone on the sleeve keeps the pivot
		return;

	}

	// one finished instance group per plate family (iron only = exactly one group, as before)
	const byFamily = new Map();
	for ( const p of plates ) {

		const f = plateFamilyOf( p.spec.material );
		if ( ! byFamily.has( f ) ) byFamily.set( f, [] );
		byFamily.get( f ).push( p );

	}

	const groups = [ ...byFamily ].map( ( [ f, list ] ) => {

		const items = list.map( ( p ) => ( { weight: p.spec.weight, units: p.spec.units, material: p.spec.material } ) );
		const mats = list.map( ( p ) => plateFrame( V( 0, 0, p.offset + p.spec.T / 2 ), Z, p.spin ) );
		const fo = { detail: o.detail, finish: o.finish, plateColor: o.plateColor, numbers: o.numbers, material: f === IRON_FAMILY ? o.material : list[ 0 ].spec.material };
		return f.instances( items, mats, fo );

	} );
	let g = groups[ 0 ];
	if ( groups.length > 1 ) {

		g = new THREE.Group();
		g.userData.plateFamilies = groups.length; // a mixed stack: one finished group per family below
		for ( const x of groups ) g.add( x );

	}

	g.name = `plates ${mount.name}`;
	g.userData.plateStack = { mount: mount.name, count: plates.length };
	stack.pivot.add( g );
	stack.group = g;
	for ( const x of groups ) followHostFinish( mount.host, x ); // take the host's current house preset (finish.js "Nested finishes")

}

function placePivot( pivot, start, axis ) {

	pivot.position.copy( start );
	pivot.quaternion.setFromUnitVectors( Z, axis.clone().normalize() );
	pivot.updateMatrixWorld( true );

}

/**
 * Load plates onto a mount, from the stop face outward, in order. See the header.
 * @param {object} mount  from an adapter (mountsOf / getMount)
 * @param {Array<number|{weight:number,units?:string,material?:string}>} weights
 * @param {object} [options]
 */
export function loadPlates( mount, weights, options = {} ) {

	const o = { units: 'lb', material: 'rubber', detail: 'high', spin: 'random', gap: 0, overflow: 'report', ...options };
	const stack = ensureStack( mount );

	for ( const k of [ 'detail', 'finish', 'plateColor', 'numbers', 'material' ] ) if ( options[ k ] !== undefined || stack.options[ k ] === undefined ) stack.options[ k ] = o[ k ];

	// a collar on the sleeve, or one asked for with options.collar, keeps its width free
	const wantCollar = o.collar ? collarSpec( o.collar ) : null;
	const reserve = ( stack.collar?.spec ?? wantCollar )?.width ?? 0;
	const added = [], rejected = [];
	let used = stack.used;
	const bore = mount.sleeveDiameter ?? mount.diameter;
	const list = weights.map( ( w ) => ( typeof w === 'object' ? { units: o.units, material: o.material, ...w } : { weight: w, units: o.units, material: o.material } ) );
	let stopped = false;
	for ( const it of list ) {

		const spec = plateFamilyOf( it.material ).spec( it.weight, it.units, it.material );
		let reason = null;
		if ( stopped ) reason = 'overflow';
		else if ( spec.bore <= bore + EPS ) reason = 'bore';
		else if ( mount.maxPlate && spec.D > mount.maxPlate + EPS ) reason = 'too-large';
		else if ( mount.minPlate && spec.D < mount.minPlate - EPS ) reason = 'too-small'; // cradles sized for one diameter
		else if ( used + ( added.length ? o.gap : ( stack.plates.length ? o.gap : 0 ) ) + spec.T + reserve > mount.length + EPS ) {

			reason = 'overflow';
			stopped = true;

		}

		if ( reason ) {

			rejected.push( { weight: spec.weight, units: spec.units, reason } );
			continue;

		}

		const offset = used + ( stack.plates.length + added.length ? o.gap : 0 );
		const i = stack.plates.length + added.length;
		const spin = o.spin === 'random' ? hashSpin( mount.name, i ) : Number( o.spin ) || 0;
		added.push( { spec, offset, spin } );
		used = offset + spec.T;

	}

	const refuse = rejected.length && o.overflow !== 'report';
	if ( refuse && o.overflow === 'throw' ) throw new Error( `plate-loading: ${mount.name}: ${rejected.map( ( r ) => `${r.weight}${r.units} ${r.reason}` ).join( ', ' )}` );
	if ( ! refuse && added.length ) {

		stack.plates.push( ...added );
		stack.used = used;
		rebuild( stack );
		seatCollar( stack );

	} else dropIfEmpty( stack );

	let collar = null;
	if ( wantCollar && ! refuse && stack.collar?.spec.type !== wantCollar.type ) {

		const c = addCollar( mount, wantCollar.type, { detail: o.detail, finish: o.collarFinish, open: o.collarOpen, spin: o.collarSpin } );
		if ( ! c.ok ) collar = { rejected: c.reason };

	}

	const st = stackOf( mount ) ?? stack; // addCollar may have re-created an emptied stack
	const plates = st.plates.slice();
	if ( st.collar ) collar = { type: st.collar.type, offset: st.collar.offset, width: st.collar.spec.width, massKg: st.collar.spec.massKg };
	return {
		ok: rejected.length === 0, mount: mount.name, group: st.group, pivot: st.pivot,
		added: refuse ? [] : added.map( ( a ) => a.spec ), rejected,
		plates: plates.map( ( p ) => ( { spec: p.spec, offset: p.offset, spin: p.spin } ) ),
		used: st.used, free: mount.length - st.used,
		total: totals( plates ), addedTotal: totals( refuse ? [] : added ), collar,
	};

}

/** Take `count` plates off the free end of a mount (default all). */
export function unloadPlates( mount, count = Infinity ) {

	const stack = stackOf( mount );
	if ( ! stack ) return { removed: [], total: totals( [] ), used: 0 };
	const n = Math.min( count, stack.plates.length );
	const removed = stack.plates.splice( stack.plates.length - n, n ).reverse();
	const last = stack.plates[ stack.plates.length - 1 ];
	stack.used = last ? last.offset + last.spec.T : 0;
	rebuild( stack );
	seatCollar( stack );
	return { removed: removed.map( ( p ) => p.spec ), total: totals( stack.plates ), used: stack.used };

}

// ------------------------------------------------------------------------------- stack helpers
/** The stack on a mount, created (pivot on the stop face) if there is none. */
function ensureStack( mount ) {

	const all = stacks( mount.follow );
	const key = stackKey( mount );
	if ( ! all[ key ] ) {

		const pivot = new THREE.Object3D();
		pivot.name = `plate-mount ${mount.name}`;
		pivot.userData.plateMount = mount.name;
		placePivot( pivot, mount.start, mount.axis );
		mount.follow.add( pivot );
		all[ key ] = { mount, pivot, plates: [], used: 0, group: null, options: {}, collar: null };

	}

	return all[ key ];

}

/** Remove a stack that holds neither plates nor a collar. */
function dropIfEmpty( stack ) {

	if ( stack.plates.length || stack.collar ) return;
	stack.pivot.removeFromParent();
	const all = stacks( stack.mount.follow );
	if ( all[ stackKey( stack.mount ) ] === stack ) delete all[ stackKey( stack.mount ) ];

}

/** Slide a stack's collar onto its last plate (or the stop face). */
function seatCollar( stack ) {

	const c = stack.collar;
	if ( ! c ) return;
	c.offset = stack.used;
	c.group.position.set( 0, 0, c.offset );
	c.group.updateMatrixWorld( true );

}

// ------------------------------------------------------------------------------- collars
/**
 * Clamp a collar on a mount's sleeve, outside the last plate (on the stop face if there are none).
 * Later loadPlates / unloadPlates calls slide it along (a plate loaded on a collared sleeve keeps room
 * for it). Types: 'spring' (spring clip, 19 mm), 'leverClamp' (lever clamp, 50 mm), 'competition'
 * (2.5 kg, 40 mm); src/assets/collars. The collar follows the host's house preset.
 * @param {object} mount
 * @param {string} [type]
 * @param {object} [options] detail, finish (the collar's own), open (lever-clamp lever up), spin (rad about the axis)
 * @returns {{ ok, reason?: 'type' | 'bore' | 'no-room', mount, collar: { type, spec, offset, group } | null, massKg }}
 */
export function addCollar( mount, type = 'spring', options = {} ) {

	const spec = collarSpec( type );
	if ( ! spec ) return { ok: false, reason: 'type', mount: mount.name, collar: null, massKg: 0 };
	const stack = ensureStack( mount );
	const sleeve = mount.sleeveDiameter ?? mount.diameter ?? 0.05;
	let reason = null;
	if ( spec.bore < sleeve - EPS || spec.bore - sleeve > 0.003 ) reason = 'bore'; // a collar clamps: within 3 mm of the sleeve
	else if ( stack.used + spec.width > mount.length + EPS ) reason = 'no-room';
	if ( reason ) {

		dropIfEmpty( stack );
		return { ok: false, reason, mount: mount.name, collar: null, massKg: 0 };

	}

	removeCollarGroup( stack );
	const group = createCollar( spec.type, { detail: options.detail ?? stack.options.detail ?? 'high', finish: options.finish, open: !! options.open } );
	group.name = `collar ${mount.name}`;
	group.rotation.z = Number( options.spin ) || 0;
	stack.pivot.add( group );
	stack.collar = { type: spec.type, spec, offset: stack.used, group };
	seatCollar( stack );
	followHostFinish( mount.host, group );
	return { ok: true, mount: mount.name, collar: stack.collar, massKg: spec.massKg };

}

function removeCollarGroup( stack ) {

	if ( ! stack.collar ) return null;
	const c = stack.collar;
	c.group.removeFromParent();
	disposeFinish( c.group );
	stack.collar = null;
	return c.spec;

}

/** Take the collar off a mount. Returns { removed: spec | null }. */
export function removeCollar( mount ) {

	const stack = stackOf( mount );
	if ( ! stack ) return { removed: null };
	const removed = removeCollarGroup( stack );
	dropIfEmpty( stack );
	return { removed };

}

/** The collar on a mount: { type, spec, offset, group } or null. */
export const collarOf = ( mount ) => stackOf( mount )?.collar ?? null;

/** Every collar on a host: [ { mount, type, spec, offset } ]. */
export function collarsOf( host ) {

	return stacksOf( host ).filter( ( s ) => s.collar ).map( ( s ) => ( { mount: s.mount.name, type: s.collar.type, spec: s.collar.spec, offset: s.collar.offset } ) );

}

// ------------------------------------------------------------------------------- exact plate radii
/** Outer radius (m) of one plate item through its family (Box3 of spun instances over-reaches by up to sqrt 2). */
export const plateRadiusOf = ( item, units = 'lb', material = 'rubber' ) => plateSpecOf( item, units, material ).R;

/** Largest loaded plate radius on a host (0 = no plates). */
export function maxPlateRadius( host ) {

	let r = 0;
	for ( const s of stacksOf( host ) ) for ( const p of s.plates ) r = Math.max( r, p.spec.R );
	return r;

}

/** Load several mounts of one host: { left: [45, 45], right: [45, 45] } or { 'horn-1': [...] }. */
export function loadOnto( host, map, options = {} ) {

	const mounts = mountsOf( host );
	const results = {};
	for ( const [ name, weights ] of Object.entries( map ) ) {

		const m = mounts.find( ( x ) => x.name === name );
		if ( ! m ) throw new Error( `plate-loading: "${host.name}" has no plate mount "${name}"` );
		results[ name ] = loadPlates( m, weights, options );

	}

	const kg = Object.values( results ).reduce( ( a, r ) => a + r.total.kg, 0 );
	return { results, total: { kg: + kg.toFixed( 3 ), lb: + ( kg / LB ).toFixed( 2 ) } };

}

/** Re-place stacks on mounts whose host had no moving object to follow (mount.live). */
export function syncPlates( host ) {

	for ( const s of stacksOf( host ) ) {

		if ( ! s.mount.live ) continue;
		const a = s.mount.live();
		placePivot( s.pivot, a.start, a.axis );

	}

}

// ------------------------------------------------------------------------------- floor seating
/** World y of the lowest plate rim on a host (Infinity = no plates). */
export function lowestPlatePoint( host ) {

	host.updateWorldMatrix( true, true );
	let low = Infinity;
	const o = new THREE.Vector3(), a = new THREE.Vector3();
	for ( const s of stacksOf( host ) ) {

		s.pivot.updateMatrixWorld( true );
		o.setFromMatrixPosition( s.pivot.matrixWorld );
		a.set( 0, 0, 1 ).transformDirection( s.pivot.matrixWorld );
		const k = Math.sqrt( Math.max( 0, 1 - a.y * a.y ) );
		for ( const p of s.plates ) for ( const d of [ p.offset, p.offset + p.spec.T ] ) low = Math.min( low, o.y + a.y * d - p.spec.R * k );

	}

	return low;

}

/**
 * A loaded bar lying on the floor rests on its largest plates: move the host along +Y (its parent's
 * frame, assumed unrotated) so the lowest plate rim sits on `floorY` (default 0). Returns the lift (m).
 */
export function seatOnPlates( host, floorY = 0 ) {

	const low = lowestPlatePoint( host );
	if ( ! Number.isFinite( low ) ) return 0;
	const lift = floorY - low;
	host.position.y += lift;
	host.updateMatrixWorld( true );
	return lift;

}

