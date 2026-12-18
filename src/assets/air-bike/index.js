// Fan air bike (dual action), in the style of a commercial dual-action fan bike. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre of the bounding box, +Z = front = the fan; the rider sits at the rear
// facing +Z; Y up, metres; +X = "right" by this project's convention):
//   BASE        front stabiliser (transverse 3.5x2.4 in tube, levelling feet, two transport wheels in
//               front, lifted 8 mm off the floor), rear stabiliser + a centre foot box.
//   FRONT       two fixed fan posts (2x3 in, unbranded) from the front stabiliser up to the arm
//               pivots at fan-hub height; fan hub plates bolted to the posts (axle bearings, belt
//               tensioner). A centre arc band hugs the cage's rear-top rim and carries the console
//               mast; a low central spine runs from the front stabiliser under the fan to the seat
//               tube.
//   FAN         27 in steel fan (12 cambered blades, instanced) in a 29 in wire cage: concentric face
//               rings, 20 U-shaped radial spokes (instanced) and circumferential drum rings.
//   DRIVE       round drive housing + neck shroud over the spine (belt hidden), spindle with 170 mm
//               cranks, platform pedals with toe straps (kept level, slight natural tilt).
//   ARMS        two rocker arms pivoting low on the posts (axle at fan-hub height): bearing hub, bent
//               2x2 tube up to a short rearward top section with a SIDEWAYS rubber grip (welded
//               stub + collar, pointing outward, perpendicular to the arm), a rearward lower lever with a foot peg stub. Each lever
//               is driven by a REAL four-bar: an eccentric throw on the crank spindle (72 mm, phase
//               offset from the pedal crank) and a connecting link to a pin on the lever tip. Left
//               and right are 180 deg apart; each handle is fully back when its own pedal is
//               forward-down and fully forward when its pedal is up-back.
//   SEAT        fixed 2.5 in sleeve, brushed 2 in inner post (11 pop-pin holes, 1 in pitch), a
//               brushed rail welded on the post top and a slider carrying the saddle (5 fore/aft
//               stops, 25 mm) with its lock knob.
//   CONSOLE     centre mast, 5 x 8 in console with a blank glossy screen (no text, no logos).
//
// Live (no rebuild): userData.setCrank( p ) (p in [0,1) = one crank turn, periodic: the fan turns
// FAN_RATIO whole turns per crank turn), setCadence( rpm ), setSeatHeight( hole 1..11 ),
// setSeatFore( stop 1..5 ). userData.state = { crank, cadence, seatHeight, seatFore, beta, psi,
// saddleTop, spin }. Fan spin blur (_shared/spin-blur.js): once the bike is set in motion (a live
// crank / cadence change) and the vanes step > 0.2 of a vane pitch per 60 fps frame (about 15 rpm)
// the vanes swap to a translucent spin volume (no strobing); setSpinBlur( 'auto' | 'on' | 'off' ).
// userData.mech = the four-bar numbers; userData.pins = the pin points per side (local
// to their groups) for the self-check; userData.grips = grip root / tip per side (arm-local).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { PartBin, alongAxis, roundTubeGeometry, addPopPin } from '../_shared/lever-arm.js';
import { cylY, ringY, capScrewHead } from '../_shared/linear-carriage.js';
import { createSpinBlur } from '../_shared/spin-blur.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;
const T11 = G.GAUGE[ 11 ];
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Design frame -> asset frame: the bounding box is centred on Z with this shift (check.mjs). */
const OZ = - 0.024;
const pz = ( z, y, x = 0 ) => V( x, y, z + OZ );

export const FAN_RATIO = 4; // whole fan turns per crank turn (belt step-up, ESTIMATED 3-4:1)

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const hub = pz( 0.341, 0.518 ); // fan axle (20.4 in, measured on the side reference)
	const cage = { R: 0.3683, face: 0.1045, wire: 0.0012, ringR0: 0.096, ringR1: 0.349, pitch: 0.0085, edgeR: 0.3555, edgeW: 0.0021, spokes: 20, spokeR: 0.0017, spokeX: 0.1015, spokeR0: 0.088, corner: 0.012, drumR: 0.3669, drumX: 0.094, drumPitch: 0.0094 };
	const fan = { blades: 12, r0: 0.092, r1: 0.335, half0: 0.046, half1: 0.06, camber: 0.011, t: 0.0025, pitch: 13, hubR: 0.068, hubHalf: 0.052, axleR: 0.0125, axleHalf: 0.134 };
	const hubPlate = { r: 0.095, x0: 0.109, x1: 0.115, bearingR: 0.03, bearingL: 0.02 };
	const front = { z: 0.357 + OZ, yc: 0.046, d: 0.09, h: 0.06, half: 0.30, footX: 0.268, wheelX: 0.262, wheelR: 0.032, wheelW: 0.022 };
	const post = { x: 0.14, w: 0.05, d: 0.075, top: 0.035 };
	const pivot = pz( 0.259, 0.493 );
	const spine = { w: 0.06, d: 0.08, pts: [ [ 0.312, 0.05 ], [ 0.17, 0.05 ], [ 0.0, 0.27 ], [ - 0.302, 0.27 ] ], bend: 0.08 };
	const band = { R: 0.40, w: 0.07, d: 0.045, phi0: 214, phi1: 104 };
	const mast = { phi: 117, w: 0.045, d: 0.04, pts: [ [ 0.143, 1.03 ], [ 0.28, 1.172 ] ] };
	const consoleBox = { w: 5 * I, h: 8 * I, t: 0.046, tilt: 43 };
	const crank = { S: pz( - 0.25, 0.29 ), L: 0.17, beta0: 135, arm: [ 0.126, 0.141 ], pedal: [ 0.17, 0.268 ], spindleR: 0.0125 };
	const housing = { R: 0.148, half: 0.09, cover: 0.075, coverH: 0.0015 };
	const neck = { half: 0.075 };
	const ecc = { x: [ 0.095, 0.105 ], pin: [ 0.095, 0.124 ], pinR: 0.0085 };
	const link = { x: [ 0.1095, 0.1215 ], w: 0.026, eye: 0.018 };
	// rocker: lever angle psi (deg) = angle of the lever above the rearward horizontal; built at psiMin
	const rocker = { r: 0.33, len: 0.354, psiMin: - 15, psiMax: 21, x: 0.197, w: 0.04, d: 0.058, pin: [ 0.1045, 0.177 ], pinR: 0.0085 };
	// the grips run SIDEWAYS (along X, pointing outward), perpendicular to the arm, welded to the
	// outer face of the short rearward top section; the arm splays less so the outer grip ends span the
	// published 29.5 in. grip = 1.5 in rubber, gripAt = grip axis back from the top-section end.
	const arm = { x0: 0.197, w: 0.045, d: 0.05, lean: 27, len: 0.68, bendX: 0.215, gripDir: - 2, rectLen: 0.17, gripAt: 0.026, gripLen: 0.115, gripR: 0.0191, stubR: 0.0159, hub: [ 0.172, 0.222 ], hubR: 0.032, stub: { dir: [ 0.5, - 0.866 ], len: 0.066 }, peg: { x: [ 0.219, 0.33 ], r: 0.0165 } };
	// seat: sleeve axis from base (z, y) leaning forward `lean` deg; s = distance along the axis
	const seat = { base: pz( - 0.335, 0.255 ), lean: 4.4, sleeve: { w: 2.5 * I, s0: - 0.08, s1: 0.40, pin: 0.355 }, post: { w: 2 * I, len: 0.41 }, holes: 11, pitch: 1 * I, post1: 0.045, def: 6, rail: { w: 0.050, h: 0.042, len: 0.33 }, slider: { w: 0.066, h: 0.060, len: 0.21, wall: 0.0032 }, fore: { n: 5, pitch: 0.025, def: 3 }, saddle: { L: 0.275, W: 0.27, clamp: 0.036, back: 0.12 } };
	const rear = { z: - 0.62 + OZ, yc: 0.046, d: 0.08, h: 0.06, half: 0.30, footX: 0.268, box: { z0: - 0.42 + OZ, z1: - 0.595 + OZ, half: 0.035, y0: 0.05, y1: 0.11 } };
	const legs = { w: 0.05, d: 0.06, l1: [ [ - 0.352, 0.45 ], [ - 0.56, 0.11 ] ], l2: [ [ - 0.36, 0.19 ], [ - 0.465, 0.11 ] ] };
	const foot = { h: 0.016, padR: 0.024 };
	return { hub, cage, fan, hubPlate, front, post, pivot, spine, band, mast, consoleBox, crank, housing, neck, ecc, link, rocker, arm, seat, rear, legs, foot };

} )();

/** Four-bar numbers (crank spindle S, eccentric e, link Lc, rocker pin at r on the lever pivoting at P). */
export const MECH = ( () => {

	const D = DIM;
	const S = [ D.crank.S.z, D.crank.S.y ], P = [ D.pivot.z, D.pivot.y ], r = D.rocker.r;
	const pin = ( psi ) => [ P[ 0 ] - r * Math.cos( psi * D2R ), P[ 1 ] + r * Math.sin( psi * D2R ) ];
	const dist = ( a, b ) => Math.hypot( a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ] );
	const Rmin = pin( D.rocker.psiMin ), Rmax = pin( D.rocker.psiMax );
	const d1 = dist( S, Rmax ), d2 = dist( S, Rmin );
	const Lc = ( d1 + d2 ) / 2, e = ( d1 - d2 ) / 2;
	// at psiMin the eccentric points AWAY from the rocker pin; the pedal (same side) is then forward-down (315 deg)
	const alphaMin = Math.atan2( Rmin[ 1 ] - S[ 1 ], Rmin[ 0 ] - S[ 0 ] ) / D2R + 180;
	const delta = alphaMin - 315; // eccentric angle = pedal angle + delta
	return { S, P, r, Lc, e, delta };

} )();

export const DEFAULTS = { crank: 0.6, cadence: 70, seatHeight: DIM.seat.def, seatFore: DIM.seat.fore.def, wear: 0.1, spinBlur: 'auto' };

// ---------------------------------------------------------------------------------
const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );
const clamp = THREE.MathUtils.clamp;
const wrap01 = ( p ) => {

	const x = Number( p );
	if ( ! Number.isFinite( x ) ) return 0;
	return x - Math.floor( x );

};

function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

/** Light hex nut (6-sided revolve with chamfers, bore), along +Y from y = 0. */
function hexNut( o ) {

	const R = o.acrossFlats / 2 / Math.cos( Math.PI / 6 ), h = o.height, b = o.boreRadius ?? R * 0.45;
	return G.revolveProfile( [ [ b, 0 ], [ R * 0.9, 0 ], [ R, h * 0.18 ], [ R, h * 0.82 ], [ R * 0.9, h ], [ b, h ] ], { segments: 6, closed: true, creaseAngle: 25 } );

}

/** Light button-head cap screw (dome + socket ring), along +Y from y = 0. */
function buttonHead( d = 0.008 ) {

	const r = d * 0.95;
	return G.revolveProfile( [ [ 0.0001, 0 ], [ r, 0 ], [ r, d * 0.12 ], [ r * 0.82, d * 0.36 ], [ r * 0.45, d * 0.5 ], [ r * 0.3, d * 0.5 ], [ r * 0.3, d * 0.32 ], [ 0.0001, d * 0.32 ] ], { segments: 12, creaseAngle: 35 } );

}

/** Move every geometry of bin key `from` into key `to` (fewer draw calls). */
function alias( bin, map ) {

	for ( const [ from, to ] of Object.entries( map ) ) {

		const list = bin.map.get( from );
		if ( ! list ) continue;
		if ( ! bin.map.has( to ) ) bin.map.set( to, [] );
		bin.map.get( to ).push( ...list );
		bin.map.delete( from );

	}

	return bin;

}

/** Revolve a (r, a) profile about +X (a = position along X). */
function revX( profile, o = {} ) {

	return G.revolveProfile( profile, { segments: o.segments ?? 40, closed: o.closed ?? false, creaseAngle: o.crease ?? 40 } ).applyMatrix4( new THREE.Matrix4().makeRotationZ( - Math.PI / 2 ) );

}

/** Flat plate from an outline (a, b) on axes u, v at origin, thickness along n from the face. */
function plate( bin, key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008, curve = 16 ) {

	let uu = u.clone(), P = pts, Hh = holes;
	if ( new THREE.Vector3().crossVectors( u, v ).dot( n ) < 0 ) {

		uu = u.clone().negate();
		P = pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse();
		Hh = holes.map( ( [ a, b, r ] ) => [ - a, b, r ] );

	}

	const shape = new THREE.Shape();
	P.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
	shape.closePath();
	for ( const [ a, b, r ] of Hh ) shape.holes.push( G.circlePath( r, a, b ) );
	const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: curve } );
	bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v.clone(), n.clone() ) );

}

/** Outline of a stadium (two end circles r0 at 0 and r1 at L along +a, tangent sides), CCW. */
function stadium( L, r0, r1, seg = 14 ) {

	// external tangents: both touch points at angle +-(90 deg - th), sin th = (r0 - r1) / L
	const pts = [];
	const th = Math.asin( clamp( ( r0 - r1 ) / L, - 0.9, 0.9 ) );
	const t = Math.PI / 2 - th;
	for ( let i = 0; i <= seg; i ++ ) {

		const a = - t + ( i / seg ) * 2 * t; // right cap, CCW
		pts.push( [ L + r1 * Math.cos( a ), r1 * Math.sin( a ) ] );

	}

	for ( let i = 0; i <= seg; i ++ ) {

		const a = t + ( i / seg ) * ( 2 * Math.PI - 2 * t ); // left cap, CCW
		pts.push( [ r0 * Math.cos( a ), r0 * Math.sin( a ) ] );

	}

	return pts;

}

/** Concentric wire rings about the X axis through `c`: list of { r, w, x }. One merged geometry. */
function ringsGeometry( list, c, sides = 4 ) {

	const pos = [], nor = [], uv = [], idx = [];
	for ( const { r, w, x } of list ) {

		const seg = r > 0.34 ? 64 : clamp( Math.round( 2 * Math.PI * r / 0.05 ), 16, 48 ); // rim rings stay round in silhouette
		const base = pos.length / 3;
		for ( let i = 0; i <= seg; i ++ ) {

			const a = ( i / seg ) * Math.PI * 2;
			const cy = Math.cos( a ), cz = Math.sin( a );
			for ( let j = 0; j <= sides; j ++ ) {

				const b = ( j / sides ) * Math.PI * 2 + Math.PI / 4;
				const nr = Math.cos( b ), nx = Math.sin( b );
				const n = [ nx, nr * cy, nr * cz ];
				pos.push( c.x + x + w * n[ 0 ], c.y + ( r + w * nr ) * cy, c.z + ( r + w * nr ) * cz );
				nor.push( ...n );
				uv.push( r * a, w * b );

			}

		}

		for ( let i = 0; i < seg; i ++ ) for ( let j = 0; j < sides; j ++ ) {

			const a = base + i * ( sides + 1 ) + j, b = a + sides + 1;
			idx.push( a, b, a + 1, a + 1, b, b + 1 );

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** One cambered, pitched fan blade (local: radial +Y, axis X), blade root strap included. */
function bladeGeometry( F ) {

	const NR = 10, NS = 8, pos = [], idx = [];
	const pitch = F.pitch * D2R, cp = Math.cos( pitch ), sp = Math.sin( pitch );
	const pt = ( r, s, off ) => {

		const half = F.half0 + ( F.half1 - F.half0 ) * ( r - F.r0 ) / ( F.r1 - F.r0 );
		const x = s * half;
		const z0 = F.camber * ( 1 - s * s ) + off;
		// pitch about the radial axis (Y): x, z rotate
		return [ x * cp - z0 * sp, r, x * sp + z0 * cp ];

	};

	const grid = ( off, flip ) => {

		const b = pos.length / 3;
		for ( let i = 0; i <= NR; i ++ ) for ( let j = 0; j <= NS; j ++ ) {

			const r = F.r0 + ( F.r1 - F.r0 ) * i / NR;
			// rounded tip corners: shrink the span near the tip
			const tip = i === NR ? 0.86 : 1;
			pos.push( ...pt( r, ( - 1 + 2 * j / NS ) * tip, off ) );

		}

		for ( let i = 0; i < NR; i ++ ) for ( let j = 0; j < NS; j ++ ) {

			const a = b + i * ( NS + 1 ) + j, c = a + NS + 1;
			if ( flip ) idx.push( a, a + 1, c, a + 1, c + 1, c );
			else idx.push( a, c, a + 1, a + 1, c, c + 1 );

		}

		return b;

	};

	const top = grid( F.t / 2, false ), bot = grid( - F.t / 2, true );
	const at = ( g, i, j ) => g + i * ( NS + 1 ) + j;
	// edge strips (leading / trailing edge, tip, root)
	for ( let i = 0; i < NR; i ++ ) {

		idx.push( at( top, i, 0 ), at( bot, i, 0 ), at( top, i + 1, 0 ), at( top, i + 1, 0 ), at( bot, i, 0 ), at( bot, i + 1, 0 ) );
		idx.push( at( top, i, NS ), at( top, i + 1, NS ), at( bot, i, NS ), at( top, i + 1, NS ), at( bot, i + 1, NS ), at( bot, i, NS ) );

	}

	for ( let j = 0; j < NS; j ++ ) {

		idx.push( at( top, NR, j ), at( bot, NR, j ), at( top, NR, j + 1 ), at( top, NR, j + 1 ), at( bot, NR, j ), at( bot, NR, j + 1 ) );
		idx.push( at( top, 0, j ), at( top, 0, j + 1 ), at( bot, 0, j ), at( top, 0, j + 1 ), at( bot, 0, j + 1 ), at( bot, 0, j ) );

	}

	let g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setIndex( idx );
	g = g.toNonIndexed();
	g.computeVertexNormals();
	const uvs = new Float32Array( g.attributes.position.count * 2 );
	for ( let i = 0; i < uvs.length / 2; i ++ ) {

		uvs[ 2 * i ] = g.attributes.position.getX( i );
		uvs[ 2 * i + 1 ] = g.attributes.position.getY( i );

	}

	g.setAttribute( 'uv', new THREE.BufferAttribute( uvs, 2 ) );
	g.setIndex( [ ...Array( g.attributes.position.count ).keys() ] );
	// root strap: flat bar from the hub drum to the blade root, bolted
	const strap = G.createBevelBoxGeometry( { width: 0.03, height: 0.05, depth: 0.004, radius: 0.0012 } ).translate( 0, F.hubR + 0.022, F.camber + F.t / 2 + 0.002 );
	const bolts = [ 0.0, 1 ].map( ( k ) => G.createHexBoltHeadGeometry( { acrossFlats: 0.010, height: 0.004 } ).applyMatrix4( basis( V( 0, F.r0 + 0.008 + k * 0.012, F.camber + F.t / 2 + 0.004 ), X, Z.clone().negate(), Y ) ) );
	return G.mergeAll( [ g, strap, ...bolts ], 'blade' );

}

/** U-shaped cage spoke (local: radial +Y, axis X). */
function spokeGeometry( C ) {

	const pts = [];
	const xs = C.spokeX, cr = C.corner, rTop = C.drumR - C.spokeR - C.wire;
	const cx = xs - cr, cyy = rTop - cr;
	pts.push( V( xs, C.spokeR0, 0 ), V( xs, cyy, 0 ) );
	for ( let k = 1; k <= 5; k ++ ) {

		const a = ( k / 6 ) * Math.PI / 2;
		pts.push( V( cx + cr * Math.cos( a ), cyy + cr * Math.sin( a ), 0 ) );

	}

	pts.push( V( cx, rTop, 0 ), V( - cx, rTop, 0 ) );
	for ( let k = 1; k <= 5; k ++ ) {

		const a = Math.PI / 2 + ( k / 6 ) * Math.PI / 2;
		pts.push( V( - cx + cr * Math.cos( a ), cyy + cr * Math.sin( a ), 0 ) );

	}

	pts.push( V( - xs, cyy, 0 ), V( - xs, C.spokeR0, 0 ) );
	return roundTubeGeometry( pts, C.spokeR, 6 );

}

/** Saddle cushion + base shell + stitching (local: x across, y up from the base plane, z = nose). */
function saddleGeometries( SD ) {

	const NU = 36, NT = 30, L = SD.L;
	const ss = ( a, b, x ) => {

		const t = clamp( ( x - a ) / ( b - a ), 0, 1 );
		return t * t * ( 3 - 2 * t );

	};

	const ends = ( u ) => {

		let e = 1;
		if ( u < 0.16 ) e = Math.sqrt( Math.max( 0, 1 - ( ( 0.16 - u ) / 0.16 ) ** 2 ) );
		if ( u > 0.93 ) e = Math.sqrt( Math.max( 0, 1 - ( ( u - 0.93 ) / 0.07 ) ** 2 ) );
		return e;

	};

	const W = ( u ) => ( 0.052 + ( SD.W / 2 - 0.052 ) * ( 1 - ss( 0.30, 0.82, u ) ) ) * ends( u );
	const H = ( u ) => ( 0.045 - 0.016 * u ) * Math.pow( ends( u ), 0.35 );
	const Yc = ( u ) => 0.05 + 0.01 * ( 1 - ss( 0.0, 0.5, u ) ) - 0.004 * Math.sin( Math.PI * u ) + 0.002 * ss( 0.7, 1.0, u );
	const groove = ( u ) => ss( 0.04, 0.22, u ) * ( 1 - ss( 0.72, 0.92, u ) );
	const sp = ( v, n ) => Math.sign( v ) * Math.pow( Math.abs( v ), 2 / n );
	const point = ( u, t, inset = 0 ) => {

		const c = Math.cos( t ), s = Math.sin( t );
		const w = Math.max( 0, W( u ) - inset ), h = Math.max( 0, H( u ) - inset );
		const x = w * sp( c, 3.2 );
		let y = Yc( u ) + h * sp( s, s > 0 ? 2.0 : 6 );
		if ( s > 0 ) y -= ( 0.006 + 0.006 * ( 1 - u ) ) * Math.exp( - ( ( x / ( 0.02 + 0.03 * ( 1 - u ) ) ) ** 2 ) ) * groove( u ) * s;
		return [ x, y, - L / 2 + u * L ];

	};

	const surf = ( t0, t1, inset ) => {

		const pos = [], idx = [];
		for ( let i = 0; i <= NU; i ++ ) for ( let j = 0; j <= NT; j ++ ) pos.push( ...point( i / NU, t0 + ( t1 - t0 ) * j / NT, inset ) );
		for ( let i = 0; i < NU; i ++ ) for ( let j = 0; j < NT; j ++ ) {

			const a = i * ( NT + 1 ) + j, b = a + NT + 1;
			idx.push( a, a + 1, b, a + 1, b + 1, b );

		}

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
		g.setIndex( idx );
		g.computeVertexNormals();
		const uv = [];
		for ( let k = 0; k < pos.length; k += 3 ) uv.push( pos[ k ], pos[ k + 2 ] );
		g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
		return g;

	};

	const seam = 0.42;
	const top = surf( - seam, Math.PI + seam, 0 );
	const shell = surf( Math.PI + seam - 0.05, 2 * Math.PI - seam + 0.05, 0.0025 );
	// stitching: two lines along the top at 0.8 of the half width, plus the rear seam
	const lines = [];
	for ( const side of [ - 1, 1 ] ) {

		const pts = [];
		for ( let i = 5; i <= 33; i ++ ) {

			const u = i / NU;
			const w = W( u ), target = 0.8 * w * side;
			// solve t on the top half with x = target
			const c = Math.sign( target ) * Math.pow( Math.abs( target ) / Math.max( 1e-6, w ), 3.2 / 2 );
			const t = Math.acos( clamp( c, - 1, 1 ) );
			const p = point( u, t );
			pts.push( V( p[ 0 ], p[ 1 ] + 0.0009, p[ 2 ] ) );

		}

		lines.push( roundTubeGeometry( pts, 0.0011, 5 ) );

	}

	return { top, shell, stitch: G.mergeAll( lines, 'stitch' ), Yc, H, W };

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.crank=0]       crank phase 0..1 (one full crank turn, periodic)
 * @param {number} [options.cadence=70]    rpm (drives the Play rate of `crank`; no geometry)
 * @param {number} [options.seatHeight=7]  seat pop-pin hole 1 (lowest) .. 11
 * @param {number} [options.seatFore=3]    saddle slide stop 1 (nearest the fan) .. 5
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string} [options.spinBlur='auto'] fan motion blur: 'auto' (once set in motion), 'on', 'off'
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, M = MECH;
	const root = new THREE.Group();
	root.name = 'air-bike';
	const coat = { roughness: 0.6, peel: 2.4, peelScale: 650, wear: o.wear };
	const tags = {
		frame: [ 'frame', { seed: 1, params: coat } ],
		arm: [ 'frame', { seed: 2, params: coat } ],
		shroud: [ 'shroud', { seed: 3, params: { roughness: 0.5 } } ],
		cage: [ 'cage', { seed: 4, params: { roughness: 0.45, peel: 0.6, wear: 0 } } ],
		fan: [ 'fan', { seed: 5, params: { roughness: 0.5, peel: 0.5, wear: 0.05 } } ],
		hw: [ 'hardware', { seed: 6 } ],
		metal: [ 'metal', { seed: 7, params: { roughness: 0.3 } } ],
		axle: [ 'metal', { seed: 8 } ],
		rubber: [ 'rubber', { seed: 9 } ],
		grip: [ 'rubber', { seed: 10, params: { roughness: 0.82 } } ],
		tyre: [ 'rubber', { seed: 11, params: { roughness: 0.7 } } ],
		plastic: [ 'plastic', { seed: 12 } ],
		crank: [ 'crank', { seed: 13 } ],
		link: [ 'hardware', { seed: 14 } ],
		peg: [ 'peg', { seed: 15 } ],
		pedal: [ 'pedal', { seed: 16, params: { roughness: 0.55 } } ],
		screen: [ 'screen', { seed: 17 } ],
		saddle: [ 'upholstery', { seed: 18 } ],
		stitch: [ 'stitch', { seed: 19 } ],
	};

	const fb = new PartBin();
	const frameBolts = []; // instanced button-head screws on the frame: matrices
	const boltAt = ( p, n, spin = 0 ) => frameBolts.push( onSurface( p, n, spin ) );
	const tube = ( bin, key, start, axis, side, w, d, len ) => bin.add( key, G.createTubeGeometry( { wall: T11, width: w, depth: d, length: len } ), alongAxis( start, axis.clone().normalize(), side ) );
	// light plastic end cap: a thin rounded plate slightly proud of the tube end
	const endCap = ( bin, at, axis, side, w, d ) => bin.add( 'plastic', G.createBevelBoxGeometry( { width: w + 0.0012, height: 0.0035, depth: d + 0.0012, radius: 0.0015, segments: 2 } ).translate( 0, 0.00175, 0 ), alongAxis( at, axis.clone().normalize(), side ) );
	const swept = ( bin, key, pts, w, d, side, o2 = {} ) => {

		const path = o2.bend ? bentPath( pts, o2.bend, o2.seg ?? 10 ) : pts;
		bin.add( key, createSweptTubeGeometry( { points: path, width: w, depth: d, side, radius: o2.radius ?? 2 * T11, cutStart: o2.cutStart, cutEnd: o2.cutEnd } ) );
		return path;

	};

	const weld = ( bin, key, origin, dir, side, w, d, plane ) => bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: 0.0028 } ) );

	// =================================================================================
	// base: front + rear stabilisers, levelling feet, transport wheels
	// =================================================================================
	const levelFoot = ( bin, x, z, yBottomOfTube ) => {

		const F = D.foot;
		bin.add( 'rubber', G.revolveProfile( [ [ 0.0001, 0 ], [ F.padR, 0 ], [ F.padR + 0.002, 0.002 ], [ F.padR + 0.002, 0.007 ], [ F.padR - 0.004, 0.01 ], [ 0.0001, 0.01 ] ], { segments: 28, creaseAngle: 40 } ), new THREE.Matrix4().makeTranslation( x, 0, z ) );
		bin.add( 'hw', G.revolveProfile( [ [ 0.0001, 0.01 ], [ 0.015, 0.01 ], [ 0.015, 0.013 ], [ 0.0001, 0.013 ] ], { segments: 20 } ), new THREE.Matrix4().makeTranslation( x, 0, z ) );
		bin.add( 'axle', cylY( 0.006, yBottomOfTube - 0.013 + 0.002, { seg: 12 } ), new THREE.Matrix4().makeTranslation( x, 0.013, z ) );
		bin.add( 'hw', hexNut( { acrossFlats: 0.017, height: 0.006, boreRadius: 0.006 } ), new THREE.Matrix4().makeTranslation( x, yBottomOfTube - 0.006, z ) );

	};

	{

		const F = D.front;
		const y0 = F.yc - F.h / 2;
		tube( fb, 'frame', V( - F.half, F.yc, F.z ), X, Y, F.h, F.d, 2 * F.half );
		for ( const sx of [ - 1, 1 ] ) {

			endCap( fb, V( sx * F.half, F.yc, F.z ), V( sx, 0, 0 ), Y, F.h, F.d );
			levelFoot( fb, sx * F.footX, F.z - 0.012, y0 );
			// transport wheel on two bracket plates bolted to the stabiliser front face
			const wz = F.z + F.d / 2 + 0.036, wy = 0.008 + F.wheelR, wx = sx * F.wheelX;
			for ( const s of [ - 1, 1 ] ) {

				const px = wx + s * ( F.wheelW / 2 + 0.006 );
				plate( fb, 'frame', [ [ - 0.004, - 0.024 ], [ 0.052, - 0.024 ], [ 0.052, 0.026 ], [ 0.03, 0.026 ], [ - 0.004, 0.012 ] ].map( ( [ a, b ] ) => [ a, b ] ), V( px - 0.002, F.yc, F.z + F.d / 2 - 0.004 ), Z, Y, X, 0.004, [ [ 0.036, wy - F.yc, 0.0055 ] ] );
				boltAt( V( px + s * 0.002, F.yc + 0.012, F.z + F.d / 2 + 0.008 ), V( s, 0, 0 ) );

			}

			const tyre = revX( [ [ F.wheelR - 0.008, - F.wheelW / 2 ], [ F.wheelR - 0.003, - F.wheelW / 2 ], [ F.wheelR, - F.wheelW / 2 + 0.004 ], [ F.wheelR, F.wheelW / 2 - 0.004 ], [ F.wheelR - 0.003, F.wheelW / 2 ], [ F.wheelR - 0.008, F.wheelW / 2 ] ], { segments: 36 } );
			fb.add( 'tyre', tyre, new THREE.Matrix4().makeTranslation( wx, wy, wz ) );
			const hubW = revX( [ [ 0.006, - F.wheelW / 2 - 0.002 ], [ 0.012, - F.wheelW / 2 - 0.002 ], [ 0.012, - F.wheelW / 2 + 0.003 ], [ F.wheelR - 0.008, - F.wheelW / 2 + 0.003 ], [ F.wheelR - 0.008, F.wheelW / 2 - 0.003 ], [ 0.012, F.wheelW / 2 - 0.003 ], [ 0.012, F.wheelW / 2 + 0.002 ], [ 0.006, F.wheelW / 2 + 0.002 ] ], { segments: 32 } );
			fb.add( 'plastic', hubW, new THREE.Matrix4().makeTranslation( wx, wy, wz ) );
			fb.add( 'axle', cylY( 0.0055, F.wheelW + 0.024, { seg: 12 } ), alongAxis( V( wx - F.wheelW / 2 - 0.012, wy, wz ), X ) );
			for ( const s of [ - 1, 1 ] ) fb.add( 'hw', hexNut( { acrossFlats: 0.013, height: 0.005, boreRadius: 0.0055 } ), alongAxis( V( wx + s * ( F.wheelW / 2 + 0.008 ), wy, wz ), V( s, 0, 0 ) ) );

		}

		const R = D.rear;
		tube( fb, 'frame', V( - R.half, R.yc, R.z ), X, Y, R.h, R.d, 2 * R.half );
		for ( const sx of [ - 1, 1 ] ) {

			endCap( fb, V( sx * R.half, R.yc, R.z ), V( sx, 0, 0 ), Y, R.h, R.d );
			levelFoot( fb, sx * R.footX, R.z, R.yc - R.h / 2 );

		}

		// centre foot box under the rear legs (runs into the rear stabiliser)
		const B = R.box;
		tube( fb, 'frame', V( 0, ( B.y0 + B.y1 ) / 2, B.z1 ), Z, X, 2 * B.half, B.y1 - B.y0, B.z0 - B.z1 );
		endCap( fb, V( 0, ( B.y0 + B.y1 ) / 2, B.z0 ), Z, X, 2 * B.half, B.y1 - B.y0 );
		levelFoot( fb, 0, B.z0 - 0.03, B.y0 );
		for ( const sx of [ - 1, 1 ] ) for ( const z of [ B.z0 - 0.07, B.z1 + 0.03 ] ) boltAt( V( sx * B.half, ( B.y0 + B.y1 ) / 2, z ), V( sx, 0, 0 ) );

	}

	// =================================================================================
	// front posts, fan hub plates, pivot bosses
	// =================================================================================
	const PO = D.post, F = D.front, HB = D.hub, PV = D.pivot;
	const postDir = PV.clone().sub( V( 0, F.yc + F.h / 2, F.z ) ).setX( 0 ).normalize();
	const stabTop = { point: V( 0, F.yc + F.h / 2, 0 ), normal: Y.clone() };
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * PO.x;
		const a = V( x, F.yc + F.h / 2 - 0.01, F.z - 0.004 );
		const pv = PV.clone().setX( x );
		const top = pv.clone().addScaledVector( postDir, PO.top );
		// start point back along the post so the stabiliser cut plane lands on its top face
		const start = pv.clone().addScaledVector( postDir, - ( pv.y - a.y ) / postDir.y );
		swept( fb, 'frame', [ start, top ], PO.w, PO.d, X, { cutStart: stabTop } );
		weld( fb, 'frame', pv, postDir.clone().negate(), X, PO.w, PO.d, stabTop );
		// rounded top cap (plastic) and the pivot boss through the post
		endCap( fb, top, postDir, X, PO.w, PO.d );
		fb.add( 'frame', revX( [ [ 0.0001, - 0.03 ], [ 0.027, - 0.03 ], [ 0.03, - 0.027 ], [ 0.03, 0.027 ], [ 0.027, 0.03 ], [ 0.0001, 0.03 ] ], { segments: 32 } ), new THREE.Matrix4().makeTranslation( x, pv.y, pv.z ) );
		// pivot axle (fixed): from the post out through the arm hub
		fb.add( 'axle', cylY( 0.0127, D.arm.hub[ 1 ] + 0.006 - 0.11, { seg: 24 } ), alongAxis( V( sx * 0.11, pv.y, pv.z ), V( sx, 0, 0 ) ) );
		fb.add( 'hw', hexNut( { acrossFlats: 0.028, height: 0.012, boreRadius: 0.0127 } ), alongAxis( V( sx * ( D.arm.hub[ 1 ] + 0.0005 ), pv.y, pv.z ), V( sx, 0, 0 ) ) );
		// fan hub plate + bearing housing + tensioner block
		const HP = D.hubPlate;
		fb.add( 'frame', revX( [ [ 0.0001, HP.x0 ], [ HP.r - 0.002, HP.x0 ], [ HP.r, HP.x0 + 0.002 ], [ HP.r, HP.x1 - 0.0015 ], [ HP.r - 0.0015, HP.x1 ], [ 0.0001, HP.x1 ] ].map( ( [ r, a ] ) => [ r, sx > 0 ? a : - a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 64 } ), new THREE.Matrix4().makeTranslation( 0, HB.y, HB.z ) );
		const bear = [ [ 0.0001, HP.x1 ], [ HP.bearingR, HP.x1 ], [ HP.bearingR, HP.x1 + 0.012 ], [ HP.bearingR - 0.006, HP.x1 + HP.bearingL ], [ 0.0001, HP.x1 + HP.bearingL ] ];
		fb.add( 'frame', revX( bear.map( ( [ r, a ] ) => [ r, sx * a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 36 } ), new THREE.Matrix4().makeTranslation( 0, HB.y, HB.z ) );
		for ( let k = 0; k < 3; k ++ ) {

			const a2 = ( k / 3 ) * Math.PI * 2 + 0.5;
			boltAt( V( sx * HP.x1, HB.y + 0.05 * Math.sin( a2 ), HB.z + 0.05 * Math.cos( a2 ) ), V( sx, 0, 0 ) );

		}

		// bolts from the hub plate into the post (two, along the post near its top)
		for ( const t of [ - 0.03, - 0.065 ] ) {

			const p = pv.clone().addScaledVector( postDir, t ).setX( sx * ( PO.x + PO.w / 2 ) );
			boltAt( p, V( sx, 0, 0 ) );

		}

		// belt tensioner (both hub plates): block + threaded rod + two nuts, forward-down of the hub
		const tc = V( sx * ( HP.x1 + 0.009 ), HB.y - 0.012, HB.z + 0.055 );
		fb.add( 'frame', G.createBevelBoxGeometry( { width: 0.018, height: 0.022, depth: 0.03, radius: 0.002 } ).translate( tc.x, tc.y, tc.z ) );
		fb.add( 'axle', cylY( 0.004, 0.06, { seg: 10 } ), alongAxis( V( tc.x, tc.y + 0.004, tc.z - 0.03 ), Z ) );
		for ( const dz of [ - 0.022, 0.02 ] ) fb.add( 'hw', hexNut( { acrossFlats: 0.011, height: 0.005, boreRadius: 0.004 } ), alongAxis( V( tc.x, tc.y + 0.004, tc.z + dz ), Z ) );

	}

	// =================================================================================
	// spine, arc band, console mast + console
	// =================================================================================
	const SP = D.spine;
	const spinePts = SP.pts.map( ( [ z, y ] ) => pz( z, y ) );
	swept( fb, 'frame', spinePts, SP.w, SP.d, X, { bend: SP.bend } );
	const BD = D.band;
	const bandPts = [];
	for ( let k = 0; k <= 30; k ++ ) {

		const ph = ( BD.phi0 + ( BD.phi1 - BD.phi0 ) * k / 30 ) * D2R;
		bandPts.push( V( 0, HB.y + BD.R * Math.sin( ph ), HB.z + BD.R * Math.cos( ph ) ) );

	}

	swept( fb, 'frame', bandPts, BD.w, BD.d, X );
	{

		// band top: bolted cap plate
		const ph = BD.phi1 * D2R, rd = V( 0, Math.sin( ph ), Math.cos( ph ) );
		const tng = V( 0, Math.cos( ph ), - Math.sin( ph ) ).negate(); // continues past the end (forward)
		endCap( fb, bandPts[ bandPts.length - 1 ], tng.clone().negate().negate(), X, BD.w, BD.d );
		const capC = HB.clone().addScaledVector( rd, BD.R + BD.d / 2 );
		plate( fb, 'frame', [ [ - 0.045, - BD.w / 2 - 0.003 ], [ 0.03, - BD.w / 2 - 0.003 ], [ 0.03, BD.w / 2 + 0.003 ], [ - 0.045, BD.w / 2 + 0.003 ] ], capC.clone().addScaledVector( tng, 0.0 ), tng, X, rd, 0.004 );
		boltAt( capC.clone().addScaledVector( rd, 0.004 ).addScaledVector( tng, - 0.03 ), rd );
		boltAt( capC.clone().addScaledVector( rd, 0.004 ).addScaledVector( tng, 0.015 ), rd );

	}

	const MA = D.mast;
	const mph = MA.phi * D2R;
	const m0 = HB.clone().addScaledVector( V( 0, Math.sin( mph ), Math.cos( mph ) ), BD.R );
	const mastPts = [ m0, pz( MA.pts[ 0 ][ 0 ], MA.pts[ 0 ][ 1 ] ), pz( MA.pts[ 1 ][ 0 ], MA.pts[ 1 ][ 1 ] ) ];
	swept( fb, 'frame', mastPts, MA.w, MA.d, X, { bend: 0.07 } );
	const mastEnd = mastPts[ 2 ], mastDir = mastPts[ 2 ].clone().sub( mastPts[ 1 ] ).normalize();
	endCap( fb, mastEnd, mastDir, X, MA.w, MA.d );
	{

		const CB = D.consoleBox;
		const tl = CB.tilt * D2R;
		const au = V( 0, Math.cos( tl ), Math.sin( tl ) ); // up the console (top leans forward)
		const nc = V( 0, Math.sin( tl ), - Math.cos( tl ) ); // screen normal (up and back, to the rider)
		const C = mastEnd.clone().addScaledVector( au, 0.045 ).addScaledVector( nc, MA.d / 2 + 0.012 + CB.t / 2 );
		fb.add( 'shroud', G.createBevelBoxGeometry( { width: CB.w, height: CB.h, depth: CB.t, radius: 0.009, segments: 5 } ), basis( C, X, au, nc ) );
		// bezel step + screen glass (blank, glossy) on the upper part of the face
		const face = C.clone().addScaledVector( nc, CB.t / 2 );
		fb.add( 'shroud', G.createBevelBoxGeometry( { width: CB.w - 0.012, height: CB.h * 0.62, depth: 0.003, radius: 0.0015 } ), basis( face.clone().addScaledVector( au, CB.h * 0.15 ), X, au, nc ) );
		fb.add( 'screen', G.createBevelBoxGeometry( { width: CB.w - 0.026, height: CB.h * 0.52, depth: 0.0024, radius: 0.0008 } ), basis( face.clone().addScaledVector( au, CB.h * 0.16 ).addScaledVector( nc, 0.0008 ), X, au, nc ) );
		// blank keypad under the screen (no legends): two stacked pills left, up / enter / down
		// in the middle, two pills + a round key right, one round key bottom left
		const key = ( du, dx, w, h, r ) => fb.add( 'plastic', G.createBevelBoxGeometry( { width: w, height: h, depth: 0.004, radius: r, segments: 2 } ), basis( face.clone().addScaledVector( au, du ).addScaledVector( X, dx ).addScaledVector( nc, 0.0015 ), X, au, nc ) );
		const ku = - CB.h * 0.25;
		for ( const k of [ 0, 1 ] ) key( ku + 0.012 - k * 0.026, - 0.034, 0.03, 0.018, 0.006 );
		for ( const k of [ - 1, 0, 1 ] ) key( ku - k * 0.022, 0, k ? 0.022 : 0.026, 0.014, 0.004 );
		for ( const k of [ 0, 1 ] ) key( ku + 0.014 - k * 0.024, 0.036, 0.026, 0.016, 0.005 );
		key( ku - 0.04, - 0.02, 0.012, 0.012, 0.0055 );
		key( ku - 0.036, 0.028, 0.012, 0.012, 0.0055 );
		// clamp block on the console back around the mast end, two screws
		const back = C.clone().addScaledVector( nc, - CB.t / 2 );
		fb.add( 'shroud', G.createBevelBoxGeometry( { width: 0.062, height: 0.07, depth: 0.014, radius: 0.003 } ), basis( back.clone().addScaledVector( au, - 0.045 ).addScaledVector( nc, - 0.006 ), X, au, nc ) );
		for ( const s of [ - 1, 1 ] ) boltAt( back.clone().addScaledVector( au, - 0.045 ).addScaledVector( X, s * 0.031 ), V( s, 0, 0 ) );
		root.userData.consoleCentre = C.clone();

	}

	// =================================================================================
	// drive housing (round, around the spindle) + neck shroud over the spine
	// =================================================================================
	const CR = D.crank, HS = D.housing, S = CR.S;
	{

		const h = HS.half, R = HS.R, c = HS.cover, ch = HS.coverH;
		const prof = [ [ 0.0001, - h - ch ], [ c - 0.004, - h - ch ], [ c, - h ], [ R - 0.013, - h ], [ R - 0.004, - h + 0.004 ], [ R, - h + 0.013 ], [ R, h - 0.013 ], [ R - 0.004, h - 0.004 ], [ R - 0.013, h ], [ c, h ], [ c - 0.004, h + ch ], [ 0.0001, h + ch ] ];
		fb.add( 'shroud', revX( prof, { segments: 72, crease: 35 } ), new THREE.Matrix4().makeTranslation( 0, S.y, S.z ) );
		// seam ring between the two shells
		fb.add( 'shroud', revX( [ [ R + 0.0015, - 0.003 ], [ R + 0.0015, 0.003 ] ], { segments: 72 } ), new THREE.Matrix4().makeTranslation( 0, S.y, S.z ) );
		for ( const sx of [ - 1, 1 ] ) for ( let k = 0; k < 8; k ++ ) {

			const a = ( k / 8 ) * Math.PI * 2 + 0.2;
			boltAt( V( sx * h, S.y + 0.118 * Math.sin( a ), S.z + 0.118 * Math.cos( a ) ), V( sx, 0, 0 ) );

		}

		// neck: extruded side profile (z, y) along X, concave front following the fan cage
		const pts = [ [ S.z + 0.02 - OZ, 0.425 ] ];
		const rArc = 0.392;
		for ( let k = 0; k <= 10; k ++ ) {

			const y = 0.425 - ( 0.425 - 0.235 ) * k / 10;
			const z = 0.341 - Math.sqrt( rArc * rArc - ( y - 0.518 ) ** 2 );
			pts.push( [ z, y ] );

		}

		pts.push( [ - 0.17, 0.16 ], [ - 0.2, 0.2 ] );
		const NH = D.neck.half;
		plate( fb, 'shroud', pts.map( ( [ z, y ] ) => [ z + OZ, y ] ), V( - NH, 0, 0 ), Z, Y, X, 2 * NH, [], 0.009, 8 );
		// top tray on the neck: raised rim + insert
		plate( fb, 'shroud', [ [ - 0.205, - 0.05 ], [ - 0.06, - 0.05 ], [ - 0.06, 0.05 ], [ - 0.205, 0.05 ] ].map( ( [ z, x ] ) => [ z + OZ, x ] ), V( 0, 0.425, 0 ), Z, X, Y, 0.006, [], 0.002 );
		plate( fb, 'metal', [ [ - 0.198, - 0.042 ], [ - 0.067, - 0.042 ], [ - 0.067, 0.042 ], [ - 0.198, 0.042 ] ].map( ( [ z, x ] ) => [ z + OZ, x ] ), V( 0, 0.4295, 0 ), Z, X, Y, 0.0022, [], 0.0008 );
		for ( const sx of [ - 1, 1 ] ) for ( const z of [ - 0.12, 0.0 ] ) boltAt( pz( z, 0.33, sx * NH ), V( sx, 0, 0 ) );

	}

	// spindle bearing caps on both housing faces
	for ( const sx of [ - 1, 1 ] ) fb.add( 'hw', revX( [ [ 0.0001, 0 ], [ 0.022, 0 ], [ 0.022, 0.002 ], [ 0.018, 0.0035 ], [ 0.0001, 0.0035 ] ].map( ( [ r, a ] ) => [ r, sx * a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 28 } ), new THREE.Matrix4().makeTranslation( sx * ( HS.half + HS.coverH ), S.y, S.z ) );

	// =================================================================================
	// seat sleeve, rear legs, gussets, pop-pin
	// =================================================================================
	const SE = D.seat;
	const ls = SE.lean * D2R;
	const uS = V( 0, Math.cos( ls ), Math.sin( ls ) ); // up the sleeve (leans forward)
	const fS = V( 0, - Math.sin( ls ), Math.cos( ls ) ); // sleeve front normal
	const sPt = ( s ) => SE.base.clone().addScaledVector( uS, s );
	{

		const SL = SE.sleeve;
		tube( fb, 'frame', sPt( SL.s0 ), uS, X, SL.w, SL.w, SL.s1 - SL.s0 );
		endCap( fb, sPt( SL.s0 ), uS.clone().negate(), X, SL.w, SL.w );
		// UHMW collar at the sleeve mouth
		const inner = SL.w - 2 * T11;
		fb.add( 'plastic', G.createTubeGeometry( { width: SL.w + 0.004, depth: SL.w + 0.004, length: 0.016, wall: ( SL.w + 0.004 - SE.post.w ) / 2 - 0.0004 } ), alongAxis( sPt( SL.s1 - 0.008 ), uS, X ) );
		void inner;
		// pop-pin on the sleeve rear face
		const pinAt = sPt( SL.pin ).addScaledVector( fS, - SL.w / 2 );
		fb.add( 'frame', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.01, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, fS.clone().negate() ) );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().addScaledVector( fS, - 0.01 ), dir: fS.clone().negate(), keys: { body: 'hw', knob: 'plastic' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) fb.add( k, g );
		pinBin.map.clear();
		// rear legs
		const L = D.legs;
		const footTop = { point: V( 0, D.rear.box.y1, 0 ), normal: Y.clone() };
		for ( const leg of [ L.l1, L.l2 ] ) {

			const a = pz( leg[ 0 ][ 0 ], leg[ 0 ][ 1 ] ), b = pz( leg[ 1 ][ 0 ], leg[ 1 ][ 1 ] );
			const dir = b.clone().sub( a ).normalize();
			swept( fb, 'frame', [ a.clone().addScaledVector( dir, - 0.02 ), b.clone().addScaledVector( dir, 0.02 ) ], L.w, L.d, X, { cutEnd: footTop } );
			weld( fb, 'frame', b, dir, X, L.w, L.d, footTop );

		}

		// gusset plates (both faces) at the spine / sleeve junction
		for ( const sx of [ - 1, 1 ] ) {

			const g = [ [ - 0.302, 0.235 ], [ - 0.16, 0.235 ], [ - 0.16, 0.305 ], [ - 0.28, 0.44 ], [ - 0.302, 0.44 ] ];
			plate( fb, 'frame', g.map( ( [ z, y ] ) => [ z + OZ, y ] ), V( sx * ( SP.w / 2 ), 0, 0 ), Z, Y, V( sx, 0, 0 ), 0.004, [ [ - 0.2 + OZ, 0.27, 0.011 ] ], 0.001 );
			boltAt( pz( - 0.2, 0.27, sx * ( SP.w / 2 + 0.004 ) ), V( sx, 0, 0 ) );

		}

	}

	// =================================================================================
	// fan cage (fixed): face rings, drum rings (merged), U spokes (instanced)
	// =================================================================================
	const CG = D.cage;
	const ringList = [];
	for ( const sx of [ - 1, 1 ] ) {

		for ( let r = CG.ringR0; r <= CG.ringR1 + 1e-6; r += CG.pitch ) ringList.push( { r, w: CG.wire, x: sx * CG.face } );
		ringList.push( { r: CG.edgeR, w: CG.edgeW, x: sx * ( CG.face - 0.003 ) } );

	}

	for ( let x = - CG.drumX; x <= CG.drumX + 1e-6; x += CG.drumPitch ) ringList.push( { r: CG.drumR, w: CG.wire, x } );
	const cageGroup = new THREE.Group();
	cageGroup.name = 'fan-cage';
	{

		const rings = finishTag( new THREE.Mesh( ringsGeometry( ringList, HB ) ), ...tags.cage );
		rings.name = 'fan cage rings';
		const spokeGeo = spokeGeometry( CG );
		const sp = finishTag( new THREE.InstancedMesh( spokeGeo, undefined, CG.spokes ), ...tags.cage );
		sp.name = 'fan cage spokes';
		const m = new THREE.Matrix4();
		for ( let k = 0; k < CG.spokes; k ++ ) sp.setMatrixAt( k, m.makeRotationX( ( k / CG.spokes ) * Math.PI * 2 + 0.07 ).setPosition( HB ) );
		sp.instanceMatrix.needsUpdate = true;
		sp.computeBoundingSphere();
		cageGroup.add( rings, sp );

	}

	root.add( cageGroup );

	// =================================================================================
	// fan (rotating): instanced blades, hub drum + axle
	// =================================================================================
	const FN = D.fan;
	const fanGroup = new THREE.Group();
	fanGroup.name = 'fan';
	fanGroup.position.copy( HB );
	{

		const bl = finishTag( new THREE.InstancedMesh( bladeGeometry( FN ), undefined, FN.blades ), ...tags.fan );
		bl.name = 'fan blades';
		const m = new THREE.Matrix4();
		for ( let k = 0; k < FN.blades; k ++ ) bl.setMatrixAt( k, m.makeRotationX( ( k / FN.blades ) * Math.PI * 2 ) );
		bl.instanceMatrix.needsUpdate = true;
		bl.computeBoundingSphere();
		const hb = new PartBin();
		const h = FN.hubHalf, r = FN.hubR;
		hb.add( 'fan', revX( [ [ FN.axleR + 0.001, - h ], [ r - 0.004, - h ], [ r, - h + 0.004 ], [ r, h - 0.004 ], [ r - 0.004, h ], [ FN.axleR + 0.001, h ] ], { segments: 48 } ) );
		for ( const s of [ - 1, 1 ] ) hb.add( 'fan', revX( [ [ FN.axleR + 0.001, - 0.002 ], [ r + 0.03, - 0.002 ], [ r + 0.03, 0.002 ], [ FN.axleR + 0.001, 0.002 ] ], { segments: 48 } ), new THREE.Matrix4().makeTranslation( s * ( h - 0.012 ), 0, 0 ) );
		hb.add( 'axle', cylY( FN.axleR, 2 * FN.axleHalf, { seg: 24 } ), alongAxis( V( - FN.axleHalf, 0, 0 ), X ) );
		for ( const s of [ - 1, 1 ] ) {

			hb.add( 'hw', hexNut( { acrossFlats: 0.024, height: 0.01, boreRadius: FN.axleR } ), alongAxis( V( s * ( D.hubPlate.x1 + D.hubPlate.bearingL ), 0, 0 ), V( s, 0, 0 ) ) );
			for ( let k = 0; k < 6; k ++ ) {

				const a = ( k / 6 ) * Math.PI * 2;
				hb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.01, height: 0.004 } ), onSurface( V( s * h, 0.045 * Math.sin( a ), 0.045 * Math.cos( a ) ), V( s, 0, 0 ) ) );

			}

		}

		fanGroup.add( bl, ...alias( hb, { axle: 'hw' } ).meshes( 'fan', tags ) );

	}

	root.add( fanGroup );
	// speed-dependent spin blur of the 12 vanes (no wagon-wheel strobing at speed)
	const spin = createSpinBlur( { frame: fanGroup, sources: [ fanGroup.getObjectByName( 'fan blades' ) ], order: FN.blades, tag: [ 'fan', { seed: 105, params: tags.fan[ 1 ].params } ], name: 'fan spin-blur', axis: 'x' } );

	// =================================================================================
	// crank (one rigid group at the spindle): spindle, two crank arms, two eccentric throws
	// =================================================================================
	const crankGroup = new THREE.Group();
	crankGroup.name = 'crank';
	crankGroup.position.copy( S );
	const pins = { left: {}, right: {} };
	const grips = { left: null, right: null }; // grip root (weld face) + tip per side, arm-local
	{

		const cb = new PartBin();
		cb.add( 'axle', cylY( CR.spindleR, 2 * ( CR.arm[ 1 ] + 0.001 ), { seg: 24 } ), alongAxis( V( - CR.arm[ 1 ] - 0.001, 0, 0 ), X ) );
		for ( const sx of [ - 1, 1 ] ) {

			const side = sx > 0 ? 'right' : 'left';
			const beta = ( CR.beta0 + ( sx > 0 ? 0 : 180 ) ) * D2R;
			const alpha = beta + M.delta * D2R;
			const dB = V( 0, Math.sin( beta ), Math.cos( beta ) ), nB = V( 0, Math.cos( beta ), - Math.sin( beta ) );
			const dA = V( 0, Math.sin( alpha ), Math.cos( alpha ) ), nA = V( 0, Math.cos( alpha ), - Math.sin( alpha ) );
			const [ a0, a1 ] = CR.arm;
			// crank arm: tapered stadium, 15 mm thick, spindle boss + pedal boss
			plate( cb, 'crank', stadium( CR.L, 0.024, 0.016 ), V( sx * a0, 0, 0 ), dB, nB, V( sx, 0, 0 ), a1 - a0, [], 0.002, 10 );
			cb.add( 'hw', capScrewHead( 0.012 ), alongAxis( V( sx * a1, 0, 0 ), V( sx, 0, 0 ) ) );
			const pedalPin = dB.clone().multiplyScalar( CR.L ).setX( sx * a1 );
			cb.add( 'crank', revX( [ [ 0.0001, 0 ], [ 0.0145, 0 ], [ 0.0145, 0.003 ], [ 0.0001, 0.003 ] ].map( ( [ r, a ] ) => [ r, sx * a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 24 } ), new THREE.Matrix4().makeTranslation( pedalPin.x, pedalPin.y, pedalPin.z ) );
			// eccentric throw (inside the crank arm, outside the housing) + its pin
			const E = D.ecc;
			plate( cb, 'link', stadium( M.e, 0.024, 0.016 ), V( sx * E.x[ 0 ], 0, 0 ), dA, nA, V( sx, 0, 0 ), E.x[ 1 ] - E.x[ 0 ], [], 0.0012, 10 );
			const eccPin = dA.clone().multiplyScalar( M.e );
			cb.add( 'axle', cylY( E.pinR, E.pin[ 1 ] - E.pin[ 0 ], { seg: 16 } ), alongAxis( eccPin.clone().setX( sx * E.pin[ 0 ] ), V( sx, 0, 0 ) ) );
			cb.add( 'hw', hexNut( { acrossFlats: 0.016, height: 0.003, boreRadius: E.pinR - 0.001 } ), alongAxis( eccPin.clone().setX( sx * ( D.link.x[ 1 ] + 0.0004 ) ), V( sx, 0, 0 ) ) );
			pins[ side ].ecc = eccPin.clone().setX( sx * ( D.link.x[ 0 ] + D.link.x[ 1 ] ) / 2 ); // crank-local
			pins[ side ].pedal = dB.clone().multiplyScalar( CR.L ).setX( sx * a1 );

		}

		crankGroup.add( ...alias( cb, { axle: 'crank' } ).meshes( 'crank', tags ) );

	}

	root.add( crankGroup );

	// =================================================================================
	// pedals (each its own group at the crank pin; level, slight natural tilt)
	// =================================================================================
	const pedals = {};
	for ( const sx of [ - 1, 1 ] ) {

		const side = sx > 0 ? 'right' : 'left';
		const g = new THREE.Group();
		g.name = `pedal-${side}`;
		const pb = new PartBin();
		const [ x0, x1 ] = CR.pedal;
		const xc = sx * ( x0 + x1 ) / 2, wx = x1 - x0;
		pb.add( 'axle', cylY( 0.0075, x0 - CR.arm[ 1 ] + 0.006, { seg: 16 } ), alongAxis( V( sx * ( CR.arm[ 1 ] - 0.002 ), 0, 0 ), V( sx, 0, 0 ) ) );
		pb.add( 'pedal', revX( [ [ 0.0001, x0 - 0.008 ], [ 0.012, x0 - 0.008 ], [ 0.013, x0 - 0.006 ], [ 0.013, x1 - 0.002 ], [ 0.0001, x1 - 0.002 ] ].map( ( [ r, a ] ) => [ r, sx * a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 20 } ) );
		// cage-style platform: two long side frames (front / back), inner + outer end plates, studs
		for ( const sz of [ - 1, 1 ] ) pb.add( 'pedal', G.createBevelBoxGeometry( { width: wx, height: 0.024, depth: 0.014, radius: 0.003, segments: 2 } ).translate( xc, 0, sz * 0.047 ) );
		for ( const xe of [ x0 + 0.006, x1 - 0.006 ] ) pb.add( 'pedal', G.createBevelBoxGeometry( { width: 0.012, height: 0.022, depth: 0.1, radius: 0.003, segments: 2 } ).translate( sx * xe, 0, 0 ) );
		pb.add( 'pedal', G.createBevelBoxGeometry( { width: wx - 0.02, height: 0.008, depth: 0.082, radius: 0.002, segments: 2 } ).translate( xc, 0, 0 ) );
		for ( const sz of [ - 1, 1 ] ) for ( const sy of [ - 1, 1 ] ) for ( let k = 0; k < 4; k ++ ) {

			const px = sx * ( x0 + 0.016 + k * ( wx - 0.032 ) / 3 );
			pb.add( 'hw', cylY( 0.0022, 0.004, { seg: 6 } ), alongAxis( V( px, sy * 0.012, sz * 0.047 ), V( 0, sy, 0 ) ) );

		}

		// toe strap across the pedal front half (nylon, rubber slot) + two buckles
		const strap = [];
		for ( let k = 0; k <= 12; k ++ ) {

			const a = Math.PI * k / 12;
			strap.push( V( xc - sx * Math.cos( a ) * ( wx / 2 - 0.004 ), 0.012 + 0.03 * Math.pow( Math.sin( a ), 0.7 ), 0.02 ) );

		}

		pb.add( 'rubber', createSweptTubeGeometry( { points: strap, width: 0.034, depth: 0.0035, side: Z, radius: 0.0012, cornerSegments: 2 } ) );
		for ( const e of [ 0, 12 ] ) pb.add( 'hw', G.createBevelBoxGeometry( { width: 0.006, height: 0.014, depth: 0.03, radius: 0.0015 } ).translate( strap[ e ].x, 0.016, 0.02 ) );
		g.add( ...alias( pb, { axle: 'hw' } ).meshes( `pedal ${side}`, tags ) );
		root.add( g );
		pedals[ side ] = g;

	}

	// =================================================================================
	// arms (each its own group at the pivot, built at the lever angle psiMin)
	// =================================================================================
	const AR = D.arm, RK = D.rocker;
	const arms = {};
	const psi0 = RK.psiMin * D2R;
	const leverDir = V( 0, Math.sin( psi0 ), - Math.cos( psi0 ) );
	for ( const sx of [ - 1, 1 ] ) {

		const side = sx > 0 ? 'right' : 'left';
		const g = new THREE.Group();
		g.name = `arm-${side}`;
		const P = PV.clone();
		g.position.copy( P );
		const ab = new PartBin();
		const at = ( p ) => p.clone();
		const pX = ( x, v ) => v.clone().setX( sx * x );
		// bearing hub on the pivot axle
		const [ h0, h1 ] = AR.hub;
		ab.add( 'arm', revX( [ [ 0.0128, h0 ], [ AR.hubR - 0.003, h0 ], [ AR.hubR, h0 + 0.003 ], [ AR.hubR, h1 - 0.003 ], [ AR.hubR - 0.003, h1 ], [ 0.0128, h1 ] ].map( ( [ r, a ] ) => [ r, sx * a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 40 } ), new THREE.Matrix4().makeTranslation( 0, P.y, P.z ) );
		// main tube: up and slightly back, splaying out to the bend, then back to the grip
		const lean = AR.lean * D2R;
		const up = V( 0, Math.cos( lean ), - Math.sin( lean ) );
		const B1 = P.clone().addScaledVector( up, AR.len ).setX( sx * AR.bendX );
		const gd = AR.gripDir * D2R;
		const back = V( 0, Math.sin( gd ), - Math.cos( gd ) );
		const G0 = B1.clone().addScaledVector( back, AR.rectLen ).setX( sx * AR.bendX );
		const tubePts = [ pX( AR.x0, P ), pX( AR.x0, P.clone().addScaledVector( up, 0.12 ) ), B1, G0 ];
		const path = swept( ab, 'arm', tubePts, AR.w, AR.d, X, { bend: 0.075 } );
		const tdir = G0.clone().sub( path[ path.length - 2 ] ).normalize(); // top section, rearward
		endCap( ab, G0, tdir, X, AR.w, AR.d );
		// grip: runs along X (outward), perpendicular to the arm; welded round stub + collar + rubber grip
		const out = V( sx, 0, 0 );
		const face = G0.clone().addScaledVector( tdir, - AR.gripAt ).setX( sx * ( AR.bendX + AR.w / 2 ) );
		const sr = AR.stubR, gr = AR.gripR;
		// steel stub (1.25 in round) let into the tube face, fillet weld bead around its root
		ab.add( 'arm', G.revolveProfile( [ [ 0.0001, - 0.006 ], [ sr, - 0.006 ], [ sr, 0.014 ], [ 0.0001, 0.014 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( face, out ) );
		ab.add( 'arm', G.revolveProfile( [ [ sr - 0.0005, 0 ], [ sr + 0.0048, 0 ], [ sr + 0.0034, 0.0016 ], [ sr + 0.0017, 0.0034 ], [ sr - 0.0005, 0.0048 ] ], { segments: 28, closed: true, creaseAngle: 60 } ), alongAxis( face, out ) );
		// collar (ferrule) the rubber grip butts against
		ab.add( 'arm', G.revolveProfile( [ [ sr - 0.001, 0.010 ], [ 0.0235, 0.010 ], [ 0.0245, 0.012 ], [ 0.0245, 0.024 ], [ 0.0235, 0.026 ], [ sr - 0.001, 0.026 ] ], { segments: 32, closed: true, creaseAngle: 40 } ), alongAxis( face, out ) );
		// rubber grip with a ribbed body, a flared lip and a domed end cap
		const gStart = face.clone().addScaledVector( out, 0.026 );
		const gripProf = [ [ 0.0001, 0 ], [ gr - 0.0015, 0 ], [ gr, 0.002 ] ];
		for ( let k = 1; k < 14; k ++ ) gripProf.push( [ gr + ( k % 2 ? 0.0006 : 0 ), 0.004 + k * ( AR.gripLen - 0.018 ) / 14 ] );
		gripProf.push( [ gr, AR.gripLen - 0.012 ], [ gr + 0.0012, AR.gripLen - 0.006 ], [ gr * 0.7, AR.gripLen + 0.002 ], [ 0.0001, AR.gripLen + 0.003 ] );
		ab.add( 'grip', G.revolveProfile( gripProf, { segments: 32, creaseAngle: 50 } ), alongAxis( gStart, out ) );
		grips[ side ] = { root: face.clone().sub( P ), tip: gStart.clone().addScaledVector( out, AR.gripLen + 0.003 ).sub( P ) }; // arm-local
		// lower lever (rocker) to the link pin, tip box, inward pin
		const L0 = pX( RK.x, P ), L1 = pX( RK.x, P.clone().addScaledVector( leverDir, RK.len ) );
		swept( ab, 'arm', [ L0, L1 ], RK.w, RK.d, X );
		endCap( ab, L1, leverDir, X, RK.w, RK.d );
		const R0 = P.clone().addScaledVector( leverDir, RK.r ).setX( 0 );
		const nL = V( 0, Math.cos( psi0 ), Math.sin( psi0 ) ); // lever up-normal
		ab.add( 'arm', G.createBevelBoxGeometry( { width: RK.w + 0.008, height: RK.d + 0.008, depth: 0.05, radius: 0.004 } ), basis( pX( RK.x, R0 ), X, nL, leverDir.clone().negate() ) );
		const [ q0, q1 ] = RK.pin;
		ab.add( 'axle', cylY( RK.pinR, q1 - q0, { seg: 16 } ), alongAxis( pX( q0, R0 ), V( sx, 0, 0 ) ) );
		ab.add( 'hw', revX( [ [ RK.pinR - 0.0005, 0 ], [ RK.pinR + 0.0025, 0 ], [ RK.pinR + 0.0025, 0.0015 ], [ RK.pinR - 0.0005, 0.0015 ] ].map( ( [ r, a ] ) => [ r, sx * a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 16 } ), new THREE.Matrix4().makeTranslation( sx * q0, R0.y, R0.z ) );
		ab.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.016, height: 0.006 } ), alongAxis( pX( RK.x + RK.w / 2 + 0.004, R0 ), V( sx, 0, 0 ) ) );
		pins[ side ].rocker = R0.clone().setX( sx * ( D.link.x[ 0 ] + D.link.x[ 1 ] ) / 2 ).sub( P ); // arm-local
		// foot-peg stub (down and forward from the pivot) + knurled peg pointing out
		const sd = V( 0, AR.stub.dir[ 1 ], AR.stub.dir[ 0 ] ).normalize();
		const s1 = P.clone().addScaledVector( sd, AR.stub.len );
		swept( ab, 'arm', [ pX( AR.x0, P ), pX( AR.x0, s1 ) ], 0.04, 0.05, X );
		endCap( ab, pX( AR.x0, s1 ), sd, X, 0.04, 0.05 );
		const PG = AR.peg;
		const pegC = s1.clone().addScaledVector( sd, - 0.022 );
		const pegProf = [ [ 0.0001, 0 ], [ PG.r - 0.002, 0 ], [ PG.r, 0.003 ] ];
		for ( let k = 1; k < 16; k ++ ) pegProf.push( [ PG.r - ( k % 2 ? 0.0009 : 0 ), 0.006 + k * ( PG.x[ 1 ] - PG.x[ 0 ] - 0.016 ) / 16 ] );
		pegProf.push( [ PG.r, PG.x[ 1 ] - PG.x[ 0 ] - 0.006 ], [ PG.r - 0.003, PG.x[ 1 ] - PG.x[ 0 ] ], [ 0.0001, PG.x[ 1 ] - PG.x[ 0 ] ] );
		ab.add( 'peg', G.revolveProfile( pegProf, { segments: 28, creaseAngle: 50 } ), alongAxis( pX( PG.x[ 0 ], pegC ), V( sx, 0, 0 ) ) );
		ab.add( 'hw', capScrewHead( 0.01 ), alongAxis( pX( PG.x[ 1 ], pegC ), V( sx, 0, 0 ) ) );
		// hub end cap bolt
		ab.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.019, height: 0.007 } ), alongAxis( V( sx * ( h1 + 0.012 + 0.0005 ), P.y, P.z ), V( sx, 0, 0 ) ) );
		void at;
		for ( const m of alias( ab, { axle: 'hw' } ).meshes( `arm ${side}`, tags ) ) {

			m.geometry.translate( - P.x, - P.y, - P.z );
			m.geometry.computeBoundingBox();
			m.geometry.computeBoundingSphere();
			g.add( m );

		}

		root.add( g );
		arms[ side ] = g;

	}

	// =================================================================================
	// links (each its own group at the eccentric pin; bar along local +Z, length Lc)
	// =================================================================================
	const links = {};
	for ( const sx of [ - 1, 1 ] ) {

		const side = sx > 0 ? 'right' : 'left';
		const g = new THREE.Group();
		g.name = `link-${side}`;
		const lb = new PartBin();
		const LK = D.link, Lc = M.Lc;
		const shape = stadium( Lc, LK.eye, LK.eye );
		plate( lb, 'link', shape, V( sx * LK.x[ 0 ], 0, 0 ), Z, Y, V( sx, 0, 0 ), LK.x[ 1 ] - LK.x[ 0 ], [ [ 0, 0, D.ecc.pinR + 0.0006 ], [ Lc, 0, RK.pinR + 0.0006 ] ], 0.0012, 12 );
		// bearing bushes at both eyes (proud both faces)
		for ( const zc of [ 0, Lc ] ) lb.add( 'axle', revX( [ [ D.ecc.pinR + 0.0006, LK.x[ 0 ] - 0.0015 ], [ D.ecc.pinR + 0.006, LK.x[ 0 ] - 0.0015 ], [ D.ecc.pinR + 0.006, LK.x[ 1 ] + 0.0015 ], [ D.ecc.pinR + 0.0006, LK.x[ 1 ] + 0.0015 ] ].map( ( [ r, a ] ) => [ r, sx * a ] ).map( ( p, i, arr ) => sx > 0 ? p : arr[ arr.length - 1 - i ] ), { segments: 20, closed: true } ), new THREE.Matrix4().makeTranslation( 0, 0, zc ) );
		// stiffening rib on the outer face
		lb.add( 'link', G.createBevelBoxGeometry( { width: 0.003, height: 0.01, depth: Lc - 0.06, radius: 0.001 } ).translate( sx * ( LK.x[ 1 ] + 0.0015 ), 0, Lc / 2 ) );
		g.add( ...alias( lb, { axle: 'link' } ).meshes( `link ${side}`, tags ) );
		root.add( g );
		links[ side ] = g;

	}

	// =================================================================================
	// seat: post (moves with the hole) carrying the rail; saddle slider (moves along the rail)
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	const saddleGroup = new THREE.Group();
	saddleGroup.name = 'saddle';
	const SD = SE.saddle;
	const sad = saddleGeometries( SD );
	const saddleMaxY = Math.max( ...Array.from( { length: 41 }, ( _, i ) => sad.Yc( i / 40 ) + sad.H( i / 40 ) ) );
	// post top (rail bottom) at hole 1 sits `post1` above the sleeve mouth (axis distance)
	const sTop = ( k ) => SE.sleeve.s1 + SE.post1 + ( k - 1 ) * SE.pitch;
	const postTop1 = sPt( sTop( 1 ) );
	{

		const sb = new PartBin();
		const PW = SE.post.w;
		tube( sb, 'metal', postTop1.clone().addScaledVector( uS, - SE.post.len ), uS, X, PW, PW, SE.post.len );
		endCap( sb, postTop1.clone().addScaledVector( uS, - SE.post.len ), uS.clone().negate(), X, PW, PW );
		// pop-pin holes on the rear face: hole k lines up with the pin at hole k
		for ( let k = 1; k <= SE.holes; k ++ ) {

			const d = sTop( k ) - SE.sleeve.pin; // below the post top
			const hp = postTop1.clone().addScaledVector( uS, - d ).addScaledVector( fS, - PW / 2 - 0.0002 );
			sb.add( 'plastic', G.createChamferedCylinderGeometry( { radius: 0.0055, length: 0.0012, chamfer: 0.0003, center: false, segments: 16 } ), alongAxis( hp, fS.clone().negate() ) );

		}

		// rail welded on the post top (horizontal, from the post front to the rear)
		const RL = SE.rail;
		const railY = postTop1.y + RL.h / 2;
		const railFront = postTop1.z + PW / 2 + 0.004;
		root.userData.railFront0 = railFront;
		sb.add( 'metal', G.createBevelBoxGeometry( { width: RL.w, height: RL.h, depth: RL.len, radius: 0.002 } ).translate( 0, railY, railFront - RL.len / 2 ) );
		weld( sb, 'metal', V( 0, postTop1.y, postTop1.z ), uS, X, PW, PW, { point: V( 0, postTop1.y, 0 ), normal: Y.clone() } );
		// saddle carriage: slider sleeve, lock knob underneath, clamp, saddle
		const SLd = SE.slider;
		const sb2 = new PartBin();
		const slZ = railFront - SLd.len / 2; // slider centre at stop 1 (front flush with the rail front)
		// sliding box: an inverted channel (top + two sides, open below so it straddles the post)
		const wl = SLd.wall;
		sb2.add( 'metal', G.createBevelBoxGeometry( { width: SLd.w, height: wl * 2, depth: SLd.len, radius: wl * 0.9, segments: 2 } ).translate( 0, railY + SLd.h / 2 - wl, slZ ) );
		for ( const s of [ - 1, 1 ] ) sb2.add( 'metal', G.createBevelBoxGeometry( { width: wl * 2, height: SLd.h, depth: SLd.len, radius: wl * 0.9, segments: 2 } ).translate( s * ( SLd.w / 2 - wl ), railY, slZ ) );
		// nylon guide pads inside the box (ride on the rail sides)
		for ( const s of [ - 1, 1 ] ) for ( const dz of [ - 1, 1 ] ) sb2.add( 'plastic', G.createBevelBoxGeometry( { width: ( SLd.w - RL.w ) / 2 - wl * 2 - 0.0005, height: 0.02, depth: 0.03, radius: 0.001, segments: 1 } ).translate( s * ( RL.w / 2 + ( ( SLd.w - RL.w ) / 2 - wl * 2 ) / 2 + 0.0002 ), railY, slZ + dz * ( SLd.len / 2 - 0.025 ) ) );
		// lock-knob bracket bridging the sides under the rail, at the rear of the box
		sb2.add( 'metal', G.createBevelBoxGeometry( { width: SLd.w, height: 0.004, depth: 0.04, radius: 0.0015 } ).translate( 0, railY - SLd.h / 2 + 0.002, slZ - SLd.len / 2 + 0.03 ) );
		// scale ticks (engraved look: thin dark bars), no numbers
		for ( const s of [ - 1, 1 ] ) for ( let k = 0; k < SE.fore.n; k ++ ) sb2.add( 'plastic', G.createBevelBoxGeometry( { width: 0.0008, height: k % 2 ? 0.010 : 0.016, depth: 0.0012, radius: 0.0002, segments: 1 } ).translate( s * ( SLd.w / 2 + 0.0002 ), railY + 0.012, slZ + 0.05 - k * SE.fore.pitch ) );
		const knobZ = slZ - SLd.len / 2 + 0.03;
		sb2.add( 'hw', cylY( 0.006, 0.03, { seg: 14 } ), new THREE.Matrix4().makeTranslation( 0, railY - SLd.h / 2 - 0.03, knobZ ) );
		sb2.add( 'plastic', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.012, 0 ], [ 0.016, 0.006 ], [ 0.017, 0.024 ], [ 0.014, 0.03 ], [ 0.007, 0.032 ], [ 0.0001, 0.032 ] ], { segments: 10, creaseAngle: 30 } ), new THREE.Matrix4().makeTranslation( 0, railY - SLd.h / 2 - 0.06, knobZ ) );
		sb2.add( 'hw', hexNut( { acrossFlats: 0.016, height: 0.006, boreRadius: 0.006 } ), new THREE.Matrix4().makeTranslation( 0, railY - SLd.h / 2 - 0.0065, knobZ ) );
		// saddle clamp: post stub + clamp block + rails under the saddle
		const sadZ = railFront - SD.back; // saddle centre at stop 1
		const slTop = railY + SLd.h / 2;
		sb2.add( 'crank', cylY( 0.011, SD.clamp * 0.6, { seg: 20 } ), new THREE.Matrix4().makeTranslation( 0, slTop, sadZ ) );
		sb2.add( 'crank', G.createBevelBoxGeometry( { width: 0.05, height: 0.022, depth: 0.03, radius: 0.004 } ).translate( 0, slTop + SD.clamp * 0.6, sadZ ) );
		for ( const s of [ - 1, 1 ] ) sb2.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.012, height: 0.005 } ).applyMatrix4( alongAxis( V( s * 0.025, slTop + SD.clamp * 0.6, sadZ ), V( s, 0, 0 ) ) ) );
		for ( const s of [ - 1, 1 ] ) {

			const rp = [ V( s * 0.022, slTop + SD.clamp - 0.004, sadZ + 0.09 ), V( s * 0.024, slTop + SD.clamp - 0.012, sadZ + 0.03 ), V( s * 0.024, slTop + SD.clamp - 0.012, sadZ - 0.05 ), V( s * 0.034, slTop + SD.clamp - 0.002, sadZ - 0.1 ) ];
			sb2.add( 'axle', roundTubeGeometry( bentPath( rp, 0.02, 6 ), 0.0035, 10 ) );

		}

		const sm = new THREE.Matrix4().makeTranslation( 0, slTop + SD.clamp, sadZ );
		sad.top.applyMatrix4( sm );
		sad.shell.applyMatrix4( sm );
		sad.stitch.applyMatrix4( sm );
		sb2.add( 'saddle', sad.top );
		sb2.add( 'plastic', sad.shell );
		sb2.add( 'stitch', sad.stitch );
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );
		for ( const m of alias( sb2, { axle: 'crank', hw: 'crank' } ).meshes( 'saddle', tags ) ) saddleGroup.add( m );
		root.userData.saddleTop1 = slTop + SD.clamp + saddleMaxY;

	}

	seatGroup.add( saddleGroup );
	root.add( seatGroup );

	// =================================================================================
	// static frame meshes + instanced frame bolts
	// =================================================================================
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of alias( fb, { tyre: 'rubber', metal: 'shroud' } ).meshes( 'frame', tags ) ) frame.add( m );
	{

		const head = buttonHead( 0.009 );
		const im = finishTag( new THREE.InstancedMesh( head, undefined, frameBolts.length ), ...tags.hw );
		im.name = 'frame bolts';
		frameBolts.forEach( ( m, i ) => im.setMatrixAt( i, m ) );
		im.instanceMatrix.needsUpdate = true;
		im.computeBoundingSphere();
		frame.add( im );

	}

	root.add( frame );
	root.traverse( ( m ) => {

		if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

	} );

	// =================================================================================
	// mechanism + live state
	// =================================================================================
	const st = { crank: wrap01( o.crank ), cadence: Number( o.cadence ) || DEFAULTS.cadence, seatHeight: SE.def, seatFore: SE.fore.def, beta: {}, psi: {}, spinBlur: 'auto', moving: false };
	// spin blur: 'auto' engages once the crank or cadence is changed live (the bike is running); a still
	// built at any cadence keeps crisp vanes. Pure function of ( cadence, engaged ).
	const spinActive = () => st.spinBlur === 'on' || ( st.spinBlur === 'auto' && st.moving );
	const spinUpdate = () => spin.update( ( st.cadence / 60 ) * FAN_RATIO, spinActive() );
	const Sz = S.z, Sy = S.y, Pz = PV.z, Py = PV.y;
	/** Rocker pin solution for an eccentric angle (deg): returns psi (deg). */
	const solve = ( alphaDeg ) => {

		const a = alphaDeg * D2R;
		const ez = Sz + M.e * Math.cos( a ), ey = Sy + M.e * Math.sin( a );
		const dz = Pz - ez, dy = Py - ey, d = Math.hypot( dz, dy );
		const uz = dz / d, uy = dy / d;
		const along = ( M.Lc * M.Lc - M.r * M.r + d * d ) / ( 2 * d );
		const h = Math.sqrt( Math.max( 0, M.Lc * M.Lc - along * along ) );
		// the solution on the upper side of the line E -> P (n = u rotated +90 deg in (z, y))
		const rz = ez + along * uz - h * uy, ry = ey + along * uy + h * uz;
		return { psi: Math.atan2( ry - Py, - ( rz - Pz ) ) / D2R, ez, ey, rz, ry };

	};

	const setCrank = ( p ) => {

		const w = wrap01( p );
		if ( w !== st.crank ) st.moving = true;
		st.crank = w;
		spinUpdate();
		const th = st.crank * Math.PI * 2;
		crankGroup.rotation.set( th, 0, 0 );
		fanGroup.rotation.set( th * FAN_RATIO, 0, 0 );
		for ( const sx of [ - 1, 1 ] ) {

			const side = sx > 0 ? 'right' : 'left';
			const beta = CR.beta0 + ( sx > 0 ? 0 : 180 ) - st.crank * 360;
			const sol = solve( beta + M.delta );
			st.beta[ side ] = ( ( beta % 360 ) + 360 ) % 360;
			st.psi[ side ] = sol.psi;
			arms[ side ].rotation.set( ( sol.psi - RK.psiMin ) * D2R, 0, 0 );
			const g = links[ side ];
			g.position.set( 0, sol.ey, sol.ez );
			g.rotation.set( - Math.atan2( sol.ry - sol.ey, sol.rz - sol.ez ), 0, 0 );
			const b = beta * D2R;
			const pd = pedals[ side ];
			pd.position.set( 0, Sy + CR.L * Math.sin( b ), Sz + CR.L * Math.cos( b ) );
			pd.rotation.set( - 7 * D2R * Math.cos( b ) + 4 * D2R, 0, 0 );

		}

		return report();

	};

	const setSeatHeight = ( k ) => {

		st.seatHeight = clamp( Math.round( Number( k ) || SE.def ), 1, SE.holes );
		seatGroup.position.copy( uS ).multiplyScalar( ( st.seatHeight - 1 ) * SE.pitch );
		return report();

	};

	const setSeatFore = ( f ) => {

		st.seatFore = clamp( Math.round( Number( f ) || SE.fore.def ), 1, SE.fore.n );
		saddleGroup.position.set( 0, 0, - ( st.seatFore - 1 ) * SE.fore.pitch );
		return report();

	};

	const setCadence = ( v ) => {

		const c = clamp( Number( v ) || 0, 0, 200 );
		if ( c !== st.cadence ) st.moving = true;
		st.cadence = c;
		spinUpdate();
		return report();

	};

	function report() {

		root.userData.state = {
			crank: st.crank, cadence: st.cadence, seatHeight: st.seatHeight, seatFore: st.seatFore,
			beta: { ...st.beta }, psi: { ...st.psi }, fanTurns: st.crank * FAN_RATIO,
			saddleTop: root.userData.saddleTop1 + ( st.seatHeight - 1 ) * SE.pitch * uS.y,
			spin: { mode: st.spinBlur, engaged: st.moving, ...spin.state },
		};
		return root.userData.state;

	}

	root.userData.setCrank = setCrank;
	root.userData.setCadence = setCadence;
	root.userData.setSeatHeight = setSeatHeight;
	root.userData.setSeatFore = setSeatFore;
	root.userData.setSpinBlur = ( mode ) => {

		st.spinBlur = mode === true || mode === 'on' ? 'on' : mode === false || mode === 'off' ? 'off' : 'auto';
		spinUpdate();
		return report();

	};

	root.userData.spinBlur = spin;
	root.userData.solveRocker = solve;
	st.spinBlur = o.spinBlur === true || o.spinBlur === 'on' ? 'on' : o.spinBlur === false || o.spinBlur === 'off' ? 'off' : 'auto';
	setSeatHeight( o.seatHeight );
	setSeatFore( o.seatFore );
	setCadence( o.cadence );
	setCrank( o.crank );
	st.moving = false; // the build itself is not motion
	spinUpdate();
	report();

	root.userData.mech = { ...M, fanRatio: FAN_RATIO, pivot: PV.clone(), spindle: S.clone(), hub: HB.clone(), psiMin: RK.psiMin, psiMax: RK.psiMax, beta0: CR.beta0 };
	root.userData.pins = pins;
	root.userData.grips = grips;
	root.userData.parts = { frame, cage: cageGroup, fan: fanGroup, crank: crankGroup, pedals, arms, links, seat: seatGroup, saddle: saddleGroup };
	root.userData.seatAxis = { base: SE.base.clone(), dir: uS.clone(), front: fS.clone(), sleeve: { ...SE.sleeve }, postLen: SE.post.len, postTop: ( k ) => sTop( k ), pitch: SE.pitch };
	root.userData.dims = D;
	root.userData.options = { ...o };
	return initFinish( root, meta, options.finish );

}
