// Selectorized biceps curl in the style of a commercial selectorized biceps curl.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Everything is built in MACHINE space (metres): x = 0 the seat's centre plane, z = 0 the arm pivot,
// +Z the way the user faces, inside one group that is shifted so the footprint is centred on the origin.
//   tower     on the user's right (-X), 4 x 2 in, radiused corner at the user's back, placard towards +X
//   base      rail from the tower forward and round the front to the seat frame, bolted there
//   frame     front leg + seat post (A frame), cross bar with the two pivot plates and the arm pad, link to the tower
//   arm       one piece: U-shaped 2 x 2 in tube, two links to the handle shaft, counterweight, and the
//             round cam on the tower side. Own frame: AU up the arm, AN square to it, both in the YZ plane
//   handle    swings freely on its shaft; a stop bar behind it rests on the links when nobody holds it
//
// Drive (all pulleys in the plane x = cableX): stem fitting -> T1 (tower top) -> T2 (bracket in front of the
// tower) -> down -> round the CAM on the arm shaft -> clamp on the cam. The cam is a circle mounted off
// centre, so its lever arm grows over the curl. Lift is solved from constant cable length
// (createRouteRig), never animated.
//
// Live: setCurl( u ), setSelectedPlate( n ), setHandleAngle( deg ), setSeatPosition( 1..12 ), setAddOn( 0..2 ).
import * as THREE from 'three';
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
	overall: { x: 41 * I, y: 55 * I, z: 45 * I },
	shift: { x: 0.0645, z: 0.1713 }, // machine space -> asset origin (footprint centre)
	floor: 0.0125, // rubber sole + foot plate
	cableX: - 0.51,
	tower: { inner: - 0.4705, w: 4 * I, d: 2 * I, top: 55 * I, front: - 0.2454, rear: - 0.7126, bend: 0.133, railTop: 0.103, placard: 1.186, slot: [ 1.195, 1.318 ] },
	stack: { depth: 0.1, pitch: 0.0254, bottom: 0.155, rodSpacing: 0.156, rodDiameter: 0.75 * I, fitting: 0.12, park: 1.076, addH: 0.05 },
	pulley: { y: 1.278, t2: - 0.2005 },
	pivot: { y: 0.982 },
	plate: { tilt: 38.1, p: [ - 0.068, 0.153 ], q: 0.036, x: 0.3355, bolt: 0.0475 },
	bar: { p: 0.1256, q: 0 },
	leg: { z0: 0.138, y0: 0.0887, lean: 10.6, p: 0.1334 },
	post: { z0: - 0.176, lean: 4.6 },
	beam: { h: 3 * I, w: 2 * I },
	rail: { x: - 0.5, z: 0.211, end: 0.106, bend: 0.13 },
	pad: { tilt: 36, u: 0.048, top: - 0.031, w: 0.625, len: 0.262, t: 0.05, crown: 0.006 },
	seat: { y: 0.471, z: - 0.365, tilt: 3.5, len: 0.3, w: 0.31, nose: 0.6, t: 0.056, crown: 0.014, pitch: 0.0212, positions: 12, built: 10 },
	arm: { deg: 116, x: 0.425, w: 2 * I, top: 0.178, stub: 0.078, kink: - 0.165, cross: - 0.235, rom: 130 },
	weight: { x: 0.413, w: 0.078, d: 0.158, t0: 0.1875, t1: 0.285 },
	link: { x: 0.065, t: 0.0095, w: 0.0444 },
	handle: { y: 0.695, z: 0.19, max: 75 },
	cam: { ecc: 0.036, r: 0.113, rim: [ 8, 256 ], clamp: 255, lead: 0.03 },
	pitchRadius: PR,
};

const PIV = V( 0, DIM.pivot.y, 0 );
// pivot plates: PD along the plate (down and back), QD square to it (up and back)
const PD = yz( 180 + DIM.plate.tilt ), QD = yz( 90 + DIM.plate.tilt );
const PQ = ( p, q, x = 0 ) => PIV.clone().addScaledVector( PD, p ).addScaledVector( QD, q ).setX( x );
// arm pad: UD along its face (up and back), ND out of its face
const UD = yz( 180 - DIM.pad.tilt ), ND = yz( 90 - DIM.pad.tilt );
const UN = ( u, n, x = 0 ) => PIV.clone().addScaledVector( UD, u ).addScaledVector( ND, n ).setX( x );
// seat post: US along it (up), HS towards the user
const US = yz( 90 - DIM.post.lean ), HS = yz( 180 - DIM.post.lean );
const SP = ( s, h, x = 0 ) => V( x, DIM.floor, DIM.post.z0 ).addScaledVector( US, s ).addScaledVector( HS, h );
// curl arm at rest: AU up the arm, AN square to it (forward and up)
const AU = yz( DIM.arm.deg ), AN = yz( DIM.arm.deg - 90 );
const AP = ( x, t, n = 0 ) => PIV.clone().addScaledVector( AU, t ).addScaledVector( AN, n ).setX( x );

// top plate first: 5 x 10 lb, then 10 x 15 lb = 200 lb; kg labels 5 x 5 + 10 x 7 = 95 kg (published 200 lb / 95 kg)
export const PLATES = Array.from( { length: 15 }, ( _, i ) => ( i < 5 ? { lb: 10, kg: 5, length: 0.255 } : { lb: 15, kg: 7, length: 0.375 } ) );
export const DEFAULTS = { curl: 0, selectedPlate: 5, handleAngle: 0, seatPosition: 10, addOn: 0, units: 'lb', shroud: true, wear: 0.1 };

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

/** Ends of the arm pad roll over the board: pull the lower vinyl down near both ends ( +Z end = front ). */
function droopPad( geo, len, t, front, rear ) {

	const P = geo.attributes.position, sm = ( a ) => { const k = THREE.MathUtils.clamp( a, 0, 1 ); return k * k * ( 3 - 2 * k ); };
	for ( let i = 0; i < P.count; i ++ ) {

		const z = P.getZ( i ), y = P.getY( i ), low = sm( 1 - y / ( 0.75 * t ) );
		const d = front * sm( ( z - len / 2 + 0.062 ) / 0.03 ) + rear * sm( ( - z - len / 2 + 0.075 ) / 0.035 );
		P.setY( i, y - d * low );

	}

	geo.computeVertexNormals();
	return geo;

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
 * @param {number} [options.curl=0]           arm stroke 0 (on the stop) .. 1 (fully curled, 130 deg)
 * @param {number} [options.selectedPlate=5]  pin position = plates lifted (1..15)
 * @param {number} [options.handleAngle=0]    free swing of the handle, degrees up from its stop (0..75)
 * @param {number} [options.seatPosition=10]  seat number as printed on the post, 1 (highest) .. 12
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
	root.name = 'biceps-curl';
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
		if ( m.determinant() < 0 ) throw new Error( 'biceps-curl: mirrored basis' ); // would turn the part inside out
		return m.setPosition( p );

	};


	// ---- tower frame -----------------------------------------------------------------------------------
	const nc = T.inner - T.w / 2; // tube centre line
	const under = T.top - T.d, yc = T.top - T.d / 2;
	const inF = T.front - T.d / 2, inR = T.rear + T.d / 2, zm = ( T.front + T.rear ) / 2; // inner faces of the posts, middle
	const faceF = T.front + T.d / 2; // front face of the front post
	{

		tube( frame, 'frame', [ V( nc, D.floor, T.rear ), V( nc, yc, T.rear ), V( nc, yc, faceF - 0.002 ) ], X, T.w, T.d, { bend: T.bend, seg: 22, caps: [ 'end' ] } );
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
		foot( frame, nc + 0.0165, T.rear, 0.157, 0.066, [ [ 0.056, 0 ] ] );
		foot( frame, nc, T.front, T.w, T.d, [] );
		for ( const y of [ 0.066 ] ) for ( const z of [ inF - 0.03, inR + 0.03 ] ) frame.add( 'rubber', cylY( 0.0065, 0.0012, { seg: 18 } ), alongAxis( V( nc + 1.5 * I, y, z ), X ) );
		frame.add( 'rubber', cylY( 0.0055, 0.0012, { seg: 18 } ), alongAxis( V( T.inner, 0.79, T.rear ), X ) );

		// inner and outer placards (blank: no branding), inset between the posts
		const rIn = T.bend - T.d / 2, g = 0.0012;
		const outline = [ [ inF - g, T.placard ], [ inR + g, T.placard ] ];
		for ( let k = 0; k <= 14; k ++ ) {

			const t = ( k / 14 ) * Math.PI / 2;
			outline.push( [ inR + rIn - ( rIn - g ) * Math.cos( t ), under - rIn + ( rIn - g ) * Math.sin( t ) ] );

		}

		outline.push( [ inF - g, under - g ] );
		for ( const n of [ - 0.0045, - T.w + 0.0045 ] ) flat( frame, 'placard', outline, V( T.inner + n, 0, 0 ), Z, Y, 0.004 );
		// generic instruction pictograms: three outlined boxes, a seated figure with the arm out and curled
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
			if ( k === 0 ) mark( 'red', z + 0.022, pc - 0.0005, 0.024, 0.0065, 0.0028, 0.5, 0.0008 );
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

		const sh = createStackShroud( { width: inF - inR - 0.012, z: 0, y: [ 0.075, T.placard - 0.004 ], x: 0, thickness: 0.003, side: - 1, clipReach: 0.006, clipLength: 0.034, clipYs: [ 0.095, 0.625, 1.156 ] } );
		sh.position.set( T.inner - T.w + 0.0035, 0, zm );
		host.add( sh );

	}

	// ---- base rail, seat frame ----------------------------------------------------------------------------
	const BM = D.beam, yB = D.floor + BM.h / 2, LG = D.leg, RL = D.rail;
	const frontFace = RL.z - BM.w / 2; // inner face of the front rail
	let legPath;
	{

		tube( frame, 'frame', [ V( RL.x, yB, faceF ), V( RL.x, yB, RL.z ), V( RL.end, yB, RL.z ) ], Y, BM.h, BM.w, { bend: RL.bend, seg: 22, caps: [ 'end' ] } );
		weld( frame, 'frame', V( RL.x, yB, faceF + 0.001 ), Z, Y, BM.h, BM.w );
		foot( frame, - 0.5225, 0.033, 0.125, 0.068, [ [ - 0.033, 0 ] ] );
		frame.add( 'rubber', boxAt( 0.02, D.floor / 2, RL.z, 0.06, D.floor, 0.036, 0.002 ) );
		// bolted joint: plate on the end of the seat frame's beam
		const zp = frontFace - 0.125 * I;
		flat( frame, 'frame', rounded( [ [ - 0.083, 0.014, 0.004 ], [ 0.083, 0.014, 0.004 ], [ 0.083, 0.11, 0.008 ], [ - 0.083, 0.11, 0.008 ] ] ), V( 0, 0, zp ), X, Y, 0.25 * I );
		for ( const s of [ - 1, 1 ] ) {

			bolt( frame, V( s * 0.058, yB, RL.z + BM.w / 2 ), Z );
			frame.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.0145, height: 0.008, boreRadius: 0.0046 } ), alongAxis( V( s * 0.058, yB, frontFace - 0.25 * I ), neg( Z ) ) );

		}

		const zb = frontFace - 0.25 * I;
		const postFront = { point: SP( 0, - I, 0 ), normal: HS };
		tube( frame, 'frame', [ V( 0, yB, zb ), V( 0, yB, - 0.13 ) ], X, BM.w, BM.h, { cutEnd: postFront } );
		weld( frame, 'frame', V( 0, yB, zb - 0.001 ), Z, X, BM.w, BM.h );
		weld( frame, 'frame', V( 0, yB, - 0.13 ), Z, X, BM.w, BM.h, postFront );

		// front leg: leans back, bends and runs square to the pivot plates up to the cross bar
		const t = Math.tan( LG.lean * D2R ), A0 = V( 0, LG.y0, LG.z0 ), dl = V( 0, 1, - t ).normalize();
		const s0 = PQ( LG.p, 0 ), k = ( ( A0.z - s0.z ) - t * ( s0.y - A0.y ) ) / ( QD.z + t * QD.y );
		const kink = s0.clone().addScaledVector( QD, k ), top = PQ( LG.p, 0.016 );
		legPath = tube( frame, 'frame', [ A0.clone().addScaledVector( dl, - 0.02 ), kink, top ], X, 2 * I, 2 * I, { bend: 0.075, seg: 12, cutStart: { point: A0, normal: Y }, caps: [ 'end' ] } );
		weld( frame, 'frame', A0, dl, X, 2 * I, 2 * I, { point: A0.clone().add( V( 0, 0.001, 0 ) ), normal: Y } );

		// seat post
		const under2 = { point: PQ( LG.p + I, 0 ), normal: PD }, topS = 0.846;
		tube( frame, 'frame', [ SP( 0, 0 ), SP( topS, 0 ) ], X, 2 * I, 2 * I, { cutStart: { point: V( 0, D.floor, 0 ), normal: Y }, cutEnd: under2 } );
		weld( frame, 'frame', SP( 0.05, 0 ), US, X, 2 * I, 2 * I, { point: V( 0, D.floor + 0.001, 0 ), normal: Y } );
		weld( frame, 'frame', SP( topS, 0 ), US, X, 2 * I, 2 * I, { point: PQ( LG.p + I + 0.001, 0 ), normal: PD } );
		foot( frame, 0, D.post.z0 - 0.012, 0.148, 0.088, [ [ - 0.052, 0 ], [ 0.052, 0 ] ] );
		// tab for the seat spring in the corner between the legs
		yzPlate( frame, 'frame', rounded( [ [ LG.p + 0.02, - 0.15, 0.004 ], [ LG.p + 0.05, - 0.122, 0.01 ], [ LG.p + 0.05, - 0.096, 0.01 ], [ LG.p + 0.02, - 0.06, 0.004 ] ] ), 0, PIV, PD, QD, 0.006, [ [ 0.1707, - 0.109, 0.0042 ] ] );

	}

	// ---- cross bar, pivot plates, bearings, link to the tower -----------------------------------------------
	const xO = PL.x + 0.125 * I, xI = PL.x - 0.125 * I; // outer / inner face of the pivot plates
	{

		const K = PQ( D.bar.p, D.bar.q );
		for ( const s of [ - 1, 1 ] ) {

			tube( frame, 'frame', [ K.clone().setX( s * I ), K.clone().setX( s * xI ) ], PD, 2 * I, 2 * I );
			weld( frame, 'frame', K.clone().setX( s * ( I + 0.001 ) ), X, PD, 2 * I, 2 * I );
			weld( frame, 'frame', K.clone().setX( s * ( xI - 0.001 ) ), X, PD, 2 * I, 2 * I );
			const q = PL.q;
			yzPlate( frame, 'frame', rounded( [ [ PL.p[ 0 ], - q, 0.012 ], [ PL.p[ 1 ], - q, 0.012 ], [ PL.p[ 1 ], q, 0.012 ], [ PL.p[ 0 ], q, 0.012 ] ] ), s * PL.x, PIV, PD, QD, 0.25 * I, [ [ 0, 0, 0.0145 ], [ 0.1085, 0, 0.0085 ] ] );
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

		// link: stub on a bolted plate on the tower, then one bent tube up to the pivot plate, in line with the cross bar
		const L0 = V( - 0.4985, 0.8, faceF + 0.25 * I ), L1 = L0.clone().setZ( - 0.155 ), L2 = K.clone().setX( - xO ), L3 = K.clone().setX( - 0.394 );
		const d2 = L3.clone().sub( L1 ).normalize(), mitre = { point: L1, normal: Z.clone().add( d2 ).normalize() };
		tube( frame, 'frame', [ L0, L1 ], Y, 2 * I, 2 * I, { cutEnd: mitre } );
		tube( frame, 'frame', [ L1, L3, L2 ], Y, 2 * I, 2 * I, { bend: 0.06, cutStart: mitre } );
		weld( frame, 'frame', L0.clone().add( V( 0, 0, 0.001 ) ), Z, Y, 2 * I, 2 * I );
		weld( frame, 'frame', L1, Z, Y, 2 * I, 2 * I, mitre );
		weld( frame, 'frame', L2.clone().add( V( - 0.001, 0, 0 ) ), X, Y, 2 * I, 2 * I );
		flat( frame, 'frame', rounded( [ [ - 0.047, - 0.086, 0.01 ], [ 0.047, - 0.086, 0.01 ], [ 0.047, 0.086, 0.01 ], [ - 0.047, 0.086, 0.01 ] ] ), V( nc, 0.81, faceF + 0.125 * I ), X, Y, 0.25 * I );
		for ( const y of [ - 0.068, 0.068 ] ) bolt( frame, V( nc, 0.81 + y, faceF + 0.25 * I ), Z );

	}

	// ---- arm pad ------------------------------------------------------------------------------------------
	function addPad( parent, bin, geo, m, name, seed ) {

		const [ vinyl, board ] = splitGroups( geo );
		geo.dispose();
		bin.add( 'rubber', board, m );
		{

			const mesh = new THREE.Mesh( vinyl );
			mesh.name = `${name} (vinyl)`;
			finishTag( mesh, 'upholstery', { seed } );
			m.decompose( mesh.position, mesh.quaternion, mesh.scale );
			mesh.castShadow = mesh.receiveShadow = true;
			parent.add( mesh );

		}

	}

	{

		const P = D.pad, nB = P.top - P.crown - P.t; // board plane
		addPad( host, frame, droopPad( createUpholsteredPadGeometry( { width: P.w, length: P.len, thickness: P.t, crown: P.crown, cornerRadius: 0.02, edgeRadius: 0.024, bottomRadius: 0.008, wrap: 0.03, segments: { side: 0.018, corner: 7, top: 7 } } ), P.len, P.t, 0.028, 0.031 ),
			basis( UN( P.u, nB ), X, ND, neg( UD ) ), 'arm pad', 12 );
		// three steel brackets between cross bar and board
		for ( const x of [ - 0.215, 0, 0.215 ] ) {

			frame.add( 'cap', bb( 0.072, 0.004, 0.13, 0.001 ), basis( UN( 0.034, nB - 0.0022, x ), X, ND, neg( UD ) ) );
			for ( const u of [ - 0.018, 0.086 ] ) bolt( frame, UN( u, nB - 0.0042, x + 0.022 ), neg( ND ), true );

		}

	}

	// ---- seat post guides, numbers, stop --------------------------------------------------------------------
	{

		const slab = ( key, s0, s1, h0, h1, w, r, seg ) => frame.add( key, bb( w, Math.abs( h1 - h0 ), s1 - s0, r, seg ), basis( SP( ( s0 + s1 ) / 2, ( h0 + h1 ) / 2 ), X, HS, US ) );
		for ( const s of [ - 1, 1 ] ) {

			slab( 'cap', 0.235, 0.647, s * I, s * ( I + 0.007 ), 0.048, 0.002 );
			for ( const b of [ 0.632 ] ) bolt( frame, SP( b, s * ( I + 0.007 ) ), HS.clone().multiplyScalar( s ) );

		}

		for ( let s = 0.245; s < 0.612; s += 0.0115 ) slab( 'cap', s - 0.003, s + 0.003, I + 0.0065, I + 0.0105, 0.04, 0.0012, 1 );
		for ( const x of [ - 1, 1 ] ) frame.add( 'placard', bb( 0.0006, 0.272, 0.021, 0.0002, 1 ), basis( SP( 0.507, 0, x * ( I + 0.0002 ) ), X, US, neg( HS ) ) );
		for ( let k = 1; k <= SE.positions; k ++ ) {

			const s = 0.6226 - ( k - 1 ) * SE.pitch;
			for ( const g of G.stencilTextShapes( String( k ), 0.0115, { weight: 1.3, spacing: 0.16 } ) )
				frame.add( 'mark', new THREE.ShapeGeometry( new THREE.Shape( g.outer ), 3 ), basis( SP( s, 0, I + 0.0007 ), HS, US, X ) );
			frame.add( 'mark', bb( 0.0004, 0.0012, 0.015, 0.0001, 1 ), basis( SP( s + SE.pitch / 2, 0, I + 0.0006 ), X, US, neg( HS ) ) );

		}

		// rubber stop below the carriage
		frame.add( 'rubber', cylY( 0.019, 0.034, { seg: 28, chamfer: 0.002 } ), alongAxis( SP( 0.205, - I ), neg( HS ) ) );
		bolt( frame, SP( 0.205, - I - 0.034 ), neg( HS ), true );

	}

	// ---- seat: carriage on the post, support, pad, release lever (built at position 10) -----------------------
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	host.add( seatGroup );
	const springLow = SP( 0.3447, - 0.0886 ), springTop = PQ( 0.1707, - 0.109 );
	{

		const xs = 0.0395, t = 0.25 * I;
		const out = rounded( [ [ 0.262, 0.032, 0.022 ], [ 0.264, 0.092, 0.022 ], [ 0.345, 0.114, 0.012 ], [ 0.405, 0.118, 0.012 ], [ 0.447, 0.08, 0.024 ], [ 0.447, 0.032, 0.022 ], [ 0.412, 0.01, 0.02 ], [ 0.3665, - 0.11, 0.02 ], [ 0.3215, - 0.112, 0.02 ], [ 0.313, 0.01, 0.03 ] ] );
		const rollers = [ [ 0.4044, 0.0546 ], [ 0.3, 0.0552 ], [ 0.3524, - 0.0472 ] ];
		for ( const s of [ - 1, 1 ] ) {

			yzPlate( seat, 'frame', out, s * xs, SP( 0, 0 ), US, HS, t );
			for ( const [ ss, h ] of [ ...rollers, [ 0.3447, - 0.0886 ], [ 0.3831, 0.095 ] ] ) bolt( seat, SP( ss, h, s * ( xs + t / 2 ) ), V( s, 0, 0 ) );

		}

		for ( const [ ss, h ] of rollers ) {

			const r = h > 0 ? h - I - 0.0107 : - h - I - 0.0072;
			seat.add( 'rubber', G.revolveProfile( [ [ 0.0001, 0 ], [ r - 0.001, 0 ], [ r, 0.001 ], [ r, 0.067 ], [ r - 0.001, 0.068 ], [ 0.0001, 0.068 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( SP( ss, h, - 0.034 ), X ) );

		}

		seat.add( 'zinc', cylY( 0.0045, 2 * xs, { seg: 16 } ), alongAxis( springLow.clone().setX( - xs ), X ) );
		const c = V( 0, SE.y, SE.z ), tz = yz( - SE.tilt ), ty = yz( 90 - SE.tilt ), q = ( a, b, x = 0 ) => c.clone().addScaledVector( tz, a ).addScaledVector( ty, b ).setX( x );
		// support: tube between the plates running back under the pad, steel pan
		tube( seat, 'frame', [ q( 0.115, - 0.03 ), q( - 0.115, - 0.03 ) ], X, 2 * I, 1.75 * I, { caps: [ 'end' ] } );
		seat.add( 'frame', bb( 0.17, 0.005, 0.21, 0.0012 ), basis( q( - 0.015, - 0.0035 ), X, ty, tz ) );
		for ( const s of [ - 1, 1 ] ) for ( const a of [ - 0.1, 0.06 ] ) bolt( seat, q( a, - 0.006, s * 0.062 ), neg( ty ), true );
		// release lever: bent rod from the latch out to the user's left hand, rubber sleeve on the end
		const latch = SP( 0.336, 0.079 );
		const L = bentPath( [ latch.clone().setX( 0.02 ), V( 0.03, 0.343, - 0.283 ), V( 0.066, 0.359, - 0.356 ), V( 0.1, 0.296, - 0.43 ) ], 0.028, 8 );
		const LL = polyLength( L ), tip = L[ L.length - 1 ];
		seat.add( 'zinc', roundTubeGeometry( trim( L, 0, LL - 0.085 ), 0.0055, 14 ) );
		seat.add( 'rubber', roundTubeGeometry( trim( L, LL - 0.09, LL - 0.001 ), 0.0078, 16 ) );
		seat.add( 'rubber', G.revolveProfile( [ [ 0.0001, - 0.004 ], [ 0.0078, - 0.004 ], [ 0.0078, 0.002 ], [ 0.005, 0.0058 ], [ 0.0001, 0.007 ] ], { segments: 16, creaseAngle: 50 } ), alongAxis( tip, tip.clone().sub( L[ L.length - 2 ] ).normalize() ) );
		seat.add( 'rubber', cylY( 0.012, 0.066, { seg: 28, chamfer: 0.002 } ), alongAxis( latch.clone().setX( - 0.033 ), X ) );
		addPad( seatGroup, seat, contourSeat( createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.07, edgeRadius: 0.024, segments: { side: 0.014, corner: 10, top: 7 } } ), SE.len, SE.nose ),
			basis( c, X, ty, tz ), 'seat pad', 13 );
		seatGroup.add( ...seat.meshes( 'seat', tags ) );

	}

	// seat spring: hangs on the tab, stretches as the seat goes down
	const COILS = 38, PER = 10, spring = new CableMesh( { radius: 0.0014, radialSegments: 6, rings: COILS * PER + 9, name: 'seat spring', reference: X } );
	finishTag( spring.mesh, 'hardware', { seed: 14 } );
	host.add( spring.mesh );

	// ---- curl arm ---------------------------------------------------------------------------------------------
	const F = leverFrame( { pivot: PIV.clone(), axis: neg( X ), ref: Z, out: X } );
	const S = V( 0, D.handle.y, D.handle.z ), Cb = AP( 0, AR.cross ); // handle shaft, middle of the cross member
	const LD = S.clone().sub( Cb ).normalize(), LN = V( 0, - LD.z, LD.y ); // along the links, square to them (forward and up)
	if ( LN.y < 0 ) LN.negate();
	const LL0 = S.distanceTo( Cb );
	{

		const xl = LK.x + LK.t / 2;
		for ( const s of [ - 1, 1 ] ) {

			const top = s > 0 ? AR.top : AR.stub;
			tube( arm, 'arm', [ AP( s * AR.x, top ), AP( s * AR.x, AR.kink ), AP( s * 0.05, AR.cross ) ], AN, AR.w, AR.w, { bend: 0.1, seg: 16, cutEnd: { point: V( s * xl, 0, 0 ), normal: X }, caps: s > 0 ? [] : [ 'start' ], capKey: 'rubber' } );
			weld( arm, 'arm', AP( s * 0.05, AR.cross ), AP( s * 0.05, AR.cross ).sub( AP( s * AR.x, AR.kink ) ).normalize(), AN, AR.w, AR.w, { point: V( s * ( xl + 0.001 ), 0, 0 ), normal: X } );
			// shaft through the arm: sleeve, weld boss
			const a0 = AR.x - AR.w / 2, a1 = AR.x + AR.w / 2;
			arm.add( 'arm', ringY( 0.021, 0.0129, a0 - 0.37, { seg: 36 } ), alongAxis( PIV.clone().setX( s * 0.37 ), V( s, 0, 0 ) ) );
			arm.add( 'arm', createWeldBeadGeometry( Array.from( { length: 24 }, ( _, k ) => AP( s * ( a0 - 0.0005 ), 0.021 * Math.cos( k / 12 * Math.PI ), 0.021 * Math.sin( k / 12 * Math.PI ) ) ), { radius: 0.003 } ) );
			arm.add( 'chrome', cylY( 0.5 * I, ( s > 0 ? a1 : 0.49 ) - xI, { chamfer: 0.001, seg: 36 } ), alongAxis( PIV.clone().setX( s * xI ), V( s, 0, 0 ) ) );
			if ( s > 0 ) {

				arm.add( 'arm', cylY( 0.0195, 0.0055, { chamfer: 0.0012, seg: 36 } ), alongAxis( PIV.clone().setX( a1 ), X ) );
				arm.add( 'arm', createWeldBeadGeometry( Array.from( { length: 24 }, ( _, k ) => AP( a1 + 0.0005, 0.0195 * Math.cos( k / 12 * Math.PI ), 0.0195 * Math.sin( k / 12 * Math.PI ) ) ), { radius: 0.003 } ) );

			} else arm.add( 'arm', ringY( 0.019, 0.0129, 0.041, { seg: 36 } ), alongAxis( PIV.clone().setX( - a1 ), neg( X ) ) );
			// link to the handle shaft
			yzPlate( arm, 'arm', rounded( [ [ - 0.05, - LK.w / 2, 0.01 ], [ LL0 + 0.034, - LK.w / 2, 0.012 ], [ LL0 + 0.034, LK.w / 2, 0.012 ], [ - 0.05, LK.w / 2, 0.01 ] ] ), s * LK.x, Cb, LD, LN, LK.t, [ [ LL0, 0, 0.0129 ] ], 0.001 );
			// shaft end: turned collar with the pin end in it
			arm.add( 'chrome', G.revolveProfile( [ [ 0.013, 0 ], [ 0.0205, 0 ], [ 0.0205, 0.005 ], [ 0.019, 0.0068 ], [ 0.0135, 0.0068 ], [ 0.013, 0.006 ] ], { segments: 36, closed: true, creaseAngle: 35 } ), alongAxis( S.clone().setX( s * xl ), V( s, 0, 0 ) ) );

		}

		arm.add( 'chrome', cylY( 0.0128, 2 * xl + 0.0116, { chamfer: 0.001, seg: 32 } ), alongAxis( S.clone().setX( - xl - 0.0058 ), X ) );
		// spacer tube between the links, its two bolts, the rubber start stop behind it
		const xi = LK.x - LK.t / 2;
		tube( arm, 'arm', [ Cb.clone().setX( - xi ), Cb.clone().setX( xi ) ], LN, 2 * I, 2 * I );
		for ( const s of [ - 1, 1 ] ) {

			weld( arm, 'arm', Cb.clone().setX( s * ( xi - 0.001 ) ), X, LN, 2 * I, 2 * I );
			bolt( arm, Cb.clone().addScaledVector( LN, I ).setX( s * 0.031 ), LN );

		}

		const back = Cb.clone().addScaledVector( LN, - I );
		// front face of the leg ( it bends where the stop lands ), 0.2 mm in front of the steel
		const face = legPath.map( ( p, i ) => {

			const d = legPath[ Math.min( i + 1, legPath.length - 1 ) ].clone().sub( legPath[ Math.max( i - 1, 0 ) ] ).normalize();
			return V( 0, p.y + d.z * ( - I - 0.0002 ), p.z + d.y * ( I + 0.0002 ) );

		} );
		const legZ = ( y ) => {

			const i = face.findIndex( ( p ) => p.y > y ), q = face[ i - 1 ], r = face[ i ];
			return q.z + ( r.z - q.z ) * ( y - q.y ) / ( r.y - q.y );

		};
		arm.add( 'zinc', bb( 0.084, 0.004, 0.046, 0.001 ), basis( back.clone().addScaledVector( LN, - 0.002 ), X, LN, new THREE.Vector3().crossVectors( X, LN ) ) );
		const b0 = back.clone().addScaledVector( LN, - 0.004 ), p0 = b0.clone().addScaledVector( LD, - 0.021 ), p1 = b0.clone().addScaledVector( LD, 0.021 );
		flat( arm, 'rubber', rounded( [ [ p0.z, p0.y, 0.002 ], [ p1.z, p1.y, 0.002 ], ...Array.from( { length: 9 }, ( _, i ) => [ legZ( 0.697 + 0.005 * i ), 0.697 + 0.005 * i ] ) ] ), V(), Z, Y, 0.078, [], 0.0005 );

		// counterweight box on a flange at the top of the left arm
		const W = D.weight, mid = AP( W.x, ( W.t0 + W.t1 ) / 2 ), AX = new THREE.Vector3().crossVectors( X, AU );
		arm.add( 'arm', bb( W.w, W.t0 - AR.top, W.d - 0.004, 0.0012 ), basis( AP( W.x, ( W.t0 + AR.top ) / 2 ), X, AU, AX ) );
		weld( arm, 'arm', AP( AR.x, AR.top - 0.001 ), AU, AN, AR.w, AR.w );
		arm.add( 'rubber', bb( W.w, W.t1 - W.t0, W.d, 0.007, 4 ), basis( mid, X, AU, AX ) );
		for ( const n of [ - 0.058, 0.058 ] ) for ( const x of [ - 0.02, 0.016 ] ) bolt( arm, AP( W.x + x, AR.top, n ), neg( AU ) );

	}

	// cam: round disc mounted off centre on the shaft, grooved rim for the cable, hub, cable clamp
	const CM = D.cam, camC = V( CX, D.pivot.y + CM.ecc, 0 );
	const radial = yz( CM.clamp ), along = yz( CM.clamp + 90 );
	const camEnd = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead );
	{

		const disc = new THREE.Shape();
		disc.absarc( 0, 0, CM.r - 0.0055, 0, Math.PI * 2 );
		disc.holes.push( G.circlePath( 0.0135, 0, - CM.ecc ), G.circlePath( 0.0045, 0.006, 0.02 ) );
		arm.add( 'arm', G.createPlateGeometry( disc, { thickness: 0.0075, bevel: 0.001, bevelSegments: 2, curveSegments: 72 } ), basis( camC, V( 0, 0, 1 ), Y, neg( X ) ) );
		const rr = CM.r - CABLE_D / 2 - 0.0002, hw = 0.0115, gw = 0.0038, top = CM.r + 0.0055;
		const profile = [ [ CM.r - 0.0115, - hw + 0.001 ], [ CM.r - 0.0105, - hw ], [ top - 0.001, - hw ], [ top, - hw + 0.001 ], [ top, - gw - 0.0022 ], [ rr + 0.0018, - gw ], [ rr, - gw + 0.0022 ], [ rr, gw - 0.0022 ], [ rr + 0.0018, gw ], [ top, gw + 0.0022 ], [ top, hw - 0.001 ], [ top - 0.001, hw ], [ CM.r - 0.0105, hw ], [ CM.r - 0.0115, hw - 0.001 ] ];
		arm.add( 'arm', arcSweep( profile, ...CM.rim, 72 ), new THREE.Matrix4().makeTranslation( camC.x, camC.y, camC.z ) );
		const hub = PIV.clone().setX( CX );
		arm.add( 'arm', ringY( 0.0235, 0.0129, 0.034, { seg: 40 } ), alongAxis( hub.clone().setX( CX - 0.014 ), X ) );
		for ( const s of [ - 1, 1 ] ) arm.add( 'arm', createWeldBeadGeometry( Array.from( { length: 24 }, ( _, k ) => V( CX + s * 0.004, PIV.y + 0.0235 * Math.cos( k / 12 * Math.PI ), 0.0235 * Math.sin( k / 12 * Math.PI ) ) ), { radius: 0.003 } ) );
		arm.add( 'zinc', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0195, 0 ], [ 0.0195, 0.0024 ], [ 0.0001, 0.0024 ] ], { segments: 32, creaseAngle: 30 } ), alongAxis( hub.clone().setX( CX - 0.014 ), neg( X ) ) );
		bolt( arm, hub.clone().setX( CX - 0.0164 ), neg( X ) );
		// clamp: lug on the disc, swaged cable end pinned to it
		const lug = camEnd.clone().addScaledVector( along, 0.008 );
		for ( const s of [ - 1, 1 ] ) {

			const a = radial.clone(), b = along.clone(), m = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead + 0.004 );
			flat( arm, 'arm', rounded( [ [ - 0.034, - 0.018, 0.004 ], [ 0.011, - 0.012, 0.006 ], [ 0.011, 0.016, 0.008 ], [ - 0.034, 0.018, 0.004 ] ] ), m.setX( CX + s * 0.0088 ), a, b, 0.0048 );
			bolt( arm, lug.clone().setX( CX + s * 0.0112 ), V( s, 0, 0 ), true );

		}

		arm.add( 'zinc', cylY( 0.0045, 0.0224, { seg: 16 } ), alongAxis( lug.clone().setX( CX - 0.0112 ), X ) );

	}

	const armGroup = new THREE.Group();
	armGroup.name = 'curl arm';
	armGroup.position.copy( F.pivot );
	armGroup.add( ...binMeshes( arm, 'curl arm', tags, F.pivot ) );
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

		const at = ( x, y, z ) => V( x, y, z ).add( S );
		handle.add( 'arm', ringY( 0.019, 0.0132, 0.108, { seg: 36 } ), alongAxis( at( - 0.054, 0, 0 ), X ) );
		for ( const s of [ - 1, 1 ] ) handle.add( 'rubber', ringY( 0.0185, 0.0132, 0.0058, { seg: 32 } ), alongAxis( at( s * 0.0541, 0, 0 ), V( s, 0, 0 ) ) );
		const bar = [ - 0.007, - 0.042 ];
		for ( const s of [ - 1, 1 ] ) {

			const hp = bentPath( [ at( s * 0.029, 0.002, 0.0168 ), at( s * 0.032, 0.018, 0.13 ), at( s * 0.235, - 0.021, 0.195 ) ], 0.045, 14 );
			const HL = polyLength( hp ), sc = HL - 0.158, dirTo = ( a, b ) => b.clone().sub( a ).normalize();
			handle.add( 'arm', roundTubeGeometry( trim( hp, 0, sc + 0.01 ), 0.0127, 24 ) );
			handle.add( 'arm', createWeldBeadGeometry( Array.from( { length: 28 }, ( _, k ) => {

				const a = k / 14 * Math.PI, dx = 0.0128 * Math.cos( a ), dy = 0.0128 * Math.sin( a );
				return at( s * 0.0292 + dx, 0.003 + dy, Math.sqrt( 0.0192 ** 2 - ( 0.003 + dy ) ** 2 ) );

			} ), { radius: 0.0028 } ) );
			handle.add( 'grip', roundTubeGeometry( trim( hp, sc + 0.008, HL - 0.012 ), 0.019, 28 ) );
			const cut = trim( hp, sc, sc + 0.02 ), end = trim( hp, HL - 0.016, HL );
			handle.add( 'chrome', G.revolveProfile( [ [ 0.0129, 0 ], [ 0.0192, 0 ], [ 0.0202, 0.001 ], [ 0.0202, 0.012 ], [ 0.0192, 0.013 ], [ 0.0129, 0.013 ] ], { segments: 32, closed: true, creaseAngle: 40 } ), alongAxis( cut[ 0 ], dirTo( cut[ 0 ], cut[ 1 ] ) ) );
			handle.add( 'chrome', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0194, 0 ], [ 0.0204, 0.001 ], [ 0.0204, 0.011 ], [ 0.0184, 0.0155 ], [ 0.011, 0.0192 ], [ 0.0001, 0.0205 ] ], { segments: 32, creaseAngle: 45 } ), alongAxis( end[ 0 ], dirTo( end[ 0 ], end[ end.length - 1 ] ) ) );
			gripPoints[ s > 0 ? 'left' : 'right' ] = hp[ hp.length - 1 ].clone(); // the user's left hand is at +X
			// web to the stop bar, rubber sleeve where the bar meets the link
			flat( handle, 'arm', rounded( [ [ 0.005, - 0.016 ], [ 0.005, 0.016 ], [ bar[ 1 ] - 0.004, bar[ 0 ] + 0.008, 0.006 ], [ bar[ 1 ] - 0.004, bar[ 0 ] - 0.008, 0.006 ] ] ), at( s * 0.034, 0, 0 ), Z, Y, 0.006, [ [ 0, 0, 0.014 ] ] );
			handle.add( 'rubber', cylY( 0.0105, 0.03, { seg: 28, chamfer: 0.0012 } ), alongAxis( at( s * 0.054, ...bar ), V( s, 0, 0 ) ) );

		}

		handle.add( 'chrome', cylY( 0.0088, 0.17, { seg: 24, chamfer: 0.001 } ), alongAxis( at( - 0.085, ...bar ), X ) );
		handleGroup.add( ...binMeshes( handle, 'handle', tags, S ) );

	}

	const rig = createLeverRig( { arms: [ { name: 'curl', group: armGroup, pivot: F.pivot, axis: F.axis, restAngle: 0, range: AR.rom } ], independent: true } );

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
		node( 'cam', camC.clone(), CM.r, neg( Z ), neg( Y ), 'cam' ),
		{ type: 'anchor', name: 'cam clamp', point: camEnd.clone(), moves: 'camEnd' },
	];
	const cable = createRouteRig( { nodes, ratio: 1, maxLift: stack.maxLift, cable: { radius: CABLE_D / 2, radialSegments: 12, arcSegments: 32, reference: X } } );
	finishTag( cable.cable.mesh, 'cable', { seed: 1, params: { radius: CABLE_D / 2 } } );
	host.add( cable.cable.mesh );

	// pulleys, T2 bracket, guard plates round the cable and the cam's rear edge
	pulley( frame, { name: 'T1', segments: 24, plateOutline: rounded( [ [ - 0.034, - 0.02, 0.012 ], [ 0.034, - 0.02, 0.012 ], [ 0.034, under - cT1.y + 0.001 ], [ - 0.034, under - cT1.y + 0.001 ] ] ) }, cT1, X, Y );
	{

		const gap = 0.0062, pt = 0.1875 * I, hs = SHEAVE.width / 2 + gap + pt;
		pulley( frame, { name: 'T2', segments: 48, housing: 'none', housingGap: gap, boltSpan: hs }, cT2, X, Y );
		for ( const s of [ - 1, 1 ] ) {

			const x = CX + s * ( hs - pt / 2 ), xf = CX + s * hs;
			flat( frame, 'frame', rounded( [ [ faceF + 0.0002, 1.343 ], [ - 0.152, 1.334, 0.012 ], [ - 0.12, 1.232, 0.014 ], [ - 0.133, 1.213, 0.012 ], [ faceF + 0.0002, 1.203 ] ] ), V( x, 0, 0 ), Z, Y, pt );
			frame.add( 'frame', roundTubeGeometry( [ V( xf, 1.205, faceF + 0.0004 ), V( xf, 1.341, faceF + 0.0004 ) ], 0.0026, 8 ) );
			bolt( frame, V( xf, 1.3235, - 0.1555 ), V( s, 0, 0 ) );
			const xg = CX + s * 0.0325;
			flat( frame, 'frame', rounded( [ [ faceF + 0.0002, 1.146 ], [ - 0.128, 1.166, 0.016 ], [ - 0.104, 1.15, 0.016 ], [ - 0.072, 0.968, 0.014 ], [ - 0.087, 0.946, 0.014 ], [ faceF + 0.0002, 0.923 ] ] ), V( xg, 0, 0 ), Z, Y, 0.0034 );
			frame.add( 'frame', roundTubeGeometry( [ V( xg + s * 0.0017, 0.926, faceF + 0.0004 ), V( xg + s * 0.0017, 1.144, faceF + 0.0004 ) ], 0.0022, 8 ) );

		}

		frame.add( 'zinc', cylY( 0.004, 2 * hs, { seg: 14 } ), alongAxis( V( CX - hs, 1.3235, - 0.1555 ), X ) );

	}

	const frameMeshes = frame.meshes( 'frame', tags );
	host.add( ...frameMeshes );
	// the cable seats in the sheave grooves and ends in the clamp
	for ( const m of frameMeshes ) if ( /\(sheave\)/.test( m.name ) ) m.userData.cableIgnore = true;
	for ( const g of [ screw, smallScrew, washer ] ) g.dispose();

	// ---- live state -----------------------------------------------------------------------------------------------------------
	const state = { curl: 0, angle: 0, lift: 0, selectedPlate: 1, handleAngle: 0, seatPosition: SE.built, addOn: 0 };
	const moved = ( p, out ) => out.copy( p ).sub( F.pivot ).applyQuaternion( armGroup.quaternion ).add( F.pivot ).sub( p );
	const offsets = { cam: V(), camEnd: V() };
	const armOffsets = () => {

		moved( camC, offsets.cam );
		moved( camEnd, offsets.camEnd );
		return offsets;

	};

	const ud = root.userData;
	const finite = ( v, d ) => ( Number.isFinite( Number( v ) ) ? Number( v ) : d );
	function setCurl( u ) {

		const s = rig.setU( 'curl', finite( u, 0 ) );
		const c = cable.set( armOffsets() );
		stack.setLift( c.lift );
		state.curl = ud.curl = s.u;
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
		state, setCurl, setSelectedPlate, setHandleAngle, setSeatPosition, setAddOn, stack, cableRig: cable, rig, armOffsets,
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
	setCurl( o.curl );
	return initFinish( root, meta, o.finish );

}
