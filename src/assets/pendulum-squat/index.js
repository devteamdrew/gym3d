// Plate-loaded pendulum squat, in the style of a commercial pendulum squat.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the stop-post end; Y up, metres; +X = right seen from the
// front). The user stands on the platform at the rear, FACING the tower, back against the pad:
//   BASE      3x3 floor rails: two side rails under the tower (x = +-0.43) with a rear, a front-of-tower
//             and an under-platform cross rail; two front rails (x = +-0.29) running forward to a front
//             cross rail; 6 feet (plate + rubber pad).
//   TOWER     two rear uprights (z = -0.92) carrying the pillow blocks and the 1.5 in pivot shaft on top,
//             two front uprights (z = -0.12), three 2x3 side rungs per side + a gusset, rear cross ties,
//             a front diagonal and a rear kick brace per side, 4 storage horns (2 per rear upright,
//             pointing out), band pegs on the right front upright, a tail catcher behind the tower
//             (rubber bumper under the tail = the TOP stop).
//   ARM       one black 3x5 slab through the pivot (shared lever-arm.js frame + rig): hub tube with
//             cheek plates, a tail box behind the pivot with the vertical tail horn (counterweight),
//             V hanger plates at the front end down to a 4x4 crossbar holding the round horn bar (two
//             Olympic carriage horns), a spine with the back pad, two yoke legs with the shoulder pads
//             and D grab handles.
//   PLATFORM  diamond-plate foot platform (fixed) sloping up towards the tower on runners, a rear hinge
//             on the lower rear cross tie and front adjuster plates with 4 holes (pin in hole 2).
//   STOP POST telescoping post on the right front rail: grey 3x3 sleeve, black 2.5x2.5 inner post with 6
//             holes, pull pin, saddle bracket with a rubber top; the horn bar rests on it (the BOTTOM /
//             rest stop). Holes 1 (lowest) .. 6 (highest).
//
// Live (no rebuild): userData.setSwing( s ) (0 = standing / top stop, 1 = bottom = resting on the stop
// post), setStopHole( 1..6 ). userData.state = { swing, u, angle, barAngle, contact, stopHole, barY }.
// userData.rig = the lever rig (one arm 'pendulum', u 0 = on the post, 1 = on the top stop).
// Plate anchors: userData.anchors.plateHorns (carriage-left / -right + tail: kind 'arm', parent
// 'arm-pendulum', live; storage-left|right-1|2: kind 'storage'). Build options `load`
// ('none' | 'working' | 'max') and `storage` (bool), real iron-plates via _shared/plate-loading.js.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import {
	PartBin, leverFrame, binMeshes, alongAxis, addMember, addRoundBar, addPlateHorn,
	addStopBumper, addPopPin, createLeverRig, armMounts,
} from '../_shared/lever-arm.js';
import { boxAt, cylY } from '../_shared/linear-carriage.js';
import { loadPlates, hornMounts } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const T7 = 0.1793 * I; // 7 gauge (published: "7 gauge uprights")
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). OFFICIAL / EST tags: */
export const DIM = ( () => {

	const overall = { depth: 99 * I, width: 60.2 * I, height: 79 * I };
	const floor = { pad: 0.006, plate: 0.375 * I, foot: 0.115 };
	floor.y = floor.pad + floor.plate;
	const rail = { s: 3 * I };
	rail.top = floor.y + rail.s;
	const zFoot = overall.depth / 2 - floor.foot / 2; // foot centres front and rear
	const base = { sideX: 0.43, frontX: 0.29, rearZ: - zFoot, towerZ: - 0.12, platZ: - 0.36, frontZ: zFoot, frontHalf: 0.40, frontFootX: 0.36 };
	const tower = { x: 0.43, rearZ: - 0.92, frontZ: - 0.12, up: 3 * I, frontTop: 1.45, pegTop: 1.88, pegs: [ 1.70, 1.82 ], rungs: [ 0.52, 0.98, 1.42 ], rung: { w: 2 * I, h: 3 * I }, ties: [ 0.39, 1.47 ], tie: { w: 2 * I, h: 3 * I } };
	const pivot = { y: 1.66, z: tower.rearZ, shaftD: 1.5 * I, shaftX: 0.51, block: { w: 0.09, h: 0.09, d: 0.12, flange: 0.0125, flangeD: 0.20 }, cap: 0.375 * I };
	tower.rearTop = pivot.y - pivot.block.h / 2 - pivot.block.flange - pivot.cap;
	const hub = { od: 3 * I, x: 0.3795, washer: [ 0.3800, 0.3848 ] };
	// arm: R = pivot -> horn-bar axis; the slab runs through the pivot to the hanger point A above the bar
	const arm = { R: 1.55, w: 3 * I, d: 5 * I, tail: - 0.32, hangerS: 0.23, endPast: 0.05, topBarDeg: 2 };
	// stop post holes: horn-bar centre height at hole 1..6 (resting on the saddle)
	const holes = { count: 6, pitch: 2.5 * I, bar1: 0.90, def: 3 };
	holes.barY = Array.from( { length: holes.count }, ( _, i ) => holes.bar1 + i * holes.pitch );
	holes.deg = holes.barY.map( ( y ) => Math.asin( ( pivot.y - y ) / arm.R ) / D2R );
	holes.barZ = holes.deg.map( ( d ) => pivot.z + arm.R * Math.cos( d * D2R ) );
	const bar = { r: 1.25 * I, end: 0.345, cross: { s: 4 * I, half: 0.21 } };
	const horn = { length: 0.30, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.02, flange: { size: 0.095, thickness: 0.375 * I } };
	const tailBox = { r: [ - 0.33, - 0.08 ], w: 0.13, d: 0.165 };
	const tailHorn = { r: - 0.15, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.018, flange: { size: 0.095, thickness: 0.375 * I } };
	const storage = { y: [ 0.50, 1.28 ], sleeveD: 0.0485, collar: { diameter: 0.10, thickness: 0.012 }, cap: 0.018, flange: { size: 0.09, thickness: 0.375 * I } };
	storage.face = tower.x + tower.up / 2;
	storage.length = overall.width / 2 - storage.face - storage.flange.thickness - storage.collar.thickness - storage.cap;
	// pad frame (at the default rest): back pad leaning `lean` deg (top towards +Z), cushion towards -Z
	const pad = { lean: 18, w: 0.27, s: [ - 0.78, 0.13 ], t: 0.08, spine: 2 * I, plate: 0.006, pan: 0.032 };
	const shoulder = { x: 0.175, w: 0.15, n: [ 0.20, 0.42 ], t: 0.085, legS: 0.03, legN: [ 0.0508, 0.44 ], leg: 2 * I };
	const handle = { r: 0.5 * I, gripR: 0.0165 };
	// platform (fixed): top surface from the high rear edge down `angle` deg towards the front
	const platform = { w: 0.762, len: 0.78, angle: 27, highZ: - 0.80, lowY: 0.18, t: 0.25 * I, runnerX: 0.30, runner: 2 * I };
	platform.highY = platform.lowY + platform.len * Math.sin( platform.angle * D2R );
	// stop post: grey sleeve on the right front rail, black inner post, saddle on top
	const post = { x: 0.29, sleeve: { s: 3 * I, top: 0.60 }, inner: { s: 2.5 * I, len: 0.72 }, pinY: 0.56, saddle: { w: 0.06, len: 0.20, plate: 0.375 * I, rubber: 0.012 } };
	post.z = ( holes.barZ[ 0 ] + holes.barZ[ holes.count - 1 ] ) / 2;
	post.saddleY = holes.barY.map( ( y ) => y - bar.r ); // rubber top at each hole
	post.innerTop = post.saddleY.map( ( y ) => y - post.saddle.rubber - post.saddle.plate );
	post.holeS = Array.from( { length: holes.count }, ( _, i ) => post.pinY - ( post.innerTop[ 0 ] - post.inner.len ) - i * holes.pitch );
	const catcher = { r: [ - 0.30, - 0.19 ], t: 0.045, th: 0.022, back: 0.008 };
	return { overall, floor, rail, base, tower, pivot, hub, arm, holes, bar, horn, tailBox, tailHorn, storage, pad, shoulder, handle, platform, post, catcher };

} )();

export const DEFAULTS = { swing: 1, stopHole: DIM.holes.def, load: 'none', storage: false, wear: 0.1 };

/** Preview loads (lb) per horn. */
export const LOADS = {
	none: null,
	working: { 'carriage-left': [ 45, 45 ], 'carriage-right': [ 45, 45 ], tail: [ 25 ] },
	max: { 'carriage-left': Array( 6 ).fill( 45 ), 'carriage-right': Array( 6 ).fill( 45 ), tail: Array( 3 ).fill( 45 ) },
};
export const STORAGE_MIX = { 'storage-left-1': [ 45, 45 ], 'storage-left-2': [ 25, 25 ], 'storage-right-1': [ 45, 45 ], 'storage-right-2': [ 10, 10 ] };

// ---------------------------------------------------------------------------------
const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

function hardwareKit() {

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2, 0 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 12, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		washer: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 10 } ),
		button: G.revolveProfile( [ [ 0.0001, 0.0042 ], [ 0.004, 0.0038 ], [ 0.0068, 0.0022 ], [ 0.0078, 0.0008 ], [ 0.0078, 0 ], [ 0.0001, 0 ] ].reverse(), { segments: 16, closed: true, creaseAngle: 50 } ),
	};

}

/** Geometry with only the vertices its index uses (after splitGroups). */
function compact( geo ) {

	const idx = geo.index.array;
	const map = new Map();
	const out = {};
	for ( const k of Object.keys( geo.attributes ) ) out[ k ] = [];
	const nIdx = new Uint32Array( idx.length );
	for ( let i = 0; i < idx.length; i ++ ) {

		let j = map.get( idx[ i ] );
		if ( j === undefined ) {

			j = map.size;
			map.set( idx[ i ], j );
			for ( const [ k, a ] of Object.entries( geo.attributes ) ) for ( let c = 0; c < a.itemSize; c ++ ) out[ k ].push( a.array[ idx[ i ] * a.itemSize + c ] );

		}

		nIdx[ i ] = j;

	}

	const g = new THREE.BufferGeometry();
	for ( const [ k, a ] of Object.entries( geo.attributes ) ) g.setAttribute( k, new THREE.Float32BufferAttribute( out[ k ], a.itemSize ) );
	g.setIndex( new THREE.BufferAttribute( nIdx, 1 ) );
	return g;

}

function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

}

/** Convex hull of 2D points (monotone chain), counter-clockwise. */
function hull2( pts ) {

	const p = pts.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] || a[ 1 ] - b[ 1 ] );
	const cr = ( o, a, b ) => ( a[ 0 ] - o[ 0 ] ) * ( b[ 1 ] - o[ 1 ] ) - ( a[ 1 ] - o[ 1 ] ) * ( b[ 0 ] - o[ 0 ] );
	const lo = [], hi = [];
	for ( const q of p ) {

		while ( lo.length >= 2 && cr( lo[ lo.length - 2 ], lo[ lo.length - 1 ], q ) <= 0 ) lo.pop();
		lo.push( q );

	}

	for ( const q of p.slice().reverse() ) {

		while ( hi.length >= 2 && cr( hi[ hi.length - 2 ], hi[ hi.length - 1 ], q ) <= 0 ) hi.pop();
		hi.push( q );

	}

	return lo.slice( 0, - 1 ).concat( hi.slice( 0, - 1 ) );

}

/** Light plastic end cap (domed-edge plate a hair proud of the tube; the hidden plug is left out). */
function capLite( w, d, r = 2 * T11 ) {

	const t = 0.004, over = 0.0005;
	const g = G.createPlateGeometry( G.roundedRectShape( w + 2 * over, d + 2 * over, r + over, 4 ), { thickness: t, bevel: t * 0.42, bevelSegments: 2, curveSegments: 4 } );
	g.rotateX( - Math.PI / 2 );
	g.translate( 0, t / 2, 0 );
	return g;

}

/** Builders bound to one bin (asset space). */
function kit( bin, hw ) {

	const K = {
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		member( key, points, w, d, side, cutStart, cutEnd, bend = 0 ) {

			const pts = bend > 0 && points.length > 2 ? bentPath( points, bend, 12 ) : points;
			bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, side, cutStart, cutEnd } ) );
			return pts;

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane: rippled bead on the cut outline. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.003 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius } ) );

		},
		endCap( at, axis, side, w, d, key = 'cap' ) {

			bin.add( key, capLite( w, d ), alongAxis( at, axis, side ) );

		},
		/** Flat plate from an outline (a, b) on axes u, v at origin, thickness along n (from the face). */
		plate( key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008 ) {

			let uu = u.clone(), Pp = pts, Hh = holes;
			if ( new THREE.Vector3().crossVectors( u, v ).dot( n ) < 0 ) {

				uu = u.clone().negate();
				Pp = pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse();
				Hh = holes.map( ( [ a, b, r ] ) => [ - a, b, r ] );

			}

			const shape = new THREE.Shape();
			Pp.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
			shape.closePath();
			for ( const [ a, b, r ] of Hh ) shape.holes.push( G.circlePath( r, a, b ) );
			const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: 16 } );
			bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v.clone(), n.clone() ) );

		},
		/** Hex bolt head + washer on a surface; optional washer + nut + stub on the far face. */
		bolt( p, n, far ) {

			bin.add( 'hw', hw.washer.clone(), onSurface( p, n ) );
			bin.add( 'hw', hw.head.clone(), onSurface( p.clone().addScaledVector( n, 0.1 * I ), n, 0.3 ) );
			if ( far ) {

				const fn = n.clone().negate();
				bin.add( 'hw', hw.washer.clone(), onSurface( far, fn ) );
				bin.add( 'hw', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
				bin.add( 'hw', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

			}

		},
		/** Low button-head screw (pad boards, plates). */
		button( p, n ) {

			bin.add( 'hw', hw.button.clone(), onSurface( p, n ) );

		},
		box( key, c, u, v, n, size, r = 0.0015 ) {

			bin.add( key, G.createBevelBoxGeometry( { width: size[ 0 ], height: size[ 1 ], depth: size[ 2 ], radius: r } ), basis( c, u, v, n ) );

		},
	};
	return K;

}

/**
 * Diamond tread lugs: a field of raised lens-shaped lugs (herringbone, alternating +-45 deg) on a plate.
 * Local frame: x across, z along, lugs standing on y = 0 up to `h`. Flat-shaded, one merged geometry.
 */
function diamondLugs( w, len, o = {} ) {

	const pitch = o.pitch ?? 0.034, L = o.lugLen ?? 0.026, W = o.lugW ?? 0.0062, h = o.h ?? 0.0016, margin = o.margin ?? 0.018;
	const pos = [], nor = [], uv = [];
	const outline = [ [ - L / 2, 0 ], [ - L * 0.3, W / 2 ], [ L * 0.3, W / 2 ], [ L / 2, 0 ], [ L * 0.3, - W / 2 ], [ - L * 0.3, - W / 2 ] ];
	const top = outline.map( ( [ a, b ] ) => [ a * 0.86, b * 0.45 ] );
	let ctr = V();
	const push = ( a, b, c ) => {

		let n = new THREE.Vector3().subVectors( b, a ).cross( new THREE.Vector3().subVectors( c, a ) ).normalize();
		const m = a.clone().add( b ).add( c ).divideScalar( 3 ).sub( ctr );
		if ( n.dot( m ) < 0 ) {

			[ b, c ] = [ c, b ];
			n = n.negate();

		}

		for ( const p of [ a, b, c ] ) {

			pos.push( p.x, p.y, p.z );
			nor.push( n.x, n.y, n.z );
			uv.push( p.x, p.z );

		}

	};

	const nx = Math.floor( ( w - 2 * margin ) / pitch ), nz = Math.floor( ( len - 2 * margin ) / pitch );
	const x0 = - ( nx - 1 ) * pitch / 2, z0 = - ( nz - 1 ) * pitch / 2;
	for ( let i = 0; i < nx; i ++ ) for ( let j = 0; j < nz; j ++ ) {

		const cx = x0 + i * pitch, cz = z0 + j * pitch;
		const a = ( ( i + j ) % 2 ? 1 : - 1 ) * Math.PI / 4;
		const c = Math.cos( a ), s = Math.sin( a );
		const P = ( [ u, v ], y ) => V( cx + u * c - v * s, y, cz + u * s + v * c );
		const B = outline.map( ( p ) => P( p, 0 ) ), T = top.map( ( p ) => P( p, h ) );
		ctr = V( cx, h * 0.4, cz );
		// top: fan, sides: quads (counter-clockwise seen from above)
		for ( let k = 1; k < 5; k ++ ) push( T[ 0 ], T[ k + 1 ], T[ k ] );
		for ( let k = 0; k < 6; k ++ ) {

			const k1 = ( k + 1 ) % 6;
			push( B[ k ], T[ k1 ], B[ k1 ] );
			push( B[ k ], T[ k ], T[ k1 ] );

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	const idx = Array.from( { length: pos.length / 3 }, ( _, i ) => i );
	g.setIndex( idx );
	return g;

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.swing=1]      0 = standing (arm on the top stop) .. 1 = bottom (horn bar on the stop post)
 * @param {number} [options.stopHole=3]   stop-post hole 1 (lowest rest) .. 6 (highest rest)
 * @param {string} [options.load='none']  'none' | 'working' | 'max' (real plates on the 2 carriage horns + tail horn)
 * @param {boolean} [options.storage=false] plates on the 4 storage horns
 * @param {number} [options.wear=0.1]     powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'pendulum-squat';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		frame2: [ 'frame', { seed: 14, params: { roughness: 0.42, wear: o.wear } } ],
		plate: [ 'frame', { seed: 15, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.36, wear: o.wear * 0.7 } } ],
		arm2: [ 'arm', { seed: 7, params: { roughness: 0.32, wear: o.wear * 0.5 } } ],
		tread: [ 'arm', { seed: 17, params: { roughness: 0.5, wear: o.wear * 1.2 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		bumperStart: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		bumperStop: [ 'rubber', { seed: 19, params: { roughness: 0.6 } } ],
		collar: [ 'rubber', { seed: 10, params: { roughness: 0.55 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.82 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
	};

	const fb = new PartBin();
	const fk = kit( fb, hw );
	const fy = D.floor.y, RT = D.rail.top, RS = D.rail.s;
	const railTop = { point: V( 0, RT, 0 ), normal: Y.clone() };
	const B = D.base, TW = D.tower;

	// =================================================================================
	// base: floor rails + feet
	// =================================================================================
	const foot = ( x, z ) => {

		fb.add( 'plate', boxAt( x, D.floor.pad + D.floor.plate / 2, z, D.floor.foot, D.floor.plate, D.floor.foot, 0.0015 ) );
		fb.add( 'rubber', boxAt( x, D.floor.pad / 2, z, D.floor.foot + 0.004, D.floor.pad, D.floor.foot + 0.004, 0.0015 ) );
		for ( const a of [ - 1, 1 ] ) fk.bolt( V( x + a * 0.042, fy, z ).setY( D.floor.y ), Y );

	};

	const ry = fy + RS / 2;
	const zr0 = B.rearZ - RS / 2, zr1 = B.towerZ + RS / 2;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * B.sideX;
		fk.tube( 'frame', V( x, ry, zr0 ), Z, Y, { width: RS, depth: RS, length: zr1 - zr0, wall: T7 } );
		fk.endCap( V( x, ry, zr0 ), V( 0, 0, - 1 ), Y, RS, RS );
		fk.endCap( V( x, ry, zr1 ), V( 0, 0, 1 ), Y, RS, RS );
		foot( x, B.rearZ );
		foot( x, B.towerZ );
		// front rails
		const xf = sx * B.frontX;
		fk.tube( 'frame', V( xf, ry, B.towerZ + RS / 2 ), Z, Y, { width: RS, depth: RS, length: B.frontZ - B.towerZ - RS, wall: T11 } );
		foot( sx * B.frontFootX, B.frontZ );
		// bolts through the side rails into the cross rails
		for ( const z of [ B.rearZ, B.towerZ, B.platZ ] ) for ( const y of [ fy + 0.022, fy + 0.054 ] ) fk.bolt( V( sx * ( B.sideX + RS / 2 ), y, z ), V( sx, 0, 0 ) );

	}

	// cross rails between the side rails, front cross rail
	const xIn = B.sideX - RS / 2;
	for ( const z of [ B.rearZ, B.towerZ, B.platZ ] ) fk.tube( 'frame', V( - xIn, ry, z ), X, Y, { width: RS, depth: RS, length: 2 * xIn } );
	fk.tube( 'frame', V( - B.frontHalf, ry, B.frontZ ), X, Y, { width: RS, depth: RS, length: 2 * B.frontHalf } );
	for ( const sx of [ - 1, 1 ] ) {

		fk.endCap( V( sx * B.frontHalf, ry, B.frontZ ), V( sx, 0, 0 ), Y, RS, RS );
		// bolts on the front face of the front cross rail at each front rail
		for ( const y of [ fy + 0.022, fy + 0.054 ] ) fk.bolt( V( sx * B.frontX, y, B.frontZ + RS / 2 ), Z );
		fk.bolt( V( sx * B.frontX, ry, B.towerZ - RS / 2 ), V( 0, 0, - 1 ) );

	}

	// =================================================================================
	// tower: uprights, rungs, ties, braces, gussets
	// =================================================================================
	const U = TW.up;
	const uprights = [];
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * TW.x;
		// the right front upright runs on up as the band-peg post (the tall post with 2 pegs in 01/02)
		const fTop = sx > 0 ? TW.pegTop : TW.frontTop;
		for ( const [ z, top ] of [ [ TW.rearZ, TW.rearTop ], [ TW.frontZ, fTop ] ] ) {

			fk.tube( 'frame', V( x, RT - 0.004, z ), Y, X, { width: U, depth: U, length: top - RT + 0.004, wall: T7 } );
			fk.weld( 'frame', V( x, RT - 0.01, z ), Y, X, U, U, railTop );
			uprights.push( { x, z, top } );

		}

		// front upright top cap; rear upright cap plate (under the pillow block)
		fk.endCap( V( x, fTop, TW.frontZ ), Y, X, U, U );
		fb.add( 'frame2', boxAt( x, TW.rearTop + D.pivot.cap / 2, TW.rearZ, 0.095, D.pivot.cap, D.pivot.block.flangeD, 0.0015 ) );
		// side rungs (2x3, along Z) between the rear and front uprights
		const z0 = TW.rearZ + U / 2, z1 = TW.frontZ - U / 2;
		for ( const y of TW.rungs ) {

			fk.tube( 'frame', V( x, y, z0 ), Z, X, { width: TW.rung.w, depth: TW.rung.h, length: z1 - z0 } );
			for ( const [ zz, nz ] of [ [ z0, - 1 ], [ z1, 1 ] ] ) for ( const dy of [ - 0.018, 0.018 ] ) fk.bolt( V( x, y + dy, zz + nz * U ), V( 0, 0, nz ) );
			for ( const zz of [ z0, z1 ] ) fk.weld( 'frame', V( x, y, zz + ( zz === z0 ? 0.01 : - 0.01 ) ), Z, X, TW.rung.w, TW.rung.h, { point: V( 0, 0, zz ), normal: zz === z0 ? Z.clone() : Z.clone().negate() } );

		}

		// gusset (3/16 plate) in the corner of the rear upright and the middle rung, lightening hole
		{

			const yr = TW.rungs[ 1 ] - TW.rung.h / 2;
			const pts = [ [ z0 - 0.002, yr + 0.002 ], [ z0 + 0.30, yr + 0.002 ], [ z0 - 0.002, yr - 0.30 ] ];
			fk.plate( 'plate', pts, V( x - 0.1875 * I / 2, 0, 0 ), Z, Y, X, 0.1875 * I, [ [ z0 + 0.075, yr - 0.075, 0.032 ] ] );

		}

		// front diagonal: rear upright front face -> side rail top, forward of the upright
		{

			const a = V( x, 0.72, z0 - 0.02 ), b = V( x, RT - 0.02, - 0.47 );
			fk.member( 'frame', [ a, b ], 2 * I, 2 * I, X, { point: V( 0, 0, z0 ), normal: Z.clone() }, railTop );
			const wo = a.clone().lerp( b, ( RT + 0.02 - a.y ) / ( b.y - a.y ) );
			fk.weld( 'frame', wo, a.clone().sub( b ).normalize(), X, 2 * I, 2 * I, railTop );

		}

		// rear kick brace: rear upright rear face -> side rail top, behind the tower
		{

			const zb = TW.rearZ - U / 2;
			const a = V( x, 1.02, zb + 0.02 ), b = V( x, RT - 0.02, - 1.17 );
			fk.member( 'frame', [ a, b ], 2 * I, 2 * I, X, { point: V( 0, 0, zb ), normal: Z.clone().negate() }, railTop );

		}

	}

	// rear cross ties (2x3) between the rear uprights: low (platform hinge), high (under the pivot)
	const tieX = TW.x - U / 2;
	for ( const y of TW.ties ) {

		fk.tube( 'frame', V( - tieX, y, TW.rearZ ), X, Y, { width: TW.tie.h, depth: TW.tie.w, length: 2 * tieX } );
		for ( const sx of [ - 1, 1 ] ) for ( const dy of [ - 0.02, 0.02 ] ) fk.bolt( V( sx * ( TW.x + U / 2 ), y + dy, TW.rearZ - 0.0 ), V( sx, 0, 0 ) );

	}

	// band pegs (2) near the top of the right front upright (peg post), pointing back over the tower
	const zNeg = Z.clone().negate();
	for ( const y of TW.pegs ) {

		const p = V( TW.x, y, TW.frontZ - U / 2 );
		fb.add( 'uhmw', G.createChamferedCylinderGeometry( { radius: 0.017, length: 0.11, chamfer: 0.004, center: false, segments: 24 } ), alongAxis( p, zNeg ) );
		fb.add( 'frame2', G.createChamferedCylinderGeometry( { radius: 0.026, length: 0.006, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( p, zNeg ) );

	}

	// =================================================================================
	// storage horns (4): 2 per rear upright outer face
	// =================================================================================
	const storageBin = new PartBin();
	const storageAnchors = [];
	const ST = D.storage;
	for ( const sx of [ - 1, 1 ] ) {

		ST.y.forEach( ( y, k ) => {

			const base = V( sx * ST.face, y, TW.rearZ );
			// backing plate with 4 bolts
			fk.plate( 'arm', [ [ - 0.05, - 0.075 ], [ 0.05, - 0.075 ], [ 0.05, 0.075 ], [ - 0.05, 0.075 ] ].map( ( [ a, b ] ) => [ a, b ] ), V( sx * ST.face, y, TW.rearZ ), Z, Y, V( sx, 0, 0 ), 0.25 * I );
			const horn = addPlateHorn( storageBin, { base: base.clone().add( V( sx * 0.25 * I, 0, 0 ) ), out: V( sx, 0, 0 ), length: ST.length - 0.25 * I, sleeveDiameter: ST.sleeveD, collar: ST.collar, cap: ST.cap, flange: ST.flange, side: Y, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );
			for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) fk.bolt( V( sx * ( ST.face + 0.25 * I ), y + b * 0.058, TW.rearZ + a * 0.03 ), V( sx, 0, 0 ) );
			storageAnchors.push( {
				name: `storage-${sx < 0 ? 'left' : 'right'}-${k + 1}`, kind: 'storage', parent: null,
				start: horn.start.clone(), end: horn.end.clone(), axis: horn.end.clone().sub( horn.start ).normalize(),
				diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter, length: horn.length, maxPlate: null,
			} );

		} );

	}

	// =================================================================================
	// pivot: pillow blocks on the rear uprights, through shaft
	// =================================================================================
	const PV = D.pivot;
	const P = V( 0, PV.y, PV.z );
	const PB = PV.block;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * TW.x;
		const yF = TW.rearTop + PV.cap;
		fk.box( 'arm2', V( x, yF + PB.flange / 2, PV.z ), X, Y, Z, [ PB.w, PB.flange, PB.flangeD ], 0.002 );
		fk.box( 'arm2', V( x, PV.y, PV.z ), X, Y, Z, [ PB.w, PB.h, PB.d ], 0.008 );
		// bearing face rings (both sides) + grease nipple on top
		fb.add( 'hw', G.createChamferedCylinderGeometry( { radius: 0.034, length: 0.004, chamfer: 0.0008, center: false, segments: 32 } ), alongAxis( V( x + sx * PB.w / 2, PV.y, PV.z ), V( sx, 0, 0 ) ) );
		fb.add( 'hw', G.mergeAll( [ G.createHexBoltHeadGeometry( { acrossFlats: 0.01, height: 0.005 } ), G.revolveProfile( [ [ 0.0001, 0.005 ], [ 0.003, 0.005 ], [ 0.003, 0.010 ], [ 0.0036, 0.012 ], [ 0.0024, 0.0145 ], [ 0.0001, 0.015 ] ], { segments: 12 } ) ], 'nipple' ), alongAxis( V( x, PV.y + PB.h / 2, PV.z ), Y ) );
		// 4 bolts through the flange ends into the cap plate
		for ( const dz of [ - 1, 1 ] ) for ( const dx of [ - 1, 1 ] ) fk.bolt( V( x + dx * 0.024, yF + PB.flange, PV.z + dz * ( PB.flangeD / 2 - 0.022 ) ), Y );
		// shaft washer + nut outside the block
		const outF = V( sx * ( TW.x + PB.w / 2 + 0.004 ), PV.y, PV.z );
		fb.add( 'hw', G.createWasherGeometry( { outerDiameter: 2.6 * I, innerDiameter: PV.shaftD + 0.001, thickness: 0.004 } ), onSurface( outF, V( sx, 0, 0 ) ) );
		fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.9 * I, boreRadius: PV.shaftD / 2 - 0.001 } ), onSurface( outF.clone().add( V( sx * 0.004, 0, 0 ) ), V( sx, 0, 0 ), 0.2 ) );
		// UHMW thrust washer between the block and the hub
		fb.add( 'uhmw', G.createSleeveGeometry( { radius: 0.04, innerRadius: PV.shaftD / 2 + 0.0004, length: D.hub.washer[ 1 ] - D.hub.washer[ 0 ], chamfer: 0.0005, center: false, segments: 36 } ), alongAxis( V( sx * D.hub.washer[ 0 ], PV.y, PV.z ), V( sx, 0, 0 ) ) );

	}

	const shaftStart = V( - PV.shaftX, PV.y, PV.z ), shaftEnd = V( PV.shaftX, PV.y, PV.z );
	fb.add( 'shaft', cylY( PV.shaftD / 2, 2 * PV.shaftX, { chamfer: 0.0015, seg: 36 } ), alongAxis( shaftStart, X, Y ) );

	// =================================================================================
	// tail catcher (behind the tower): the top stop
	// =================================================================================
	const A = D.arm;
	const F = leverFrame( { pivot: P, axis: X, ref: Z, out: X } );
	const H = D.holes;
	const restDeg = H.deg[ H.def - 1 ]; // horn-bar angle below horizontal at the default rest (built pose)
	const C = F.point( A.R, restDeg ); // horn-bar centre, built pose
	const lean = D.pad.lean * D2R;
	const uP = V( 0, Math.cos( lean ), Math.sin( lean ) ); // up the pad (top towards +Z)
	const nP = V( 0, Math.sin( lean ), - Math.cos( lean ) ); // cushion normal (towards the user, -Z)
	const Ahang = C.clone().addScaledVector( uP, A.hangerS ); // the arm's end point above the bar
	const armPol = F.polar( Ahang );
	const armDeg = armPol.phi, RA = armPol.r;
	const topRig = A.topBarDeg - restDeg; // rig angle at the top stop (negative: arm up)
	const startAngles = H.deg.map( ( d ) => d - restDeg );
	const bumperMeshes = { start: [], stop: [] };
	{

		const CT = D.catcher;
		const bb = new PartBin();
		const bTop = addStopBumper( bb, { frame: F, phi: armDeg + topRig, offset: D.tailBox.d / 2, side: 'stop', r: CT.r, t: [ - CT.t, CT.t ], thickness: CT.th, backing: CT.back, keys: { bumper: 'bumperStop', plate: 'plate', hw: 'hw' } } );
		for ( const m of binMeshes( bb, 'tail catcher', tags ) ) {

			root.add( m );
			if ( /\(bumperStop\)/.test( m.name ) ) bumperMeshes.stop.push( m );

		}

		// 2x2 cross tube right under the backing plate, side gussets welded to the rear uprights
		const bn = bTop.back.normal.clone(); // down-ish
		const tc = bTop.back.point.clone().addScaledVector( bn, 1 * I );
		const tubeSide = bn.clone();
		const cx = TW.x - 0.03;
		fk.tube( 'frame', V( - cx, tc.y, tc.z ), X, tubeSide, { width: 2 * I, depth: 2 * I, length: 2 * cx } );
		for ( const sx of [ - 1, 1 ] ) {

			const zb = TW.rearZ - U / 2;
			const pts = hull2( [ [ zb + 0.002, tc.y + 0.026 ], [ zb + 0.002, tc.y - 0.24 ], [ tc.z - 0.03, tc.y + 0.026 ], [ tc.z - 0.03, tc.y - 0.035 ] ] );
			const th = 0.375 * I;
			fk.plate( 'plate', pts, V( sx > 0 ? cx : - cx - th, 0, 0 ), Z, Y, X, th, [ [ ( zb + tc.z ) / 2 - 0.01, tc.y - 0.07, 0.022 ] ] );
			fk.bolt( V( sx * ( cx + th ), tc.y, tc.z ), V( sx, 0, 0 ) );

		}

	}

	// =================================================================================
	// platform (fixed): diamond plate on runners, rear hinge, front adjuster plates
	// =================================================================================
	const PF = D.platform;
	const platGroup = new THREE.Group();
	platGroup.name = 'platform';
	{

		const pb = new PartBin();
		const pk = kit( pb, hw );
		const pa = PF.angle * D2R;
		const eS = V( 0, - Math.sin( pa ), Math.cos( pa ) ); // down the slope (towards the front)
		const eN = V( 0, Math.cos( pa ), Math.sin( pa ) ); // surface normal
		const O = V( 0, PF.highY, PF.highZ ); // high edge, top surface, centre
		const at = ( x, s, n ) => O.clone().addScaledVector( eS, s ).addScaledVector( eN, n ).setX( x );
		// the plate + tread lugs
		pk.box( 'tread', at( 0, PF.len / 2, - PF.t / 2 ), X, eN, eS, [ PF.w, PF.t, PF.len ], 0.0025 );
		const lugs = diamondLugs( PF.w, PF.len );
		pb.add( 'tread', lugs, basis( at( 0, PF.len / 2, - 0.0002 ), X, eN, eS ) );
		// folded skirts: sides + front lip + rear lip (11 ga, 45 mm deep)
		const sk = 0.045;
		for ( const sx of [ - 1, 1 ] ) pk.box( 'arm', at( sx * ( PF.w / 2 - T11 / 2 - 0.002 ), PF.len / 2, - PF.t - sk / 2 ), X, eN, eS, [ T11, sk, PF.len - 0.01 ], 0.0006 );
		for ( const s of [ T11 / 2 + 0.004, PF.len - T11 / 2 - 0.004 ] ) pk.box( 'arm', at( 0, s, - PF.t - sk / 2 ), X, eN, eS, [ PF.w - 0.012, sk, T11 ], 0.0006 );
		// runners (2x2) along the slope + cross runners
		const rn = - PF.t - PF.runner / 2;
		for ( const sx of [ - 1, 1 ] ) pk.tube( 'arm', at( sx * PF.runnerX, 0.03, rn ), eS, X, { width: PF.runner, depth: PF.runner, length: PF.len - 0.06 } );
		for ( const s of [ 0.10, PF.len - 0.10 ] ) pk.tube( 'arm', at( - PF.runnerX + PF.runner / 2, s, rn ), X, eS, { width: PF.runner, depth: PF.runner, length: 2 * PF.runnerX - PF.runner } );
		// rear hinge: tube along X under the high edge, tabs down to the low rear tie
		const hinge = at( 0, 0.05, - PF.t - PF.runner - 0.022 );
		pk.tube( 'arm', V( - PF.runnerX - 0.02, hinge.y, hinge.z ), X, Y, { width: 1.5 * I, depth: 1.5 * I, length: 2 * ( PF.runnerX + 0.02 ) } );
		const tieTop = TW.ties[ 0 ] + TW.tie.h / 2;
		for ( const sx of [ - 1, 1 ] ) {

			const xt = sx * ( PF.runnerX + 0.03 );
			const pts = hull2( [ [ hinge.z - 0.03, hinge.y + 0.025 ], [ hinge.z + 0.03, hinge.y + 0.025 ], [ hinge.z + 0.03, hinge.y - 0.02 ], [ TW.rearZ + TW.tie.w / 2 + 0.002, tieTop - 0.035 ], [ TW.rearZ - 0.0, tieTop - 0.035 ], [ TW.rearZ, tieTop + 0.002 ] ] );
			pk.plate( 'arm', pts, V( xt - 0.1875 * I / 2, 0, 0 ), Z, Y, X, 0.1875 * I, [ [ hinge.z, hinge.y, 0.008 ] ] );
			pk.bolt( V( xt + 0.1875 * I / 2, hinge.y, hinge.z ), X, V( xt - 0.1875 * I / 2, hinge.y, hinge.z ) );

		}

		// front adjuster plates: stand on the under-platform cross rail, 4 holes, pin in hole 2
		const low = at( 0, PF.len - 0.10, rn - PF.runner / 2 ); // underside of the front cross runner
		for ( const sx of [ - 1, 1 ] ) {

			const xt = sx * ( PF.runnerX - 0.045 );
			const zc = B.platZ;
			const pts = hull2( [ [ zc - 0.036, RT ], [ zc + 0.036, RT ], [ low.z - 0.03, low.y + 0.004 ], [ low.z + 0.03, low.y + 0.004 ] ] );
			const holes4 = Array.from( { length: 4 }, ( _, i ) => [ zc - 0.027 + i * 0.018, RT + 0.024, 0.005 ] );
			pk.plate( 'arm', pts, V( xt - 0.25 * I / 2, 0, 0 ), Z, Y, X, 0.25 * I, holes4 );
			// pin (with a ring pull) through hole 2
			const hp = V( xt, RT + 0.024, zc - 0.009 );
			pb.add( 'sleeve', cylY( 0.005, 0.05, { seg: 16 } ), alongAxis( hp.clone().add( V( - 0.025, 0, 0 ) ), X ) );
			pb.add( 'hw', G.createChamferedCylinderGeometry( { radius: 0.009, length: 0.004, chamfer: 0.0008, center: false, segments: 16 } ), alongAxis( hp.clone().add( V( 0.025, 0, 0 ) ), X ) );

		}

		for ( const m of pb.meshes( 'platform', tags ) ) platGroup.add( m );

	}

	root.add( platGroup );

	// =================================================================================
	// stop post: grey sleeve (static), black inner post + saddle (moves with the hole)
	// =================================================================================
	const PO = D.post;
	{

		const s = PO.sleeve.s;
		fk.tube( 'frame', V( PO.x, RT - 0.004, PO.z ), Y, X, { width: s, depth: s, length: PO.sleeve.top - RT + 0.004, holes: { faces: [ 'front', 'back' ], diameter: 0.014, positions: [ PO.pinY - RT + 0.004 ] } } );
		fk.weld( 'frame', V( PO.x, RT - 0.01, PO.z ), Y, X, s, s, railTop );
		// collar ring at the sleeve mouth (UHMW bushing)
		fb.add( 'uhmw', G.createTubeGeometry( { width: s + 0.004, depth: s + 0.004, length: 0.012, wall: ( s + 0.004 - PO.inner.s ) / 2 - 0.0008 } ), alongAxis( V( PO.x, PO.sleeve.top - 0.004, PO.z ), Y, X ) );
		// base gussets on the rail
		for ( const sz of [ - 1, 1 ] ) {

			const pts = [ [ 0, 0 ], [ 0.07, 0 ], [ 0, 0.09 ] ];
			fk.plate( 'plate', pts.map( ( [ a, b ] ) => [ PO.z + sz * ( s / 2 + a ), RT + b ] ), V( PO.x - 0.1875 * I / 2, 0, 0 ), Z, Y, X, 0.1875 * I );

		}

		// pull pin through the sleeve's front face into the inner post hole
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: V( PO.x, PO.pinY, PO.z + s / 2 + 0.012 ), dir: Z, keys: { body: 'hw', knob: 'knob' } } );
		fb.add( 'frame2', G.createChamferedCylinderGeometry( { radius: 0.016, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( V( PO.x, PO.pinY, PO.z + s / 2 ), Z ) );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) fb.add( k, g );
		pinBin.map.clear();

	}

	const postGroup = new THREE.Group();
	postGroup.name = 'stop-post';
	{

		const pb = new PartBin();
		const pk = kit( pb, hw );
		const top0 = PO.innerTop[ 0 ];
		const si = PO.inner.s;
		pk.tube( 'arm', V( PO.x, top0 - PO.inner.len, PO.z ), Y, X, { width: si, depth: si, length: PO.inner.len, holes: { faces: [ 'front', 'back' ], diameter: 0.0135, positions: PO.holeS } } );
		pk.endCap( V( PO.x, top0 - PO.inner.len, PO.z ), Y.clone().negate(), X, si, si );
		// saddle: plate across the post top (long in Z), two side gussets, rubber strip on top
		const SD = PO.saddle;
		const yP = top0 + SD.plate / 2;
		pk.box( 'arm', V( PO.x, yP, PO.z ), X, Y, Z, [ SD.w + 0.01, SD.plate, SD.len ], 0.0015 );
		for ( const sz of [ - 1, 1 ] ) {

			const pts = [ [ PO.z + sz * si / 2, top0 ], [ PO.z + sz * ( SD.len / 2 - 0.01 ), top0 ], [ PO.z + sz * si / 2, top0 - 0.07 ] ];
			pk.plate( 'arm', pts, V( PO.x - 0.1875 * I / 2, 0, 0 ), Z, Y, X, 0.1875 * I );

		}

		pb.add( 'bumperStart', boxAt( PO.x, top0 + SD.plate + SD.rubber / 2, PO.z, SD.w, SD.rubber, SD.len - 0.008, 0.003 ) );
		for ( const sz of [ - 1, 1 ] ) pk.button( V( PO.x, top0 + SD.plate + SD.rubber - 0.004, PO.z + sz * 0.07 ), Y );
		for ( const m of pb.meshes( 'stop-post', tags ) ) {

			postGroup.add( m );
			if ( /\(bumperStart\)/.test( m.name ) ) bumperMeshes.start.push( m );

		}

	}

	root.add( postGroup );

	// =================================================================================
	// the pendulum arm (built at the default rest pose: horn bar on the saddle, hole `def`)
	// =================================================================================
	const ab = new PartBin();
	const ak = kit( ab, hw );
	const dA = F.dir( armDeg ), nA = F.normal( armDeg ); // along the arm (to the carriage), below the arm
	const upA = nA.clone().negate();
	// slab
	// (split at the hub: the static shaft passes between the two halves; top + bottom bridge plates)
	const hubR = D.hub.od / 2;
	addMember( ab, 'arm', [ F.point( A.tail, armDeg ), F.point( - hubR * 0.92, armDeg ) ], { width: A.w, depth: A.d, side: X, bend: 0 } );
	addMember( ab, 'arm', [ F.point( hubR * 0.92, armDeg ), F.point( RA + A.endPast, armDeg ) ], { width: A.w, depth: A.d, side: X, bend: 0 } );
	ak.endCap( F.point( A.tail, armDeg ), dA.clone().negate(), X, A.w, A.d );
	ak.endCap( F.point( RA + A.endPast, armDeg ), dA, X, A.w, A.d );
	for ( const sg of [ - 1, 1 ] ) ak.box( 'arm', P.clone().addScaledVector( upA, sg * ( A.d / 2 - T11 / 2 ) ), X, upA, dA, [ A.w, T11, 2 * hubR + 0.02 ], 0.0008 );
	// hub tube (3 in OD) on the shaft, between the pillow blocks; cheek plates bolted on both arm faces
	{

		const HB = D.hub;
		const bore = PV.shaftD / 2 + 0.0004;
		const L = 2 * HB.x;
		const prof = [ [ bore, 0 ], [ HB.od / 2 - 0.002, 0 ], [ HB.od / 2, 0.002 ], [ HB.od / 2, L - 0.002 ], [ HB.od / 2 - 0.002, L ], [ bore, L ] ];
		ab.add( 'arm2', G.revolveProfile( prof, { segments: 40, closed: true, creaseAngle: 35 } ), alongAxis( V( - HB.x, PV.y, PV.z ), X, Y ) );
		const cheek = [ [ - 0.13, - 0.075 ], [ 0.17, - 0.075 ], [ 0.21, - 0.04 ], [ 0.21, 0.04 ], [ 0.17, 0.075 ], [ - 0.13, 0.075 ], [ - 0.16, 0.04 ], [ - 0.16, - 0.04 ] ];
		const th = 0.375 * I;
		for ( const sx of [ - 1, 1 ] ) {

			ak.plate( 'arm2', cheek, P.clone().setX( sx * A.w / 2 ), dA, upA, V( sx, 0, 0 ), th, [ [ 0, 0, HB.od / 2 + 0.0005 ] ] );
			for ( const r of [ - 0.10, 0.13 ] ) for ( const h of [ - 0.045, 0.045 ] ) ak.bolt( F.point( r, armDeg ).addScaledVector( upA, h ).setX( sx * ( A.w / 2 + th ) ), V( sx, 0, 0 ) );
			// weld where the hub leaves the cheek plates
			ab.add( 'arm2', createWeldBeadGeometry( Array.from( { length: 32 }, ( _, i ) => {

				const a = i / 32 * Math.PI * 2;
				return P.clone().setX( sx * ( A.w / 2 + th ) ).add( V( 0, Math.cos( a ) * ( HB.od / 2 + 0.001 ), Math.sin( a ) * ( HB.od / 2 + 0.001 ) ) );

			} ), { radius: 0.003 } ) );

		}

	}

	// tail box (sleeve over the tail end) with bolts; vertical tail horn on a riser boss
	const TB = D.tailBox;
	const tbC = F.point( ( TB.r[ 0 ] + TB.r[ 1 ] ) / 2, armDeg );
	ak.box( 'arm2', tbC, X, upA, dA, [ TB.w, TB.d, TB.r[ 1 ] - TB.r[ 0 ] ], 0.006 );
	for ( const sx of [ - 1, 1 ] ) for ( const r of [ - 0.30, - 0.21, - 0.12 ] ) for ( const h of [ - 0.045, 0.045 ] ) ak.button( F.point( r, armDeg ).addScaledVector( upA, h ).setX( sx * TB.w / 2 ), V( sx, 0, 0 ) );
	const TH = D.tailHorn;
	const tailTop = F.point( TH.r, armDeg ).addScaledVector( upA, TB.d / 2 ); // on the box top face, horn axis
	const fR = TH.flange.size / 2;
	const riserH = fR * Math.tan( armDeg * D2R ) + 0.004;
	const hornBase = V( 0, tailTop.y + riserH, tailTop.z );
	// riser boss (vertical cylinder from inside the box up to the flange)
	ab.add( 'arm2', G.createChamferedCylinderGeometry( { radius: fR, length: riserH + 0.02, chamfer: 0.001, center: false, segments: 40 } ), alongAxis( hornBase.clone().add( V( 0, - riserH - 0.02, 0 ) ), Y, X ) );
	const tailLen = D.overall.height - ( hornBase.y + TH.flange.thickness + TH.collar.thickness + TH.cap );
	const tailHorn = addPlateHorn( ab, { base: hornBase, out: Y.clone(), length: tailLen, sleeveDiameter: TH.sleeveD, collar: TH.collar, cap: TH.cap, flange: TH.flange, side: X, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );
	// rubber strike pad under the tail box (meets the catcher bumper)
	// carriage: hanger plates, crossbar + horn bar, horns, spine, pad, yoke legs, shoulder pads, handles
	const CB = D.bar.cross;
	ak.tube( 'arm', C.clone().setX( - CB.half ), X, nP, { width: CB.s, depth: CB.s, length: 2 * CB.half } );
	for ( const sx of [ - 1, 1 ] ) ak.plate( 'arm', [ [ - CB.s / 2, - CB.s / 2 ], [ CB.s / 2, - CB.s / 2 ], [ CB.s / 2, CB.s / 2 ], [ - CB.s / 2, CB.s / 2 ] ], C.clone().setX( sx * CB.half ), nP, uP, V( sx, 0, 0 ), 0.25 * I, [ [ 0, 0, D.bar.r + 0.0004 ] ] );
	{

		const L = 2 * D.bar.end, r = D.bar.r, ch = 0.002;
		const prof = [ [ 0.0001, 0 ], [ r - ch, 0 ], [ r, ch ] ];
		const x0 = D.post.x - D.post.saddle.w / 2 - 0.006 + D.bar.end, x1 = D.post.x + D.post.saddle.w / 2 + 0.006 + D.bar.end;
		for ( let y = x0; y <= x1 + 1e-9; y += 0.004 ) prof.push( [ r, y ] );
		prof.push( [ r, L - ch ], [ r - ch, L ], [ 0.0001, L ] );
		ab.add( 'arm', G.revolveProfile( prof, { segments: 48, creaseAngle: 40 } ), alongAxis( C.clone().setX( - D.bar.end ), X, uP ) );

	}
	const horns = [];
	for ( const sx of [ - 1, 1 ] ) {

		const h = addPlateHorn( ab, { base: C.clone().setX( sx * D.bar.end ), out: V( sx, 0, 0 ), length: D.horn.length, sleeveDiameter: D.horn.sleeveD, collar: D.horn.collar, cap: D.horn.cap, flange: D.horn.flange, side: uP, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );
		horns.push( { name: `carriage-${sx < 0 ? 'left' : 'right'}`, start: h.start, end: h.end, diameter: h.diameter, sleeveDiameter: h.sleeveDiameter } );

	}

	horns.push( { name: 'tail', start: tailHorn.start, end: tailHorn.end, diameter: tailHorn.diameter, sleeveDiameter: tailHorn.sleeveDiameter } );
	// pad-frame point: s along uP, n along nP, x
	const pp = ( s, n, x = 0 ) => C.clone().addScaledVector( uP, s ).addScaledVector( nP, n ).setX( x );
	// V hanger plates on both arm faces: from the arm end down to the crossbar
	{

		const th = 0.375 * I;
		// arm-end region in (s, n): the slab around Ahang
		const sA = A.hangerS;
		const pts = hull2( [ [ sA + 0.085, - 0.075 ], [ sA + 0.085, 0.06 ], [ sA - 0.07, 0.12 ], [ 0.02, 0.06 ], [ - 0.05, 0.05 ], [ - 0.05, - 0.05 ], [ 0.03, - 0.06 ] ] );
		for ( const sx of [ - 1, 1 ] ) {

			ak.plate( 'arm', pts, C.clone().setX( sx * A.w / 2 ), uP, nP, V( sx, 0, 0 ), th );
			for ( const [ s, n ] of [ [ sA + 0.04, - 0.03 ], [ sA + 0.04, 0.05 ], [ sA - 0.05, 0.085 ] ] ) ak.bolt( pp( s, n, sx * ( A.w / 2 + th ) ), V( sx, 0, 0 ) );

		}

	}

	// spine (2x2) behind the back pad, pad mounting plate
	const PD = D.pad;
	const spN = CB.s / 2 + PD.spine / 2;
	ak.tube( 'arm', pp( PD.s[ 0 ] + 0.10, spN ), uP, X, { width: PD.spine, depth: PD.spine, length: PD.s[ 1 ] - 0.03 - PD.s[ 0 ] - 0.10 } );
	ak.endCap( pp( PD.s[ 0 ] + 0.10, spN ), uP.clone().negate(), X, PD.spine, PD.spine );
	ak.endCap( pp( PD.s[ 1 ] - 0.03, spN ), uP, X, PD.spine, PD.spine );
	const boardN = CB.s / 2 + PD.spine;
	// pad pan: a full-width mounting plate with folded side flanges and a bottom lip (the deep black
	// shell behind the cushion in 01/02)
	const panL = PD.s[ 1 ] - PD.s[ 0 ] - 0.04, panS = ( PD.s[ 0 ] + PD.s[ 1 ] ) / 2;
	ak.box( 'arm', pp( panS, boardN + PD.plate / 2 ), X, nP, uP, [ PD.w - 0.02, PD.plate, panL ], 0.0015 );
	for ( const sx of [ - 1, 1 ] ) ak.box( 'arm', pp( panS, boardN - PD.pan / 2 + 0.001, sx * ( PD.w / 2 - 0.01 - T11 / 2 ) ), X, nP, uP, [ T11, PD.pan, panL ], 0.0008 );
	ak.box( 'arm', pp( PD.s[ 0 ] + 0.02 + T11 / 2, boardN - PD.pan / 2 + 0.001 ), X, nP, uP, [ PD.w - 0.02, PD.pan, T11 ], 0.0008 );
	for ( const sx of [ - 1, 1 ] ) for ( const s of [ PD.s[ 0 ] + 0.10, panS, PD.s[ 1 ] - 0.10 ] ) ak.button( pp( s, boardN - PD.pan / 2, sx * ( PD.w / 2 - 0.01 ) ), V( sx, 0, 0 ) );
	// V gussets: crossbar underside -> spine back face
	for ( const sx of [ - 1, 1 ] ) ak.plate( 'arm', [ [ - CB.s / 2 + 0.002, - CB.s / 2 + 0.004 ], [ - CB.s / 2 + 0.002, CB.s / 2 ], [ - 0.36, CB.s / 2 ] ], C.clone().setX( sx * 0.012 - 0.0024 ), uP, nP, X, 0.1875 * I );
	// yoke legs (2x2) from the crossbar towards the user, D handles on top
	const SH = D.shoulder;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * SH.x;
		ak.tube( 'arm', pp( SH.legS, SH.legN[ 0 ], x ), nP, X, { width: SH.leg, depth: SH.leg, length: SH.legN[ 1 ] - SH.legN[ 0 ] } );
		ak.endCap( pp( SH.legS, SH.legN[ 1 ], x ), nP, X, SH.leg, SH.leg );
		ak.weld( 'arm', pp( SH.legS, SH.legN[ 0 ] + 0.006, x ), nP, X, SH.leg, SH.leg, { point: pp( 0, CB.s / 2 ), normal: nP.clone().negate() } );
		// shoulder-pad mounting plate under the leg
		ak.box( 'arm', pp( SH.legS - SH.leg / 2 - 0.003, ( SH.n[ 0 ] + SH.n[ 1 ] ) / 2, x ), X, uP, nP.clone().negate(), [ SH.w - 0.03, 0.006, SH.n[ 1 ] - SH.n[ 0 ] - 0.03 ], 0.001 );
		// D handle: round bar up from the leg top, along, back down; foam on the top run
		const st = SH.legS + SH.leg / 2;
		const HD = D.handle;
		const hp = [ pp( st - 0.004, 0.13, x ), pp( st + 0.085, 0.15, x ), pp( st + 0.085, 0.36, x ), pp( st - 0.004, 0.40, x ) ];
		addRoundBar( ab, 'arm', hp, { radius: HD.r, bend: 0.025, caps: { start: false, end: false } } );
		addRoundBar( ab, 'foam', [ pp( st + 0.085, 0.18, x ), pp( st + 0.085, 0.33, x ) ], { radius: HD.gripR, caps: { start: true, end: true }, capKey: 'tip' } );
		for ( const q of [ hp[ 0 ], hp[ 3 ] ] ) ab.add( 'arm', createWeldBeadGeometry( Array.from( { length: 20 }, ( _, i ) => {

			const a = i / 20 * Math.PI * 2;
			return q.clone().addScaledVector( X, Math.cos( a ) * ( HD.r + 0.001 ) ).addScaledVector( nP, Math.sin( a ) * ( HD.r + 0.001 ) );

		} ), { radius: 0.0022 } ) );

	}

	// pads: back pad on the mounting plate, shoulder pads under the yoke legs
	const padParts = { vinyl: [], board: [] };
	{

		const bp = createUpholsteredPadGeometry( { width: PD.w, length: PD.s[ 1 ] - PD.s[ 0 ], thickness: PD.t, crown: 0.006, cornerRadius: 0.05, edgeRadius: 0.026, segments: { side: 0.028, corner: 8, top: 8 } } );
		bp.applyMatrix4( basis( pp( ( PD.s[ 0 ] + PD.s[ 1 ] ) / 2, boardN + PD.plate ), X, nP, uP ) );
		const [ v0, b0 ] = splitGroups( bp );
		padParts.vinyl.push( v0 );
		padParts.board.push( b0 );
		for ( const sx of [ - 1, 1 ] ) {

			const g = createUpholsteredPadGeometry( { width: SH.w, length: SH.n[ 1 ] - SH.n[ 0 ], thickness: SH.t, crown: 0.004, cornerRadius: 0.035, edgeRadius: 0.026, segments: { side: 0.026, corner: 8, top: 8 } } );
			g.applyMatrix4( basis( pp( SH.legS - SH.leg / 2 - 0.006, ( SH.n[ 0 ] + SH.n[ 1 ] ) / 2, sx * SH.x ), X, uP.clone().negate(), nP ) );
			const [ v1, b1 ] = splitGroups( g );
			padParts.vinyl.push( v1 );
			padParts.board.push( b1 );

		}

	}

	// bolts on the back of the pad mounting plate, crossbar face bolts
	for ( const s of [ PD.s[ 0 ] + 0.12, - 0.25 ] ) for ( const a of [ - 1, 1 ] ) ak.bolt( pp( s, boardN, a * 0.06 ), nP.clone().negate() );
	// arm group
	const group = new THREE.Group();
	group.name = 'arm-pendulum';
	group.position.copy( P );
	for ( const m of binMeshes( ab, 'arm', tags, P ) ) group.add( m );
	{

		const merge = ( list ) => {

			const pb = new PartBin();
			for ( const g of list ) pb.add( 'x', compact( g ) );
			const [ m ] = pb.meshes( 'tmp', { x: [ 'upholstery', {} ] } );
			return m.geometry;

		};

		const vg = merge( padParts.vinyl ), bg = merge( padParts.board );
		vg.translate( - P.x, - P.y, - P.z );
		bg.translate( - P.x, - P.y, - P.z );
		const vm = finishTag( new THREE.Mesh( vg ), 'upholstery', { seed: 21 } );
		vm.name = 'pads (vinyl)';
		const bm = finishTag( new THREE.Mesh( bg ), 'rubber', { seed: 23, params: { roughness: 0.7 } } );
		bm.name = 'pads (board)';
		group.add( vm, bm );

	}

	root.add( group );

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	for ( const m of storageBin.meshes( 'storage horns', tags ) ) frame.add( m );
	root.add( frame );
	for ( const k of Object.values( hw ) ) k.dispose();

	root.traverse( ( m ) => {

		if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

	} );

	// =================================================================================
	// rig + live state
	// =================================================================================
	const rig = createLeverRig( {
		arms: [ { name: 'pendulum', group, pivot: P, axis: X, restAngle: 0, range: [ 0, topRig ], horns, startAngles } ],
		independent: false,
	} );
	rig.setStart( 'pendulum', H.def - 1 );
	root.userData.anchors = { plateHorns: [ ...rig.anchors, ...storageAnchors ], 'arm-pendulum': group };

	const st = { hole: H.def, swing: 1 };
	const report = () => {

		const r = rig.state.pendulum;
		root.userData.state = {
			swing: st.swing, u: r.u, angle: r.angle, barAngle: restDeg + r.angle, contact: r.contact === 'start' ? 'stop-post' : r.contact === 'stop' ? 'top-stop' : null,
			stopHole: st.hole, barY: P.y - A.R * Math.sin( ( restDeg + r.angle ) * D2R ), saddleY: PO.saddleY[ st.hole - 1 ],
		};
		return root.userData.state;

	};

	const setSwing = ( s ) => {

		st.swing = THREE.MathUtils.clamp( Number.isFinite( Number( s ) ) ? Number( s ) : 0, 0, 1 );
		rig.setU( 'pendulum', 1 - st.swing );
		return report();

	};

	const setStopHole = ( h ) => {

		const k = THREE.MathUtils.clamp( Math.round( Number( h ) || H.def ), 1, H.count );
		st.hole = k;
		postGroup.position.y = PO.innerTop[ k - 1 ] - PO.innerTop[ 0 ];
		rig.setStart( 'pendulum', k - 1 );
		rig.setU( 'pendulum', 1 - st.swing );
		return report();

	};

	root.userData.setSwing = setSwing;
	root.userData.setStopHole = setStopHole;
	setStopHole( o.stopHole );
	setSwing( o.swing );

	root.userData.rig = rig;
	root.userData.arm = { group, pivot: P.clone(), frame: F, restDeg, armDeg, RA, topRig, startAngles, shaft: { start: shaftStart, end: shaftEnd }, barLocal: C.clone().sub( P ), padTopLocal: pp( PD.s[ 1 ], boardN + PD.plate + PD.t ).sub( P ), grips: [ - 1, 1 ].map( ( sx ) => pp( SH.legS + SH.leg / 2 + 0.085, 0.255, sx * SH.x ).sub( P ) ) };
	root.userData.parts = { frame, arm: group, post: postGroup, platform: platGroup };
	root.userData.bumpers = bumperMeshes;
	root.userData.dims = D;
	root.userData.options = { ...o };
	root.userData.plateMounts = () => [ ...armMounts( root, rig ), ...hornMounts( root ).filter( ( m ) => m.kind === 'storage' ) ];

	// Plates carry their own finish (iron-plates, their own initFinish): loaded before the host's
	// initFinish, which skips nested finished groups.
	loadArm( root, rig, o.load );
	if ( o.storage === true || o.storage === 'true' || o.storage === 1 ) loadStorage( root );
	return initFinish( root, meta, options.finish );

}

function loadArm( root, rig, load ) {

	const map = LOADS[ load ] ?? null;
	root.userData.loaded = [];
	if ( ! map ) return;
	const mounts = armMounts( root, rig );
	for ( const m of mounts ) {

		const w = map[ m.name ];
		if ( ! w?.length ) continue;
		try {

			const r = loadPlates( m, w, { units: 'lb', overflow: 'report' } );
			root.userData.loaded.push( { mount: m.name, total: r.total, rejected: r.rejected } );

		} catch ( e ) {

			console.warn( `[pendulum-squat] plate loading failed on ${m.name}: ${e.message}` );

		}

	}

}

function loadStorage( root ) {

	const mounts = hornMounts( root ).filter( ( m ) => m.kind === 'storage' );
	root.userData.storageLoaded = [];
	for ( const m of mounts ) {

		try {

			const r = loadPlates( m, STORAGE_MIX[ m.name ] ?? [ 45 ], { units: 'lb', overflow: 'report' } );
			root.userData.storageLoaded.push( { mount: m.name, total: r.total, rejected: r.rejected } );

		} catch ( e ) {

			console.warn( `[pendulum-squat] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

}
