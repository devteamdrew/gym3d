// Selectorized abdominal crunch in the style of a commercial selectorized abdominal crunch.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Everything is built in MACHINE space (metres): x = 0 the bench's centre plane, z = 0 the centre of the two
// pivot posts, +Z the way the user faces (foot end), inside one group shifted so the footprint is centred.
//   tower     on the user's right (-X), 4 x 2 in, radiused corner at the foot end, placard towards +X
//   base      front rail with the peg post and the bench beam; cross rail that bends up into the far pivot post
//   arm       2 x 3 in tube on the main shaft between the posts: counterweight box, cam disc, second pivot
//   carriage  two ear plates on the second pivot, cross tube, shoulder pad, head pad, two handles. A follower
//             roller on the ears runs in the fixed C slot, so the pads tilt faster than the arm turns
//
// Drive (all pulleys in the plane x = cableX): stem fitting -> T1 (tower top) -> T2 (bracket on the head side of
// the tower) -> down -> round the foot side of the CAM -> clamp on the cam. Lift is solved from constant cable
// length (createRouteRig), the carriage from the slot (solveCarriage); neither is animated.
//
// Live: setCrunch( u ), setSelectedPlate( n ), setAddOn( 0..2 ). The real machine has no other adjustment.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { createPulley, placePulley, sheavePitchRadius, senseFor, createRouteRig } from '../_shared/cable-system.js';
import { PartBin, binMeshes, alongAxis, roundTubeGeometry, createLeverRig } from '../_shared/lever-arm.js';
import { cylY, ringY } from '../_shared/linear-carriage.js';
import { createWeightStack, createStackShroud } from '../_shared/weight-stack.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
const neg = ( v ) => v.clone().negate();
/** Unit vector in the YZ plane, `deg` from +Z (forward) towards +Y (up). */
const yz = ( deg ) => V( 0, Math.sin( deg * D2R ), Math.cos( deg * D2R ) );

const CABLE_D = 0.0056;
const SHEAVE = { od: 4.5 * I, width: 0.023, cableDiameter: CABLE_D };
const PR = sheavePitchRadius( SHEAVE );

export const DIM = {
	overall: { x: 35 * I, y: 55 * I, z: 62 * I },
	shift: { x: 0.2249, z: - 0.26 }, // machine space -> asset origin (footprint centre)
	floor: 0.0125, // rubber sole + foot plate
	cableX: - 0.5495,
	tower: { inner: - 0.5105, w: 4 * I, d: 2 * I, top: 55 * I, head: 0.3332, foot: 0.8158, over: 0.2917, bend: 0.133, deck: 0.21, placard: 1.186, slot: [ 1.195, 1.318 ] },
	stack: { depth: 0.1, pitch: 0.0254, bottom: 0.222, rodSpacing: 0.156, rodDiameter: 0.75 * I, fitting: 0.12, park: 1.076, addH: 0.05 },
	pulley: { y: 1.278, t2: 0.279 },
	post: { near: - 0.3434, far: - 0.6383, top: 0.753, bend: 0.15 },
	cross: { y: 0.038, end: 0.186 },
	rail: { y: 0.104, z: 0.8165, end: 0.19 },
	brace: { y: 0.265 },
	beam: { tilt: 24.8, tilt2: 12.8, low: [ 0.088, 0.741 ], end: [ 0.424, - 0.23 ] }, // underside points [ y, z ]
	bench: { y: 0.4715, z: 0.2575, w: 0.29, len: 0.64, t: 0.058, crown: 0.004 },
	pegPost: { top: [ 0.7115, 0.9115 ], kink: [ 0.3032, 1.0209 ], foot: [ 0.108, 0.823 ], bend: 0.13 },
	pegs: { x: 0.2, sleeve: 0.056, r: 0.0235, at: [ [ 0.67, 0.917 ], [ 0.48, 0.968 ] ] },
	main: { y: 0.635 },
	second: { y: 0.697, z: - 0.188 },
	follower: { y: 0.54, z: - 0.067, r: 0.0127 }, // moved onto the slot arc below
	slot: { y: 0.6633, z: - 0.0873, r: 0.1131, steel: 0.25 * I, black: 0.0215, top: [ 0.745, - 0.146 ] },
	arm: { x: - 0.466, w: 2 * I, d: 3 * I, rom: 51 },
	weight: { t0: - 0.28, t1: - 0.192, n: 0.008, w: 0.09, len: 0.246 },
	ears: { x: [ - 0.385, - 0.528 ], t: 0.0095 },
	carriage: { tilt: 7.4, y: 0.653, z: - 0.2145, w: 0.446, len: 0.26, t: 0.07, crown: 0.006, u: 0.021, gap: 0.0095, x0: - 0.545, x1: 0.2 },
	headPad: { y: 0.6915, z: - 0.444, w: 0.19, len: 0.145, t: 0.051, crown: 0.006 },
	handle: { x: 0.184, ring: [ 0.6995, - 0.418 ], tip: [ 0.879, - 0.508 ], r: 0.0165 },
	cam: { y: 0.053, z: 0.062, rim: [ - 56, 97 ], clamp: - 52, lead: 0.03 },
	pitchRadius: PR,
};

const YZ = ( [ y, z ], x = 0 ) => V( x, y, z );
const MAIN = V( 0, DIM.main.y, 0 ), SEC = V( 0, DIM.second.y, DIM.second.z ), SLOT = V( 0, DIM.slot.y, DIM.slot.z );
const FOL = SLOT.clone().addScaledVector( V( 0, DIM.follower.y, DIM.follower.z ).sub( SLOT ).normalize(), DIM.slot.r );
// main arm at rest: AU from the main shaft towards the second pivot, AN square to it (up)
const AU = SEC.clone().sub( MAIN ).normalize(), AN = V( 0, - AU.z, AU.y );
const AP = ( x, t, n = 0 ) => MAIN.clone().addScaledVector( AU, t ).addScaledVector( AN, n ).setX( x );
// bench: BU up the pad (towards the head), BN out of its face; BU2 / BN2 = the flatter head end of the beam
const BU = yz( 180 - DIM.beam.tilt ), BN = yz( 90 - DIM.beam.tilt ), BU2 = yz( 180 - DIM.beam.tilt2 ), BN2 = yz( 90 - DIM.beam.tilt2 );
// shoulder pad: SU towards the head, SN out of its face; origin = middle of its top face
const SU = yz( 180 - DIM.carriage.tilt ), SN = yz( 90 - DIM.carriage.tilt );
const CP = ( u, n, x = 0 ) => V( x, DIM.carriage.y, DIM.carriage.z ).addScaledVector( SU, u ).addScaledVector( SN, n );

// top plate first: 5 x 10 lb, then 10 x 15 lb = 200 lb; kg labels 5 x 5 + 10 x 7 = 95 kg (published 200 lb / 95 kg)
export const PLATES = Array.from( { length: 15 }, ( _, i ) => ( i < 5 ? { lb: 10, kg: 5, length: 0.255 } : { lb: 15, kg: 7, length: 0.375 } ) );
export const DEFAULTS = { crunch: 0, selectedPlate: 5, addOn: 0, units: 'lb', shroud: true, wear: 0.1 };

/** Follower position for a second pivot at p: crossing of the ear circle and the slot arc, on side s. */
function crossing( p, s, f ) {

	const d = FOL.distanceTo( SEC ), R = DIM.slot.r, ey = SLOT.y - p.y, ez = SLOT.z - p.z, L = Math.hypot( ey, ez );
	const k = ( d * d - R * R + L * L ) / ( 2 * L ), h = Math.sqrt( Math.max( d * d - k * k, 0 ) );
	return f.set( 0, p.y + ( k * ey - s * h * ez ) / L, p.z + ( k * ez + s * h * ey ) / L );

}

const SIDE = crossing( SEC, 1, V() ).distanceTo( FOL ) < 1e-6 ? 1 : - 1;
const earAngle = ( f, p ) => Math.atan2( f.z - p.z, f.y - p.y ) / D2R; // about +X, from +Y towards +Z
const EAR0 = earAngle( FOL, SEC );

/**
 * Carriage pose for an arm angle (deg): the second pivot rides the arm, the follower has to stay on the slot arc.
 * @returns {{p: THREE.Vector3, f: THREE.Vector3, angle: number}} second pivot, follower, carriage turn (deg)
 */
export function solveCarriage( deg, out = { p: V(), f: V(), angle: 0 } ) {

	out.p.copy( SEC ).sub( MAIN ).applyAxisAngle( X, deg * D2R ).add( MAIN );
	crossing( out.p, SIDE, out.f );
	const a = earAngle( out.f, out.p ) - EAR0;
	out.angle = a < - 1e-6 ? a + 360 : a;
	return out;

}

/** [x, y, r] corners -> rounded polygon points. */
function rounded( corners, seg = 5 ) {

	const out = [], n = corners.length;
	corners.forEach( ( [ x, y, r ], i ) => {

		if ( ! r ) return out.push( [ x, y ] );
		const p = V( x, y ), A = corners[ ( i - 1 + n ) % n ], B = corners[ ( i + 1 ) % n ];
		const a = V( A[ 0 ], A[ 1 ] ).sub( p ).normalize(), b = V( B[ 0 ], B[ 1 ] ).sub( p ).normalize();
		const half = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) ) / 2;
		const c = p.clone().addScaledVector( a.clone().add( b ).normalize(), r / Math.sin( half ) );
		const t0 = p.clone().addScaledVector( a, r / Math.tan( half ) ).sub( c ), t1 = p.clone().addScaledVector( b, r / Math.tan( half ) ).sub( c );
		const a0 = Math.atan2( t0.y, t0.x );
		let d = Math.atan2( t1.y, t1.x ) - a0;
		if ( d > Math.PI ) d -= 2 * Math.PI;
		if ( d < - Math.PI ) d += 2 * Math.PI;
		for ( let k = 0; k <= seg; k ++ ) out.push( [ c.x + r * Math.cos( a0 + d * k / seg ), c.y + r * Math.sin( a0 + d * k / seg ) ] );

	} );
	return out;

}

/** Flat plate from an outline in the ( u, v ) plane through `origin`, centred on it, `thick` along u x v. */
function flat( bin, key, pts, origin, u, v, thick, holes = [], bevel = 0.0008 ) {

	if ( THREE.ShapeUtils.area( pts.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ) ) < 0 ) pts = pts.slice().reverse();
	const sh = new THREE.Shape();
	pts.forEach( ( [ a, b ], i ) => ( i ? sh.lineTo( a, b ) : sh.moveTo( a, b ) ) );
	sh.closePath();
	for ( const [ a, b, r ] of holes ) sh.holes.push( G.circlePath( r, a, b ) );
	const n = new THREE.Vector3().crossVectors( u, v ).normalize();
	bin.add( key, G.createPlateGeometry( sh, { thickness: thick, bevel, bevelSegments: 1, curveSegments: 14 } ), new THREE.Matrix4().makeBasis( u, v, n ).setPosition( origin ) );

}

/** Split an upholstered pad into its vinyl and board groups. */
function splitGroups( geo ) {

	return geo.groups.slice( 0, 2 ).map( ( g ) => {

		const out = new THREE.BufferGeometry(), map = new Map(), idx = [];
		for ( let i = g.start; i < g.start + g.count; i ++ ) {

			const v = geo.index.getX( i );
			if ( ! map.has( v ) ) map.set( v, map.size );
			idx.push( map.get( v ) );

		}

		for ( const [ name, a ] of Object.entries( geo.attributes ) ) {

			const arr = new Float32Array( map.size * a.itemSize );
			for ( const [ from, to ] of map ) for ( let k = 0; k < a.itemSize; k ++ ) arr[ to * a.itemSize + k ] = a.array[ from * a.itemSize + k ];
			out.setAttribute( name, new THREE.BufferAttribute( arr, a.itemSize ) );

		}

		out.setIndex( idx );
		return out;

	} );

}

const polyLength = ( pts ) => pts.reduce( ( a, p, i ) => ( i ? a + p.distanceTo( pts[ i - 1 ] ) : 0 ), 0 );
/** Part of a polyline between two arc lengths. */
function trim( pts, s0, s1 ) {

	const out = [];
	let s = 0;
	for ( let i = 1; i < pts.length; i ++ ) {

		const L = pts[ i ].distanceTo( pts[ i - 1 ] ), at = ( q ) => pts[ i - 1 ].clone().lerp( pts[ i ], ( q - s ) / L );
		if ( s <= s0 && s + L > s0 ) out.push( at( s0 ) );
		if ( s + L >= s1 - 1e-9 ) {

			out.push( at( Math.min( s1, s + L ) ) );
			break;

		}

		if ( s + L > s0 + 1e-9 ) out.push( pts[ i ].clone() );
		s += L;

	}

	return out;

}

/** Closed profile [ r, x ][] (counter-clockwise) swept round the X axis over an arc, flat ends. Angles: yz(). */
function arcSweep( profile, a0, a1, seg ) {

	const pos = [], nor = [], uv = [], idx = [];
	const put = ( r, x, a, nr, nx ) => {

		const d = yz( a );
		pos.push( x, d.y * r, d.z * r );
		nor.push( nx, d.y * nr, d.z * nr );
		uv.push( a * D2R * r, r + x );
		return pos.length / 3 - 1;

	};

	const tri = ( a, b, c ) => {

		const g = ( i ) => V( ...pos.slice( 3 * i, 3 * i + 3 ) ), A = g( a ), n = g( b ).sub( A ).cross( g( c ).sub( A ) );
		n.dot( V( ...nor.slice( 3 * a, 3 * a + 3 ) ) ) >= 0 ? idx.push( a, b, c ) : idx.push( a, c, b );

	};

	profile.forEach( ( [ r0, x0 ], i ) => {

		const [ r1, x1 ] = profile[ ( i + 1 ) % profile.length ], L = Math.hypot( r1 - r0, x1 - x0 ), nr = ( x1 - x0 ) / L, nx = - ( r1 - r0 ) / L;
		let last = null;
		for ( let k = 0; k <= seg; k ++ ) {

			const a = a0 + ( a1 - a0 ) * k / seg, row = [ put( r0, x0, a, nr, nx ), put( r1, x1, a, nr, nx ) ];
			if ( last ) {

				tri( last[ 0 ], row[ 0 ], row[ 1 ] );
				tri( last[ 0 ], row[ 1 ], last[ 1 ] );

			}

			last = row;

		}

	} );
	const faces = THREE.ShapeUtils.triangulateShape( profile.map( ( p ) => new THREE.Vector2( ...p ) ), [] );
	for ( const [ a, s ] of [ [ a0, - 1 ], [ a1, 1 ] ] ) {

		const n = yz( a + 90 ).multiplyScalar( s ), base = pos.length / 3;
		for ( const [ r, x ] of profile ) {

			put( r, x, a, 0, 0 );
			nor.splice( - 3, 3, n.x, n.y, n.z );

		}

		for ( const f of faces ) tri( base + f[ 0 ], base + f[ 1 ], base + f[ 2 ] );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/**
 * @param {object} [options]
 * @param {number} [options.crunch=0]         stroke 0 (lying back, on the stop) .. 1 (pads upright)
 * @param {number} [options.selectedPlate=5]  pin position = plates lifted (1..15)
 * @param {number} [options.addOn=0]          5 lb add-on weights dropped onto the stack (0..2)
 * @param {'lb'|'kg'} [options.units='lb']    plate numbers
 * @param {boolean} [options.shroud=true]     frosted panel behind the stack
 * @param {number} [options.wear=0.1]         powder-coat edge wear
 * @param {string|object} [options.finish]    finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, T = D.tower, AR = D.arm, CR = D.carriage, CX = D.cableX;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const root = new THREE.Group();
	root.name = 'ab-crunch';
	const host = new THREE.Group();
	host.name = 'machine';
	host.position.set( D.shift.x, 0, D.shift.z );
	root.add( host );
	root.userData.options = { ...o, units, shroud: !! o.shroud };

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.42, wear: o.wear } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		chrome: [ 'metal', { seed: 3 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		sheave: [ 'sheaves', { seed: 7, params: { roughness: 0.4 } } ],
		grip: [ 'grips', { seed: 8, params: { roughness: 0.7 } } ],
		mark: [ 'labels', { seed: 9, params: { roughness: 0.45 } } ],
		placard: [ 'placard', { seed: 10, params: { roughness: 0.5 } } ], // own slot: stays dark under its white marks in every preset
		sign: [ 'sign', { seed: 16, params: { roughness: 0.45 } } ],
		red: [ 'accent', { seed: 11, params: { roughness: 0.45 } } ],
		weight: [ 'stack', { seed: 12 } ],
	};

	// ---- part helpers ------------------------------------------------------------------------------
	const frame = new PartBin(), arm = new PartBin(), car = new PartBin();
	// cap screw heads with a hex socket, sitting on y = 0 (lighter than the shared one: there are about 90)
	const capScrew = ( d ) => {

		const r = d * 0.75, k = d * 0.44;
		return G.mergeAll( [
			G.revolveProfile( [ [ 0.0001, 0 ], [ r, 0 ], [ r, d * 0.88 ], [ r * 0.9, d ], [ k, d ] ], { segments: 14, creaseAngle: 40 } ),
			G.revolveProfile( [ [ k, d ], [ k, d * 0.5 ], [ 0.0001, d * 0.4 ] ], { segments: 6, creaseAngle: 20, flip: true } ),
		], 'cap-screw' );

	};

	const screw = capScrew( 0.375 * I ), smallScrew = capScrew( 0.0075 );
	const washer = G.revolveProfile( [ [ 0.0118, 0 ], [ 0.0116, 0.002 ], [ 0.0045, 0.002 ] ], { segments: 16, creaseAngle: 35 } );
	const bb = ( width, height, depth, radius = 0.001, segments = 2 ) => G.createBevelBoxGeometry( { width, height, depth, radius: Math.min( radius, width / 3, height / 3, depth / 3 ), segments } );
	const boxAt = ( x, y, z, w, h, d, r, seg ) => bb( w, h, d, r, seg ).translate( x, y, z );
	const bolt = ( bin, p, n, small ) => {

		if ( ! small ) bin.add( 'zinc', washer.clone(), alongAxis( p, n ) );
		bin.add( 'zinc', ( small ? smallScrew : screw ).clone(), alongAxis( small ? p : p.clone().addScaledVector( n, 0.002 ), n ) );

	};

	const weld = ( bin, key, origin, dir, side, width, depth, plane, r = 0.0032 ) => bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width, depth, plane } ), { radius: r, pitch: 0.0115, segments: 4 } ) );
	// welded steel plate that closes a tube end
	const steelCap = ( width, depth ) => G.createPlateGeometry( G.roundedRectShape( width - 0.0006, depth - 0.0006, 0.006, 5 ), { thickness: 0.004, bevel: 0.001, bevelSegments: 2, curveSegments: 10 } ).rotateX( - Math.PI / 2 ).translate( 0, - 0.0005, 0 );
	const tube = ( bin, key, pts, side, width, depth, q = {} ) => {

		const path = pts.length > 2 ? bentPath( pts, q.bend ?? 0.08, q.seg ?? 12 ) : pts;
		bin.add( key, createSweptTubeGeometry( { points: path, width, depth, side, radius: q.radius ?? 0.006, cornerSegments: 4, cutStart: q.cutStart, cutEnd: q.cutEnd } ) );
		for ( const end of q.caps ?? [] ) {

			const a = end === 'start' ? path[ 0 ] : path[ path.length - 1 ], b = end === 'start' ? path[ 1 ] : path[ path.length - 2 ];
			bin.add( q.capKey ?? 'cap', q.capKey ? steelCap( width, depth ) : G.createEndCapGeometry( { width, depth, wall: G.GAUGE[ 11 ], radius: 0.006 } ), alongAxis( a, a.clone().sub( b ).normalize(), side ) );

		}

		return path;

	};

	/** Foot plate on a rubber sole, bolted down. */
	const foot = ( bin, cx, cz, sx, sz, holes ) => {

		for ( const [ key, y, t, r, inset ] of [ [ 'rubber', 0, 0.0032, 0.001, 0.004 ], [ 'frame', 0.0032, 0.0093, 0.0012, 0 ] ] ) {

			const sh = G.roundedRectShape( sx - inset, sz - inset, 0.009, 5 );
			bin.add( key, G.createPlateGeometry( sh, { thickness: t, bevel: r, bevelSegments: 2, curveSegments: 14 } ).rotateX( - Math.PI / 2 ).translate( cx, y + t / 2, cz ) );

		}

		for ( const [ hx, hz ] of holes ) bolt( bin, V( cx + hx, D.floor, cz + hz ), Y );

	};

	/** createPulley() parts merged into a bin (4 draw calls per pulley would blow the budget). */
	const pulley = ( bin, spec, centre, axis, up ) => {

		const g = placePulley( createPulley( { ...SHEAVE, segments: 32, ribs: 0, ...spec, slots: { sheave: 'sheave', seal: 'rubber', hardware: 'zinc', housing: 'frame' } } ), centre, axis, up );
		g.updateMatrixWorld( true );
		const span = g.userData.pulley.halfSpan;
		g.traverse( ( m ) => {

			// the stock axle stack is replaced by a plain pin and two house cap screws
			if ( m.isMesh && ! /axle|races|seals/.test( m.name ) ) bin.add( m.userData.finishSlot, m.geometry, m.matrixWorld );

		} );
		for ( const s of [ - 1, 1 ] ) for ( const [ r1, r0 ] of [ [ 0.0105, 0.0083 ], [ 0.02, 0.0178 ] ] ) bin.add( 'zinc', G.revolveProfile( [ [ r1, - 0.003 ], [ r1, 0 ], [ r0, 0 ], [ r0, - 0.003 ] ], { segments: 20, creaseAngle: 30 } ), alongAxis( centre.clone().addScaledVector( axis, s * ( SHEAVE.width / 2 + 0.0001 ) ), axis.clone().multiplyScalar( s ) ) ); // bearing races
		for ( const s of [ - 1, 1 ] ) bin.add( 'rubber', G.revolveProfile( [ [ 0.0179, 0 ], [ 0.0104, 0 ] ], { segments: 20 } ), alongAxis( centre.clone().addScaledVector( axis, s * ( SHEAVE.width / 2 - 0.0008 ) ), axis.clone().multiplyScalar( s ) ) ); // seals
		bin.add( 'zinc', cylY( 0.0082, 2 * span, { seg: 16 } ), alongAxis( centre.clone().addScaledVector( axis, - span ), axis ) );
		for ( const s of [ - 1, 1 ] ) bolt( bin, centre.clone().addScaledVector( axis, s * span ), axis.clone().multiplyScalar( s ) );

	};

	/** Plate outline given in a tilted ( a, b ) frame of the YZ plane: flat() with a = u, b = v. */
	const yzPlate = ( bin, key, pts, x, origin, u, v, thick, holes, bevel ) => flat( bin, key, pts, origin.clone().setX( x ), u, v, thick, holes, bevel );
	const basis = ( p, x, y, z ) => {

		const m = new THREE.Matrix4().makeBasis( x, y, z );
		if ( m.determinant() < 0 ) throw new Error( 'ab-crunch: mirrored basis' ); // would turn the part inside out
		return m.setPosition( p );

	};

	/** Round weld bead on the end of a bar that runs along `axis`. */
	const ringWeld = ( bin, key, p, axis, r, bead = 0.003 ) => {

		const m = alongAxis( p, axis );
		bin.add( key, createWeldBeadGeometry( Array.from( { length: 24 }, ( _, k ) => V( r * Math.cos( k / 12 * Math.PI ), 0, r * Math.sin( k / 12 * Math.PI ) ).applyMatrix4( m ) ), { radius: bead, segments: 4, pitch: 0.0115 } ) );

	};

	const nut = ( bin, p, n ) => bin.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.0145, height: 0.0075, boreRadius: 0.0046 } ), alongAxis( p, n ) );

	// ---- tower frame -----------------------------------------------------------------------------------
	const nc = T.inner - T.w / 2; // tube centre line
	const under = T.top - T.d, yc = T.top - T.d / 2;
	const inH = T.head + T.d / 2, inF = T.foot - T.d / 2, zm = ( T.head + T.foot ) / 2; // inner faces of the posts, middle
	const faceH = T.head - T.d / 2; // outer face of the post on the head side (cable side)
	{

		tube( frame, 'frame', [ V( nc, D.floor, T.foot ), V( nc, yc, T.foot ), V( nc, yc, T.over ) ], X, T.w, T.d, { bend: T.bend, seg: 22, caps: [ 'end' ] } );
		// head-side post: plain tube, then a length with a slot in its outer wall for the T2 sheave, then one open at
		// both walls for the cable
		tube( frame, 'frame', [ V( nc, D.floor, T.head ), V( nc, T.slot[ 0 ], T.head ) ], X, T.w, T.d );
		const hw = T.w / 2, hd = T.d / 2, r = 0.006, w = G.GAUGE[ 11 ], sx = CX - nc, s0 = sx - 0.017, s1 = sx + 0.017;
		const arc = ( cx, cz, a ) => Array.from( { length: 5 }, ( _, k ) => [ cx + r * Math.cos( ( a + k * 22.5 ) * D2R ), cz + r * Math.sin( ( a + k * 22.5 ) * D2R ) ] );
		const extrude = ( pts, y0, y1 ) => frame.add( 'frame', G.createPlateGeometry( new THREE.Shape( pts.map( ( p ) => new THREE.Vector2( ...p ) ) ), { thickness: y1 - y0, bevel: 0 } ), basis( V( nc, ( y0 + y1 ) / 2, T.head ), X, neg( Z ), Y ) );
		extrude( [ [ s1, hd ], [ s1, hd - w ], [ hw - w, hd - w ], [ hw - w, - hd + w ], [ - hw + w, - hd + w ], [ - hw + w, hd - w ], [ s0, hd - w ], [ s0, hd ], ...arc( - hw + r, hd - r, 90 ), ...arc( - hw + r, - hd + r, 180 ), ...arc( hw - r, - hd + r, 270 ), ...arc( hw - r, hd - r, 0 ) ].reverse(), ...T.slot );
		extrude( [ [ s1, hd ], [ s1, hd - w ], [ hw - w, hd - w ], [ hw - w, - hd + w ], [ s1, - hd + w ], [ s1, - hd ], ...arc( hw - r, - hd + r, 270 ), ...arc( hw - r, hd - r, 0 ) ].reverse(), T.slot[ 1 ], under );
		extrude( [ [ s0, - hd ], [ s0, - hd + w ], [ - hw + w, - hd + w ], [ - hw + w, hd - w ], [ s0, hd - w ], [ s0, hd ], ...arc( - hw + r, hd - r, 90 ), ...arc( - hw + r, - hd + r, 180 ) ].reverse(), T.slot[ 1 ], under );
		for ( const s of [ - 1, 1 ] ) frame.add( 'frame', roundTubeGeometry( [ V( nc + s * hw, under - 0.0005, inH ), V( nc + s * hw, under - 0.0005, faceH ) ], 0.0028, 8 ) );
		// stack deck and the side rail below it
		for ( const [ yr, hr, wr ] of [ [ T.deck - 0.75 * I, 1.5 * I, 3 * I ], [ 0.083, 3 * I, 2 * I ] ] ) {

			tube( frame, 'frame', [ V( nc, yr, inH ), V( nc, yr, inF ) ], X, wr, hr );
			for ( const [ z, s ] of [ [ inH, 1 ], [ inF, - 1 ] ] ) weld( frame, 'frame', V( nc, yr, z + s * 0.001 ), Z, X, wr, hr );

		}

		for ( const z of [ T.head, T.foot ] ) {

			foot( frame, nc - 0.0055, z, 0.178, z === T.foot ? 0.074 : 0.092, [ [ - 0.069, 0 ], [ 0.069, 0 ] ] );
			weld( frame, 'frame', V( nc, D.floor + 0.001, z ), Y, X, T.w, T.d );
			frame.add( 'rubber', cylY( 0.0055, 0.0012, { seg: 18 } ), alongAxis( V( T.inner, 0.687, z ), X ) );

		}

		// inner and outer placards (blank: no branding), inset between the posts
		const rIn = T.bend - T.d / 2, g = 0.0012;
		const outline = [ [ inH + g, T.placard ], [ inF - g, T.placard ] ];
		for ( let k = 0; k <= 14; k ++ ) {

			const t = ( k / 14 ) * Math.PI / 2;
			outline.push( [ inF - rIn + ( rIn - g ) * Math.cos( t ), under - rIn + ( rIn - g ) * Math.sin( t ) ] );

		}

		outline.push( [ inH + g, under - g ] );
		for ( const n of [ - 0.0045, - T.w + 0.0045 ] ) flat( frame, 'placard', outline, V( T.inner + n, 0, 0 ), Z, Y, 0.004 );
		// generic instruction pictograms: three outlined boxes, a torso, a figure lying back and one curled up
		const nf = T.inner - 0.0022, pc = ( T.placard + under ) / 2 - 0.002;
		const face = ( y, z, rot = 0 ) => basis( V( nf, y, z ), V( 0, 0, - 1 ), Y, X ).multiply( new THREE.Matrix4().makeRotationZ( rot ) );
		const mark = ( key, z, y, w2, h2, r2, rot = 0, t = 0.0005 ) => frame.add( key, G.createPlateGeometry( G.roundedRectShape( w2, h2, r2, 4 ), { thickness: t, bevel: 0, curveSegments: 5 } ), face( y, z, rot ) );
		const boxes = [ zm + 0.127, zm + 0.012, zm - 0.096 ];
		for ( const z of boxes ) {

			const sh = G.roundedRectShape( 0.098, 0.108, 0.01, 6 );
			sh.holes.push( new THREE.Path( G.roundedRectShape( 0.0956, 0.1056, 0.009, 6 ).getPoints( 6 ).reverse() ) );
			frame.add( 'mark', G.createPlateGeometry( sh, { thickness: 0.0005, bevel: 0 } ), face( pc, z ) );

		}

		mark( 'mark', boxes[ 0 ], pc + 0.033, 0.017, 0.021, 0.008 );
		mark( 'mark', boxes[ 0 ], pc - 0.012, 0.034, 0.054, 0.009 );
		mark( 'red', boxes[ 0 ], pc - 0.016, 0.016, 0.036, 0.005, 0, 0.0008 );
		for ( const s of [ - 1, 1 ] ) {

			mark( 'mark', boxes[ 0 ] + s * 0.0235, pc + 0.01, 0.011, 0.016, 0.005 );
			mark( 'mark', boxes[ 0 ] + s * 0.0275, pc - 0.016, 0.009, 0.038, 0.004, s * - 0.12 );

		}

		// bar from ( a0, b0 ) to ( a1, b1 ), a = to the right on the sign
		const limb = ( key, z, a0, b0, a1, b1, th, t ) => mark( key, z - ( a0 + a1 ) / 2, pc + ( b0 + b1 ) / 2, Math.hypot( a1 - a0, b1 - b0 ) + th, th, th * 0.45, Math.atan2( b1 - b0, a1 - a0 ), t );
		boxes.slice( 1 ).forEach( ( z, k ) => {

			limb( 'mark', z, - 0.026, - 0.037, 0.026, - 0.014, 0.0035 ); // bench
			limb( 'mark', z, 0.002, - 0.036, 0.002, - 0.028, 0.005 );
			limb( 'mark', z, - 0.004, - 0.02, - 0.02, 0.006, 0.0085 ); // thigh, shin
			limb( 'mark', z, - 0.02, 0.006, - 0.034, - 0.014, 0.0075 );
			const [ a, b, ha, hb ] = k === 0 ? [ 0.026, - 0.005, 0.038, 0.004 ] : [ 0.02, 0.012, 0.025, 0.028 ];
			limb( 'mark', z, - 0.002, - 0.018, a, b, 0.0115 ); // torso, abdominals, head
			limb( 'red', z, 0.001, - 0.015, a * 0.55, b * 0.55 - 0.006, 0.006, 0.0008 );
			mark( 'mark', z - ha, pc + hb, 0.012, 0.013, 0.0055 );

		} );
		// rod head bar (hidden behind the placard) with rod holes, latch strip for the parked add-ons
		const bar = G.roundedRectShape( 0.05, inF - inH, 0.003, 3 );
		for ( const s of [ - 1, 1 ] ) bar.holes.push( G.circlePath( D.stack.rodDiameter / 2 + 0.0004, 0, s * D.stack.rodSpacing / 2 ) );
		bar.holes.push( G.circlePath( 0.013, 0, 0 ) );
		frame.add( 'zinc', G.createPlateGeometry( bar, { thickness: 0.012, bevel: 0.0008, bevelSegments: 1, curveSegments: 16 } ).rotateX( - Math.PI / 2 ), new THREE.Matrix4().makeTranslation( CX, T.placard + 0.012, zm ) );
		frame.add( 'zinc', boxAt( CX - 0.0235, D.stack.park + 0.05, zm, 0.0025, 0.132, 0.046, 0.0008 ) );

	}

	// ---- weight stack ------------------------------------------------------------------------------------
	const stack = createWeightStack( {
		plates: PLATES, units, depth: D.stack.depth, pitch: D.stack.pitch, bottom: D.stack.bottom,
		rodSpacing: D.stack.rodSpacing, rodDiameter: D.stack.rodDiameter, rodSpan: [ T.deck, T.placard + 0.026 ],
		fitting: D.stack.fitting, addOns: { count: 2, lb: 5, kg: 2.5, height: D.stack.addH, park: D.stack.park },
	} );
	stack.group.position.set( CX, 0, zm );
	host.add( stack.group );
	if ( o.shroud ) {

		const sh = createStackShroud( { width: inF - inH - 0.012, z: 0, y: [ 0.075, T.placard - 0.004 ], x: 0, thickness: 0.003, side: - 1, clipReach: 0.006, clipLength: 0.034, clipYs: [ 0.146, 0.625, 1.156 ] } );
		sh.position.set( T.inner - T.w + 0.0035, 0, zm );
		host.add( sh );

	}

	// ---- front rail, peg post --------------------------------------------------------------------------------
	const t4 = 0.25 * I, RL = D.rail, railTop = RL.y + 1.5 * I, railLow = RL.y - 1.5 * I, railIn = RL.z - I, railOut = RL.z + I;
	{

		const xp = T.inner + t4;
		tube( frame, 'frame', [ V( xp, RL.y, RL.z ), V( RL.end, RL.y, RL.z ) ], Y, 3 * I, 2 * I, { caps: [ 'end' ] } );
		weld( frame, 'frame', V( xp + 0.001, RL.y, RL.z ), X, Y, 3 * I, 2 * I );
		flat( frame, 'frame', rounded( [ [ RL.z - 0.033, 0.033, 0.008 ], [ RL.z + 0.033, 0.033, 0.008 ], [ RL.z + 0.033, 0.176, 0.008 ], [ RL.z - 0.033, 0.176, 0.008 ] ] ), V( T.inner + t4 / 2, 0, 0 ), Z, Y, t4 );
		for ( const y of [ 0.0492, 0.1592 ] ) {

			bolt( frame, V( xp, y, RL.z ), X );
			bolt( frame, V( T.inner - T.w, y, RL.z ), neg( X ) );

		}

		tube( frame, 'frame', [ V( 0.138, D.floor, RL.z ), V( 0.138, railLow, RL.z ) ], X, 3 * I, 2 * I );
		for ( const y of [ D.floor + 0.001, railLow - 0.001 ] ) weld( frame, 'frame', V( 0.138, y, RL.z ), Y, X, 3 * I, 2 * I );
		foot( frame, 0.138, 0.8135, 0.1, 0.16, [ [ 0, - 0.061 ], [ 0, 0.061 ] ] );

		// peg post: leans back, bends and lands on the rail, coped over its top edge
		const P = D.pegPost;
		tube( frame, 'frame', [ YZ( P.top ), YZ( P.kink ), YZ( P.foot ) ], X, 2 * I, 3 * I, { bend: P.bend, seg: 18, caps: [ 'start' ], capKey: 'frame', cutEnd: { point: V( 0, 0.066, railOut ), normal: V( 0, 0.032, 0.084 ).normalize() } } );
		const wx = I + 0.0006, wy = railTop + 0.0008, wz = railOut + 0.0006;
		frame.add( 'frame', roundTubeGeometry( [ V( - wx, wy, 0.813 ), V( - wx, wy, wz ), V( - wx, 0.0765, wz ), V( wx, 0.0765, wz ), V( wx, wy, wz ), V( wx, wy, 0.813 ) ], 0.003, 8 ) );

		// foot pegs: shaft through the post, wide sleeve, smooth rubber roller, end screw
		const PG = D.pegs, L = PG.x - PG.sleeve, R = PG.r;
		const rib = [ [ 0.014, 0.0012 ], [ 0.0155, 0 ], [ R - 0.0025, 0 ], [ R - 0.0007, 0.0007 ], [ R, 0.0025 ], [ R, L - 0.0035 ], [ R - 0.001, L - 0.001 ], [ R - 0.0035, L ], [ 0.0112, L ], [ 0.0105, L - 0.006 ], [ 0.0001, L - 0.006 ] ];
		for ( const at of PG.at ) for ( const s of [ - 1, 1 ] ) {

			const c = YZ( at ), n = V( s, 0, 0 );
			frame.add( 'frame', cylY( 0.0195, PG.sleeve - I + 0.0015, { seg: 28, chamfer: 0.0008 } ), alongAxis( c.clone().setX( s * ( I - 0.002 ) ), n ) );
			ringWeld( frame, 'frame', c.clone().setX( s * ( I + 0.0005 ) ), X, 0.0195 );
			frame.add( 'grip', G.revolveProfile( rib, { segments: 32, creaseAngle: 35 } ), alongAxis( c.clone().setX( s * PG.sleeve ), n ) );
			bolt( frame, c.clone().setX( s * ( PG.x - 0.0062 ) ), n, true );

		}

	}

	// ---- pivot posts, cross rail, support post, braces --------------------------------------------------------------
	const PO = D.post, nearIn = PO.near - I, nearOut = PO.near + I, farIn = PO.far + I, crossTop = D.cross.y + I;
	const beamLow = YZ( D.beam.low ), beamEnd = YZ( D.beam.end );
	{

		tube( frame, 'frame', [ V( PO.far, PO.top, 0 ), V( PO.far, D.cross.y, 0 ), V( D.cross.end, D.cross.y, 0 ) ], Z, 3 * I, 2 * I, { bend: PO.bend, seg: 22, caps: [ 'end' ] } );
		frame.add( 'frame', steelCap( 3 * I, 2 * I ), alongAxis( V( PO.far, PO.top, 0 ), Y, Z ) );
		tube( frame, 'frame', [ V( PO.near, crossTop, 0 ), V( PO.near, PO.top, 0 ) ], X, 2 * I, 3 * I, { caps: [ 'end' ], capKey: 'frame' } );
		weld( frame, 'frame', V( PO.near, crossTop + 0.001, 0 ), Y, X, 2 * I, 3 * I );
		foot( frame, 0.134, 0, 0.09, 0.17, [ [ 0, - 0.066 ], [ 0, 0.066 ] ] );
		foot( frame, - 0.41, 0, 0.062, 0.188, [ [ 0, - 0.077 ], [ 0, 0.077 ] ] );
		for ( const x of [ 0.134, - 0.41 ] ) for ( const s of [ - 1, 1 ] ) frame.add( 'frame', roundTubeGeometry( [ V( x - 0.028, D.floor + 0.0005, s * 1.5 * I ), V( x + 0.028, D.floor + 0.0005, s * 1.5 * I ) ], 0.003, 8 ) );
		// support post under the bench, on a bolted base plate
		const yb = crossTop + 0.5 * I;
		frame.add( 'frame', boxAt( 0, crossTop + t4, 0, 0.162, 0.5 * I, 0.084, 0.0015 ) );
		for ( const s of [ - 1, 1 ] ) {

			frame.add( 'zinc', washer.clone(), alongAxis( V( s * 0.059, yb, 0 ), Y ) );
			nut( frame, V( s * 0.059, yb + 0.002, 0 ), Y );
			frame.add( 'zinc', cylY( 0.0045, 0.0125, { seg: 12 } ), alongAxis( V( s * 0.059, yb, 0 ), Y ) );

		}

		const onBeam = { point: V( 0, beamEnd.y + beamEnd.z * Math.tan( D.beam.tilt2 * D2R ), 0 ), normal: BN2 };
		tube( frame, 'frame', [ V( 0, yb, 0 ), V( 0, onBeam.point.y, 0 ) ], X, 2 * I, 3 * I, { cutEnd: onBeam } );
		weld( frame, 'frame', V( 0, yb + 0.001, 0 ), Y, X, 2 * I, 3 * I );
		weld( frame, 'frame', onBeam.point.clone(), Y, X, 2 * I, 3 * I, { point: onBeam.point.clone().addScaledVector( Y, - 0.001 ), normal: BN2 } );
		// brace tube: far post, near post, end plate bolted to the support post
		const xb = - I - t4, yB = D.brace.y;
		for ( const [ a, b ] of [ [ farIn, nearIn ], [ nearOut, xb ] ] ) {

			tube( frame, 'frame', [ V( a, yB, 0 ), V( b, yB, 0 ) ], Y, 3 * I, 2 * I );
			weld( frame, 'frame', V( a + 0.001, yB, 0 ), X, Y, 3 * I, 2 * I );
			weld( frame, 'frame', V( b - 0.001, yB, 0 ), X, Y, 3 * I, 2 * I );

		}

		flat( frame, 'frame', rounded( [ [ - 0.037, 0.181, 0.008 ], [ 0.037, 0.181, 0.008 ], [ 0.037, 0.345, 0.008 ], [ - 0.037, 0.345, 0.008 ] ] ), V( - I - t4 / 2, 0, 0 ), Z, Y, t4 );
		for ( const y of [ 0.205, 0.325 ] ) {

			bolt( frame, V( I, y, 0 ), X );
			nut( frame, V( xb, y, 0 ), neg( X ) );

		}

		// link from the tower to the brace
		const L0 = V( - 0.536, 0.331, faceH - t4 ), L1 = V( - 0.452, 0.268, I ), dl = L1.clone().sub( L0 ).normalize();
		tube( frame, 'frame', [ L0, L1 ], X, 2 * I, 2 * I, { cutStart: { point: L0, normal: Z }, cutEnd: { point: L1, normal: Z } } );
		weld( frame, 'frame', L0, dl, X, 2 * I, 2 * I, { point: L0.clone().add( V( 0, 0, - 0.001 ) ), normal: Z } );
		weld( frame, 'frame', L1, dl, X, 2 * I, 2 * I, { point: L1.clone().add( V( 0, 0, 0.001 ) ), normal: Z } );
		flat( frame, 'frame', rounded( [ [ - 0.047, - 0.086, 0.01 ], [ 0.047, - 0.086, 0.01 ], [ 0.047, 0.086, 0.01 ], [ - 0.047, 0.086, 0.01 ] ] ), V( nc, L0.y, faceH - t4 / 2 ), X, Y, t4 );
		for ( const s of [ - 0.068, 0.068 ] ) bolt( frame, V( nc, L0.y + s, faceH - t4 ), neg( Z ) );

	}

	// ---- main bearings on the two posts ------------------------------------------------------------------------------
	const SL = D.slot, steelIn = farIn + SL.steel, blackIn = steelIn + SL.black;
	{

		const bd = V( 0, 0.0364, - 0.0105 ), bu = bd.clone().normalize(), bv = V( 0, - bu.z, bu.y );
		for ( const [ x, s ] of [ [ nearIn, - 1 ], [ steelIn, 1 ] ] ) {

			const fl = rounded( [ [ - 0.053, - 0.014, 0.013 ], [ - 0.016, - 0.031, 0.018 ], [ 0.016, - 0.031, 0.018 ], [ 0.053, - 0.014, 0.013 ], [ 0.053, 0.014, 0.013 ], [ 0.016, 0.031, 0.018 ], [ - 0.016, 0.031, 0.018 ], [ - 0.053, 0.014, 0.013 ] ] );
			flat( frame, 'cap', fl, MAIN.clone().setX( x + s * 0.004 ), bu, bv, 0.008, [ [ 0, 0, 0.0145 ] ], 0.0012 );
			frame.add( 'cap', G.revolveProfile( [ [ 0.0142, 0 ], [ 0.027, 0 ], [ 0.0255, 0.0085 ], [ 0.024, 0.0105 ], [ 0.0142, 0.0105 ] ], { segments: 36, closed: true, creaseAngle: 35 } ), alongAxis( MAIN.clone().setX( x + s * 0.008 ), V( s, 0, 0 ) ) );
			if ( s > 0 ) for ( const k of [ - 1, 1 ] ) bolt( frame, MAIN.clone().addScaledVector( bd, k ).setX( x + 0.008 ), X, true );

		}

		for ( const k of [ - 1, 1 ] ) bolt( frame, MAIN.clone().addScaledVector( bd, k ).setX( nearOut ), X );
		for ( const y of [ 0.565, 0.661 ] ) bolt( frame, V( PO.far - I, y, 0 ), neg( X ) );
		frame.add( 'rubber', cylY( 0.004, 0.0012, { seg: 14 } ), alongAxis( V( PO.far - I, 0.5, 0.002 ), neg( X ) ) );
		// axis sticker between the bolts: red disc, two white arrows, a dot
		const decal = ( key, sh, lift ) => frame.add( key, G.createPlateGeometry( sh, { thickness: 0.0004, bevel: 0, curveSegments: 12 } ), basis( MAIN.clone().setX( nearOut + lift ), V( 0, 0, - 1 ), Y, X ) );
		const disc = new THREE.Shape();
		disc.absarc( 0, 0, 0.0175, 0, Math.PI * 2 );
		decal( 'red', disc, 0.0002 );
		for ( const a of [ 0, Math.PI ] ) {

			const arrow = new THREE.Shape();
			arrow.absarc( 0, 0, 0.012, a - 0.95, a + 0.75, false );
			arrow.lineTo( 0.0142 * Math.cos( a + 0.75 ), 0.0142 * Math.sin( a + 0.75 ) );
			arrow.lineTo( 0.0103 * Math.cos( a + 1.2 ), 0.0103 * Math.sin( a + 1.2 ) );
			arrow.lineTo( 0.0064 * Math.cos( a + 0.75 ), 0.0064 * Math.sin( a + 0.75 ) );
			arrow.absarc( 0, 0, 0.0086, a + 0.75, a - 0.95, true );
			decal( 'mark', arrow, 0.0006 );

		}

		const dot = new THREE.Shape();
		dot.absarc( 0, 0, 0.0016, 0, Math.PI * 2 );
		decal( 'mark', dot, 0.0006 );

	}

	// ---- C-slot plate on the far post: steel face, black slider layer behind it -------------------------------------------
	{

		// angles in the ( z, y ) plane; the slot runs from the follower's rest place under the head side to its top end
		const ang = ( y, z ) => Math.atan2( y - SL.y, z - SL.z );
		const at = ( r, a ) => [ SL.z + r * Math.cos( a ), SL.y + r * Math.sin( a ) ];
		const a0 = ang( FOL.y, FOL.z );
		let a1 = ang( ...SL.top );
		while ( a1 > a0 ) a1 -= 2 * Math.PI;
		const slotPath = ( half, extra ) => {

			const pts = [], N = 30, R = SL.r, b0 = a0 + extra / R, b1 = a1 - extra / R;
			const round = ( b, from, dir ) => {

				const c = at( R, b );
				for ( let i = 1; i < 10; i ++ ) pts.push( [ c[ 0 ] + half * Math.cos( from + dir * Math.PI * i / 10 ), c[ 1 ] + half * Math.sin( from + dir * Math.PI * i / 10 ) ] );

			};

			for ( let i = 0; i <= N; i ++ ) pts.push( at( R + half, b0 + ( b1 - b0 ) * i / N ) );
			round( b1, b1, - 1 );
			for ( let i = N; i >= 0; i -- ) pts.push( at( R - half, b0 + ( b1 - b0 ) * i / N ) );
			round( b0, b0 + Math.PI, - 1 );
			return pts;

		};

		// round plate cut off at zMax, with the straight edge from its top down to the post
		const outline = ( Ro, zMax, rest ) => {

			const top = ang( 0.81, - 0.166 ), end = 2 * Math.PI - Math.acos( ( zMax - SL.z ) / Ro );
			const P = at( Ro, top ), Q = rest[ rest.length - 1 ], k = 0.024 / Math.hypot( Q[ 0 ] - P[ 0 ], Q[ 1 ] - P[ 1 ] ), b0 = top + Math.sign( end - top ) * 0.024 / Ro;
			const A = at( Ro, b0 ), B = [ P[ 0 ] + ( Q[ 0 ] - P[ 0 ] ) * k, P[ 1 ] + ( Q[ 1 ] - P[ 1 ] ) * k ];
			const nose = Array.from( { length: 7 }, ( _, i ) => i / 7 ).map( ( t ) => [ 0, 1 ].map( ( c ) => ( 1 - t ) ** 2 * B[ c ] + 2 * t * ( 1 - t ) * P[ c ] + t * t * A[ c ] ) );
			return [ ...nose, ...Array.from( { length: 37 }, ( _, i ) => at( Ro, b0 + ( end - b0 ) * i / 36 ) ), ...rest ];

		};

		const plate = ( key, pts, slot, x, t, holes = [] ) => {

			const V2 = ( a ) => a.map( ( p ) => new THREE.Vector2( ...p ) );
			const out = V2( pts ), hole = V2( slot );
			if ( THREE.ShapeUtils.area( out ) < 0 ) out.reverse();
			if ( THREE.ShapeUtils.area( hole ) > 0 ) hole.reverse();
			const sh = new THREE.Shape( out );
			sh.holes.push( new THREE.Path( hole ) );
			for ( const [ z, y, r ] of holes ) sh.holes.push( G.circlePath( r, z, y ) );
			frame.add( key, G.createPlateGeometry( sh, { thickness: t, bevel: 0.0009, bevelSegments: 1, curveSegments: 14 } ), basis( V( x + t / 2, 0, 0 ), Z, Y, neg( X ) ) );

		};

		const Ro = 0.178;
		plate( 'frame', outline( Ro, 0.036, [ [ 0.036, 0.728 ], [ - 0.046, 0.744 ], [ - 0.122, 0.804 ] ] ), slotPath( 0.0172, 0.004 ), farIn, SL.steel, [ [ 0, MAIN.y, 0.0145 ] ] );
		plate( 'cap', outline( Ro - 0.004, - 0.041, [ [ - 0.041, 0.736 ], [ - 0.05, 0.742 ], [ - 0.124, 0.799 ] ] ), slotPath( D.follower.r + 0.0006, 0 ), steelIn, SL.black );
		for ( const [ y, z ] of [ [ 0.765, - 0.194 ], [ 0.672, - 0.2385 ], [ 0.571, - 0.208 ], [ 0.516, - 0.1285 ], [ 0.653, - 0.078 ] ] ) {

			bolt( frame, V( farIn, y, z ), neg( X ) );
			nut( frame, V( blackIn, y, z ), X );

		}

	}

	// ---- bench: beam, pad, rest stop for the carriage -----------------------------------------------------------------------
	function addPad( parent, bin, geo, m, name, seed ) {

		const [ vinyl, board ] = splitGroups( geo );
		geo.dispose();
		bin.add( 'cap', board, m );
		const mesh = new THREE.Mesh( vinyl );
		mesh.name = `${name} (vinyl)`;
		finishTag( mesh, 'upholstery', { seed } );
		m.decompose( mesh.position, mesh.quaternion, mesh.scale );
		mesh.castShadow = mesh.receiveShadow = true;
		parent.add( mesh );
		return mesh;

	}

	const tubeMid = CP( CR.u, - ( CR.t + CR.crown + CR.gap + I ) ); // centre line of the carriage cross tube
	{

		const BE = D.bench, h = 1.5 * I, tan1 = Math.tan( D.beam.tilt * D2R ), tan2 = Math.tan( D.beam.tilt2 * D2R );
		// centre lines of both lengths cross at the kink
		const c1 = beamLow.clone().addScaledVector( BN, h ), c2 = beamEnd.clone().addScaledVector( BN2, h );
		const w = c2.clone().sub( c1 ), kink = c1.clone().addScaledVector( BU, ( w.y * BU2.z - w.z * BU2.y ) / ( BU.y * BU2.z - BU.z * BU2.y ) );
		const start = c1.clone().addScaledVector( BU, ( railIn - c1.z ) / BU.z );
		tube( frame, 'frame', [ start, kink, c2 ], X, 2 * I, 3 * I, { bend: 0.3, seg: 8, cutStart: { point: V( 0, 0, railIn ), normal: Z }, caps: [ 'end' ], capKey: 'frame' } );
		// the cut end stands a little above the rail: closed with a plate
		flat( frame, 'frame', [ [ - I + 0.001, 0.07 ], [ I - 0.001, 0.07 ], [ I - 0.001, beamLow.y + ( beamLow.z - railIn ) * tan1 + 2 * h / BN.y - 0.0015 ], [ - I + 0.001, beamLow.y + ( beamLow.z - railIn ) * tan1 + 2 * h / BN.y - 0.0015 ] ], V( 0, 0, railIn - 0.002 ), X, Y, 0.0035, [], 0.0004 );
		weld( frame, 'frame', start, BU, X, 2 * I, 3 * I, { point: V( 0, 0, railIn - 0.001 ), normal: Z } );
		// pad
		const nB = - BE.t - BE.crown, pos = ( u, n, x = 0 ) => V( x, BE.y, BE.z ).addScaledVector( BU, u ).addScaledVector( BN, n ), board = pos( 0, nB );
		addPad( host, frame, createUpholsteredPadGeometry( { width: BE.w, length: BE.len, thickness: BE.t, crown: BE.crown, cornerRadius: 0.032, edgeRadius: 0.021, bottomRadius: 0.008, wrap: 0.03, segments: { side: 0.028, corner: 7, top: 6 } } ), basis( board, X, BN, neg( BU ) ), 'bench pad', 13 );
		const boardY = ( z ) => board.y + ( board.z - z ) * tan1;
		const beamTop = ( z ) => ( z > kink.z ? beamLow.y + ( beamLow.z - z ) * tan1 + 2 * h / BN.y : beamEnd.y + ( beamEnd.z - z ) * tan2 + 2 * h / BN2.y );
		// low end: mounting strip on the beam; head end: two upright plates on the beam
		const gap = ( boardY( 0.42 ) - beamTop( 0.42 ) ) * BN.y;
		frame.add( 'cap', bb( 0.07, gap + 0.001, 0.2, 0.0012 ), basis( pos( - 0.17, nB - gap / 2 ), X, BN, neg( BU ) ) );
		for ( const s of [ - 1, 1 ] ) {

			yzPlate( frame, 'frame', [ [ 0.15, beamTop( 0.15 ) - 0.001 ], [ 0.15, boardY( 0.15 ) ], [ - 0.03, boardY( - 0.03 ) ], [ - 0.045, boardY( - 0.03 ) - 0.012 ], [ - 0.045, beamTop( - 0.045 ) - 0.001 ] ], s * ( I - 0.0055 ), V(), Z, Y, 0.0065 );
			frame.add( 'cap', bb( 0.03, 0.004, 0.2, 0.001 ), basis( pos( 0.19, nB - 0.002, s * 0.044 ), X, BN, neg( BU ) ) );

		}

		// rest stop: bent steel strap on the head end of the beam; the cross tube comes back against a rubber block on its tip
		const tf = ( a, n, x = 0 ) => tubeMid.clone().addScaledVector( SU, - 1.5 * I - 0.0002 - a ).addScaledVector( SN, n ).setX( x ); // a = in front of the tube
		const b0 = tf( 0.0142, 0.004 ), b1 = tf( 0.0142, - 0.016 ), zL = - 0.134, yL = beamTop( zL ) - 0.001, top = V( 0, beamTop( - 0.158 ) + 0.072, - 0.158 );
		flat( frame, 'frame', [ [ zL, yL ], [ top.z + 0.001, top.y ], [ top.z - 0.004, top.y + 0.0015 ], [ b0.z, b0.y ], [ b1.z, b1.y ], [ b1.z + 0.0055, b1.y + 0.002 ], [ b0.z + 0.0065, b0.y - 0.006 ], [ top.z - 0.003, top.y - 0.005 ], [ zL - 0.0065, yL ] ], V(), Z, Y, 0.066, [], 0.0008 );
		flat( frame, 'rubber', rounded( [ tf( 0, 0.005 ), tf( 0, - 0.017 ), tf( 0.0142, - 0.017 ), tf( 0.0142, 0.005 ) ].map( ( p, i ) => [ p.z, p.y, i < 2 ? 0.004 : 0 ] ) ), V(), Z, Y, 0.062, [], 0.001 );
		for ( const s of [ - 1, 1 ] ) nut( frame, b0.clone().lerp( b1, 0.55 ).add( V( s * 0.018, 0.001, 0.0055 ) ), neg( SU ) );

	}

	// ---- main arm ---------------------------------------------------------------------------------------------------------------
	const reach = SEC.distanceTo( MAIN ), WT = D.weight, ax0 = AR.x - AR.w / 2, ax1 = AR.x + AR.w / 2;
	const CM = D.cam, camC = V( CX, MAIN.y + CM.y, CM.z ), camR = D.pulley.t2 - PR - CM.z;
	const radial = yz( CM.clamp ), along = yz( CM.clamp - 90 );
	const camEnd = camC.clone().addScaledVector( radial, camR ).addScaledVector( along, CM.lead );
	{

		tube( arm, 'arm', [ AP( AR.x, WT.t1 ), AP( AR.x, reach + 0.042 ) ], X, AR.w, AR.d, { caps: [ 'end' ] } );
		// counterweight box on a flange
		const mid = AP( AR.x, ( WT.t0 + WT.t1 ) / 2 - 0.003, WT.n ), AX = new THREE.Vector3().crossVectors( X, AU );
		arm.add( 'weight', bb( WT.w, WT.t1 - WT.t0 - 0.006, WT.len, 0.006, 3 ), basis( mid, X, AU, AX ) );
		arm.add( 'arm', bb( WT.w - 0.006, 0.0075, WT.len - 0.03, 0.0012 ), basis( AP( AR.x, WT.t1 - 0.0025, WT.n ), X, AU, AX ) );
		weld( arm, 'arm', AP( AR.x, WT.t1 + 0.002 ), AU, X, AR.w, AR.d );
		for ( const n of [ - 0.066, 0.076 ] ) for ( const x of [ - 0.02, 0.02 ] ) bolt( arm, AP( AR.x + x, WT.t1 + 0.0012, n ), AU, true );
		// main shaft, boss
		arm.add( 'chrome', cylY( 0.5 * I, nearIn - steelIn - 0.002, { chamfer: 0.001, seg: 36 } ), alongAxis( MAIN.clone().setX( steelIn + 0.001 ), X ) );
		arm.add( 'arm', ringY( 0.021, 0.0129, 0.026, { seg: 36 } ), alongAxis( MAIN.clone().setX( ax1 ), X ) );
		ringWeld( arm, 'arm', MAIN.clone().setX( ax1 + 0.0005 ), X, 0.021 );
		// second pivot: bored sleeve through the arm end
		arm.add( 'arm', ringY( 0.02, 0.0114, AR.w + 0.008, { seg: 36 } ), alongAxis( SEC.clone().setX( ax0 - 0.004 ), X ) );
		for ( const x of [ ax0 - 0.0003, ax1 + 0.0003 ] ) ringWeld( arm, 'arm', SEC.clone().setX( x ), X, 0.02, 0.0026 );

		// cam disc: round plate mounted off centre, grooved rim over the working arc, hub, three stand-offs to the arm
		const disc = new THREE.Shape();
		disc.absarc( 0, 0, camR - 0.0055, 0, Math.PI * 2 );
		disc.holes.push( G.circlePath( 0.0135, - CM.z, - CM.y ), G.circlePath( 0.0045, 0.02, 0.045 ) );
		arm.add( 'arm', G.createPlateGeometry( disc, { thickness: 0.0075, bevel: 0.001, bevelSegments: 2, curveSegments: 60 } ), basis( camC, Z, Y, neg( X ) ) );
		const rr = camR - CABLE_D / 2 - 0.0002, hw = 0.0115, gw = 0.0038, top = camR + 0.0055;
		const profile = [ [ camR - 0.0115, - hw + 0.001 ], [ camR - 0.0105, - hw ], [ top - 0.001, - hw ], [ top, - hw + 0.001 ], [ top, - gw - 0.0022 ], [ rr + 0.0018, - gw ], [ rr, - gw + 0.0022 ], [ rr, gw - 0.0022 ], [ rr + 0.0018, gw ], [ top, gw + 0.0022 ], [ top, hw - 0.001 ], [ top - 0.001, hw ], [ camR - 0.0105, hw ], [ camR - 0.0115, hw - 0.001 ] ];
		arm.add( 'arm', arcSweep( profile, ...CM.rim, 56 ), new THREE.Matrix4().makeTranslation( camC.x, camC.y, camC.z ) );
		const xd = CX + 0.00375;
		arm.add( 'arm', ringY( 0.0235, 0.0129, ax0 - ( CX - 0.014 ), { seg: 40 } ), alongAxis( MAIN.clone().setX( CX - 0.014 ), X ) );
		ringWeld( arm, 'arm', MAIN.clone().setX( xd + 0.0003 ), X, 0.0235 );
		ringWeld( arm, 'arm', MAIN.clone().setX( CX - 0.0041 ), X, 0.0235 );
		for ( const [ t, n ] of [ [ - 0.135, 0.014 ], [ - 0.07, 0.014 ], [ 0.07, 0 ] ] ) {

			arm.add( 'arm', cylY( 0.0095, ax0 - xd, { seg: 24 } ), alongAxis( AP( xd, t, n ), X ) );
			ringWeld( arm, 'arm', AP( xd + 0.0003, t, n ), X, 0.0095, 0.0024 );
			ringWeld( arm, 'arm', AP( ax0 - 0.0003, t, n ), X, 0.0095, 0.0024 );

		}

		// cable clamp: two lugs on the disc, pinned through the swaged end
		const lug = camEnd.clone().addScaledVector( along, 0.008 );
		for ( const s of [ - 1, 1 ] ) {

			const m = camC.clone().addScaledVector( radial, camR ).addScaledVector( along, CM.lead + 0.004 );
			flat( arm, 'arm', rounded( [ [ - 0.034, - 0.018, 0.004 ], [ 0.011, - 0.012, 0.006 ], [ 0.011, 0.016, 0.008 ], [ - 0.034, 0.018, 0.004 ] ] ), m.setX( CX + s * 0.0088 ), radial, along, 0.0048 );
			bolt( arm, lug.clone().setX( CX + s * 0.0112 ), V( s, 0, 0 ), true );

		}

		arm.add( 'zinc', cylY( 0.0045, 0.0224, { seg: 16 } ), alongAxis( lug.clone().setX( CX - 0.0112 ), X ) );

	}

	const armGroup = new THREE.Group();
	armGroup.name = 'main arm';
	armGroup.position.copy( MAIN );
	armGroup.add( ...binMeshes( arm, 'main arm', tags, MAIN ) );
	host.add( armGroup );
	{

		// swaged end of the cable, rides the cam
		const b = new PartBin();
		b.add( 'zinc', G.revolveProfile( [ [ 0.0001, - 0.012 ], [ 0.005, - 0.012 ], [ 0.0056, - 0.011 ], [ 0.0056, 0.013 ], [ 0.0048, 0.014 ], [ 0.0001, 0.014 ] ], { segments: 20, creaseAngle: 40 } ), alongAxis( camEnd, along ) );
		const m = binMeshes( b, 'cable clamp', tags, MAIN );
		m.forEach( ( q ) => ( q.userData.cableIgnore = true ) );
		armGroup.add( ...m );

	}

	// ---- pad carriage: ears, cross tube, pads, handles -----------------------------------------------------------------------------
	const carGroup = new THREE.Group();
	carGroup.name = 'pad carriage';
	carGroup.position.copy( SEC );
	host.add( carGroup );
	const gripPoints = {};
	{

		const E = D.ears, tt = tubeMid.clone().addScaledVector( SN, I ), tf = tubeMid.clone().addScaledVector( SU, - 1.5 * I );
		const topBack = tt.clone().addScaledVector( SU, 1.36 * I ), topFront = tt.clone().addScaledVector( SU, - 1.5 * I ), lowFront = tf.clone().addScaledVector( SN, - I * 0.9 );
		const ear = rounded( [ [ - 0.0385, 0.5185, 0.029 ], [ - 0.034, 0.586, 0.029 ], [ SEC.z + 0.02, SEC.y + 0.024, 0.022 ], [ SEC.z - 0.0245, SEC.y + 0.024, 0.022 ], [ topBack.z, topBack.y, 0.003 ], [ topFront.z, topFront.y ], [ lowFront.z, lowFront.y, 0.003 ] ] );
		E.x.forEach( ( x, i ) => {

			const s = i === 0 ? 1 : - 1; // towards the outside
			yzPlate( car, 'arm', ear, x, V(), Z, Y, E.t, [ [ SEC.z, SEC.y, 0.0108 ], [ FOL.z, FOL.y, 0.0093 ] ], 0.0012 );
			bolt( car, SEC.clone().setX( x + s * E.t / 2 ), V( s, 0, 0 ) );
			for ( const q of [ - 1, 1 ] ) {

				const xw = x + q * ( E.t / 2 + 0.0004 );
				car.add( 'arm', roundTubeGeometry( [ topBack.clone().addScaledVector( SN, 0.0006 ).setX( xw ), topFront.clone().addScaledVector( SN, 0.0006 ).addScaledVector( SU, - 0.0006 ).setX( xw ), lowFront.clone().addScaledVector( SU, - 0.0006 ).setX( xw ) ], 0.0028, 8 ) );

			}

		} );

		const e0 = E.x[ 1 ] - E.t / 2, e1 = E.x[ 0 ] + E.t / 2;
		car.add( 'chrome', cylY( 0.0107, e1 - e0 - 0.001, { seg: 32 } ), alongAxis( SEC.clone().setX( e0 + 0.0005 ), X ) );
		// turned collars between the ears and the arm
		for ( const [ a, b ] of [ [ E.x[ 1 ] + E.t / 2, ax0 - 0.0045 ], [ ax1 + 0.0045, E.x[ 0 ] - E.t / 2 ] ] ) car.add( 'chrome', G.revolveProfile( [ [ 0.0109, 0 ], [ 0.0215, 0 ], [ 0.0225, 0.001 ], [ 0.0225, b - a - 0.001 ], [ 0.0215, b - a ], [ 0.0109, b - a ] ], { segments: 32, closed: true, creaseAngle: 35 } ), alongAxis( SEC.clone().setX( a ), X ) );
		// follower: shaft through both ears, roller in the slot
		car.add( 'chrome', cylY( 0.0092, e1 - blackIn - 0.001, { seg: 28 } ), alongAxis( FOL.clone().setX( blackIn + 0.001 ), X ) );
		bolt( car, FOL.clone().setX( e1 ), X );
		for ( const x of [ E.x[ 1 ] + E.t / 2, E.x[ 0 ] - E.t / 2 - 0.009 ] ) car.add( 'chrome', ringY( 0.0145, 0.0094, 0.009, { seg: 28 } ), alongAxis( FOL.clone().setX( x ), X ) );
		const rw = SL.black + 0.0012, rx = steelIn - 0.0002, fr = D.follower.r;
		car.add( 'zinc', G.revolveProfile( [ [ 0.0001, 0 ], [ fr - 0.001, 0 ], [ fr, 0.001 ], [ fr, rw - 0.001 ], [ fr - 0.001, rw ], [ 0.0001, rw ] ], { segments: 32, creaseAngle: 35 } ), alongAxis( FOL.clone().setX( rx ), X ) );
		bolt( car, FOL.clone().setX( rx ), neg( X ) );

		// cross tube
		tube( car, 'arm', [ tubeMid.clone().setX( CR.x0 ), tubeMid.clone().setX( CR.x1 ) ], SU, 3 * I, 2 * I, { caps: [ 'start', 'end' ] } );
		// shoulder pad on two mounting plates
		const nB = - CR.t - CR.crown;
		addPad( carGroup, car, createUpholsteredPadGeometry( { width: CR.w, length: CR.len, thickness: CR.t, crown: CR.crown, cornerRadius: 0.032, edgeRadius: 0.024, bottomRadius: 0.009, wrap: 0.03, segments: { side: 0.024, corner: 7, top: 6 } } ), basis( CP( 0, nB ), X, SN, neg( SU ) ), 'shoulder pad', 14 ).position.sub( SEC );
		for ( const s of [ - 1, 1 ] ) {

			car.add( 'arm', bb( 0.075, CR.gap + 0.0004, 0.165, 0.0012 ), basis( CP( 0.012, nB - CR.gap / 2, s * 0.115 ), X, SN, neg( SU ) ) );
			for ( const u of [ - 0.055, 0.082 ] ) bolt( car, CP( u, nB - CR.gap, s * 0.115 ), neg( SN ), true );

		}

		// head pad: arm from the cross tube, plate under the board
		const HP = D.headPad, hB = - HP.t - HP.crown, hp = ( u, n, x = 0 ) => V( x, HP.y, HP.z ).addScaledVector( SU, u ).addScaledVector( SN, n );
		addPad( carGroup, car, createUpholsteredPadGeometry( { width: HP.w, length: HP.len, thickness: HP.t, crown: HP.crown, cornerRadius: 0.03, edgeRadius: 0.018, bottomRadius: 0.007, wrap: 0.025, segments: { side: 0.02, corner: 7, top: 5 } } ), basis( hp( 0, hB ), X, SN, neg( SU ) ), 'head pad', 15 ).position.sub( SEC );
		car.add( 'arm', bb( 0.125, 0.0048, 0.105, 0.0012 ), basis( hp( 0.002, hB - 0.0024 ), X, SN, neg( SU ) ) );
		const back = tubeMid.clone().addScaledVector( SU, 1.5 * I );
		const q1 = back.clone().addScaledVector( SU, 0.058 ).addScaledVector( SN, - 0.002 ), q2 = hp( - 0.008, hB - 0.0048 );
		tube( car, 'arm', [ back, q1, q2 ], X, 1.5 * I, I, { bend: 0.03, seg: 10, cutEnd: { point: hp( 0, hB - 0.0048 ), normal: SN } } );
		weld( car, 'arm', back.clone().addScaledVector( SU, 0.001 ), SU, X, 1.5 * I, I );
		weld( car, 'arm', q2, q2.clone().sub( q1 ).normalize(), X, 1.5 * I, I, { point: hp( 0, hB - 0.0058 ), normal: SN } );
		for ( const s of [ - 1, 1 ] ) for ( const u of [ - 0.036, 0.04 ] ) bolt( car, hp( u, hB - 0.0048, s * 0.044 ), neg( SN ), true );

		// handles: bent tube from the back of the cross tube, chrome ring, foam grip, chrome cap
		const HD = D.handle, R1 = HD.r + 0.0014, R0 = HD.r + 0.0006;
		for ( const s of [ - 1, 1 ] ) {

			const x = s * HD.x, ring = YZ( HD.ring, x ), tip = YZ( HD.tip, x ), hd = tip.clone().sub( ring ).normalize(), gl = ring.distanceTo( tip );
			const p0 = back.clone().setX( x ), corner = ring.clone().addScaledVector( hd, - ( ring.y - p0.y + 0.003 ) / hd.y );
			const path = bentPath( [ p0, corner, tip ], 0.052, 14 ), HL = polyLength( path );
			car.add( 'arm', roundTubeGeometry( trim( path, 0, HL - gl + 0.008 ), 0.0127, 24 ) );
			ringWeld( car, 'arm', p0.clone().addScaledVector( SU, 0.0006 ), SU, 0.0128 );
			car.add( 'chrome', G.revolveProfile( [ [ 0.0129, 0 ], [ R0, 0 ], [ R1, 0.001 ], [ R1, 0.011 ], [ R0, 0.012 ], [ 0.0129, 0.012 ] ], { segments: 32, closed: true, creaseAngle: 40 } ), alongAxis( ring, hd ) );
			car.add( 'grip', cylY( HD.r, gl - 0.0265, { seg: 30, chamfer: 0.001 } ), alongAxis( ring.clone().addScaledVector( hd, 0.0115 ), hd ) );
			car.add( 'chrome', G.revolveProfile( [ [ 0.0001, 0 ], [ R0, 0 ], [ R1, 0.001 ], [ R1, 0.014 ], [ HD.r, 0.0158 ], [ 0.0001, 0.0163 ] ], { segments: 32, creaseAngle: 40 } ), alongAxis( tip.clone().addScaledVector( hd, - 0.0158 ), hd ) );
			gripPoints[ s > 0 ? 'left' : 'right' ] = ring.clone().lerp( tip, 0.5 ); // the user's left hand is at +X

		}

		carGroup.add( ...binMeshes( car, 'pad carriage', tags, SEC ) );

	}

	const rig = createLeverRig( { arms: [ { name: 'crunch', group: armGroup, pivot: MAIN.clone(), axis: X.clone(), restAngle: 0, range: AR.rom } ], independent: true } );

	// ---- cable route ---------------------------------------------------------------------------------------------------------------------
	const cT1 = V( CX, D.pulley.y, zm - PR ), cT2 = V( CX, D.pulley.y, D.pulley.t2 );
	const node = ( name, centre, radius, contact, travel, moves ) => ( {
		type: 'pulley', name, centre, axis: X.clone(), radius, moves,
		sense: senseFor( centre, X, centre.clone().addScaledVector( contact, radius ), travel ),
	} );
	const nodes = [
		{ type: 'anchor', name: 'stem fitting', point: stack.anchor.clone().add( stack.group.position ), moves: 'stack' },
		node( 'T1', cT1, PR, Z, Y ),
		node( 'T2', cT2, PR, Y, neg( Z ) ),
		node( 'cam', camC.clone(), camR, Z, neg( Y ), 'cam' ),
		{ type: 'anchor', name: 'cam clamp', point: camEnd.clone(), moves: 'camEnd' },
	];
	const cable = createRouteRig( { nodes, ratio: 1, maxLift: stack.maxLift, cable: { radius: CABLE_D / 2, radialSegments: 12, arcSegments: 32, reference: X } } );
	finishTag( cable.cable.mesh, 'cable', { seed: 1, params: { radius: CABLE_D / 2 } } );
	host.add( cable.cable.mesh );

	// pulleys, T2 bracket, guard plate beside the cam
	pulley( frame, { name: 'T1', segments: 24, plateOutline: rounded( [ [ - 0.034, - 0.02, 0.012 ], [ 0.034, - 0.02, 0.012 ], [ 0.034, under - cT1.y + 0.001 ], [ - 0.034, under - cT1.y + 0.001 ] ] ) }, cT1, X, Y );
	{

		const gap = 0.0062, pt = 0.1875 * I, hs = SHEAVE.width / 2 + gap + pt, fz = faceH - 0.0002;
		pulley( frame, { name: 'T2', segments: 48, housing: 'none', housingGap: gap, boltSpan: hs }, cT2, X, Y );
		for ( const s of [ - 1, 1 ] ) {

			const x = CX + s * ( hs - pt / 2 ), xf = CX + s * hs;
			flat( frame, 'frame', rounded( [ [ fz, 1.343 ], [ 0.222, 1.341, 0.012 ], [ 0.1935, 1.232, 0.014 ], [ 0.207, 1.211, 0.012 ], [ fz, 1.203 ] ] ), V( x, 0, 0 ), Z, Y, pt );
			frame.add( 'frame', roundTubeGeometry( [ V( xf, 1.205, faceH - 0.0004 ), V( xf, 1.341, faceH - 0.0004 ) ], 0.0026, 8 ) );
			bolt( frame, V( xf, 1.3235, 0.2355 ), V( s, 0, 0 ) );

		}

		frame.add( 'zinc', cylY( 0.004, 2 * hs, { seg: 14 } ), alongAxis( V( CX - hs, 1.3235, 0.2355 ), X ) );
		const xg = - 0.6;
		flat( frame, 'frame', rounded( [ [ fz, 0.734 ], [ 0.187, 0.757, 0.018 ], [ 0.163, 0.715, 0.018 ], [ 0.131, 0.606, 0.014 ], [ 0.148, 0.577, 0.016 ], [ fz, 0.549 ] ] ), V( xg, 0, 0 ), Z, Y, 0.0034 );
		for ( const s of [ - 1, 1 ] ) frame.add( 'frame', roundTubeGeometry( [ V( xg + s * 0.0017, 0.552, faceH - 0.0004 ), V( xg + s * 0.0017, 0.731, faceH - 0.0004 ) ], 0.0022, 8 ) );
		// pinch-point sign on its outer face: plain triangles, no text
		for ( const [ key, r, x ] of [ [ 'placard', 0.0225, 0.0019 ], [ 'sign', 0.0195, 0.0023 ], [ 'placard', 0.0075, 0.0027 ] ] ) {

			const tri = [ 90, 210, 330 ].map( ( a ) => [ r * Math.cos( a * D2R ), r * Math.sin( a * D2R ), r * 0.12 ] );
			flat( frame, key, rounded( tri, 3 ), V( xg - x, 0.652, 0.222 ), Z, Y, 0.0004, [], 0 );

		}

	}

	const frameMeshes = frame.meshes( 'frame', tags );
	host.add( ...frameMeshes );
	// the cable seats in the sheave grooves and ends in the clamp
	for ( const m of frameMeshes ) if ( /\(sheave\)/.test( m.name ) ) m.userData.cableIgnore = true;
	for ( const g of [ screw, smallScrew, washer ] ) g.dispose();

	// ---- live state ----------------------------------------------------------------------------------------------------------------------------
	const state = { crunch: 0, angle: 0, padAngle: 0, lift: 0, selectedPlate: 1, addOn: 0 };
	const moved = ( p, out ) => out.copy( p ).sub( MAIN ).applyQuaternion( armGroup.quaternion ).add( MAIN ).sub( p );
	const offsets = { cam: V(), camEnd: V() };
	const armOffsets = () => {

		moved( camC, offsets.cam );
		moved( camEnd, offsets.camEnd );
		return offsets;

	};

	const ud = root.userData;
	const finite = ( v, d ) => ( Number.isFinite( Number( v ) ) ? Number( v ) : d );
	const pose = { p: V(), f: V(), angle: 0 };
	function setCrunch( u ) {

		const s = rig.setU( 'crunch', finite( u, 0 ) );
		solveCarriage( s.angle, pose );
		carGroup.position.copy( pose.p );
		carGroup.quaternion.setFromAxisAngle( X, pose.angle * D2R );
		const c = cable.set( armOffsets() );
		stack.setLift( c.lift );
		state.crunch = ud.crunch = s.u;
		state.angle = s.angle;
		state.padAngle = pose.angle;
		state.lift = ud.lift = c.lift;
		return state;

	}

	function setSelectedPlate( n ) {

		state.selectedPlate = ud.selectedPlate = stack.setSelected( n );
		ud.load = { value: stack.load(), units };
		return state.selectedPlate;

	}

	function setAddOn( k ) {

		state.addOn = stack.setAddOn( k );
		ud.load = { value: stack.load(), units };
		return state.addOn;

	}

	Object.assign( ud, {
		state, setCrunch, setSelectedPlate, setAddOn, stack, cableRig: cable, rig, armOffsets,
		parts: { host, arm: armGroup, carriage: carGroup, stack: stack.group },
		frameMeshes, gripPoints, romDeg: AR.rom, camCentre: camC.clone(), camRadius: camR,
		pivots: { main: MAIN.clone(), second: SEC.clone(), follower: FOL.clone(), slot: SLOT.clone(), slotRadius: SL.r },
		cableRoute: {
			ratio: '1:1 onto the cam', restLength: cable.restLength,
			pulleys: nodes.filter( ( n ) => n.type === 'pulley' ).map( ( n, i ) => ( { name: n.name, pitchRadius: n.radius, centre: n.centre.toArray(), wrapDeg: cable.restPath.contacts[ i ].wrapDeg } ) ),
		},
	} );
	setSelectedPlate( o.selectedPlate );
	setAddOn( o.addOn );
	setCrunch( o.crunch );
	return initFinish( root, meta, o.finish );

}
