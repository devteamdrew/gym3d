// Selectorized shoulder press in the style of a commercial selectorized shoulder press.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Everything is built in MACHINE space (x = 0 the seat's centre plane, z = 0 level with the tower's
// centre, metres) inside one group that is shifted so the footprint is centred on the origin.
//   tower     4 x 2 in, radiused front corner, toed in 30 deg towards the user; own frame TP( n, y, a )
//             (n = towards the user, a = towards the front post)
//   base      floor rail, rear post, upper centre rail, two curved rails from the tower, cross rail
//   spine     leaning 24.6 deg, carries back pad and the seat carriage; own frame SP( s, h, x )
//             (s = along the spine from the floor, h = out of its front face)
//   arm       one piece: two splayed side rails, cross member, counterweight, handles; pivots on the
//             rear post behind the user
//
// Drive: stem fitting -> T1 (tower top) -> T2 (rear bracket) -> down -> B1, B2 (floor boxes on the cross
// rail) -> up -> C (guide pulley in the spine-top bracket) -> over the pulley on the ARM -> down to an eye on the
// centre rail. The arm pulley rides a loop, so the stack rises about twice as far as the pulley.
// The lift is solved from constant cable length (createRouteRig), never animated.
//
// Live: setPress( u ), setSelectedPlate( n ), setSeatHeight( 1..7 ), setAddOn( 0..2 ).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { createPulley, placePulley, sheavePitchRadius, senseFor, createRouteRig } from '../_shared/cable-system.js';
import { leverFrame, PartBin, binMeshes, alongAxis, roundTubeGeometry as sharedRoundTube, createLeverRig } from '../_shared/lever-arm.js';
import { cylY, ringY } from '../_shared/linear-carriage.js';
import { createWeightStack, createStackShroud } from '../_shared/weight-stack.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
const neg = ( v ) => v.clone().negate();

const CABLE_D = 0.0056;
const SHEAVE = { od: 4.5 * I, width: 0.023, cableDiameter: CABLE_D };
const PR = sheavePitchRadius( SHEAVE );

export const DIM = {
	overall: { x: 56 * I, y: 64 * I, z: 60 * I },
	shift: { x: 0.1696, z: 0.2284 }, // machine space -> asset origin (footprint centre)
	floor: 0.0125, // rubber sole + foot plate
	tower: {
		x: - 0.642, yaw: 30, w: 4 * I, d: 2 * I, top: 64 * I, front: 0.2546, rear: - 0.2346, railEnd: - 0.318,
		bend: 0.17, railTop: 0.103, placard: 1.42, stackN: - 0.036,
	},
	stack: { depth: 0.1, pitch: 0.0254, bottom: 0.138, rodSpacing: 0.156, rodDiameter: 0.75 * I, fitting: 0.16, park: 1.31, addH: 0.05 },
	post: { z: - 0.65, w: 4 * I, d: 2.5 * I, top: 0.985 },
	rail: { top: 0.821, h: 3 * I, w: 2 * I, front: - 0.238 },
	spine: { lean: 24.6, z0: 0.361, w: 2 * I, d: 3 * I, top: 0.88 },
	back: { s0: 0.583, len: 0.847, w: 0.28, t: 0.062, crown: 0.008, strap: 0.005 },
	seat: { z: 0.375, y: 0.3625, len: 0.317, w: 0.345, nose: 0.6, t: 0.056, crown: 0.009, tilt: 4, pitch: 0.02, positions: 7 },
	pivot: { y: 1.03, z: - 0.65 },
	arm: { y: 1.015, x: 0.1246, kink: - 0.2666, endX: 0.519, endZ: 0.22, rear: - 0.892, h: 3 * I, w: 2 * I, rom: 42, crossZ: - 0.39 },
	pulley: { y: 1.095, z: - 0.235 },
	eye: { y: 0.858, z: - 0.288 },
	guide: { y: 0.798, cableZ: - 0.115 },
	low: { y: 0.165 },
	pitchRadius: PR,
};

// spine directions: US along it (up and back), NS out of its front face
const US = V( 0, Math.cos( DIM.spine.lean * D2R ), - Math.sin( DIM.spine.lean * D2R ) );
const NS = V( 0, Math.sin( DIM.spine.lean * D2R ), Math.cos( DIM.spine.lean * D2R ) );
const SP = ( s, h, x = 0 ) => V( x, 0, DIM.spine.z0 ).addScaledVector( US, s ).addScaledVector( NS, h );

// top plate first: 5 x 10 lb, then 10 x 15 lb = 200 lb; kg labels 5 x 5 + 10 x 7 = 95 kg (published 200 lb / 95 kg)
export const PLATES = Array.from( { length: 15 }, ( _, i ) => ( i < 5 ? { lb: 10, kg: 5, length: 0.255 } : { lb: 15, kg: 7, length: 0.375 } ) );
export const DEFAULTS = { press: 0, selectedPlate: 5, seatHeight: 1, addOn: 0, units: 'lb', shroud: true, wear: 0.1 };

/** Round tube with outward-facing triangles (the shared builder winds them inwards, so they get culled). */
function roundTubeGeometry( points, radius, radial ) {

	const g = sharedRoundTube( points, radius, radial ), a = g.index.array, P = g.attributes.position;
	const [ p, q, r ] = [ 0, 1, 2 ].map( ( k ) => V().fromBufferAttribute( P, a[ k ] ) );
	if ( q.sub( p ).cross( r.sub( p ) ).dot( V().fromBufferAttribute( g.attributes.normal, a[ 0 ] ) ) > 0 ) return g; // already outwards
	for ( let i = 0; i < a.length; i += 3 ) [ a[ i + 1 ], a[ i + 2 ] ] = [ a[ i + 2 ], a[ i + 1 ] ];
	return g;

}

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

/**
 * @param {object} [options]
 * @param {number} [options.press=0]          arm stroke 0 (on the stop) .. 1 (overhead)
 * @param {number} [options.selectedPlate=5]  pin position = plates lifted (1..15)
 * @param {number} [options.seatHeight=1]     seat position 1 (lowest) .. 7, 20 mm apart along the spine
 * @param {number} [options.addOn=0]          5 lb add-on weights dropped onto the stack (0..2)
 * @param {'lb'|'kg'} [options.units='lb']    plate numbers
 * @param {boolean} [options.shroud=true]     frosted panel behind the stack
 * @param {number} [options.wear=0.1]         powder-coat edge wear
 * @param {string|object} [options.finish]    finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, T = D.tower, W = D.post, R = D.rail, SPN = D.spine, AR = D.arm, SE = D.seat;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const root = new THREE.Group();
	root.name = 'shoulder-press';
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
	const frame = new PartBin(), arm = new PartBin(), seat = new PartBin();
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
			bin.add( 'cap', G.createEndCapGeometry( { width, depth, wall: G.GAUGE[ 11 ], radius: 0.006 } ), alongAxis( a, a.clone().sub( b ).normalize(), side ) );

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

	// ---- tower frame: TP( n, y, a ) -------------------------------------------------------------------
	const TM = new THREE.Matrix4().makeRotationY( - T.yaw * D2R ).setPosition( T.x, 0, 0 );
	const TP = ( n, y, a ) => V( n, y, a ).applyMatrix4( TM );
	const TN = V( 1, 0, 0 ).transformDirection( TM ), TA = V( 0, 0, 1 ).transformDirection( TM );
	const tower = { add: ( key, geo, m ) => {

		if ( m ) geo.applyMatrix4( m );
		frame.add( key, geo, TM );

	} };
	const nc = - T.w / 2; // tower tubes run from n = -4 in to 0
	const under = T.top - T.d; // underside of the top rail
	const inF = T.front - T.d / 2, inR = T.rear + T.d / 2; // inner faces of the posts (a)
	{

		const yc = T.top - T.d / 2;
		tube( tower, 'frame', [ V( nc, D.floor, T.front ), V( nc, yc, T.front ), V( nc, yc, T.railEnd ) ], X, T.w, T.d, { bend: T.bend, seg: 22, caps: [ 'end' ] } );
		// rear post: the top cable run passes through two holes in it
		const post = G.createTubeGeometry( { width: T.w, depth: T.d, length: under - D.floor, radius: 0.006, holes: [ [ 'front', 1 ], [ 'back', - 1 ] ].map( ( [ f, s ] ) => ( { faces: [ f ], diameter: 0.024, positions: [ 1.505 + PR - 0.003 - D.floor ], offset: s * ( T.stackN - nc ) } ) ) } );
		tower.add( 'frame', post, new THREE.Matrix4().makeTranslation( nc, D.floor, T.rear ) );
		weld( tower, 'frame', V( nc, under, T.rear ), Y, X, T.w, T.d );
		// base rail + stack deck
		tube( tower, 'frame', [ V( nc, T.railTop - 1.5 * I, inR ), V( nc, T.railTop - 1.5 * I, inF ) ], X, 3 * I, 3 * I );
		for ( const [ a, s ] of [ [ inR, 1 ], [ inF, - 1 ] ] ) weld( tower, 'frame', V( nc, T.railTop - 1.5 * I, a + s * 0.001 ), Z, X, 3 * I, 3 * I );
		for ( const a of [ T.front, T.rear ] ) {

			weld( tower, 'frame', V( nc, D.floor + 0.001, a ), Y, X, T.w, T.d );
			foot( tower, nc + 0.0165, a, 0.157, a > 0 ? 0.066 : 0.07, [ [ 0.056, 0 ] ] );

		}

		// front and rear placards (blank: no branding), inset between the posts
		const rIn = T.bend - T.d / 2, g = 0.0012;
		const outline = [ [ inR + g, T.placard ], [ inF - g, T.placard ] ];
		for ( let k = 0; k <= 14; k ++ ) {

			const t = ( k / 14 ) * Math.PI / 2;
			outline.push( [ inF - rIn + ( rIn - g ) * Math.cos( t ), under - rIn + ( rIn - g ) * Math.sin( t ) ] );

		}

		outline.push( [ inR + g, under - g ] );
		for ( const n of [ - 0.0045, - T.w + 0.0045 ] ) flat( tower, 'placard', outline, V( n, 0, 0 ), Z, Y, 0.004 );
		// generic instruction pictograms: three outlined boxes, a seated figure with the arm down and up
		const nf = - 0.0022, pc = ( T.placard + under ) / 2 - 0.004;
		const face = ( y, a, rot = 0 ) => new THREE.Matrix4().makeBasis( V( 0, 0, - 1 ), Y, X ).setPosition( V( nf, y, a ) ).multiply( new THREE.Matrix4().makeRotationZ( rot ) );
		const mark = ( key, a, y, w, h, r, rot = 0, t = 0.0005 ) => tower.add( key, G.createPlateGeometry( G.roundedRectShape( w, h, r, 4 ), { thickness: t, bevel: 0, curveSegments: 5 } ), face( y, a, rot ) );
		const boxes = [ 0.085, - 0.033, - 0.142 ];
		for ( const a of boxes ) {

			const sh = G.roundedRectShape( 0.098, 0.108, 0.01, 6 );
			sh.holes.push( new THREE.Path( G.roundedRectShape( 0.0956, 0.1056, 0.009, 6 ).getPoints( 6 ).reverse() ) );
			tower.add( 'mark', G.createPlateGeometry( sh, { thickness: 0.0005, bevel: 0 } ), face( pc, a ) );

		}

		// box 1: shoulders front view; boxes 2, 3: side view, facing the front post (+a)
		mark( 'mark', boxes[ 0 ], pc + 0.033, 0.017, 0.021, 0.008 );
		mark( 'mark', boxes[ 0 ], pc - 0.014, 0.03, 0.056, 0.008 );
		for ( const s of [ - 1, 1 ] ) {

			mark( 'red', boxes[ 0 ] + s * 0.0225, pc + 0.006, 0.013, 0.02, 0.006, s * - 0.25 );
			mark( 'mark', boxes[ 0 ] + s * 0.0265, pc - 0.019, 0.009, 0.026, 0.004 );

		}

		boxes.slice( 1 ).forEach( ( a, k ) => {

			mark( 'mark', a + 0.002, pc + 0.025, 0.013, 0.015, 0.006 );
			mark( 'mark', a - 0.003, pc - 0.004, 0.014, 0.038, 0.006, - 0.3 );
			mark( 'mark', a + 0.011, pc - 0.022, 0.032, 0.011, 0.005 );
			mark( 'mark', a + 0.026, pc - 0.036, 0.009, 0.03, 0.004 );
			mark( 'mark', a - 0.0135, pc - 0.014, 0.004, 0.05, 0.0018, - 0.3 );
			if ( k === 0 ) mark( 'red', a - 0.005, pc + 0.009, 0.056, 0.0045, 0.002, 0, 0.0008 );
			else mark( 'red', a - 0.01, pc + 0.03, 0.056, 0.0045, 0.002, - 42 * D2R, 0.0008 );

		} );
		// rod head bar (hidden behind the placard) with rod holes, latch strip for the parked add-ons
		const zm = ( inF + inR ) / 2;
		const bar = G.roundedRectShape( 0.05, inF - inR, 0.003, 3 );
		for ( const s of [ - 1, 1 ] ) bar.holes.push( G.circlePath( D.stack.rodDiameter / 2 + 0.0004, 0, zm - s * D.stack.rodSpacing / 2 ) );
		bar.holes.push( G.circlePath( 0.013, 0, zm ) );
		tower.add( 'zinc', G.createPlateGeometry( bar, { thickness: 0.012, bevel: 0.0008, bevelSegments: 1, curveSegments: 16 } ).rotateX( - Math.PI / 2 ), new THREE.Matrix4().makeTranslation( T.stackN, 1.432, zm ) );
		tower.add( 'zinc', boxAt( T.stackN - 0.0235, 1.36, 0, 0.0025, 0.132, 0.046, 0.0008 ) );

	}

	// ---- weight stack ------------------------------------------------------------------------------------
	const stack = createWeightStack( {
		plates: PLATES, units, depth: D.stack.depth, pitch: D.stack.pitch, bottom: D.stack.bottom,
		rodSpacing: D.stack.rodSpacing, rodDiameter: D.stack.rodDiameter, rodSpan: [ T.railTop, 1.447 ],
		fitting: D.stack.fitting, addOns: { count: 2, lb: 5, kg: 2.5, height: D.stack.addH, park: D.stack.park },
	} );
	const SM = TM.clone().multiply( new THREE.Matrix4().makeTranslation( T.stackN, 0, 0 ) );
	SM.decompose( stack.group.position, stack.group.quaternion, stack.group.scale );
	host.add( stack.group );
	if ( o.shroud ) {

		const sh = createStackShroud( { width: inF - inR - 0.028, z: ( inF + inR ) / 2, y: [ 0.125, 1.416 ], x: - T.w + 0.0035, thickness: 0.003, side: - 1, clipReach: 0.014, clipLength: 0.034, clipYs: [ 0.2, 0.76, 1.385 ] } );
		TM.decompose( sh.position, sh.quaternion, sh.scale );
		host.add( sh );

	}

	// ---- base: rear post, rails ------------------------------------------------------------------------
	{

		const ePost = W.z + W.d / 2; // front face of the rear post
		tube( frame, 'frame', [ V( 0, D.floor, W.z ), V( 0, W.top, W.z ) ], X, W.w, W.d );
		weld( frame, 'frame', V( 0, D.floor + 0.001, W.z ), Y, X, W.w, W.d );
		foot( frame, 0, W.z - 0.012, 0.118, 0.13, [ [ 0, - 0.05 ] ] );
		// pivot block on the post, shaft through it
		frame.add( 'cap', boxAt( 0, ( W.top + 1.066 ) / 2, W.z, W.w - 0.002, 1.066 - W.top, 0.092, 0.005, 4 ) );
		weld( frame, 'frame', V( 0, W.top - 0.001, W.z ), Y, X, W.w, W.d );
		frame.add( 'chrome', cylY( 0.5 * I, 0.196, { chamfer: 0.0015, seg: 36 } ), alongAxis( V( - 0.098, D.pivot.y, D.pivot.z ), X ) );
		for ( const s of [ - 1, 1 ] ) frame.add( 'cap', ringY( 0.019, 0.5 * I + 0.0002, 0.011, { seg: 32 } ), alongAxis( V( s * 0.0508, D.pivot.y, D.pivot.z ), V( s, 0, 0 ) ) );

		// upper centre rail, floor rail
		const yR = R.top - R.h / 2, yF = 0.065;
		tube( frame, 'frame', [ V( 0, yR, ePost ), V( 0, yR, R.front ) ], X, R.w, R.h, { caps: [ 'end' ] } );
		weld( frame, 'frame', V( 0, yR, ePost + 0.001 ), Z, X, R.w, R.h );
		const rear = { point: SP( 0, - SPN.d, 0 ), normal: NS };
		tube( frame, 'frame', [ V( 0, yF, ePost ), V( 0, yF, 0.2 ) ], X, 2 * I, 3 * I, { cutEnd: rear } );
		weld( frame, 'frame', V( 0, yF, ePost + 0.001 ), Z, X, 2 * I, 3 * I );
		weld( frame, 'frame', V( 0, yF, 0.2 ), Z, X, 2 * I, 3 * I, rear );
		for ( const y of [ 0.73, 0.117 ] ) bolt( frame, V( 0, y, W.z - W.d / 2 ), neg( Z ) );
		for ( const s of [ - 1, 1 ] ) for ( const z of [ 0.072, - 0.012 ] ) bolt( frame, V( s * R.w / 2, yF, z ), V( s, 0, 0 ) );

		// two curved rails: tower rear post -> rear post (on the outer half of the tower: the cable drops inside them)
		const nR = - T.w + 1 * I;
		for ( const y of [ 0.847, 0.0525 ] ) {

			const a0 = T.rear - T.d / 2, aC = ( W.z - nR * TN.z ) / TA.z;
			const p0 = TP( nR, y, a0 ), p1 = V( - W.w / 2, y, W.z );
			tube( frame, 'frame', [ p0, TP( nR, y, aC ), p1 ], Y, 2 * I, 2 * I, { bend: 0.12, seg: 16 } );
			weld( frame, 'frame', p0.clone().addScaledVector( TA, - 0.001 ), TA, Y, 2 * I, 2 * I );
			weld( frame, 'frame', p1.clone().add( V( - 0.001, 0, 0 ) ), X, Y, 2 * I, 2 * I );

		}

	}

	// ---- spine, back pad ------------------------------------------------------------------------------------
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

		const hc = - SPN.d / 2;
		tube( frame, 'frame', [ SP( 0, hc ), SP( SPN.top, hc ) ], X, SPN.w, SPN.d, { cutStart: { point: V( 0, D.floor, 0 ), normal: Y }, caps: [ 'end' ] } );
		weld( frame, 'frame', SP( 0.05, hc ), US, X, SPN.w, SPN.d, { point: V( 0, D.floor + 0.001, 0 ), normal: Y } );
		foot( frame, 0, SP( ( D.floor - hc * NS.y ) / US.y, hc ).z, 0.168, 0.102, [ [ - 0.06, 0 ], [ 0.06, 0 ] ] );
		// bracket plates: spine top <-> front of the centre rail, the cable rises between them
		const zy = rounded( [ [ - 0.338, 0.752, 0.008 ], [ - 0.338, 0.812, 0.01 ], [ - 0.255, 0.812, 0.03 ], [ - 0.208, 0.848, 0.02 ], [ - 0.118, 0.848, 0.02 ], [ - 0.03, 0.812, 0.015 ], [ 0.034, 0.672, 0.012 ], [ - 0.03, 0.645, 0.012 ], [ - 0.1, 0.742, 0.03 ], [ - 0.19, 0.752, 0.03 ] ] );
		for ( const s of [ - 1, 1 ] ) {

			const x = s * ( R.w / 2 + 0.125 * I );
			flat( frame, 'frame', zy, V( x, 0, 0 ), Z, Y, 0.25 * I );
			for ( const [ z, y ] of [ [ - 0.318, 0.783 ], [ - 0.262, 0.783 ], [ - 0.034, 0.765 ], [ 0.0, 0.69 ] ] ) bolt( frame, V( x + s * 0.125 * I, y, z ), V( s, 0, 0 ) );

		}

		// steel strap that carries the pad above the spine
		const B = D.back;
		const slab = ( key, s0, s1, w, h0, h1, r, seg ) => frame.add( key, bb( w, h1 - h0, s1 - s0, r, seg ), new THREE.Matrix4().makeBasis( X, NS, neg( US ) ).setPosition( SP( ( s0 + s1 ) / 2, ( h0 + h1 ) / 2 ) ) );
		slab( 'frame', B.s0 + 0.03, 1.1, 3 * I, 0, B.strap );
		// ribbed polymer guides on the spine face, one bolt each
		for ( const [ s0, s1, bs ] of [ [ 0.115, 0.3, 0.14 ], [ 0.435, 0.573, 0.553 ] ] ) {

			slab( 'cap', s0, s1, SPN.w - 0.005, 0, 0.007, 0.002 );
			for ( let s = s0 + 0.008; s < s1 - 0.004; s += 0.0115 ) if ( Math.abs( s - bs ) > 0.02 ) slab( 'cap', s - 0.003, s + 0.003, SPN.w - 0.011, 0.0065, 0.0105, 0.0012, 1 );
			frame.add( 'cap', cylY( 0.0155, 0.003, { seg: 28 } ), alongAxis( SP( bs, 0.0065 ), NS ) );
			bolt( frame, SP( bs, 0.0095 ), NS );

		}

		// seat position numbers up the right side of the spine
		for ( let k = 0; k < SE.positions; k ++ ) {

			for ( const g of G.stencilTextShapes( String( k + 1 ), 0.0105, { weight: 1.3, spacing: 0.16 } ) )
				frame.add( 'mark', new THREE.ShapeGeometry( new THREE.Shape( g.outer ), 3 ), new THREE.Matrix4().makeBasis( neg( NS ), US, X ).setPosition( SP( 0.412 + k * SE.pitch, - 0.016, SPN.w / 2 + 0.0002 ) ) );
			frame.add( 'mark', bb( 0.0004, 0.0012, 0.01, 0.0001, 1 ), new THREE.Matrix4().makeBasis( X, US, NS ).setPosition( SP( 0.412 + k * SE.pitch, - 0.0295, SPN.w / 2 + 0.0002 ) ) );

		}

		// counterbalance rod + spring behind the spine: the seat carriage slides on the rod
		const hr = - SPN.d - 0.019;
		frame.add( 'chrome', cylY( 0.0055, 0.45, { seg: 20 } ), alongAxis( SP( 0.215, hr ), US ) );
		for ( const s of [ 0.215, 0.655 ] ) frame.add( 'frame', bb( 0.026, 0.012, 0.03, 0.002 ), new THREE.Matrix4().makeBasis( X, US, NS ).setPosition( SP( s, hr + 0.005 ) ) );
		const coil = [];
		for ( let k = 0; k <= 12 * 14; k ++ ) {

			const a = ( k / 14 ) * Math.PI * 2;
			coil.push( SP( 0.548 + 0.1 * k / ( 12 * 14 ), hr + 0.0098 * Math.cos( a ), 0.0098 * Math.sin( a ) ) );

		}

		frame.add( 'zinc', roundTubeGeometry( coil, 0.0013, 6 ) );
		addPad( host, frame, createUpholsteredPadGeometry( { width: B.w, length: B.len, thickness: B.t, crown: B.crown, cornerRadius: 0.032, edgeRadius: 0.022, taper: 0.02, segments: { side: 0.026, corner: 8, top: 6 } } ),
			new THREE.Matrix4().makeBasis( X, NS, neg( US ) ).setPosition( SP( B.s0 + B.len / 2, B.strap ) ), 'back pad', 12 );

	}

	// ---- seat: carriage on the spine, support, pad, release lever --------------------------------------------
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	host.add( seatGroup );
	{

		// side plates straddle the spine (outline in s, h)
		const xs = 0.0395, t = 0.25 * I;
		const out = rounded( [ [ 0.2, - 0.118, 0.012 ], [ 0.2, - 0.05, 0.01 ], [ 0.232, 0.05, 0.016 ], [ 0.32, 0.094, 0.014 ], [ 0.352, 0.082, 0.01 ], [ 0.398, 0.0, 0.012 ], [ 0.398, - 0.034, 0.01 ], [ 0.3, - 0.118, 0.014 ] ] );
		const rollers = [ [ 0.262, 0.024 ], [ 0.372, 0.024 ], [ 0.232, - SPN.d - 0.0125 ], [ 0.31, - SPN.d - 0.0125 ] ];
		for ( const s of [ - 1, 1 ] ) {

			flat( seat, 'frame', out, SP( 0, 0, s * xs ), US, NS, t );
			for ( const [ ss, h ] of rollers ) bolt( seat, SP( ss, h, s * ( xs + t / 2 ) ), V( s, 0, 0 ) );

		}

		for ( const [ ss, h ] of rollers ) {

			// front rollers span the guides; rear ones are split so the counterbalance rod passes between
			const r = h > 0 ? h - 0.0112 : 0.0118;
			for ( const [ x0, x1 ] of h > 0 ? [ [ - 0.034, 0.034 ] ] : [ [ - 0.034, - 0.0145 ], [ 0.0145, 0.034 ] ] )
				seat.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ r - 0.001, 0 ], [ r, 0.001 ], [ r, x1 - x0 - 0.001 ], [ r - 0.001, x1 - x0 ], [ 0.0001, x1 - x0 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( SP( ss, h, x0 ), X ) );

		}

		// support under the pad: tube between the plates running forward, steel pan
		const tilt = SE.tilt * D2R, f = V( 0, Math.sin( tilt ), Math.cos( tilt ) ), up = V( 0, Math.cos( tilt ), - Math.sin( tilt ) );
		const c = V( 0, SE.y, SE.z ), q = ( a, b, x = 0 ) => c.clone().addScaledVector( f, a ).addScaledVector( up, b ).add( V( x, 0, 0 ) );
		tube( seat, 'frame', [ q( - 0.118, - 0.032 ), q( 0.128, - 0.032 ) ], X, 2 * I, 2 * I, { caps: [ 'end' ] } );
		seat.add( 'frame', bb( 0.17, 0.005, 0.23, 0.0012 ), new THREE.Matrix4().makeBasis( X, up, f ).setPosition( q( 0, - 0.0035 ) ) );
		for ( const s of [ - 1, 1 ] ) for ( const a of [ - 0.085, 0.085 ] ) bolt( seat, q( a, - 0.006, s * 0.062 ), neg( up ), true );
		// release lever: bent rod from the latch out to the user's right hand, rubber sleeve on the end
		const L = bentPath( [ SP( 0.29, 0.066, - 0.034 ), SP( 0.29, 0.066, - 0.072 ), q( 0.0, - 0.072, - 0.115 ), q( 0.05, - 0.06, - 0.182 ), q( 0.075, - 0.088, - 0.235 ) ], 0.022, 7 );
		const LL = polyLength( L ), tip = L[ L.length - 1 ];
		seat.add( 'zinc', roundTubeGeometry( trim( L, 0, LL - 0.1 ), 0.0055, 14 ) );
		seat.add( 'rubber', roundTubeGeometry( trim( L, LL - 0.105, LL - 0.001 ), 0.0078, 16 ) );
		seat.add( 'rubber', G.revolveProfile( [ [ 0.0001, - 0.004 ], [ 0.0078, - 0.004 ], [ 0.0078, 0.002 ], [ 0.005, 0.0058 ], [ 0.0001, 0.007 ] ], { segments: 16, creaseAngle: 50 } ), alongAxis( tip, tip.clone().sub( L[ L.length - 2 ] ).normalize() ) );
		seat.add( 'cap', cylY( 0.013, 0.066, { seg: 28, chamfer: 0.002 } ), alongAxis( SP( 0.29, 0.066, - 0.033 ), X ) );
		// slider collar on the counterbalance rod
		seat.add( 'cap', ringY( 0.0115, 0.0059, 0.04, { seg: 24 } ), alongAxis( SP( 0.257, - SPN.d - 0.019 ), US ) );
		addPad( seatGroup, seat, contourSeat( createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.07, edgeRadius: 0.024, segments: { side: 0.014, corner: 10, top: 7 } } ), SE.len, SE.nose ),
			new THREE.Matrix4().makeBasis( X, up, f ).setPosition( c ), 'seat pad', 13 );
		seatGroup.add( ...seat.meshes( 'seat', tags ) );

	}

	// ---- press arm ------------------------------------------------------------------------------------------------
	const F = leverFrame( { pivot: V( 0, D.pivot.y, D.pivot.z ), axis: neg( X ), ref: Z, out: X } );
	const A = V( 0, D.pulley.y, D.pulley.z );
	const gripPoints = {};
	{

		const along = ( a, b ) => b.clone().sub( a ).normalize();
		for ( const s of [ - 1, 1 ] ) {

			const pts = [ V( s * AR.x, AR.y, AR.rear ), V( s * AR.x, AR.y, AR.kink ), V( s * AR.endX, AR.y, AR.endZ ) ];
			tube( arm, 'arm', pts, Y, AR.h, AR.w, { bend: 0.09, seg: 14, caps: [ 'end' ] } );
			const xi = s * ( AR.x - AR.w / 2 );
			weld( arm, 'arm', V( xi - s * 0.001, AR.y, AR.crossZ ), X, Y, AR.h, AR.w );
			// flange bearing on the rail's inner face, its two bolts through the rail
			const fl = rounded( [ [ - 0.066, - 0.016, 0.014 ], [ - 0.02, - 0.034, 0.02 ], [ 0.02, - 0.034, 0.02 ], [ 0.066, - 0.016, 0.014 ], [ 0.066, 0.016, 0.014 ], [ 0.02, 0.034, 0.02 ], [ - 0.02, 0.034, 0.02 ], [ - 0.066, 0.016, 0.014 ] ] );
			flat( arm, 'cap', fl, V( xi - s * 0.0045, D.pivot.y, D.pivot.z ), Z, Y, 0.009, [ [ 0, 0, 0.0145 ] ], 0.0012 );
			arm.add( 'cap', G.revolveProfile( [ [ 0.0145, 0 ], [ 0.03, 0 ], [ 0.028, 0.013 ], [ 0.0265, 0.015 ], [ 0.0145, 0.015 ] ], { segments: 36, closed: true, creaseAngle: 35 } ), alongAxis( V( xi - s * 0.009, D.pivot.y, D.pivot.z ), V( - s, 0, 0 ) ) );
			arm.add( 'zinc', ringY( 0.0175, 0.0129, 0.005, { seg: 32 } ), alongAxis( V( xi - s * 0.0215, D.pivot.y, D.pivot.z ), V( - s, 0, 0 ) ) );
			for ( const dz of [ - 0.05, 0.05 ] ) {

				bolt( arm, V( s * ( AR.x + AR.w / 2 ), D.pivot.y, D.pivot.z + dz ), V( s, 0, 0 ) );
				bolt( arm, V( xi - s * 0.009, D.pivot.y, D.pivot.z + dz ), V( - s, 0, 0 ) );

			}

			// handle: stub welded to the rail, foam grip round the elbow, aluminium collar and domed end
			const hp = bentPath( [ V( s * 0.5, 1.018, 0.205 ), V( s * 0.297, 1.07, 0.236 ), V( s * 0.284, 1.0, 0.4 ) ], 0.052, 14 );
			const HL = polyLength( hp ), sc = 0.07;
			arm.add( 'arm', roundTubeGeometry( trim( hp, 0, sc + 0.01 ), 0.0127, 24 ) );
			arm.add( 'grip', roundTubeGeometry( trim( hp, sc + 0.008, HL - 0.012 ), 0.019, 28 ) );
			const cut = trim( hp, sc, sc + 0.02 ), end = trim( hp, HL - 0.016, HL );
			arm.add( 'chrome', G.revolveProfile( [ [ 0.0129, 0 ], [ 0.0192, 0 ], [ 0.0202, 0.001 ], [ 0.0202, 0.012 ], [ 0.0192, 0.013 ], [ 0.0129, 0.013 ] ], { segments: 32, closed: true, creaseAngle: 40 } ), alongAxis( cut[ 0 ], along( cut[ 0 ], cut[ 1 ] ) ) );
			arm.add( 'chrome', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0194, 0 ], [ 0.0204, 0.001 ], [ 0.0204, 0.015 ], [ 0.0184, 0.0195 ], [ 0.011, 0.0232 ], [ 0.0001, 0.0245 ] ], { segments: 32, creaseAngle: 45 } ), alongAxis( end[ 0 ], along( end[ 0 ], end[ end.length - 1 ] ) ) );
			// weld where the stub meets the rail's inner side
			const dr = V( s * ( AR.endX - AR.x ), 0, AR.endZ - AR.kink ).normalize(), ni = V( - s * dr.z, 0, s * dr.x ); // inner face normal (towards the user)
			const onFace = V( s * AR.endX, AR.y, AR.endZ ).addScaledVector( ni, AR.w / 2 ), d0 = along( hp[ 0 ], hp[ 1 ] );
			const e1 = Y.clone().addScaledVector( d0, - d0.y ).normalize(), e2 = new THREE.Vector3().crossVectors( d0, e1 );
			arm.add( 'arm', createWeldBeadGeometry( Array.from( { length: 28 }, ( _, k ) => {

				const t = k / 28 * 2 * Math.PI, p = hp[ 0 ].clone().addScaledVector( e1, 0.0127 * Math.cos( t ) ).addScaledVector( e2, 0.0127 * Math.sin( t ) );
				return p.addScaledVector( d0, onFace.clone().sub( p ).dot( ni ) / d0.dot( ni ) );

			} ), { radius: 0.003 } ) );
			gripPoints[ s > 0 ? 'right' : 'left' ] = hp[ hp.length - 1 ].clone();

		}

		// cross member
		const xi = AR.x - AR.w / 2;
		tube( arm, 'arm', [ V( - xi, AR.y, AR.crossZ ), V( xi, AR.y, AR.crossZ ) ], Y, AR.h, AR.w );
		// pulley tabs standing on it
		const yt = AR.y + AR.h / 2, zf = AR.crossZ + AR.w / 2;
		const tab = rounded( [ [ AR.crossZ - 0.008, yt ], [ AR.crossZ - 0.004, yt + 0.062, 0.009 ], [ A.z - 0.018, A.y + 0.058, 0.03 ], [ A.z + 0.027, A.y + 0.012, 0.022 ], [ A.z + 0.02, A.y - 0.026, 0.02 ], [ zf, AR.y - 0.014, 0.004 ], [ zf, yt ] ] );
		const gap = 0.004, pt = 0.1875 * I, xt = SHEAVE.width / 2 + gap + pt / 2;
		for ( const s of [ - 1, 1 ] ) {

			flat( arm, 'arm', tab, V( s * xt, 0, 0 ), Z, Y, pt, [ [ A.z, A.y, 0.0052 ] ] );
			const xb = s * ( xt + pt / 2 );
			arm.add( 'arm', roundTubeGeometry( [ V( xb, yt, AR.crossZ - 0.007 ), V( xb, yt, zf ), V( xb, AR.y - 0.008, zf + 0.0005 ) ], 0.0026, 8 ) );

		}

		pulley( arm, { name: 'arm pulley', segments: 56, housing: 'none', housingGap: gap, boltSpan: SHEAVE.width / 2 + gap + pt }, A, X, Y );
		for ( let k = 0; k < 6; k ++ ) for ( const s of [ - 1, 1 ] ) arm.add( 'sheave', boxAt( s * 0.0068, 0.0365, 0, 0.0065, 0.022, 0.003, 0.0006, 1 ), new THREE.Matrix4().makeRotationX( k * Math.PI / 3 ).setPosition( A ) );
		// counterweight across the rear end
		arm.add( 'rubber', boxAt( 0, AR.y, AR.rear - 0.049, 0.28, 0.082, 0.098, 0.009, 5 ) );
		// stop bracket: bent strap from the cross member to a ribbed rubber foot that lands on the centre rail
		const zq = - 0.492, yb = R.top + 0.0002;
		tube( arm, 'arm', [ V( 0, AR.y - AR.h / 2 - 0.0005, AR.crossZ - 0.004 ), V( 0, 0.902, AR.crossZ - 0.004 ), V( 0, yb + 0.025, zq + 0.026 ), V( 0, yb + 0.025, zq - 0.034 ) ], X, 0.05, 0.008, { bend: 0.028, seg: 10, radius: 0.0022 } );
		weld( arm, 'arm', V( 0, AR.y - AR.h / 2 - 0.001, AR.crossZ - 0.004 ), Y, X, 0.05, 0.008, null, 0.0026 );
		arm.add( 'rubber', boxAt( 0, yb + 0.0145, zq, 0.066, 0.013, 0.078, 0.003 ) );
		for ( let k = 0; k < 6; k ++ ) arm.add( 'rubber', boxAt( 0, yb + 0.0046, zq - 0.031 + k * 0.0124, 0.062, 0.0092, 0.0082, 0.0012, 1 ) );
		for ( const z of [ - 0.018, 0.0 ] ) bolt( arm, V( 0, yb + 0.029, zq + z - 0.01 ), Y, true );

	}

	const armGroup = new THREE.Group();
	armGroup.name = 'press arm';
	armGroup.position.copy( F.pivot );
	armGroup.add( ...binMeshes( arm, 'press arm', tags, F.pivot ) );
	host.add( armGroup );
	const rig = createLeverRig( { arms: [ { name: 'press', group: armGroup, pivot: F.pivot, axis: F.axis, restAngle: 0, range: AR.rom } ], independent: true } );

	// ---- cable route ---------------------------------------------------------------------------------------------------
	const yT = 1.505, sN = T.stackN;
	const T2a = - 0.325; // the cable drops behind the rear post at a = T2a - PR
	const drop = TP( sN, 0, T2a - PR ), rise = V( 0, 0, D.guide.cableZ );
	const dir = rise.clone().sub( drop ).normalize(); // cross rail direction (square to the tower within 0.5 deg)
	const axB = new THREE.Vector3().crossVectors( dir, Y ).normalize();
	const atY = ( p, y ) => V( p.x, y, p.z );
	const cT1 = TP( sN, yT, - PR ), cT2 = TP( sN, yT, T2a );
	const cB1 = atY( drop.clone().addScaledVector( dir, PR ), D.low.y ), cB2 = atY( rise.clone().addScaledVector( dir, - PR ), D.low.y );
	const cC = V( 0, D.guide.y, D.guide.cableZ - PR );
	const eye = V( 0, D.eye.y, D.eye.z );
	const node = ( name, centre, axis, contact, travel, moves ) => ( {
		type: 'pulley', name, centre, axis: axis.clone(), radius: PR, moves,
		sense: senseFor( centre, axis, centre.clone().addScaledVector( contact, PR ), travel ),
	} );
	const nodes = [
		{ type: 'anchor', name: 'stem fitting', point: stack.anchor.clone().applyMatrix4( SM ), moves: 'stack' },
		node( 'T1', cT1, TN, TA, Y ),
		node( 'T2', cT2, TN, Y, neg( TA ) ),
		node( 'B1', cB1, axB, neg( dir ), neg( Y ) ),
		node( 'B2', cB2, axB, neg( Y ), dir ),
		node( 'C', cC, X, Z, Y ),
		node( 'arm pulley', A, X, Z, Y, 'arm' ),
		{ type: 'anchor', name: 'centre rail eye', point: eye },
	];
	const cable = createRouteRig( { nodes, ratio: 0.5, maxLift: stack.maxLift, cable: { radius: CABLE_D / 2, radialSegments: 12, arcSegments: 20, reference: X } } );
	finishTag( cable.cable.mesh, 'cable', { seed: 1, params: { radius: CABLE_D / 2 } } );
	host.add( cable.cable.mesh );

	// pulleys and their brackets
	const half = SHEAVE.width / 2 + 0.004 + 0.1875 * I; // pulley mid-plane -> outer face of a side plate
	pulley( frame, { name: 'T1', segments: 24, plateOutline: rounded( [ [ - 0.034, - 0.02, 0.012 ], [ 0.034, - 0.02, 0.012 ], [ 0.034, under - yT + 0.001 ], [ - 0.034, under - yT + 0.001 ] ] ) }, cT1, TN, Y );
	const aP = T2a - ( T.rear - T.d / 2 ); // post face in T2's local x (negative)
	pulley( frame, { name: 'T2', plateOutline: rounded( [ [ aP, - 0.058 ], [ 0.06, - 0.066, 0.016 ], [ 0.071, - 0.02, 0.01 ], [ 0.06, 0.056, 0.016 ], [ aP, 0.044 ] ] ) }, cT2, TN, Y );
	{

		// spacer bolt at the bracket's top rear corner, welds on the post
		const p = cT2.clone().addScaledVector( TA, - 0.05 ).add( V( 0, 0.0425, 0 ) );
		frame.add( 'zinc', cylY( 0.004, 2 * half, { seg: 14 } ), alongAxis( p.clone().addScaledVector( TN, - half ), TN ) );
		for ( const s of [ - 1, 1 ] ) {

			bolt( frame, p.clone().addScaledVector( TN, s * half ), TN.clone().multiplyScalar( s ), true );
			frame.add( 'frame', roundTubeGeometry( [ TP( sN + s * half, yT - 0.056, T.rear - T.d / 2 ), TP( sN + s * half, yT + 0.042, T.rear - T.d / 2 ) ], 0.0026, 8 ) );

		}

	}

	{

		// cross rail under the low run (curved floor rail -> floor rail), floor pulley boxes on it
		const y = 0.0525, c0 = atY( drop, y ).addScaledVector( dir, - 0.012 ), c1 = atY( rise, y ), yBot = y + I - D.low.y;
		const nIn = - T.w + 2 * I; // inner face of the curved rail
		tube( frame, 'frame', [ c0, c1 ], Y, 2 * I, 2 * I, { cutStart: { point: TP( nIn, 0, 0 ), normal: TN }, cutEnd: { point: V( - R.w / 2, 0, 0 ), normal: X } } );
		weld( frame, 'frame', c0, dir, Y, 2 * I, 2 * I, { point: TP( nIn + 0.001, 0, 0 ), normal: TN } );
		weld( frame, 'frame', c1, dir, Y, 2 * I, 2 * I, { point: V( - R.w / 2 - 0.001, 0, 0 ), normal: X } );
		// plates cover the whole sheave; on the spine side they step over the floor rail
		const box = [ [ - 0.05, yBot ], [ - 0.06, - 0.045, 0.02 ], [ - 0.06, 0.034, 0.014 ], [ - 0.034, 0.062, 0.014 ], [ 0.034, 0.062, 0.014 ], [ 0.06, 0.034, 0.014 ] ];
		pulley( frame, { name: 'B1', plateOutline: rounded( [ ...box, [ 0.06, - 0.045, 0.02 ], [ 0.05, yBot ] ] ) }, cB1, axB, Y );
		pulley( frame, { name: 'B2', plateOutline: rounded( [ ...box, [ 0.06, - 0.0595, 0.004 ], [ 0.014, - 0.0595 ], [ 0.014, yBot ] ] ) }, cB2, axB, Y );

	}

	// C sits between the bracket plates that join spine and centre rail
	pulley( frame, { name: 'C', housing: 'none', housingGap: R.w / 2 - SHEAVE.width / 2, boltSpan: R.w / 2 + 0.25 * I }, cC, X, Y );
	for ( const s of [ - 1, 1 ] ) frame.add( 'zinc', ringY( 0.0125, 0.0084, R.w / 2 - SHEAVE.width / 2 - 0.0006, { seg: 20 } ), alongAxis( cC.clone().add( V( s * ( SHEAVE.width / 2 + 0.0003 ), 0, 0 ) ), V( s, 0, 0 ) ) );

	// centre rail eye: clevis on the rail, eye rod that swings with the cable
	const eyeGroup = new THREE.Group();
	eyeGroup.name = 'cable eye';
	eyeGroup.position.copy( eye );
	{

		for ( const s of [ - 1, 1 ] ) {

			flat( frame, 'frame', rounded( [ [ - 0.02, R.top - 0.001 ], [ 0.02, R.top - 0.001 ], [ 0.013, D.eye.y + 0.013, 0.012 ], [ - 0.013, D.eye.y + 0.013, 0.012 ] ].map( ( [ z, y, r ] ) => [ z + D.eye.z, y, r ] ) ), V( s * 0.0125, 0, 0 ), Z, Y, 0.006, [ [ D.eye.z, D.eye.y, 0.0052 ] ] );
			bolt( frame, V( s * 0.0155, D.eye.y, D.eye.z ), V( s, 0, 0 ), true );

		}

		frame.add( 'zinc', cylY( 0.005, 0.031, { seg: 20 } ), alongAxis( V( - 0.0155, D.eye.y, D.eye.z ), X ) );
		const eb = new PartBin();
		eb.add( 'zinc', G.createSleeveGeometry( { radius: 0.0125, innerRadius: 0.0054, length: 0.014, chamfer: 0.0015, center: true, segments: 28 } ), new THREE.Matrix4().makeRotationZ( Math.PI / 2 ) );
		eb.add( 'zinc', G.revolveProfile( [ [ 0.0001, 0.0105 ], [ 0.0048, 0.0105 ], [ 0.0048, 0.0345 ], [ 0.0084, 0.035 ], [ 0.0084, 0.041 ], [ 0.0062, 0.0415 ], [ 0.0062, 0.068 ], [ 0.0052, 0.071 ], [ 0.0001, 0.071 ] ], { segments: 24, creaseAngle: 40 } ) );
		eyeGroup.add( ...eb.meshes( 'cable eye', tags ) );

	}

	host.add( eyeGroup );
	const frameMeshes = frame.meshes( 'frame', tags );
	host.add( ...frameMeshes );
	// the cable seats in the sheave grooves and ends inside the eye rod
	for ( const m of [ ...frameMeshes, ...armGroup.children ] ) if ( /\(sheave\)/.test( m.name ) ) m.userData.cableIgnore = true;
	for ( const m of eyeGroup.children ) m.userData.cableIgnore = true;
	for ( const g of [ screw, smallScrew, washer ] ) g.dispose();

	// ---- live state -----------------------------------------------------------------------------------------------------------
	const state = { press: 0, angle: 0, lift: 0, selectedPlate: 1, seatHeight: 1, addOn: 0 };
	const a0 = A.clone(), offset = V(), tmp = V();
	const armOffset = () => offset.copy( a0 ).sub( F.pivot ).applyQuaternion( armGroup.quaternion ).add( F.pivot ).sub( a0 );
	const ud = root.userData;
	function setPress( u ) {

		const s = rig.setU( 'press', u );
		const c = cable.set( { arm: armOffset() } );
		stack.setLift( c.lift );
		const last = c.path.pieces[ c.path.pieces.length - 1 ];
		eyeGroup.quaternion.setFromUnitVectors( Y, tmp.copy( last.a ).sub( last.b ).normalize() );
		state.press = ud.press = s.u;
		state.angle = s.angle;
		state.lift = ud.lift = c.lift;
		return state;

	}

	function setSelectedPlate( n ) {

		state.selectedPlate = ud.selectedPlate = stack.setSelected( n );
		ud.load = { value: stack.load(), units };
		return state.selectedPlate;

	}

	function setSeatHeight( n ) {

		const k = THREE.MathUtils.clamp( Math.round( Number( n ) || 1 ), 1, SE.positions );
		seatGroup.position.copy( US ).multiplyScalar( ( k - 1 ) * SE.pitch );
		state.seatHeight = k;
		return k;

	}

	function setAddOn( k ) {

		state.addOn = stack.setAddOn( k );
		ud.load = { value: stack.load(), units };
		return state.addOn;

	}

	Object.assign( ud, {
		state, setPress, setSelectedPlate, setSeatHeight, setAddOn, stack, cableRig: cable, rig, armOffset,
		parts: { host, arm: armGroup, seat: seatGroup, stack: stack.group, eye: eyeGroup },
		frameMeshes, gripPoints, romDeg: AR.rom, armPulleyRest: a0.clone(),
		cableRoute: {
			ratio: '2:1 over the arm pulley', restLength: cable.restLength,
			pulleys: nodes.filter( ( n ) => n.type === 'pulley' ).map( ( n, i ) => ( { name: n.name, od_in: 4.5, pitchRadius: PR, centre: n.centre.toArray(), wrapDeg: cable.restPath.contacts[ i ].wrapDeg } ) ),
		},
	} );
	setSelectedPlate( o.selectedPlate );
	setAddOn( o.addOn );
	setSeatHeight( o.seatHeight );
	setPress( o.press );
	return initFinish( root, meta, o.finish );

}
