// Selectorized triceps extension in the style of a commercial selectorized triceps extension.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Everything is built in MACHINE space (metres): x = 0 the seat's centre plane, z = 0 the arm pivot,
// +Z the way the user faces, inside one group that is shifted so the footprint is centred on the origin.
//   tower     on the user's right (-X), 4 x 2 in, radiused corner at the user's back, placard towards +X
//   base      rail from the tower forward and round the front to the beam of the seat frame, bolted there; foot bar
//   frame     one leaning post (it carries the seat), a brace, cross bar with the two pivot plates and the arm pad
//   arm       one piece: U-shaped 2 x 2 in tube, two plates to the handle shaft, counterweight, start stop, and
//             the round cam on the tower side. Own frame: AU up the arm, AN square to it, both in the YZ plane
//   handle    swings freely on its shaft; a stop bar in front of the plates carries it when nobody holds it
//
// Drive (all pulleys in the plane x = cableX): stem fitting -> T1 (tower top) -> T2 (bracket in front of the
// tower) -> down and forward -> over the FRONT of the CAM on the arm shaft -> clamp on the cam. The arm swings
// forward and down, so the cam winds the cable on. The cam is a circle mounted off centre, so its lever arm
// changes over the stroke. Lift is solved from constant cable length (createRouteRig), never animated.
//
// Live: setExtension( u ), setSelectedPlate( n ), setHandleAngle( deg ), setSeatPosition( 1..12 ), setAddOn( 0..2 ).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { createPulley, placePulley, sheavePitchRadius, senseFor, createRouteRig, CableMesh } from '../_shared/cable-system.js';
import { leverFrame, PartBin, binMeshes, alongAxis, roundTubeGeometry, createLeverRig } from '../_shared/lever-arm.js';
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
	published: { x: 44 * I, y: 55 * I, z: 45 * I },
	shift: { x: 0.1015, z: 0.1855 }, // machine space -> asset origin (footprint centre)
	floor: 0.0125, // rubber sole + foot plate
	cableX: - 0.566,
	tower: { inner: - 0.5264, w: 4 * I, d: 2 * I, top: 55 * I, front: - 0.162, rear: - 0.6425, bend: 0.133, railTop: 0.103, placard: 1.185, slot: [ 1.206, 1.318 ] },
	stack: { depth: 0.1, pitch: 0.0254, bottom: 0.1135, rodSpacing: 0.156, rodDiameter: 0.75 * I, fitting: 0.12, park: 1.076, addH: 0.05 },
	pulley: { y: 1.275, t2: - 0.112 },
	pivot: { y: 0.9773 },
	plate: { tilt: 38.1, p: [ - 0.068, 0.153 ], q: 0.036, x: 0.3355, bolt: 0.0475 },
	bar: { p: 0.1256, q: 0 },
	post: { z0: - 0.333, lean: 14.67 },
	beam: { h: 3 * I, w: 2 * I },
	rail: { x: - 0.569, z: 0.2581, end: 0.0985, bend: 0.13 },
	footBar: { y: 0.1052, z: 0.0887 },
	pad: { half: 0.299, round: 0.012, seam: 0.027, crown: 0.004 },
	seat: { y: 0.5603, z: - 0.4325, tilt: 5, len: 0.304, w: 0.305, nose: 0.56, t: 0.072, crown: 0.006, rise: - 0.004, pitch: 0.0212, first: 0.638, positions: 12, built: 7 },
	tube: { front: [ 0.477, - 0.312 ], corner: [ 0.547, - 0.7157 ], top: [ 0.8155, - 0.637 ], bend: 0.12, lean: 16.4 },
	back: { w: 0.256, len: 0.192, u: - 0.074, n: 0.0262, t: 0.076, crown: 0.014 },
	arm: { deg: 71, x: 0.4315, w: 2 * I, stub: - 0.08, kink: 0.165, cross: 0.23, rom: 116 },
	weight: { x: 0.4155, w: 0.079, d: 0.164, t0: - 0.158, t1: - 0.172, t2: - 0.271 },
	link: { x: 0.0655, t: 0.008, w: 2 * I, t0: 0.172, t1: 0.4 },
	handle: { y: 1.315, z: 0.1195, stop: [ 0.0216, 0.045 ], bar: [ - 0.0272, - 0.0552 ], half: 0.155, tip: [ 0.1645, 1.161, - 0.19 ], max: 75 },
	cam: { dy: 0.0362, dz: - 0.003, r: 0.1055, rim: [ - 34, 182 ], clamp: - 36, lead: 0.02 },
	pitchRadius: PR,
};

const PIV = V( 0, DIM.pivot.y, 0 );
// pivot plates: PD along the plate (down and back), QD square to it (up and back)
const PD = yz( 180 + DIM.plate.tilt ), QD = yz( 90 + DIM.plate.tilt );
const PQ = ( p, q, x = 0 ) => PIV.clone().addScaledVector( PD, p ).addScaledVector( QD, q ).setX( x );
// post: US along it (up and forward), HS square to it, towards the user
const US = yz( 90 - DIM.post.lean ), HS = yz( 180 - DIM.post.lean );
const SP = ( s, h, x = 0 ) => V( x, DIM.floor, DIM.post.z0 ).addScaledVector( US, s ).addScaledVector( HS, h );
// back pad: BU up along its tube, BN out of its face (forward and down)
const BU = yz( 90 - DIM.tube.lean ), BN = yz( - DIM.tube.lean );
const BP = ( u, n, x = 0 ) => V( x, ...DIM.tube.top ).addScaledVector( BU, u ).addScaledVector( BN, n );
// arm at rest: AU up the arm, AN square to it (forward and down)
const AU = yz( DIM.arm.deg ), AN = yz( DIM.arm.deg - 90 );
const AP = ( x, t, n = 0 ) => PIV.clone().addScaledVector( AU, t ).addScaledVector( AN, n ).setX( x );

/** Side profile of the arm pad [ z, y, corner radius ] measured on the real machine: sloping top, deep rear roll, front lobe. */
const PAD_PROFILE = [ [ 0.0576, 0.922, 0.022 ], [ - 0.1727, 1.0521, 0.03 ], [ - 0.2195, 0.9555, 0.024 ], [ - 0.15, 0.973, 0.02 ], [ - 0.001, 0.8885, 0.016 ], [ 0.0065, 0.8455, 0.014 ], [ 0.03, 0.8445, 0.015 ] ];

// top plate first: 5 x 10 lb, then 10 x 15 lb = 200 lb; kg labels 5 x 5 + 10 x 7 = 95 kg (published 200 lb / 95 kg)
export const PLATES = Array.from( { length: 15 }, ( _, i ) => ( i < 5 ? { lb: 10, kg: 5, length: 0.255 } : { lb: 15, kg: 7, length: 0.375 } ) );
export const DEFAULTS = { extension: 0, selectedPlate: 5, handleAngle: 0, seatPosition: 7, addOn: 0, units: 'lb', shroud: true, wear: 0.1 };

/** Seat outline: wide at the back, waisted sides, narrower rounded nose. Widths follow f( z ), normals too. */
function contourSeat( geo, len, nose ) {

	const P = geo.attributes.position, N = geo.attributes.normal, n = V();
	for ( let i = 0; i < P.count; i ++ ) {

		const x = P.getX( i ), t = THREE.MathUtils.clamp( ( P.getZ( i ) / len + 0.5 - 0.3 ) / 0.42, 0, 1 );
		const f = 1 - ( 1 - nose ) * t * t * ( 3 - 2 * t ), df = - ( 1 - nose ) * 6 * t * ( 1 - t ) / ( 0.42 * len );
		n.set( N.getX( i ) / f, N.getY( i ), N.getZ( i ) - x * df / f * N.getX( i ) ).normalize();
		P.setX( i, x * f );
		N.setXYZ( i, n.x, n.y, n.z );

	}

	return geo;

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

/** Seat top lifts a little towards the back. */
function riseSeat( geo, len, t, rise ) {

	const P = geo.attributes.position;
	for ( let i = 0; i < P.count; i ++ ) {

		const k = THREE.MathUtils.clamp( 0.5 - P.getZ( i ) / len, 0, 1 );
		P.setY( i, P.getY( i ) + rise * k * k * THREE.MathUtils.clamp( P.getY( i ) / t, 0, 1 ) );

	}

	return geo;

}

/** Points of a closed outline, resampled so no edge is longer than `step`. */
function resample( pts, step ) {

	return pts.flatMap( ( p, i ) => {

		const q = pts[ ( i + 1 ) % pts.length ], k = Math.max( 1, Math.ceil( Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] ) / step ) );
		return Array.from( { length: k }, ( _, j ) => [ p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * j / k, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * j / k ] );

	} );

}

/** Outline [ z, y ][] of a strip of thickness t along a path in the YZ plane (bent flat bar). */
function ribbon( path, t ) {

	const L = [], R = [];
	path.forEach( ( p, i ) => {

		const d = path[ Math.min( i + 1, path.length - 1 ) ].clone().sub( path[ Math.max( i - 1, 0 ) ] ).normalize();
		L.push( [ p.z - d.y * t / 2, p.y + d.z * t / 2 ] );
		R.push( [ p.z + d.y * t / 2, p.y - d.z * t / 2 ] );

	} );
	return [ ...L, ...R.reverse() ];

}

/**
 * Upholstered pad with a free side profile: the closed outline [ z, y ][] runs across X, the ends are rolled in by
 * `round` and closed with a flat panel. A cord seam runs round the pad, `seamIn` in from each end.
 * Attributes match createUpholsteredPadGeometry (gymSeam.x = signed distance from the seam across the surface).
 */
function profilePad( outline, half, round, seamIn, crown ) {

	// counter-clockwise in ( z, y ): the outward normal is ( dy, -dz )
	if ( THREE.ShapeUtils.area( outline.map( ( p ) => new THREE.Vector2( ...p ) ) ) < 0 ) outline = outline.slice().reverse();
	const n = outline.length, w = n + 1;
	const nrm = outline.map( ( _, i ) => {

		const a = outline[ ( i - 1 + n ) % n ], b = outline[ ( i + 1 ) % n ], l = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] );
		return [ ( b[ 1 ] - a[ 1 ] ) / l, - ( b[ 0 ] - a[ 0 ] ) / l ];

	} );
	const along = [ 0 ];
	for ( let i = 1; i <= n; i ++ ) along.push( along[ i - 1 ] + Math.hypot( outline[ i % n ][ 0 ] - outline[ i - 1 ][ 0 ], outline[ i % n ][ 1 ] - outline[ i - 1 ][ 1 ] ) );
	// stations [ x, inset ]: flat middle, pinched seam, rolled end
	const xs = half - seamIn, side = [ [ 0, 0 ], [ 0.35 * xs, 0 ], [ 0.65 * xs, 0 ], [ 0.85 * xs, 0 ], [ xs - 0.012, 0 ], [ xs - 0.005, 0 ], [ xs - 0.002, 0.0005 ], [ xs, 0.0013 ], [ xs + 0.002, 0.0005 ], [ xs + 0.005, 0 ] ];
	for ( let k = 0; k <= 6; k ++ ) side.push( [ half - round * ( 1 - Math.sin( k / 6 * Math.PI / 2 ) ), round * ( 1 - Math.cos( k / 6 * Math.PI / 2 ) ) ] );
	const rings = [ ...side.slice( 1 ).reverse().map( ( [ x, d ] ) => [ - x, d ] ), ...side ];
	const pos = [], uv = [], seam = [], idx = [];
	for ( const [ x, d ] of rings ) {

		const c = crown * ( 1 - Math.pow( Math.abs( x ) / half, 4 ) ) - d;
		for ( let i = 0; i <= n; i ++ ) {

			const p = outline[ i % n ], q = nrm[ i % n ];
			pos.push( x, p[ 1 ] + q[ 1 ] * c, p[ 0 ] + q[ 0 ] * c );
			uv.push( along[ i ], x );
			seam.push( xs - Math.abs( x ), along[ i ], 1 );

		}

	}

	for ( let r = 0; r < rings.length - 1; r ++ ) for ( let i = 0; i < n; i ++ ) {

		const a = r * w + i, b = a + 1, c = a + w, d = c + 1;
		idx.push( a, d, b, a, c, d );

	}

	const rim = outline.map( ( p, i ) => [ p[ 0 ] - nrm[ i ][ 0 ] * round, p[ 1 ] - nrm[ i ][ 1 ] * round ] );
	const faces = THREE.ShapeUtils.triangulateShape( rim.map( ( p ) => new THREE.Vector2( ...p ) ), [] );
	for ( const s of [ - 1, 1 ] ) {

		const base = pos.length / 3;
		rim.forEach( ( p, i ) => {

			pos.push( s * half, p[ 1 ], p[ 0 ] );
			uv.push( p[ 0 ], p[ 1 ] );
			seam.push( - 0.03, along[ i ], 1 );

		} );
		for ( const [ a, b, c ] of faces ) s < 0 ? idx.push( base + a, base + b, base + c ) : idx.push( base + a, base + c, base + b );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setAttribute( 'gymSeam', new THREE.Float32BufferAttribute( seam, 3 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	// the ring closes on itself: same normal on both sides of the uv cut
	const N = g.attributes.normal, u = V(), v = V();
	for ( let r = 0; r < rings.length; r ++ ) {

		u.fromBufferAttribute( N, r * w ).add( v.fromBufferAttribute( N, r * w + n ) ).normalize();
		N.setXYZ( r * w, u.x, u.y, u.z );
		N.setXYZ( r * w + n, u.x, u.y, u.z );

	}

	return g;

}

/**
 * @param {object} [options]
 * @param {number} [options.extension=0]      arm stroke 0 (on the stop, elbows bent) .. 1 (arms straight, 116 deg)
 * @param {number} [options.selectedPlate=5]  pin position = plates lifted (1..15)
 * @param {number} [options.handleAngle=0]    free swing of the handle, degrees up from its stop (0..75)
 * @param {number} [options.seatPosition=7]   seat number as printed on the post, 1 (highest) .. 12
 * @param {number} [options.addOn=0]          5 lb add-on weights dropped onto the stack (0..2)
 * @param {'lb'|'kg'} [options.units='lb']    plate numbers
 * @param {boolean} [options.shroud=true]     frosted panel behind the stack
 * @param {number} [options.wear=0.1]         powder-coat edge wear
 * @param {string|object} [options.finish]    finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, T = D.tower, PL = D.plate, AR = D.arm, SE = D.seat, LK = D.link, CX = D.cableX;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const root = new THREE.Group();
	root.name = 'triceps-extension';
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
		red: [ 'accent', { seed: 11, params: { roughness: 0.45 } } ],
	};

	// ---- part helpers ------------------------------------------------------------------------------
	const frame = new PartBin(), arm = new PartBin(), handle = new PartBin(), seat = new PartBin();
	// cap screw heads with a hex socket, sitting on y = 0 (lighter than the shared one: there are about 90)
	const capScrew = ( d ) => {

		const r = d * 0.75, k = d * 0.44;
		return G.mergeAll( [
			G.revolveProfile( [ [ 0.0001, 0 ], [ r, 0 ], [ r, d * 0.88 ], [ r * 0.9, d ], [ k, d ] ], { segments: 16, creaseAngle: 40 } ),
			G.revolveProfile( [ [ k, d ], [ k, d * 0.5 ], [ 0.0001, d * 0.4 ] ], { segments: 6, creaseAngle: 20, flip: true } ),
		], 'cap-screw' );

	};

	const screw = capScrew( 0.375 * I ), smallScrew = capScrew( 0.0075 );
	const washer = G.revolveProfile( [ [ 0.0118, 0 ], [ 0.0116, 0.002 ], [ 0.0045, 0.002 ] ], { segments: 18, creaseAngle: 35 } );
	const bb = ( width, height, depth, radius = 0.001, segments = 2 ) => G.createBevelBoxGeometry( { width, height, depth, radius: Math.min( radius, width / 3, height / 3, depth / 3 ), segments } );
	const boxAt = ( x, y, z, w, h, d, r, seg ) => bb( w, h, d, r, seg ).translate( x, y, z );
	const bolt = ( bin, p, n, small ) => {

		if ( ! small ) bin.add( 'zinc', washer.clone(), alongAxis( p, n ) );
		bin.add( 'zinc', ( small ? smallScrew : screw ).clone(), alongAxis( small ? p : p.clone().addScaledVector( n, 0.002 ), n ) );

	};

	const weld = ( bin, key, origin, dir, side, width, depth, plane, r = 0.0032 ) => bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width, depth, plane } ), { radius: r, pitch: 0.0115, segments: 4 } ) );
	const tube = ( bin, key, pts, side, width, depth, q = {} ) => {

		const path = pts.length > 2 ? bentPath( pts, q.bend ?? 0.08, q.seg ?? 12 ) : pts;
		bin.add( key, createSweptTubeGeometry( { points: path, width, depth, side, radius: q.radius ?? 0.006, cornerSegments: 5, cutStart: q.cutStart, cutEnd: q.cutEnd } ) );
		for ( const end of q.caps ?? [] ) {

			const a = end === 'start' ? path[ 0 ] : path[ path.length - 1 ], b = end === 'start' ? path[ 1 ] : path[ path.length - 2 ];
			bin.add( q.capKey ?? 'cap', G.createEndCapGeometry( { width, depth, wall: G.GAUGE[ 11 ], radius: 0.006 } ), alongAxis( a, a.clone().sub( b ).normalize(), side ) );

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
		if ( m.determinant() < 0 ) throw new Error( 'triceps-extension: mirrored basis' ); // would turn the part inside out
		return m.setPosition( p );

	};


	// ---- tower frame -----------------------------------------------------------------------------------
	const nc = T.inner - T.w / 2; // tube centre line
	const under = T.top - T.d, yc = T.top - T.d / 2;
	const inF = T.front - T.d / 2, inR = T.rear + T.d / 2, zm = ( T.front + T.rear ) / 2; // inner faces of the posts, middle
	const faceF = T.front + T.d / 2; // front face of the front post
	{

		tube( frame, 'frame', [ V( nc, D.floor, T.rear ), V( nc, yc, T.rear ), V( nc, yc, faceF + 0.005 ) ], X, T.w, T.d, { bend: T.bend, seg: 22, caps: [ 'end' ] } );
		// front post: plain tube, then a length with a slot in its front wall for the T2 sheave, then one open at both
		// walls for the cable
		tube( frame, 'frame', [ V( nc, D.floor, T.front ), V( nc, T.slot[ 0 ], T.front ) ], X, T.w, T.d );
		const hw = T.w / 2, hd = T.d / 2, r = 0.006, w = G.GAUGE[ 11 ], sx = CX - nc, s0 = sx - 0.017, s1 = sx + 0.017;
		const arc = ( cx, cz, a ) => Array.from( { length: 5 }, ( _, k ) => [ cx + r * Math.cos( ( a + k * 22.5 ) * D2R ), cz + r * Math.sin( ( a + k * 22.5 ) * D2R ) ] );
		const extrude = ( pts, y0, y1 ) => frame.add( 'frame', G.createPlateGeometry( new THREE.Shape( pts.map( ( p ) => new THREE.Vector2( ...p ) ) ), { thickness: y1 - y0, bevel: 0 } ), basis( V( nc, ( y0 + y1 ) / 2, T.front ), X, Z, neg( Y ) ) );
		extrude( [ [ s1, hd ], [ s1, hd - w ], [ hw - w, hd - w ], [ hw - w, - hd + w ], [ - hw + w, - hd + w ], [ - hw + w, hd - w ], [ s0, hd - w ], [ s0, hd ], ...arc( - hw + r, hd - r, 90 ), ...arc( - hw + r, - hd + r, 180 ), ...arc( hw - r, - hd + r, 270 ), ...arc( hw - r, hd - r, 0 ) ].reverse(), ...T.slot );
		extrude( [ [ s1, hd ], [ s1, hd - w ], [ hw - w, hd - w ], [ hw - w, - hd + w ], [ s1, - hd + w ], [ s1, - hd ], ...arc( hw - r, - hd + r, 270 ), ...arc( hw - r, hd - r, 0 ) ].reverse(), T.slot[ 1 ], under );
		extrude( [ [ s0, - hd ], [ s0, - hd + w ], [ - hw + w, - hd + w ], [ - hw + w, hd - w ], [ s0, hd - w ], [ s0, hd ], ...arc( - hw + r, hd - r, 90 ), ...arc( - hw + r, - hd + r, 180 ) ].reverse(), T.slot[ 1 ], under );
		for ( const s of [ - 1, 1 ] ) frame.add( 'frame', roundTubeGeometry( [ V( nc + s * hw, under - 0.0005, inF ), V( nc + s * hw, under - 0.0005, faceF ) ], 0.0028, 8 ) );
		// base rail + stack deck
		tube( frame, 'frame', [ V( nc, T.railTop - 1.5 * I, inR ), V( nc, T.railTop - 1.5 * I, inF ) ], X, 3 * I, 3 * I );
		for ( const [ z, s ] of [ [ inR, 1 ], [ inF, - 1 ] ] ) weld( frame, 'frame', V( nc, T.railTop - 1.5 * I, z + s * 0.001 ), Z, X, 3 * I, 3 * I );
		weld( frame, 'frame', V( nc, D.floor + 0.001, T.rear ), Y, X, T.w, T.d );
		foot( frame, - 0.581, - 0.645, 0.162, 0.09, [ [ - 0.071, - 0.002 ] ] );
		foot( frame, nc, T.front, T.w, T.d, [] );
		for ( const y of [ 0.066 ] ) for ( const z of [ inF - 0.03, inR + 0.03 ] ) frame.add( 'rubber', cylY( 0.0065, 0.0012, { seg: 18 } ), alongAxis( V( nc + 1.5 * I, y, z ), X ) );
		frame.add( 'rubber', cylY( 0.0055, 0.0012, { seg: 18 } ), alongAxis( V( T.inner, 0.773, T.rear ), X ) );

		// inner and outer placards (blank: no branding), inset between the posts
		const rIn = T.bend - T.d / 2, g = 0.0012;
		const outline = [ [ inF - g, T.placard ], [ inR + g, T.placard ] ];
		for ( let k = 0; k <= 14; k ++ ) {

			const t = ( k / 14 ) * Math.PI / 2;
			outline.push( [ inR + rIn - ( rIn - g ) * Math.cos( t ), under - rIn + ( rIn - g ) * Math.sin( t ) ] );

		}

		outline.push( [ inF - g, under - g ] );
		for ( const n of [ - 0.0045, - T.w + 0.0045 ] ) flat( frame, 'placard', outline, V( T.inner + n, 0, 0 ), Z, Y, 0.004 );
		// generic instruction pictograms: three outlined boxes, a seated figure with the arm bent and straight
		const nf = T.inner - 0.0022, pc = ( T.placard + under ) / 2 - 0.002;
		const face = ( y, z, rot = 0 ) => basis( V( nf, y, z ), V( 0, 0, - 1 ), Y, X ).multiply( new THREE.Matrix4().makeRotationZ( rot ) );
		const mark = ( key, z, y, w2, h2, r2, rot = 0, t = 0.0005 ) => frame.add( key, G.createPlateGeometry( G.roundedRectShape( w2, h2, r2, 4 ), { thickness: t, bevel: 0, curveSegments: 5 } ), face( y, z, rot ) );
		const boxes = [ zm + 0.138, zm + 0.022, zm - 0.084 ];
		for ( const z of boxes ) {

			const sh = G.roundedRectShape( 0.098, 0.108, 0.01, 6 );
			sh.holes.push( new THREE.Path( G.roundedRectShape( 0.0956, 0.1056, 0.009, 6 ).getPoints( 6 ).reverse() ) );
			frame.add( 'mark', G.createPlateGeometry( sh, { thickness: 0.0005, bevel: 0 } ), face( pc, z ) );

		}

		mark( 'mark', boxes[ 0 ], pc + 0.033, 0.017, 0.021, 0.008 );
		mark( 'mark', boxes[ 0 ], pc - 0.012, 0.034, 0.054, 0.009 );
		for ( const s of [ - 1, 1 ] ) {

			mark( 'mark', boxes[ 0 ] + s * 0.0235, pc + 0.01, 0.011, 0.016, 0.005 );
			mark( 'red', boxes[ 0 ] + s * 0.0265, pc - 0.008, 0.011, 0.022, 0.005, s * - 0.12, 0.0008 );
			mark( 'mark', boxes[ 0 ] + s * 0.029, pc - 0.03, 0.008, 0.02, 0.0035, s * - 0.12 );

		}

		boxes.slice( 1 ).forEach( ( z, k ) => {

			mark( 'mark', z - 0.004, pc + 0.033, 0.013, 0.015, 0.006 );
			mark( 'mark', z - 0.008, pc + 0.005, 0.014, 0.038, 0.006, - 0.1 );
			mark( 'mark', z + 0.005, pc - 0.016, 0.034, 0.011, 0.005 );
			mark( 'mark', z + 0.018, pc - 0.031, 0.009, 0.032, 0.004 );
			mark( 'mark', z - 0.006, pc - 0.027, 0.028, 0.005, 0.0018 );
			mark( 'mark', z + 0.004, pc + 0.009, 0.02, 0.007, 0.003, 0.55 );
			if ( k === 1 ) mark( 'red', z + 0.022, pc - 0.0005, 0.024, 0.0065, 0.0028, 0.5, 0.0008 );
			else mark( 'red', z + 0.009, pc + 0.016, 0.026, 0.0065, 0.0028, - 1.25, 0.0008 );

		} );
		// rod head bar (hidden behind the placard) with rod holes, latch strip for the parked add-ons
		const bar = G.roundedRectShape( 0.05, inF - inR, 0.003, 3 );
		for ( const s of [ - 1, 1 ] ) bar.holes.push( G.circlePath( D.stack.rodDiameter / 2 + 0.0004, 0, s * D.stack.rodSpacing / 2 ) );
		bar.holes.push( G.circlePath( 0.013, 0, 0 ) );
		frame.add( 'zinc', G.createPlateGeometry( bar, { thickness: 0.012, bevel: 0.0008, bevelSegments: 1, curveSegments: 16 } ).rotateX( - Math.PI / 2 ), new THREE.Matrix4().makeTranslation( CX, T.placard + 0.012, zm ) );
		frame.add( 'zinc', boxAt( CX - 0.0235, D.stack.park + 0.05, zm, 0.0025, 0.132, 0.046, 0.0008 ) );

	}

	// ---- weight stack ------------------------------------------------------------------------------------
	const stack = createWeightStack( {
		plates: PLATES, units, depth: D.stack.depth, pitch: D.stack.pitch, bottom: D.stack.bottom,
		rodSpacing: D.stack.rodSpacing, rodDiameter: D.stack.rodDiameter, rodSpan: [ T.railTop, T.placard + 0.026 ],
		fitting: D.stack.fitting, addOns: { count: 2, lb: 5, kg: 2.5, height: D.stack.addH, park: D.stack.park },
	} );
	stack.group.position.set( CX, 0, zm );
	host.add( stack.group );
	if ( o.shroud ) {

		const sh = createStackShroud( { width: inF - inR - 0.012, z: 0, y: [ 0.075, T.placard - 0.02 ], x: 0, thickness: 0.003, side: - 1, clipReach: 0.0055, clipLength: 0.034, clipYs: [ 0.1, 0.63, 1.144 ] } );
		sh.position.set( T.inner - T.w + 0.0035, 0, zm );
		host.add( sh );

	}

	// ---- base rail, beam, foot bar, post, brace ---------------------------------------------------------------
	const BM = D.beam, yB = D.floor + BM.h / 2, RL = D.rail, K = PQ( D.bar.p, D.bar.q );
	const railIn = RL.z - BM.w / 2; // inner face of the front rail
	{

		tube( frame, 'frame', [ V( RL.x, yB, faceF ), V( RL.x, yB, RL.z ), V( RL.end, yB, RL.z ) ], Y, BM.h, BM.w, { bend: RL.bend, seg: 22, caps: [ 'end' ] } );
		weld( frame, 'frame', V( RL.x, yB, faceF + 0.001 ), Z, Y, BM.h, BM.w );
		foot( frame, - 0.5628, 0.06, 0.1545, 0.08, [ [ 0.0581, - 0.0035 ], [ - 0.0588, - 0.0035 ] ] );
		foot( frame, 0.005, RL.z, 0.075, 0.158, [ [ 0, 0.06 ] ] );
		// bolted joint: plate on the end of the beam
		const zp = railIn - 0.125 * I, zb = railIn - 0.25 * I;
		flat( frame, 'frame', rounded( [ [ - 0.0735, 0.0135, 0.004 ], [ 0.0785, 0.0135, 0.004 ], [ 0.0785, 0.094, 0.008 ], [ - 0.0735, 0.094, 0.008 ] ] ), V( 0, 0, zp ), X, Y, 0.25 * I );
		for ( const x of [ - 0.051, 0.061 ] ) {

			bolt( frame, V( x, yB, RL.z + BM.w / 2 ), Z );
			frame.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.0145, height: 0.008, boreRadius: 0.0046 } ), alongAxis( V( x, yB, zb ), neg( Z ) ) );

		}

		const postFront = { point: SP( 0, - I, 0 ), normal: HS };
		tube( frame, 'frame', [ V( 0, yB, zb ), V( 0, yB, - 0.25 ) ], X, BM.w, BM.h, { cutEnd: postFront } );
		weld( frame, 'frame', V( 0, yB, zb - 0.001 ), Z, X, BM.w, BM.h );
		weld( frame, 'frame', V( 0, yB, - 0.25 ), Z, X, BM.w, BM.h, postFront );

		// post: from its foot up to the cross bar
		const sTop = K.clone().sub( SP( 0, 0 ) ).dot( US );
		tube( frame, 'frame', [ SP( 0, 0 ), SP( sTop, 0 ) ], X, 2 * I, 2 * I, { cutStart: { point: V( 0, D.floor, 0 ), normal: Y } } );
		weld( frame, 'frame', SP( 0.05, 0 ), US, X, 2 * I, 2 * I, { point: V( 0, D.floor + 0.001, 0 ), normal: Y } );
		foot( frame, 0, - 0.33, 0.151, 0.08, [ [ - 0.057, 0.0025 ], [ 0.057, 0.0025 ] ] );
		// weld where it runs into the square cross bar: slide the section ring down to the bar's faces
		const ring = sectionRing( { origin: SP( sTop, 0 ), dir: US, side: X, width: 2 * I, depth: 2 * I, plane: { point: SP( sTop, 0 ), normal: US } } ).map( ( p ) => {

			const q = p.clone();
			for ( let k = 0; k < 400; k ++ ) {

				const r = q.clone().sub( K );
				if ( Math.abs( r.dot( PD ) ) >= I || Math.abs( r.dot( QD ) ) >= I ) break;
				q.addScaledVector( US, - 0.0002 );

			}

			return q;

		} );
		frame.add( 'frame', createWeldBeadGeometry( ring, { radius: 0.0032, pitch: 0.0115, segments: 4 } ) );

		// brace between post and beam
		const b0 = V( 0, 0.2335, - 0.2489 ), b1 = V( 0, 0.0889, - 0.149 ), bd = b1.clone().sub( b0 ).normalize(), top = { point: V( 0, 0.0889, 0 ), normal: Y };
		tube( frame, 'frame', [ b0, b1 ], X, 2 * I, 2 * I, { cutStart: postFront, cutEnd: top } );
		weld( frame, 'frame', b0, bd, X, 2 * I, 2 * I, { point: SP( 0, - I - 0.001 ), normal: HS } );
		weld( frame, 'frame', b1, bd, X, 2 * I, 2 * I, { point: V( 0, 0.0899, 0 ), normal: Y } );

		// foot bar: tube across the beam, rubber sleeves between turned collars
		const at = ( x ) => V( x, D.footBar.y, D.footBar.z );
		frame.add( 'frame', cylY( 0.0163, 0.1, { seg: 32 } ), alongAxis( at( - 0.05 ), X ) );
		for ( const s of [ - 1, 1 ] ) {

			const n = V( s, 0, 0 );
			frame.add( 'chrome', G.revolveProfile( [ [ 0.0163, 0 ], [ 0.0186, 0 ], [ 0.0194, 0.0008 ], [ 0.0194, 0.0142 ], [ 0.0186, 0.015 ], [ 0.0163, 0.015 ] ], { segments: 32, closed: true, creaseAngle: 40 } ), alongAxis( at( s * 0.03 ), n ) );
			frame.add( 'grip', G.revolveProfile( [ [ 0.0163, 0 ], [ 0.0184, 0 ], [ 0.019, 0.0008 ], [ 0.019, 0.0746 ], [ 0.0184, 0.0754 ], [ 0.0163, 0.0754 ] ], { segments: 32, closed: true, creaseAngle: 40 } ), alongAxis( at( s * 0.0452 ), n ) );
			frame.add( 'chrome', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0186, 0 ], [ 0.0194, 0.0008 ], [ 0.0194, 0.0125 ], [ 0.0178, 0.0185 ], [ 0.0112, 0.0228 ], [ 0.0001, 0.0242 ] ], { segments: 32, creaseAngle: 45 } ), alongAxis( at( s * 0.1208 ), n ) );
			frame.add( 'frame', roundTubeGeometry( [ V( - 0.024, 0.0897, D.footBar.z + s * 0.0062 ), V( 0.024, 0.0897, D.footBar.z + s * 0.0062 ) ], 0.003, 8 ) ); // weld on the beam

		}

		// tab for the seat spring in front of the post
		flat( frame, 'frame', rounded( [ [ - 0.094, 0.836, 0.004 ], [ - 0.1115, 0.772, 0.004 ], [ - 0.058, 0.77, 0.012 ], [ - 0.041, 0.786, 0.012 ], [ - 0.046, 0.817, 0.01 ] ] ), V(), Z, Y, 0.006, [ [ - 0.0565, 0.785, 0.0042 ] ] );

	}

	// ---- cross bar, pivot plates, bearings, link to the tower -----------------------------------------------
	const xO = PL.x + 0.125 * I, xI = PL.x - 0.125 * I; // outer / inner face of the pivot plates
	{

		tube( frame, 'frame', [ K.clone().setX( - xI ), K.clone().setX( xI ) ], PD, 2 * I, 2 * I );
		for ( const s of [ - 1, 1 ] ) {

			weld( frame, 'frame', K.clone().setX( s * ( xI - 0.001 ) ), X, PD, 2 * I, 2 * I );
			const q = PL.q;
			yzPlate( frame, 'frame', rounded( [ [ PL.p[ 0 ], - q, 0.012 ], [ PL.p[ 1 ], - q, 0.012 ], [ PL.p[ 1 ], q, 0.012 ], [ PL.p[ 0 ], q, 0.012 ] ] ), s * PL.x, PIV, PD, QD, 0.25 * I, [ [ 0, 0, 0.0145 ], [ 0.1085, 0, 0.0085 ] ] );
			frame.add( 'rubber', cylY( 0.0086, 0.25 * I - 0.0012, { seg: 20, chamfer: 0.0006 } ), alongAxis( PQ( 0.1085, 0, s * ( xI + 0.0006 ) ), V( s, 0, 0 ) ) ); // plug in the spare hole
			// flange bearing on the outer face
			const fl = rounded( [ [ - 0.066, - 0.016, 0.014 ], [ - 0.02, - 0.034, 0.02 ], [ 0.02, - 0.034, 0.02 ], [ 0.066, - 0.016, 0.014 ], [ 0.066, 0.016, 0.014 ], [ 0.02, 0.034, 0.02 ], [ - 0.02, 0.034, 0.02 ], [ - 0.066, 0.016, 0.014 ] ] );
			yzPlate( frame, 'cap', fl, s * ( xO + 0.0045 ), PIV, PD, QD, 0.009, [ [ 0, 0, 0.0145 ] ], 0.0012 );
			frame.add( 'cap', G.revolveProfile( [ [ 0.0145, 0 ], [ 0.03, 0 ], [ 0.028, 0.011 ], [ 0.0265, 0.013 ], [ 0.0145, 0.013 ] ], { segments: 36, closed: true, creaseAngle: 35 } ), alongAxis( PIV.clone().setX( s * ( xO + 0.009 ) ), V( s, 0, 0 ) ) );
			for ( const p of [ - PL.bolt, PL.bolt ] ) {

				bolt( frame, PQ( p, 0, s * ( xO + 0.009 ) ), V( s, 0, 0 ) );
				bolt( frame, PQ( p, 0, s * xI ), V( - s, 0, 0 ) );

			}

			// axis decal on the inner face: red disc, two white arrows, a dot
			const decal = ( key, sh, lift ) => frame.add( key, G.createPlateGeometry( sh, { thickness: 0.0004, bevel: 0, curveSegments: 12 } ), basis( PQ( 0, 0, s * ( xI - lift ) ), V( 0, 0, s ), Y, V( - s, 0, 0 ) ) );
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

		// link: in line with the cross bar out of the pivot plate, bent down and back to a plate on the inner face of the front post
		const xp = T.inner + 0.25 * I, L0 = K.clone().setX( - xO ), L1 = K.clone().setX( - 0.44 ), L2 = V( xp, 0.8, - 0.151 ), onPost = { point: V( xp, 0, 0 ), normal: X };
		const ld = L2.clone().sub( L1 ).normalize();
		frame.add( 'frame', createSweptTubeGeometry( { points: bentPath( [ L0, L1, L2 ], 0.045, 10 ), width: 2 * I, depth: 2 * I, side: PD, radius: 0.006, cornerSegments: 5, cutEnd: onPost } ) );
		weld( frame, 'frame', L0.clone().setX( - xO - 0.001 ), X, PD, 2 * I, 2 * I );
		weld( frame, 'frame', L2, ld, PD.clone().addScaledVector( ld, - PD.dot( ld ) ).normalize(), 2 * I, 2 * I, { point: V( xp + 0.001, 0, 0 ), normal: X } );
		flat( frame, 'frame', rounded( [ [ - 0.188, 0.724, 0.008 ], [ - 0.117, 0.724, 0.01 ], [ - 0.117, 0.882, 0.01 ], [ - 0.188, 0.882, 0.008 ] ] ), V( T.inner + 0.125 * I, 0, 0 ), Z, Y, 0.25 * I );
		for ( const y of [ 0.7395, 0.863 ] ) {

			bolt( frame, V( xp, y, - 0.1645 ), X );
			bolt( frame, V( T.inner - T.w, y, - 0.1645 ), neg( X ) );

		}

	}

	// ---- arm pad ------------------------------------------------------------------------------------------
	const vinylMesh = ( geo, name, seed ) => {

		const mesh = new THREE.Mesh( geo );
		mesh.name = `${name} (vinyl)`;
		finishTag( mesh, 'upholstery', { seed } );
		mesh.castShadow = mesh.receiveShadow = true;
		return mesh;

	};

	/** Shared pad geometry placed by a matrix: board into the bin, vinyl returned. */
	const placePad = ( bin, geo, m ) => {

		const [ vinyl, board ] = splitGroups( geo );
		geo.dispose();
		bin.add( 'rubber', board, m );
		return vinyl.applyMatrix4( m );

	};

	{

		const P = D.pad;
		host.add( vinylMesh( profilePad( resample( rounded( PAD_PROFILE, 7 ), 0.013 ), P.half, P.round, P.seam, P.crown ), 'arm pad', 12 ) );
		// flat bars under the pad on gussets that stand on the cross bar
		const u0 = V( 0, 0.973, - 0.15 ), down = V( 0, 0.8885 - 0.973, 0.149 ).normalize(), un = V( 0, - down.z, down.y ); // forward along the underside, square out of it
		const at = ( a, b, x ) => u0.clone().addScaledVector( down, a ).addScaledVector( un, b + P.crown ).setX( x );
		for ( const x of [ - 0.22, 0, 0.22 ] ) {

			frame.add( 'frame', bb( 0.05, 0.00635, 0.1, 0.0015 ), basis( at( 0.058, 0.0034, x ), neg( X ), un, down ) );
			for ( const a of [ 0.019, 0.097 ] ) bolt( frame, at( a, 0.0066, x + 0.014 ), un, true );
			const onBar = ( p ) => K.clone().addScaledVector( QD, I - 0.002 ).addScaledVector( PD, p );
			flat( frame, 'frame', [ at( 0.022, 0.005, 0 ), at( 0.104, 0.005, 0 ), onBar( - 0.022 ), onBar( 0.02 ) ].map( ( p ) => [ p.z, p.y ] ), V( x - 0.006, 0, 0 ), Z, Y, 0.00635 );

		}

	}

	// ---- post guides, numbers, stop ---------------------------------------------------------------------------
	{

		const slab = ( key, s0, s1, h0, h1, w, r, seg ) => frame.add( key, bb( w, Math.abs( h1 - h0 ), s1 - s0, r, seg ), basis( SP( ( s0 + s1 ) / 2, ( h0 + h1 ) / 2 ), X, HS, US ) );
		slab( 'cap', 0.291, 0.692, I, I + 0.007, 0.048, 0.002 );
		slab( 'cap', 0.323, 0.679, - I, - I - 0.007, 0.048, 0.002 );
		for ( const s of [ 0.3, 0.6845 ] ) bolt( frame, SP( s, I + 0.007 ), HS, true ); // beyond the rollers' travel
		bolt( frame, SP( 0.665, - I - 0.007 ), neg( HS ) );
		for ( let s = 0.322; s < 0.646; s += 0.0115 ) slab( 'cap', s - 0.003, s + 0.003, I + 0.0065, I + 0.0105, 0.04, 0.0012, 1 );
		const mid = SE.first - 5.5 * SE.pitch;
		for ( const x of [ - 1, 1 ] ) frame.add( 'placard', bb( 0.0006, 12.6 * SE.pitch, 0.021, 0.0002, 1 ), basis( SP( mid, 0, x * ( I + 0.0002 ) ), X, US, neg( HS ) ) );
		for ( let k = 1; k <= SE.positions; k ++ ) {

			const s = SE.first - ( k - 1 ) * SE.pitch;
			for ( const g of G.stencilTextShapes( String( k ), 0.0115, { weight: 1.3, spacing: 0.16 } ) )
				frame.add( 'mark', new THREE.ShapeGeometry( new THREE.Shape( g.outer ), 3 ), basis( SP( s, 0, I + 0.0007 ), HS, US, X ) );
			frame.add( 'mark', bb( 0.0004, 0.0012, 0.015, 0.0001, 1 ), basis( SP( s + SE.pitch / 2, 0, I + 0.0006 ), X, US, neg( HS ) ) );

		}

		// rubber stop below the carriage, through the front guide
		frame.add( 'rubber', cylY( 0.019, 0.0486, { seg: 28, chamfer: 0.002 } ), alongAxis( SP( 0.347, - I ), neg( HS ) ) );
		bolt( frame, SP( 0.347, - I - 0.0486 ), neg( HS ), true );

	}

	// ---- seat: carriage on the post, bent tube, seat pad, back pad, release lever (built at position 7) -------
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	host.add( seatGroup );
	const springLow = SP( 0.4887, - 0.0987 ), springTop = V( 0, 0.785, - 0.0565 );
	{

		const xs = 0.0508, t = 0.25 * I;
		const out = rounded( [ [ 0.512, - 0.117, 0.02 ], [ 0.465, - 0.117, 0.02 ], [ 0.4405, 0.004, 0.03 ], [ 0.397, 0.034, 0.02 ], [ 0.401, 0.08, 0.024 ], [ 0.462, 0.13, 0.016 ], [ 0.4615, 0.169, 0.006 ], [ 0.5055, 0.169, 0.006 ], [ 0.521, 0.098, 0.016 ], [ 0.556, 0.082, 0.02 ], [ 0.566, 0.04, 0.024 ], [ 0.541, 0.016, 0.014 ] ] );
		const rollers = [ [ 0.5279, 0.057 ], [ 0.4314, 0.0541 ], [ 0.4932, - 0.0513 ] ];
		for ( const s of [ - 1, 1 ] ) {

			yzPlate( seat, 'frame', out, s * xs, SP( 0, 0 ), US, HS, t, [ [ 0.4893, 0.0469, 0.0048 ] ] );
			for ( const [ ss, h ] of [ ...rollers, [ 0.4887, - 0.0987 ], [ 0.4946, 0.0979 ] ] ) bolt( seat, SP( ss, h, s * ( xs + t / 2 ) ), V( s, 0, 0 ) );

		}

		for ( const [ ss, h ] of rollers ) {

			const r = h > 0 ? h - I - 0.0107 : - h - I - 0.0072;
			seat.add( 'rubber', G.revolveProfile( [ [ 0.0001, 0 ], [ r - 0.001, 0 ], [ r, 0.001 ], [ r, 0.075 ], [ r - 0.001, 0.076 ], [ 0.0001, 0.076 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( SP( ss, h, - 0.038 ), X ) );
			seat.add( 'zinc', cylY( 0.0065, 2 * xs - t, { seg: 16 } ), alongAxis( SP( ss, h, - xs + t / 2 ), X ) );

		}

		seat.add( 'zinc', cylY( 0.0045, 2 * xs, { seg: 16 } ), alongAxis( springLow.clone().setX( - xs ), X ) );
		// J tube: back under the seat, up behind the back pad
		const J = D.tube, j0 = V( 0, ...J.front ), j1 = V( 0, ...J.corner ), j2 = V( 0, ...J.top );
		tube( seat, 'frame', [ j0, j1, j2 ], X, 2 * I, 2 * I, { bend: J.bend, seg: 20, caps: [ 'start' ], capKey: 'rubber' } );
		seat.add( 'frame', bb( 2 * I, 2 * I, 0.003, 0.0012 ), basis( j2.clone().addScaledVector( BU, 0.0012 ), X, neg( BN ), BU ) ); // closed top end
		const jd = j1.clone().sub( j0 ).normalize(), jn = V( 0, - jd.z, jd.y );
		for ( const s of [ - 1, 1 ] ) seat.add( 'frame', boxAt( s * 0.0365, 0, 0, 0.0225, 0.03, 0.024, 0.002 ), basis( j0.clone().addScaledVector( jd, 0.015 ), X, jn, neg( jd ) ) ); // spacers between tube and carriage plates
		// seat support: rectangular tube on top, steel pan
		const c = V( 0, SE.y, SE.z ), tz = yz( - SE.tilt ), ty = yz( 90 - SE.tilt ), q = ( a, b, x = 0 ) => c.clone().addScaledVector( tz, a ).addScaledVector( ty, b ).setX( x );
		{

			const low = ( p ) => V( 0, j0.y + jn.y * I + ( p.z - j0.z - jn.z * I ) * jd.y / jd.z, p.z ); // on the J tube's top face
			const h0 = q( 0.085, - 0.005 ), h1 = q( - 0.112, - 0.005 ), l0 = low( h0 ), l1 = low( h1 );
			for ( const s of [ - 1, 1 ] ) {

				flat( seat, 'frame', [ h0, h1, l1, l0 ].map( ( p ) => [ p.z, p.y ] ), V( s * 0.0205, 0, 0 ), Z, Y, 0.0045 );
				seat.add( 'frame', roundTubeGeometry( [ l0, l1 ].map( ( p ) => p.clone().setX( s * 0.0235 ).add( V( 0, 0.0005, 0 ) ) ), 0.0026, 8 ) );

			}

		}

		seat.add( 'frame', bb( 0.16, 0.005, 0.2, 0.0012 ), basis( q( - 0.015, - 0.0032 ), X, ty, tz ) );
		for ( const s of [ - 1, 1 ] ) for ( const a of [ - 0.1, 0.06 ] ) bolt( seat, q( a, - 0.0057, s * 0.06 ), neg( ty ), true );
		const seatGeo = riseSeat( contourSeat( createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.075, edgeRadius: 0.022, segments: { side: 0.017, corner: 8, top: 7 } } ), SE.len, SE.nose ), SE.len, SE.t, SE.rise );
		const seatPad = placePad( seat, seatGeo, basis( c, X, ty, tz ) );
		// back pad on a tab welded to the tube
		const BK = D.back;
		flat( seat, 'frame', rounded( [ [ - 0.026, - 0.047, 0.002 ], [ 0.026, - 0.047, 0.012 ], [ 0.026, 0.047, 0.012 ], [ - 0.026, 0.047, 0.002 ] ] ), BP( - 0.088, BK.n - 0.0034, 0.0454 ), X, BU, 0.00635 );
		seat.add( 'frame', roundTubeGeometry( [ BP( - 0.13, BK.n - 0.0072, 0.0258 ), BP( - 0.046, BK.n - 0.0072, 0.0258 ) ], 0.0028, 8 ) );
		bolt( seat, BP( - 0.088, BK.n - 0.0066, 0.047 ), neg( BN ) );
		const backPad = placePad( seat, createUpholsteredPadGeometry( { width: BK.w, length: BK.len, thickness: BK.t, crown: BK.crown, cornerRadius: 0.035, edgeRadius: 0.024, bottomRadius: 0.012, wrap: 0.012, segments: { side: 0.022, corner: 6, top: 6 } } ), basis( BP( BK.u, BK.n ), neg( X ), BN, BU ) );
		// release lever: rod from the latch out to the user's left hand, plastic sleeve on the end
		const latch = SP( 0.4946, 0.0979 );
		const L = bentPath( [ latch.clone().setX( 0.0365 ), V( 0.0365, 0.494, - 0.362 ), V( 0.08, 0.531, - 0.42 ), V( 0.095, 0.486, - 0.502 ) ], 0.014, 8 );
		const LL = polyLength( L ), tip = L[ L.length - 1 ];
		seat.add( 'rubber', roundTubeGeometry( trim( L, 0, LL - 0.05 ), 0.0055, 14 ) );
		seat.add( 'rubber', roundTubeGeometry( trim( L, LL - 0.057, LL - 0.001 ), 0.0078, 16 ) );
		seat.add( 'rubber', G.revolveProfile( [ [ 0.0001, - 0.004 ], [ 0.0078, - 0.004 ], [ 0.0078, 0.002 ], [ 0.005, 0.0058 ], [ 0.0001, 0.007 ] ], { segments: 16, creaseAngle: 50 } ), alongAxis( tip, tip.clone().sub( L[ L.length - 2 ] ).normalize() ) );
		seat.add( 'rubber', cylY( 0.0115, 0.092, { seg: 28, chamfer: 0.002 } ), alongAxis( latch.clone().setX( - 0.046 ), X ) );
		const vinyl = mergeGeometries( [ seatPad, backPad ], false );
		seatPad.dispose();
		backPad.dispose();
		seatGroup.add( vinylMesh( vinyl, 'seat and back pad', 13 ), ...seat.meshes( 'seat', tags ) );

	}

	// seat spring: hangs on the tab, stretches as the seat goes down
	const COILS = 38, PER = 10, spring = new CableMesh( { radius: 0.0014, radialSegments: 6, rings: COILS * PER + 9, name: 'seat spring', reference: X } );
	finishTag( spring.mesh, 'hardware', { seed: 14 } );
	host.add( spring.mesh );

	// ---- arm --------------------------------------------------------------------------------------------------
	const F = leverFrame( { pivot: PIV.clone(), axis: X, ref: Z, out: X } );
	const S = V( 0, D.handle.y, D.handle.z ), Sr = S.clone().sub( PIV ), St = Sr.dot( AU ), Sn = Sr.dot( AN ); // handle shaft
	{

		const xl = LK.x + LK.t / 2, xi = LK.x - LK.t / 2, W = D.weight;
		for ( const s of [ - 1, 1 ] ) {

			const low = s > 0 ? W.t0 : AR.stub, out = V( s, 0, 0 );
			tube( arm, 'arm', [ AP( s * AR.x, low ), AP( s * AR.x, AR.kink ), AP( s * 0.05, AR.cross ) ], AN, AR.w, AR.w, { bend: 0.105, seg: 14, cutEnd: { point: V( s * xl, 0, 0 ), normal: X }, caps: s > 0 ? [] : [ 'start' ], capKey: 'arm' } );
			weld( arm, 'arm', AP( s * 0.05, AR.cross ), AP( s * 0.05, AR.cross ).sub( AP( s * AR.x, AR.kink ) ).normalize(), AN, AR.w, AR.w, { point: V( s * ( xl + 0.001 ), 0, 0 ), normal: X } );
			// shaft through the arm: ribbed spacer up to the bearing, weld boss
			const a0 = AR.x - AR.w / 2, a1 = AR.x + AR.w / 2, g0 = 0.3625, rib = [ [ 0.0129, 0 ] ], nr = 8, step = ( a0 - g0 ) / nr;
			for ( let k = 0; k < nr; k ++ ) rib.push( [ 0.0182, ( k + 0.02 ) * step ], [ 0.0204, ( k + 0.3 ) * step ], [ 0.0204, ( k + 0.7 ) * step ] );
			rib.push( [ 0.0129, a0 - g0 ] );
			arm.add( 'zinc', G.revolveProfile( rib, { segments: 24, closed: true, creaseAngle: 25 } ), alongAxis( PIV.clone().setX( s * g0 ), out ) );
			arm.add( 'chrome', cylY( 0.5 * I, ( s > 0 ? a1 : 0.58 ) - xI, { chamfer: 0.001, seg: 36 } ), alongAxis( PIV.clone().setX( s * xI ), out ) );
			const ring = ( x, r ) => arm.add( 'arm', createWeldBeadGeometry( Array.from( { length: 20 }, ( _, k ) => AP( x, r * Math.cos( k / 10 * Math.PI ), r * Math.sin( k / 10 * Math.PI ) ) ), { radius: 0.003, segments: 4 } ) );
			if ( s > 0 ) {

				arm.add( 'arm', cylY( 0.0195, 0.0036, { chamfer: 0.0012, seg: 36 } ), alongAxis( PIV.clone().setX( a1 ), X ) );
				ring( a1 + 0.0005, 0.0195 );

			} else {

				arm.add( 'arm', ringY( 0.019, 0.0129, 0.034, { seg: 36 } ), alongAxis( PIV.clone().setX( - a1 ), neg( X ) ) );
				ring( - a1 - 0.0005, 0.019 );

			}

			// plate to the handle shaft
			yzPlate( arm, 'arm', rounded( [ [ LK.t0, - LK.w / 2, 0.012 ], [ LK.t1, - LK.w / 2, 0.008 ], [ LK.t1 + 0.004, - 0.006, 0.006 ], [ LK.t1 - 0.004, LK.w / 2, 0.01 ], [ LK.t0, LK.w / 2, 0.012 ] ] ), s * LK.x, PIV, AU, AN, LK.t, [ [ St, Sn, 0.0129 ] ], 0.001 );
			// shaft end: turned collar, set screw
			arm.add( 'chrome', G.revolveProfile( [ [ 0.0128, 0 ], [ 0.0192, 0 ], [ 0.02, 0.0008 ], [ 0.02, 0.0142 ], [ 0.0192, 0.015 ], [ 0.0138, 0.015 ], [ 0.0128, 0.014 ] ], { segments: 36, closed: true, creaseAngle: 35 } ), alongAxis( S.clone().setX( s * xl ), out ) );
			arm.add( 'rubber', cylY( 0.0032, 0.0012, { seg: 12 } ), alongAxis( S.clone().setX( s * ( xl + 0.0075 ) ).addScaledVector( AN, - 0.0194 ), neg( AN ) ) );

		}

		arm.add( 'chrome', cylY( 0.0128, 2 * xl + 0.027, { chamfer: 0.001, seg: 32 } ), alongAxis( S.clone().setX( - xl - 0.0135 ), X ) );
		// middle of the cross member, between the plates
		const Cb = AP( 0, AR.cross );
		tube( arm, 'arm', [ Cb.clone().setX( - xi ), Cb.clone().setX( xi ) ], AN, AR.w, AR.w );
		for ( const s of [ - 1, 1 ] ) weld( arm, 'arm', Cb.clone().setX( s * ( xi - 0.001 ) ), X, AN, AR.w, AR.w );

		// start stop: bent flat bar from the back of the short leg, rubber block against the cross bar's rear face
		const kq = ( p, q ) => K.clone().addScaledVector( PD, p ).addScaledVector( QD, q ), xc = - 0.418, t = 0.005;
		const strap = bentPath( [ AP( 0, - 0.041, - I + 0.001 ), kq( - 0.013, 0.0455 ), kq( 0.112, 0.0455 ) ], 0.018, 8 );
		flat( arm, 'arm', ribbon( strap, t ), V( xc, 0, 0 ), Z, Y, 0.04 );
		arm.add( 'arm', roundTubeGeometry( [ - 0.437, - 0.4075 ].map( ( x ) => strap[ 0 ].clone().setX( x ).add( V( 0, 0.003, - 0.0006 ) ) ), 0.003, 8 ) );
		const block = rounded( [ [ 0.004, I + 0.0003, 0.004 ], [ 0.11, I + 0.0003, 0.006 ], [ 0.11, 0.0432, 0.004 ], [ 0.004, 0.0432, 0.002 ] ] ).map( ( [ p, q ] ) => kq( p, q ) );
		flat( arm, 'rubber', block.map( ( p ) => [ p.z, p.y ] ), V( xc, 0, 0 ), Z, Y, 0.036, [], 0.002 );
		for ( const p of [ 0.029, 0.093 ] ) bolt( arm, kq( p, 0.0455 + t / 2 ).setX( xc ), QD );

		// counterweight box on a flange at the bottom of the left leg
		const AX = new THREE.Vector3().crossVectors( X, AU ), th = W.t0 - W.t1;
		arm.add( 'arm', bb( W.w, th, W.d - 0.02, 0.002 ), basis( AP( W.x, W.t0 - th / 2 ), X, AU, AX ) );
		weld( arm, 'arm', AP( AR.x, W.t0 + 0.001 ), AU, AN, AR.w, AR.w );
		arm.add( 'rubber', bb( W.w, W.t1 - W.t2, W.d, 0.007, 4 ), basis( AP( W.x, ( W.t1 + W.t2 ) / 2 ), X, AU, AX ) );
		for ( const n of [ - 0.054, 0.054 ] ) bolt( arm, AP( W.x, W.t0, n ), AU );

	}

	// cam: round disc mounted off centre on the shaft, grooved rim for the cable, hub, cable clamp
	const CM = D.cam, camC = V( CX, D.pivot.y + CM.dy, CM.dz );
	const radial = yz( CM.clamp ), along = yz( CM.clamp - 90 );
	const camEnd = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead );
	{

		const disc = new THREE.Shape();
		disc.absarc( 0, 0, CM.r - 0.0055, 0, Math.PI * 2 );
		disc.holes.push( G.circlePath( 0.0135, - CM.dz, - CM.dy ), G.circlePath( 0.0058, 0.044, - 0.066 ) );
		arm.add( 'arm', G.createPlateGeometry( disc, { thickness: 0.0075, bevel: 0.001, bevelSegments: 1, curveSegments: 56 } ), basis( camC, Z, Y, neg( X ) ) );
		const rr = CM.r - CABLE_D / 2 - 0.0002, hw = 0.0115, gw = 0.0038, top = CM.r + 0.0055;
		const profile = [ [ CM.r - 0.0115, - hw + 0.001 ], [ CM.r - 0.0105, - hw ], [ top - 0.001, - hw ], [ top, - hw + 0.001 ], [ top, - gw - 0.0022 ], [ rr + 0.0018, - gw ], [ rr, - gw + 0.0022 ], [ rr, gw - 0.0022 ], [ rr + 0.0018, gw ], [ top, gw + 0.0022 ], [ top, hw - 0.001 ], [ top - 0.001, hw ], [ CM.r - 0.0105, hw ], [ CM.r - 0.0115, hw - 0.001 ] ];
		arm.add( 'arm', arcSweep( profile, ...CM.rim, 56 ), new THREE.Matrix4().makeTranslation( camC.x, camC.y, camC.z ) );
		const hub = PIV.clone().setX( CX );
		arm.add( 'arm', ringY( 0.0235, 0.0129, 0.034, { seg: 40 } ), alongAxis( hub.clone().setX( CX - 0.014 ), X ) );
		for ( const s of [ - 1, 1 ] ) arm.add( 'arm', createWeldBeadGeometry( Array.from( { length: 24 }, ( _, k ) => V( CX + s * 0.004, PIV.y + 0.0235 * Math.cos( k / 12 * Math.PI ), 0.0235 * Math.sin( k / 12 * Math.PI ) ) ), { radius: 0.003, segments: 4 } ) );
		arm.add( 'zinc', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0195, 0 ], [ 0.0195, 0.0024 ], [ 0.0001, 0.0024 ] ], { segments: 32, creaseAngle: 30 } ), alongAxis( hub.clone().setX( CX - 0.014 ), neg( X ) ) );
		bolt( arm, hub.clone().setX( CX - 0.0164 ), neg( X ) );
		// clamp: lug on the disc, swaged cable end pinned to it
		const lug = camEnd.clone().addScaledVector( along, 0.008 );
		for ( const s of [ - 1, 1 ] ) {

			const m = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead + 0.004 );
			flat( arm, 'arm', rounded( [ [ - 0.034, - 0.018, 0.004 ], [ 0.011, - 0.012, 0.006 ], [ 0.011, 0.016, 0.008 ], [ - 0.034, 0.018, 0.004 ] ] ), m.setX( CX + s * 0.0088 ), radial, along, 0.0048 );
			arm.add( 'arm', bb( 0.018, 0.026, 0.0034, 0.0006 ), basis( m.clone().addScaledVector( radial, - 0.0245 ).setX( CX + s * 0.0052 ), radial, along, new THREE.Vector3().crossVectors( radial, along ) ) ); // spacer, lug to disc
			bolt( arm, lug.clone().setX( CX + s * 0.0112 ), V( s, 0, 0 ), true );

		}

		arm.add( 'zinc', cylY( 0.0045, 0.0224, { seg: 16 } ), alongAxis( lug.clone().setX( CX - 0.0112 ), X ) );

	}

	const armGroup = new THREE.Group();
	armGroup.name = 'extension arm';
	armGroup.position.copy( F.pivot );
	armGroup.add( ...binMeshes( arm, 'extension arm', tags, F.pivot ) );
	host.add( armGroup );
	{

		// swaged end of the cable, rides the cam
		const b = new PartBin();
		b.add( 'zinc', G.revolveProfile( [ [ 0.0001, - 0.012 ], [ 0.005, - 0.012 ], [ 0.0056, - 0.011 ], [ 0.0056, 0.013 ], [ 0.0048, 0.014 ], [ 0.0001, 0.014 ] ], { segments: 20, creaseAngle: 40 } ), alongAxis( camEnd, along ) );
		const m = binMeshes( b, 'cable clamp', tags, F.pivot );
		m.forEach( ( q ) => ( q.userData.cableIgnore = true ) );
		armGroup.add( ...m );

	}

	// ---- handle: swings on the shaft ---------------------------------------------------------------------------
	const handleGroup = new THREE.Group();
	handleGroup.name = 'handle';
	handleGroup.position.copy( S ).sub( F.pivot );
	armGroup.add( handleGroup );
	const gripPoints = {};
	{

		const H = D.handle, at = ( x, y, z ) => V( x, y, z ).add( S );
		const stop = at( 0, ...H.stop ), bar = at( 0, ...H.bar ), xh = LK.x - LK.t / 2 - 0.001;
		handle.add( 'arm', ringY( 0.0165, 0.0131, 2 * xh - 0.012, { seg: 36 } ), alongAxis( at( - xh + 0.006, 0, 0 ), X ) );
		handle.add( 'arm', cylY( 0.0125, 0.148, { seg: 28, chamfer: 0.001 } ), alongAxis( stop.clone().setX( - 0.074 ), X ) );
		for ( const s of [ - 1, 1 ] ) {

			const out = V( s, 0, 0 );
			handle.add( 'chrome', ringY( 0.0172, 0.0131, 0.0058, { seg: 32 } ), alongAxis( at( s * ( xh - 0.006 ), 0, 0 ), out ) );
			handle.add( 'grip', ringY( 0.0137, 0.0126, 0.02, { seg: 28 } ), alongAxis( stop.clone().setX( s * 0.0525 ), out ) ); // where the stop bar lies on the plates

		}

		// strap over the hub: stop bar -> hub -> grip bar
		const sd = bar.clone().sub( stop ).normalize(), sn = V( 0, - sd.z, sd.y ), off = 0.0163; // sn: up
		const sp = [ stop.clone().addScaledVector( sd, - 0.005 ).addScaledVector( sn, off - 0.0005 ), S.clone().addScaledVector( sn, off + 0.0037 ), bar.clone().addScaledVector( sd, 0.006 ).addScaledVector( sn, off - 0.0008 ) ];
		flat( handle, 'arm', ribbon( bentPath( sp, 0.12, 6 ), 0.0075 ), V(), Z, Y, 0.06, [], 0.0012 );
		for ( const s of [ - 1, 1 ] ) handle.add( 'arm', roundTubeGeometry( [ - 0.029, 0.029 ].map( ( x ) => bar.clone().setX( x ).addScaledVector( sn, 0.0115 ).addScaledVector( sd, s * 0.0085 ) ), 0.0026, 8 ) );
		// one bent bar with two grips
		const tipAt = ( s ) => V( s * H.tip[ 0 ], H.tip[ 1 ], H.tip[ 2 ] );
		const hp = bentPath( [ tipAt( - 1 ), bar.clone().setX( - H.half ), bar.clone().setX( H.half ), tipAt( 1 ) ], 0.05, 14 );
		const HL = polyLength( hp ), grip = 0.128, back = hp.slice().reverse();
		handle.add( 'arm', roundTubeGeometry( trim( hp, grip - 0.01, HL - grip + 0.01 ), 0.0127, 24 ) );
		for ( const s of [ - 1, 1 ] ) {

			const p = s < 0 ? hp : back, dIn = p[ 1 ].clone().sub( p[ 0 ] ).normalize(); // from the tip inwards (straight over the grip)
			handle.add( 'grip', roundTubeGeometry( trim( p, 0.016, grip ), 0.019, 28 ) );
			handle.add( 'grip', G.revolveProfile( [ [ 0.0127, 0 ], [ 0.0345, 0 ], [ 0.0372, 0.0016 ], [ 0.0378, 0.0055 ], [ 0.0372, 0.0094 ], [ 0.0345, 0.011 ], [ 0.0127, 0.011 ] ], { segments: 40, closed: true, creaseAngle: 35 } ), alongAxis( p[ 0 ].clone().addScaledVector( dIn, grip - 0.001 ), dIn ) );
			handle.add( 'chrome', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0192, 0 ], [ 0.02, 0.0008 ], [ 0.02, 0.0165 ], [ 0.0184, 0.0215 ], [ 0.0115, 0.0252 ], [ 0.0001, 0.0265 ] ], { segments: 32, creaseAngle: 45 } ), alongAxis( p[ 0 ].clone().addScaledVector( dIn, 0.0265 ), neg( dIn ) ) );
			gripPoints[ s > 0 ? 'left' : 'right' ] = p[ 0 ].clone(); // the user's left hand is at +X

		}

		handleGroup.add( ...binMeshes( handle, 'handle', tags, S ) );

	}

	const rig = createLeverRig( { arms: [ { name: 'extension', group: armGroup, pivot: F.pivot, axis: F.axis, restAngle: 0, range: AR.rom } ], independent: true } );

	// ---- cable route ---------------------------------------------------------------------------------------------------
	const cT1 = V( CX, D.pulley.y, zm + PR ), cT2 = V( CX, D.pulley.y, D.pulley.t2 );
	const node = ( name, centre, radius, contact, travel, moves ) => ( {
		type: 'pulley', name, centre, axis: X.clone(), radius, moves,
		sense: senseFor( centre, X, centre.clone().addScaledVector( contact, radius ), travel ),
	} );
	const nodes = [
		{ type: 'anchor', name: 'stem fitting', point: stack.anchor.clone().add( stack.group.position ), moves: 'stack' },
		node( 'T1', cT1, PR, neg( Z ), Y ),
		node( 'T2', cT2, PR, Y, Z ),
		node( 'cam', camC.clone(), CM.r, Z, neg( Y ), 'cam' ),
		{ type: 'anchor', name: 'cam clamp', point: camEnd.clone(), moves: 'camEnd' },
	];
	const cable = createRouteRig( { nodes, ratio: 1, maxLift: stack.maxLift, cable: { radius: CABLE_D / 2, radialSegments: 12, arcSegments: 32, reference: X } } );
	finishTag( cable.cable.mesh, 'cable', { seed: 1, params: { radius: CABLE_D / 2 } } );
	host.add( cable.cable.mesh );

	// pulleys, T2 bracket, guard plate outside the cam
	pulley( frame, { name: 'T1', segments: 24, plateOutline: rounded( [ [ - 0.034, - 0.02, 0.012 ], [ 0.034, - 0.02, 0.012 ], [ 0.034, under - cT1.y + 0.001 ], [ - 0.034, under - cT1.y + 0.001 ] ] ) }, cT1, X, Y );
	{

		const gap = 0.0062, pt = 0.1875 * I, hs = SHEAVE.width / 2 + gap + pt, z0 = faceF + 0.0002;
		pulley( frame, { name: 'T2', segments: 40, housing: 'none', housingGap: gap, boltSpan: hs }, cT2, X, Y );
		for ( const s of [ - 1, 1 ] ) {

			const x = CX + s * ( hs - pt / 2 ), xf = CX + s * hs;
			flat( frame, 'frame', rounded( [ [ z0, 1.341 ], [ - 0.072, 1.332, 0.014 ], [ - 0.002, 1.236, 0.014 ], [ - 0.013, 1.219, 0.012 ], [ z0, 1.2035 ] ] ), V( x, 0, 0 ), Z, Y, pt );
			frame.add( 'frame', roundTubeGeometry( [ V( xf, 1.2055, faceF + 0.0004 ), V( xf, 1.339, faceF + 0.0004 ) ], 0.0026, 8 ) );
			bolt( frame, V( xf, 1.317, - 0.064 ), V( s, 0, 0 ) );

		}

		frame.add( 'zinc', cylY( 0.004, 2 * hs, { seg: 14 } ), alongAxis( V( CX - hs, 1.317, - 0.064 ), X ) );
		const xg = - 0.6105;
		flat( frame, 'frame', rounded( [ [ z0, 1.067 ], [ 0.076, 1.103, 0.018 ], [ 0.128, 1.045, 0.016 ], [ 0.118, 1.004, 0.016 ], [ z0, 0.965 ] ] ), V( xg, 0, 0 ), Z, Y, 0.006 );
		frame.add( 'frame', roundTubeGeometry( [ V( xg - 0.003, 0.967, faceF + 0.0004 ), V( xg - 0.003, 1.065, faceF + 0.0004 ) ], 0.0026, 8 ) );

	}

	const frameMeshes = frame.meshes( 'frame', tags );
	host.add( ...frameMeshes );
	// the cable seats in the sheave grooves and ends in the clamp
	for ( const m of frameMeshes ) if ( /\(sheave\)/.test( m.name ) ) m.userData.cableIgnore = true;
	for ( const g of [ screw, smallScrew, washer ] ) g.dispose();

	// ---- live state -----------------------------------------------------------------------------------------------------------
	const state = { extension: 0, angle: 0, lift: 0, selectedPlate: 1, handleAngle: 0, seatPosition: SE.built, addOn: 0 };
	const moved = ( p, out ) => out.copy( p ).sub( F.pivot ).applyQuaternion( armGroup.quaternion ).add( F.pivot ).sub( p );
	const offsets = { cam: V(), camEnd: V() };
	const armOffsets = () => {

		moved( camC, offsets.cam );
		moved( camEnd, offsets.camEnd );
		return offsets;

	};

	const ud = root.userData;
	const finite = ( v, d ) => ( Number.isFinite( Number( v ) ) ? Number( v ) : d );
	function setExtension( u ) {

		const s = rig.setU( 'extension', finite( u, 0 ) );
		const c = cable.set( armOffsets() );
		stack.setLift( c.lift );
		state.extension = ud.extension = s.u;
		state.angle = s.angle;
		state.lift = ud.lift = c.lift;
		return state;

	}

	function setHandleAngle( deg ) {

		state.handleAngle = ud.handleAngle = THREE.MathUtils.clamp( finite( deg, 0 ), 0, D.handle.max );
		handleGroup.quaternion.setFromAxisAngle( F.axis, state.handleAngle * D2R );
		return state.handleAngle;

	}

	function setSelectedPlate( n ) {

		state.selectedPlate = ud.selectedPlate = stack.setSelected( n );
		ud.load = { value: stack.load(), units };
		return state.selectedPlate;

	}

	const springPts = Array.from( { length: spring.rings }, () => V() ), sa = V(), sd = V(), sn = V();
	function setSeatPosition( n ) {

		const k = THREE.MathUtils.clamp( Math.round( finite( n, SE.built ) ), 1, SE.positions );
		seatGroup.position.copy( US ).multiplyScalar( ( SE.built - k ) * SE.pitch );
		// hook, coils, hook between the tab and the carriage pin
		sa.copy( springLow ).add( seatGroup.position );
		sd.copy( springTop ).sub( sa );
		const L = sd.length();
		sd.divideScalar( L );
		sn.crossVectors( X, sd );
		const N = COILS * PER, h = 0.026, R = 0.0125;
		const put = ( i, t, r, a ) => springPts[ i ].copy( sa ).addScaledVector( sd, t ).addScaledVector( sn, r * Math.cos( a ) ).addScaledVector( X, r * Math.sin( a ) );
		[ [ - 0.0062, 0 ], [ - 0.004, 0.0048 ], [ 0.002, 0.0062 ], [ 0.014, 0.0015 ] ].forEach( ( [ t, r ], i ) => {

			put( i, t, r, 0 );
			put( spring.rings - 1 - i, L - t, r, 0 );

		} );
		for ( let i = 0; i <= N; i ++ ) put( 4 + i, h + ( L - 2 * h ) * i / N, R, i / PER * 2 * Math.PI );
		spring.setPolyline( springPts );
		state.seatPosition = k;
		return k;

	}

	function setAddOn( k ) {

		state.addOn = stack.setAddOn( k );
		ud.load = { value: stack.load(), units };
		return state.addOn;

	}

	Object.assign( ud, {
		state, setExtension, setSelectedPlate, setHandleAngle, setSeatPosition, setAddOn, stack, cableRig: cable, rig, armOffsets,
		parts: { host, arm: armGroup, handle: handleGroup, seat: seatGroup, stack: stack.group, spring: spring.mesh },
		frameMeshes, gripPoints, romDeg: AR.rom, handleAxis: S.clone(), camCentre: camC.clone(),
		cableRoute: {
			ratio: '1:1 onto the cam', restLength: cable.restLength,
			pulleys: nodes.filter( ( n ) => n.type === 'pulley' ).map( ( n, i ) => ( { name: n.name, pitchRadius: n.radius, centre: n.centre.toArray(), wrapDeg: cable.restPath.contacts[ i ].wrapDeg } ) ),
		},
	} );
	setSelectedPlate( o.selectedPlate );
	setAddOn( o.addOn );
	setSeatPosition( o.seatPosition );
	setHandleAngle( o.handleAngle );
	setExtension( o.extension );
	return initFinish( root, meta, o.finish );

}
