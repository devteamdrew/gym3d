// Multi-Adjustable Bench, in the style of a commercial heavy-duty multi-adjustable bench.
//
// Static frame (platinum powder coat): 3"x3" spine from the rear post forward, rising in a
// swan neck to a raked 3"x3" front post on a front cross foot (wheel brackets + wheels at
// both ends); 3"x2" lower rail dipping in an S from the spine to the rear post; rear post
// (rubber stop cap that the flat back pad rests on, side pockets) on a rear cross foot with
// 2"x2" wheel arms, rear wheels and rubber feet; clevis post + lugs carrying the back-pad
// pivot; seat pivot tube on a gusset; three-hole seat sector plate; zinc catch pin on the
// spine; front carry handle; bolts, end caps and weld beads.
//
// Moving parts (each its own group, re-posed by userData.setAdjust without a rebuild):
//   back-assembly  3"x2" rail + back pad + ladder support arm, pivoting about the clevis pin
//   ladder         ONE zinc notched plate (6 hook notches) hinged on the support arm; the
//                  notch for the chosen angle drops onto the fixed catch pin on the spine
//   seat-assembly  saddle seat pad, seat pan, side plates and spring pop-pin, pivoting at
//                  its rear; the pop-pin locks into one of three sector-plate holes
// The ladder kinematics are exact: for every back angle the hinge point H(a) on the arm and
// the catch pin F fix the ladder's direction, and notch i is cut where the pin sits for
// angle i. Nothing interpenetrates at any of the 18 back/seat settings.
//
// Origin floor centre (flat-bench footprint), Y up, +Z front (seat / handle end), metres.
// The mechanism (ladder, catch pin, pop-pin) is on the +X side.
//
// Finishes: no mesh owns a material; every mesh carries a finish slot (frame, upholstery,
// metal = ladder + pins, hardware, rubber, plastic) and initFinish() assigns materials.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;

export const BACK_ANGLES = [ 0, 15, 30, 45, 60, 75 ];
export const SEAT_ANGLES = [ 0, 15, 30 ];
export const PAD_WIDTHS = { standard: 11.5 * I, xl: 13.5 * I };

/** Real-world dimensions (metres). Values are tagged SOURCE (published) or ESTIMATED. */
export const DIM = {
	length: 51.3 * I, // overall L (handle tip to rear arm caps)      SOURCE
	width: 24.75 * I, // overall W                                     SOURCE
	padHeight: 18 * I, // pad top, flat                                SOURCE
	side: 1, // mechanism side (+X)
	tube: 3 * I,
	spine: { y: 0.215, z0: - 0.4146, neckZ: 0.29, neckAngle: 30, neckR: 0.09 },
	lowerRail: { w: 3 * I, h: 2 * I, branchZ: 0.12, y: 0.0882, dipZ: - 0.05, bendR: 0.07 },
	rearPost: { z: - 0.44, w: 3 * I, d: 2 * I, top: 0.3256 },
	rearFoot: { z: - 0.44, d: 3 * I, h: 2 * I, armX: 0.2778, arm: 2 * I, armZ1: - 0.6475, pad: 0.012 },
	rearWheel: { z: - 0.596, r: 0.032, w: 0.022 },
	frontFoot: { z: 0.53, x: 0.2778, pad: 0.012 },
	frontWheel: { z: 0.455, r: 0.028, w: 0.02 },
	frontPost: { bottom: [ 0.53, 0.0882 ], top: [ 0.44, 0.335 ] }, // [z, y] of the axis
	handle: { x: - 0.02, y: 0.26, z: 0.6515, grip: 0.1, gripDrop: 15, r: 0.5 * I },
	back: { pivot: [ 0.144, 0.3548 ], length: 0.84, overhang: 0.06, thickness: 0.07, crown: 0.0072, railBack: 0.72, railFront: 0.03 },
	clevis: { post: 2 * I, top: 0.300, lugR: 0.022, lugT: 0.25 * I },
	ladder: { hinge: [ - 0.2, - 0.06 ], pin: [ - 0.14, 0.23 ], nc: 0.014, t: 0.375 * I, x: 0.0512, halfW: 0.038, slotW: 0.0215, slotLean: 35, endMargin: 0.034, flange: 0.024, pinR: 0.375 * I },
	seat: { length: 0.33, rearZ: 0.282, thickness: 0.075, crown: 0.006, pivot: [ 0.312, 0.348 ], frontScale: 0.6, panT: 0.25 * I, plateT: 0.25 * I, plateX: 0.0465, popPin: [ 0.15, - 0.09 ] },
};

export const DEFAULTS = { backAngle: 45, seatAngle: 0, padWidth: 'standard', wear: 0.1 };

const snap = ( v, list ) => list.reduce( ( a, b ) => ( Math.abs( b - v ) < Math.abs( a - v ) ? b : a ), list[ 0 ] );

// ---------------------------------------------------------------------------------
// helpers

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

/** Matrix that stands a +Y part on a surface point p with outward normal nrm. */
function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

/** Basis for a +Y-built part whose local Y runs along `axis` and local X along `side`. */
function alongAxis( origin, axis, side ) {

	const yv = axis.clone().normalize();
	const xv = side.clone().addScaledVector( yv, - side.dot( yv ) ).normalize();
	const zv = new THREE.Vector3().crossVectors( xv, yv );
	return basis( origin, xv, yv, zv );

}

/** Collects geometries per material key and merges them (one mesh per key). */
class Bin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
		if ( ! geo.attributes.uv ) geo.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
		if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( geo );
		return geo;

	}

	/** tags[ key ] = [ finish slot, { seed, family, params } ] */
	meshes( prefix, tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			finishTag( mesh, tags[ key ][ 0 ], tags[ key ][ 1 ] );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

}

function hardwareKit() {

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		lockWasher: ring( 0.87 * I, 0.53 * I, 0.125 * I ),
		flatWasher: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
		// 5/8" pivot bolts
		headL: G.createHexBoltHeadGeometry( { acrossFlats: 0.9375 * I, height: 0.39 * I } ),
		washerL: ring( 1.3 * I, 0.68 * I, 0.11 * I ),
		nutL: G.createHexBoltHeadGeometry( { acrossFlats: 0.9375 * I, height: 0.55 * I } ),
		stubL: G.createChamferedCylinderGeometry( { radius: 0.31 * I, length: 0.35 * I, chamfer: 0.03 * I, center: false, segments: 16 } ),
		shankL: ( len ) => G.createChamferedCylinderGeometry( { radius: 0.3125 * I, length: len, chamfer: 0.0005, center: true, segments: 20 } ),
	};

}

/**
 * Saddle seat: the shared crowned pad, warped in plan (narrow waist + nose towards the front)
 * and with a shallow dip along the top. Normals are transformed with the warp's inverse
 * transpose so the shading stays seamless. Local frame as the shared pad (length along Z,
 * +Z = front, underside at y = 0).
 */
function createSaddleSeatGeometry( o ) {

	const g = createUpholsteredPadGeometry( o.pad );
	const L = o.pad.length, T = o.pad.thickness;
	const fs = o.frontScale, dip = o.dip;
	const sm = ( a, b, x ) => {

		const t = THREE.MathUtils.clamp( ( x - a ) / ( b - a ), 0, 1 );
		return t * t * ( 3 - 2 * t );

	};

	const s = ( z ) => 1 - ( 1 - fs ) * sm( 0.3, 0.74, ( z + L / 2 ) / L ); // width scale (rear 1 -> front fs)
	const k = ( z ) => 1 - ( dip / T ) * Math.pow( Math.sin( Math.PI * THREE.MathUtils.clamp( ( z + L / 2 ) / L, 0, 1 ) ), 2 ) * 0.9; // height scale
	const e = 1e-4;
	const p = g.attributes.position, n = g.attributes.normal;
	for ( let i = 0; i < p.count; i ++ ) {

		const x = p.getX( i ), y = p.getY( i ), z = p.getZ( i );
		const sv = s( z ), kv = k( z );
		const ds = ( s( z + e ) - s( z - e ) ) / ( 2 * e ), dk = ( k( z + e ) - k( z - e ) ) / ( 2 * e );
		p.setXYZ( i, x * sv, y * kv, z );
		const nx = n.getX( i ), ny = n.getY( i ), nz = n.getZ( i );
		const mx = nx / sv, my = ny / kv, mz = nz - x * ds * nx / sv - y * dk * ny / kv;
		const l = Math.hypot( mx, my, mz ) || 1;
		n.setXYZ( i, mx / l, my / l, mz / l );

	}

	p.needsUpdate = n.needsUpdate = true;
	g.computeBoundingBox();
	g.computeBoundingSphere();
	return g;

}

/** Smooth round tube (handles) along a polyline: resampled every 4 mm, centripetal spline. */
function roundTubeGeometry( pts, r ) {

	const dense = [];
	for ( let i = 0; i < pts.length - 1; i ++ ) {

		const n = Math.max( 1, Math.ceil( pts[ i ].distanceTo( pts[ i + 1 ] ) / 0.004 ) );
		for ( let k = 0; k < n; k ++ ) dense.push( pts[ i ].clone().lerp( pts[ i + 1 ], k / n ) );

	}

	dense.push( pts[ pts.length - 1 ].clone() );
	const curve = new THREE.CatmullRomCurve3( dense, false, 'centripetal' );
	return new THREE.TubeGeometry( curve, Math.min( 400, dense.length ), r, 24, false );

}

/** Rotation of a 2-D [z, y] offset by angle a (rad) about X, lifting -Z (back pad sense). */
const rotBack = ( [ u, v ], a ) => [ v * Math.sin( a ) + u * Math.cos( a ), v * Math.cos( a ) - u * Math.sin( a ) ];

/**
 * Ladder kinematics for a back angle (deg): hinge H (world [z, y]), direction angle theta of
 * the ladder axis (from H towards the catch pin) and s, the notch distance along it.
 */
export function ladderPose( backAngle ) {

	const B = DIM.back, LD = DIM.ladder;
	const [ hu, hv ] = rotBack( LD.hinge, backAngle * D2R );
	const H = [ B.pivot[ 0 ] + hu, B.pivot[ 1 ] + hv ];
	const dz = LD.pin[ 0 ] - H[ 0 ], dy = LD.pin[ 1 ] - H[ 1 ];
	const L = Math.hypot( dz, dy );
	const s = Math.sqrt( L * L - LD.nc * LD.nc );
	const theta = Math.atan2( dy, dz ) - Math.atan2( LD.nc, s );
	return { H, theta, s };

}

/**
 * @param {object} [options]
 * @param {number} [options.backAngle=45]  0, 15, 30, 45, 60 or 75 (deg; snapped)
 * @param {number} [options.seatAngle=0]   0, 15 or 30 (deg; snapped)
 * @param {'standard'|'xl'} [options.padWidth='standard']  11.5 in or 13.5 in pads
 * @param {string|object} [options.finish]  finish spec: preset name or per-slot patch; slots frame, upholstery, metal, hardware, rubber, plastic
 * @param {number} [options.wear=0.1]  powder-coat edge wear 0..1
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const padW = PAD_WIDTHS[ o.padWidth ] ?? PAD_WIDTHS.standard;
	const SX = DIM.side;

	const root = new THREE.Group();
	root.name = 'adjustable-bench';

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		ladder: [ 'metal', { seed: 3 } ],
		pin: [ 'metal', { seed: 7 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		tyre: [ 'rubber', { seed: 11, params: { roughness: 0.55 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		knob: [ 'rubber', { seed: 10, params: { roughness: 0.35 } } ],
	};

	function padMesh( geo, name, seed ) {

		const [ shellGeo, boardGeo ] = splitGroups( geo );
		const g = new THREE.Group();
		g.name = name;
		const shell = finishTag( new THREE.Mesh( shellGeo ), 'upholstery', { seed, params: { grain: 1, sheen: 0.45, wear: 0.2, stitch: false } } );
		const board = finishTag( new THREE.Mesh( boardGeo ), 'rubber', { seed: 23, params: { roughness: 0.68 } } );
		shell.name = `${name} (vinyl)`;
		board.name = `${name} (board)`;
		g.add( shell, board );
		g.traverse( ( m ) => {

			if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

		} );
		return g;

	}

	const hw = hardwareKit();

	// ---- shared builders (bin first) ---------------------------------------------------------
	/** Bolt head + lock washer at p (outward normal n); optional washer + nut + stub at `far`. */
	function bolt( bin, p, n, far, big = false ) {

		const lw = big ? 0.11 * I : 0.125 * I;
		bin.add( 'zinc', ( big ? hw.washerL : hw.lockWasher ).clone(), onSurface( p, n ) );
		bin.add( 'zinc', ( big ? hw.headL : hw.head ).clone(), onSurface( p.clone().addScaledVector( n, lw ), n, 0.3 ) );
		if ( far ) {

			const fn = n.clone().negate();
			const wt = big ? 0.11 * I : 0.1 * I, nh = big ? 0.55 * I : 0.4375 * I;
			bin.add( 'zinc', ( big ? hw.washerL : hw.flatWasher ).clone(), onSurface( far, fn ) );
			bin.add( 'zinc', ( big ? hw.nutL : hw.nut ).clone(), onSurface( far.clone().addScaledVector( fn, wt ), fn, 0.5 ) );
			bin.add( 'zinc', ( big ? hw.stubL : hw.stub ).clone(), onSurface( far.clone().addScaledVector( fn, wt + nh - 0.0005 ), fn ) );

		}

	}

	/** Flat plate from a 2-D outline (or a THREE.Shape) on a face: origin, u, v axes, n normal. */
	function plate( bin, key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008 ) {

		let uu = u.clone(), mirror = false;
		if ( new THREE.Vector3().crossVectors( u, v ).dot( n ) < 0 ) {

			uu = u.clone().negate();
			mirror = true;

		}

		const shape = new THREE.Shape();
		const P = mirror ? pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse() : pts;
		P.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
		shape.closePath();
		for ( const h of holes ) {

			if ( Array.isArray( h[ 0 ] ) ) {

				// polygon hole
				const hp = mirror ? h.map( ( [ a, b ] ) => [ - a, b ] ).reverse() : h;
				const path = new THREE.Path();
				hp.forEach( ( [ a, b ], i ) => ( i ? path.lineTo( a, b ) : path.moveTo( a, b ) ) );
				path.closePath();
				shape.holes.push( path );

			} else shape.holes.push( G.circlePath( h[ 2 ], mirror ? - h[ 0 ] : h[ 0 ], h[ 1 ] ) );

		}

		const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: 16 } );
		bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v, n ) );

	}

	function tube( bin, key, start, axis, side, opts ) {

		bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis, side ) );

	}

	function weld( bin, origin, dir, side, w, d, plane, r = 0.0032 ) {

		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r } ) );

	}

	function endCap( bin, at, axis, side, w, d ) {

		bin.add( 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11 } ), alongAxis( at, axis, side ) );

	}

	/** Round bar / pin along X from x0 to x1 at (y, z). */
	function rod( bin, key, x0, x1, y, z, r, chamfer = 0.0008 ) {

		const g = G.createChamferedCylinderGeometry( { radius: r, length: Math.abs( x1 - x0 ), chamfer, center: true, segments: 24 } );
		g.rotateZ( Math.PI / 2 );
		bin.add( key, g, new THREE.Matrix4().makeTranslation( ( x0 + x1 ) / 2, y, z ) );

	}

	/** Caster-style wheel along X: rubber tyre + hub, centre c, the hub boss on the frame side. */
	function wheel( bin, c, r, w ) {

		const rh = r * 0.62, e = 0.004;
		const tyre = G.revolveProfile( [ [ rh, - w / 2 ], [ r - e, - w / 2 ], [ r, - w / 2 + e ], [ r, w / 2 - e ], [ r - e, w / 2 ], [ rh, w / 2 ] ], { segments: 40, closed: true, creaseAngle: 50 } );
		const hub = G.revolveProfile( [ [ 0, - w / 2 - 0.002 ], [ rh * 0.55, - w / 2 - 0.002 ], [ rh * 0.6, - w / 2 + 0.001 ], [ rh, - w / 2 + 0.002 ], [ rh, w / 2 - 0.002 ], [ rh * 0.6, w / 2 - 0.001 ], [ rh * 0.55, w / 2 + 0.002 ], [ 0, w / 2 + 0.002 ] ], { segments: 28, creaseAngle: 40 } );
		const m = new THREE.Matrix4().makeRotationZ( Math.PI / 2 ).setPosition( c );
		bin.add( 'tyre', tyre, m.clone() );
		bin.add( 'cap', hub, m.clone() );

	}

	const TB = DIM.tube, TH = TB / 2;
	const frame = new Bin();

	// ===================================================================================
	// Rear cross foot, wheel arms, rubber feet, wheels
	// ===================================================================================
	const RF = DIM.rearFoot;
	const footY0 = RF.pad, footY1 = RF.pad + RF.h;
	{

		const xIn = RF.armX - RF.arm / 2;
		tube( frame, 'frame', V( - xIn, ( footY0 + footY1 ) / 2, RF.z ), X, Z, { width: RF.d, depth: RF.h, length: 2 * xIn } );
		for ( const sx of [ - 1, 1 ] ) {

			const x = sx * RF.armX;
			const z0 = RF.z + RF.d / 2;
			tube( frame, 'frame', V( x, ( footY0 + footY1 ) / 2, z0 ), Z.clone().negate(), X, { width: RF.arm, depth: RF.arm, length: z0 - RF.armZ1 } );
			endCap( frame, V( x, ( footY0 + footY1 ) / 2, RF.armZ1 ), Z.clone().negate(), X, RF.arm, RF.arm );
			endCap( frame, V( x, ( footY0 + footY1 ) / 2, z0 ), Z, X, RF.arm, RF.arm );
			weld( frame, V( sx * xIn, ( footY0 + footY1 ) / 2, RF.z ), X, Z, RF.d, RF.h, { point: V( sx * xIn, 0, 0 ), normal: X }, 0.0028 );
			// rubber foot pad under the corner, with a tab running forward
			frame.add( 'rubber', G.createBevelBoxGeometry( { width: RF.arm + 0.012, height: RF.pad, depth: 0.105, radius: 0.0025 } ), new THREE.Matrix4().makeTranslation( x, RF.pad / 2, z0 - 0.04 ) );
			// rear wheel inboard of the arm end, axle bolt through the arm
			const W = DIM.rearWheel;
			const wx = x - sx * ( RF.arm / 2 + 0.003 + W.w / 2 );
			wheel( frame, V( wx, W.r + 0.003, W.z ), W.r, W.w );
			bolt( frame, V( x + sx * RF.arm / 2, W.r + 0.003, W.z ), V( sx, 0, 0 ), V( wx - sx * ( W.w / 2 + 0.002 ), W.r + 0.003, W.z ) );

		}

	}

	// ===================================================================================
	// Rear post, pockets
	// ===================================================================================
	const RP = DIM.rearPost;
	const capT = 0.006;
	tube( frame, 'frame', V( 0, footY1, RP.z ), Y, X, { width: RP.w, depth: RP.d, length: RP.top - capT - footY1 } );
	frame.add( 'cap', G.createEndCapGeometry( { width: RP.w, depth: RP.d, wall: T11, radius: 2 * T11, thickness: capT } ), alongAxis( V( 0, RP.top - capT, RP.z ), Y, X ) );
	weld( frame, V( 0, footY1, RP.z ), Y, X, RP.w, RP.d, { point: V( 0, footY1, 0 ), normal: Y }, 0.0028 );
	// side pockets: open-top boxes bolted to the post's side faces
	for ( const sx of [ - 1, 1 ] ) {

		const xi = sx * RP.w / 2, xo = sx * ( RP.w / 2 + 0.048 );
		const zf = RP.z + 0.028, zr = RP.z - 0.044, yb = 0.12, yt = 0.25;
		const t = 0.1875 * I;
		// outer trapezoid plate
		const out = [ [ zr - 0.012, yb ], [ zf + 0.012, yb ], [ zf + 0.012, yt - 0.03 ], [ zf - 0.01, yt ], [ zr - 0.012, yt ] ];
		plate( frame, 'frame', out, V( xo, 0, 0 ), Z, Y, V( sx, 0, 0 ), t, [ [ RP.z + 0.006, yt - 0.04, 0.0085 ], [ zf - 0.004, yb + 0.022, 0.0085 ], [ zr + 0.004, yb + 0.022, 0.0085 ] ] );
		// front, rear and bottom walls
		const wallW = Math.abs( xo - xi );
		for ( const zz of [ zf, zr ] ) frame.add( 'frame', G.createBevelBoxGeometry( { width: wallW, height: yt - yb - ( zz === zf ? 0.03 : 0 ), depth: t, radius: 0.0008 } ), new THREE.Matrix4().makeTranslation( ( xi + xo ) / 2, yb + ( yt - yb - ( zz === zf ? 0.03 : 0 ) ) / 2, zz ) );
		frame.add( 'frame', G.createBevelBoxGeometry( { width: wallW, height: t, depth: zf - zr, radius: 0.0008 } ), new THREE.Matrix4().makeTranslation( ( xi + xo ) / 2, yb + t / 2, ( zf + zr ) / 2 ) );
		// black rubber bumper liner inside
		frame.add( 'rubber', G.createBevelBoxGeometry( { width: wallW - 0.012, height: 0.05, depth: zf - zr - 0.012, radius: 0.004 } ), new THREE.Matrix4().makeTranslation( ( xi + xo ) / 2, yb + t + 0.025, ( zf + zr ) / 2 ) );
		for ( const [ zz, yy ] of [ [ RP.z + 0.006, yt - 0.04 ], [ zf - 0.004, yb + 0.022 ], [ zr + 0.004, yb + 0.022 ] ] ) bolt( frame, V( xo + sx * t, yy, zz ), V( sx, 0, 0 ) );

	}

	// ===================================================================================
	// Spine with swan neck, front post, lower S-rail
	// ===================================================================================
	const S = DIM.spine;
	const FP = DIM.frontPost;
	const fpB = V( 0, FP.bottom[ 1 ], FP.bottom[ 0 ] ), fpT = V( 0, FP.top[ 1 ], FP.top[ 0 ] );
	const fpDir = fpT.clone().sub( fpB ).normalize();
	const fpRearN = new THREE.Vector3().crossVectors( X, fpDir ).negate(); // rear face normal (-Z-ish)
	if ( fpRearN.z > 0 ) fpRearN.negate();
	const fpRearPlane = { point: fpB.clone().addScaledVector( fpRearN, TH ), normal: fpRearN.clone().negate() };
	const fpFrontN = fpRearN.clone().negate();
	const fpAt = ( y ) => fpB.clone().addScaledVector( fpDir, ( y - fpB.y ) / fpDir.y );
	{

		const na = S.neckAngle * D2R;
		const pts = bentPath( [ V( 0, S.y, S.z0 ), V( 0, S.y, S.neckZ ), V( 0, S.y + 0.3 * Math.sin( na ), S.neckZ + 0.3 * Math.cos( na ) ) ], S.neckR, 14 );
		frame.add( 'frame', createSweptTubeGeometry( { points: pts, width: TB, depth: TB, side: X, cutEnd: fpRearPlane } ) );
		weld( frame, V( 0, S.y, S.z0 ), Z, X, TB, TB, { point: V( 0, 0, S.z0 ), normal: Z } );
		const nd = V( 0, Math.sin( na ), Math.cos( na ) );
		const neckEndC = V( 0, S.y, S.neckZ ); // bend corner on the neck's centre line
		// weld where the neck meets the post's rear face
		const k = fpRearPlane.point.clone().sub( neckEndC ).dot( fpRearPlane.normal ) / nd.dot( fpRearPlane.normal );
		weld( frame, neckEndC.clone().addScaledVector( nd, k ), nd, X, TB, TB, fpRearPlane );

	}

	// front post (3x3), raked: bottom forward
	{

		const a = fpAt( 0.0 ), b = fpAt( FP.top[ 1 ] + 0.2 );
		frame.add( 'frame', createSweptTubeGeometry( { points: [ a, b ], width: TB, depth: TB, side: X, cutStart: { point: V( 0, FP.bottom[ 1 ], 0 ), normal: Y }, cutEnd: { point: V( 0, FP.top[ 1 ], 0 ), normal: Y }, capEnd: true } ) );
		weld( frame, fpB, fpDir, X, TB, TB, { point: V( 0, FP.bottom[ 1 ], 0 ), normal: Y } );

	}

	// lower rail: branches off the spine underside, dips, runs to the rear post
	{

		const LR = DIM.lowerRail;
		const pts = bentPath( [ V( 0, S.y, LR.branchZ ), V( 0, LR.y, LR.dipZ ), V( 0, LR.y, RP.z + RP.d / 2 - 0.02 ) ], LR.bendR, 14 );
		const spineBottom = { point: V( 0, S.y - TH, 0 ), normal: Y.clone().negate() };
		const postFace = { point: V( 0, 0, RP.z + RP.d / 2 ), normal: Z };
		frame.add( 'frame', createSweptTubeGeometry( { points: pts, width: LR.w, depth: LR.h, side: X, cutStart: spineBottom, cutEnd: postFace } ) );
		const d0 = pts[ 1 ].clone().sub( pts[ 0 ] ).normalize();
		weld( frame, pts[ 0 ], d0, X, LR.w, LR.h, spineBottom, 0.003 );
		weld( frame, V( 0, LR.y, RP.z ), Z, X, LR.w, LR.h, postFace, 0.003 );

	}

	// ===================================================================================
	// Front cross foot, wheel brackets, wheels, rubber pads
	// ===================================================================================
	const FF = DIM.frontFoot;
	const ffY = FF.pad + TH;
	{

		tube( frame, 'frame', V( - FF.x, ffY, FF.z ), X, Z.clone().negate(), { width: TB, depth: TB, length: 2 * FF.x } );
		const W = DIM.frontWheel;
		const t = 0.25 * I;
		for ( const sx of [ - 1, 1 ] ) {

			const xo = sx * FF.x;
			// end bracket plate (closes the tube end and carries the wheel behind the foot)
			const zf = FF.z + TH + 0.004, zr = W.z - 0.035, yb = FF.pad + 0.004, yt = ffY + TH + 0.012;
			plate( frame, 'frame', [ [ zr, yb + 0.012 ], [ zr + 0.012, yb ], [ zf, yb ], [ zf, yt ], [ zr + 0.03, yt ], [ zr, yt - 0.03 ] ], V( xo, 0, 0 ), Z, Y, V( sx, 0, 0 ), t, [ [ FF.z, ffY, 0.0075 ] ] );
			bolt( frame, V( xo + sx * t, ffY - 0.026, FF.z + 0.012 ), V( sx, 0, 0 ) );
			const wx = xo - sx * ( 0.003 + W.w / 2 );
			wheel( frame, V( wx, W.r + 0.004, W.z ), W.r, W.w );
			bolt( frame, V( xo + sx * t, W.r + 0.004, W.z ), V( sx, 0, 0 ), V( wx - sx * ( W.w / 2 + 0.002 ), W.r + 0.004, W.z ) );
			frame.add( 'rubber', G.createBevelBoxGeometry( { width: 0.07, height: FF.pad, depth: TB + 0.004, radius: 0.0025 } ), new THREE.Matrix4().makeTranslation( sx * ( FF.x - 0.05 ), FF.pad / 2, FF.z ) );

		}

	}

	// carry handle: round tube out of the post's front face, bending into an angled grip
	{

		const H = DIM.handle;
		const p0 = fpAt( H.y );
		p0.x = H.x;
		const gd = H.gripDrop * D2R;
		const bend = V( H.x, H.y, H.z - H.r );
		const end = bend.clone().add( V( H.grip * Math.cos( gd ), - H.grip * Math.sin( gd ), 0 ) );
		const pts = bentPath( [ p0.clone().addScaledVector( fpFrontN, - 0.01 ), bend, end ], 0.032, 12 );
		frame.add( 'frame', roundTubeGeometry( pts, H.r ) );
		// domed end
		const domePts = [ [ 0, 0 ] ];
		for ( let i = 0; i <= 8; i ++ ) {

			const t = ( i / 8 ) * Math.PI / 2;
			domePts.push( [ H.r * Math.cos( t ), H.r * 0.7 * Math.sin( t ) ] );

		}

		domePts[ domePts.length - 1 ][ 0 ] = 0;
		const dome = G.revolveProfile( domePts, { segments: 32, creaseAngle: 60 } );
		const gdir = end.clone().sub( bend ).normalize();
		frame.add( 'frame', dome, alongAxis( end, gdir, Z ) );
		const hd = bend.clone().sub( pts[ 0 ] ).normalize();
		frame.add( 'frame', createWeldBeadGeometry( sectionRing( { origin: pts[ 0 ], dir: hd, side: Y, width: 2 * H.r, depth: 2 * H.r, radius: H.r * 0.95, plane: { point: fpAt( H.y ).addScaledVector( fpFrontN, TH ), normal: fpFrontN } } ), { radius: 0.0026 } ) );

	}

	// ===================================================================================
	// Back-pad clevis (post, cap plate, lugs, pivot bolt)
	// ===================================================================================
	const B = DIM.back;
	const P = V( 0, B.pivot[ 1 ], B.pivot[ 0 ] );
	const CL = DIM.clevis;
	const railW = TB, railH = 2 * I;
	const lugX0 = railW / 2 + 0.0016;
	{

		const pz = P.z - 0.008;
		tube( frame, 'frame', V( 0, S.y + TH, pz ), Y, X, { width: CL.post, depth: CL.post, length: CL.top - ( S.y + TH ) } );
		weld( frame, V( 0, S.y + TH, pz ), Y, X, CL.post, CL.post, { point: V( 0, S.y + TH, 0 ), normal: Y }, 0.0028 );
		const pt = 0.25 * I;
		frame.add( 'frame', G.createBevelBoxGeometry( { width: 2 * ( lugX0 + CL.lugT ) + 0.004, height: pt, depth: 0.06, radius: 0.001 } ), new THREE.Matrix4().makeTranslation( 0, CL.top + pt / 2, pz - 0.004 ) );
		// lugs: eye round the pivot, front edge inside the eye radius (the pad overhang swings past)
		const r = CL.lugR;
		const yb = CL.top + pt;
		const pts = [ [ P.z - 0.042, yb ], [ P.z + 0.017, yb ], [ P.z + 0.017, P.y - Math.sqrt( r * r - 0.017 * 0.017 ) ] ];
		const a0 = Math.atan2( - Math.sqrt( r * r - 0.017 * 0.017 ), 0.017 );
		const a1 = Math.PI + 0.5;
		for ( let i = 1; i <= 14; i ++ ) {

			const t = a0 + ( i / 14 ) * ( a1 - a0 );
			pts.push( [ P.z + r * Math.cos( t ), P.y + r * Math.sin( t ) ] );

		}

		for ( const sx of [ - 1, 1 ] ) plate( frame, 'frame', pts, V( sx * lugX0, 0, 0 ), Z, Y, V( sx, 0, 0 ), CL.lugT, [ [ P.z, P.y, 0.34 * I ] ] );
		// pivot bolt: head +X, nut -X, shank across
		const xo = lugX0 + CL.lugT;
		bolt( frame, V( xo, P.y, P.z ), X, V( - xo, P.y, P.z ), true );
		frame.add( 'zinc', hw.shankL( 2 * xo ), new THREE.Matrix4().makeRotationZ( Math.PI / 2 ).setPosition( P ) );

	}

	// ===================================================================================
	// Seat pivot tube + gusset, sector plate, catch pin
	// ===================================================================================
	const ST = DIM.seat;
	const SP = V( 0, ST.pivot[ 1 ], ST.pivot[ 0 ] );
	{

		const tubeR = 0.66 * I;
		const half = ST.plateX - 0.001;
		frame.add( 'frame', G.createSleeveGeometry( { radius: tubeR, innerRadius: tubeR - T11, length: 2 * half, axis: 'x', center: true, chamfer: 0.0006 } ), new THREE.Matrix4().makeTranslation( 0, SP.y, SP.z ) );
		// gusset from the neck up to the tube
		const gt = 0.375 * I;
		const pts = [ [ SP.z - 0.012, SP.y - 0.01 ], [ SP.z - 0.02, 0.24 ], [ SP.z + 0.085, 0.24 ], [ SP.z + 0.085, 0.29 ], [ SP.z + 0.012, SP.y - 0.01 ] ];
		plate( frame, 'frame', pts, V( - gt / 2, 0, 0 ), Z, Y, X, gt );
		// pivot bolt
		const xo = ST.plateX + ST.plateT + 0.0006;
		bolt( frame, V( xo, SP.y, SP.z ), X, V( - xo, SP.y, SP.z ), true );
		frame.add( 'zinc', hw.shankL( 2 * xo ), new THREE.Matrix4().makeRotationZ( Math.PI / 2 ).setPosition( SP ) );

		// sector plate on the +X faces of the neck / post with three pop-pin holes
		const sp = ST.popPin;
		const holes = SEAT_ANGLES.map( ( b ) => {

			const a = b * D2R;
			const z = sp[ 0 ] * Math.cos( a ) - sp[ 1 ] * Math.sin( a ), y = sp[ 1 ] * Math.cos( a ) + sp[ 0 ] * Math.sin( a );
			return [ SP.z + z, SP.y + y, 0.0068 ];

		} );
		// fan from near the pivot out past the holes (radius ~ |popPin| + 0.022)
		const rr = Math.hypot( sp[ 0 ], sp[ 1 ] );
		const ang = holes.map( ( h ) => Math.atan2( h[ 1 ] - SP.y, h[ 0 ] - SP.z ) );
		const pts2 = [ [ SP.z + 0.055 * Math.cos( ang[ 0 ] - 0.28 ), SP.y + 0.055 * Math.sin( ang[ 0 ] - 0.28 ) ] ];
		for ( let i = 0; i <= 12; i ++ ) {

			const t = ang[ 0 ] - 0.28 + ( i / 12 ) * ( ang[ 2 ] - ang[ 0 ] + 0.36 );
			pts2.push( [ SP.z + ( rr + 0.02 ) * Math.cos( t ), SP.y + ( rr + 0.02 ) * Math.sin( t ) ] );

		}

		pts2.push( [ SP.z + 0.06 * Math.cos( ang[ 2 ] + 0.22 ), SP.y + 0.06 * Math.sin( ang[ 2 ] + 0.22 ) ] );
		plate( frame, 'frame', pts2, V( SX * TH, 0, 0 ), Z, Y, V( SX, 0, 0 ), 0.25 * I, holes );
		root.userData.seatHoles = holes;

	}

	// catch pin (zinc) on the spine's +X face, with a collar outside the ladder
	const LD = DIM.ladder;
	{

		const [ fz, fy ] = LD.pin;
		rod( frame, 'pin', SX * ( TH - 0.002 ), SX * ( LD.x + LD.t / 2 + 0.0045 ), fy, fz, LD.pinR );
		const collar = G.revolveProfile( [ [ 0, 0 ], [ 0.0165, 0 ], [ 0.0175, 0.001 ], [ 0.0175, 0.0065 ], [ 0.0165, 0.0078 ], [ 0.006, 0.0085 ], [ 0, 0.0085 ] ], { segments: 28, creaseAngle: 40 } );
		frame.add( 'pin', collar, onSurface( V( SX * ( LD.x + LD.t / 2 + 0.0045 ), fy, fz ), V( SX, 0, 0 ) ) );
		weld( frame, V( SX * TH, fy, fz ), V( SX, 0, 0 ), Z, 2 * LD.pinR, 2 * LD.pinR, { point: V( SX * TH, 0, 0 ), normal: X }, 0.002 );

	}

	root.add( ...frame.meshes( 'frame', tags ) );

	// ===================================================================================
	// Back assembly (local origin = pivot; local z = along the pad towards the seat)
	// ===================================================================================
	const back = new THREE.Group();
	back.name = 'back-assembly';
	const bBin = new Bin();
	{

		tube( bBin, 'frame', V( 0, 0, - B.railBack ), Z, X, { width: railW, depth: railH, length: B.railBack + B.railFront, holes: [ { faces: [ 'left', 'right' ], diameter: 0.75 * I, positions: [ B.railBack ] } ] } );
		endCap( bBin, V( 0, 0, - B.railBack ), Z.clone().negate(), X, railW, railH );
		endCap( bBin, V( 0, 0, B.railFront ), Z, X, railW, railH );
		// ladder support arm: plate welded to the rail's +X face, hinge eye below the rail
		const [ hu, hv ] = LD.hinge;
		const t = 0.25 * I;
		const pts = [ [ hu - 0.05, railH / 2 - 0.004 ], [ hu + 0.04, railH / 2 - 0.004 ], [ hu + 0.04, - railH / 2 ] ];
		for ( let i = 0; i <= 14; i ++ ) {

			const a = ( - 10 - ( 180 * i ) / 14 ) * D2R;
			pts.push( [ hu + 0.024 * Math.cos( a ), hv + 0.024 * Math.sin( a ) ] );

		}

		pts.push( [ hu - 0.05, - railH / 2 ] );
		plate( bBin, 'frame', pts, V( SX * railW / 2, 0, 0 ), Z, Y, V( SX, 0, 0 ), t, [ [ hu, hv, 0.34 * I ] ] );
		weld( bBin, V( SX * ( railW / 2 + t ), 0, hu - 0.005 ), V( SX, 0, 0 ), Z, 0.09, 0.004, { point: V( SX * ( railW / 2 + t ), 0, 0 ), normal: X }, 0.0022 );
		// hinge bolt: head on the ladder's outer face, nut on the arm's inner face
		const xl = LD.x + LD.t / 2 + 0.0005;
		bolt( bBin, V( SX * xl, hv, hu ), V( SX, 0, 0 ), V( SX * ( railW / 2 ), hv, hu ), true );
		bBin.add( 'zinc', hw.shankL( xl - railW / 2 ), new THREE.Matrix4().makeRotationZ( Math.PI / 2 ).setPosition( SX * ( xl + railW / 2 ) / 2, hv, hu ) );
		// pad (board on the rail top)
		const g = createUpholsteredPadGeometry( { width: padW, length: B.length, thickness: B.thickness, crown: B.crown, cornerRadius: 0.036, edgeRadius: 0.02, bottomRadius: 0.006, bulge: 0.0018, wrap: 0.03, welt: false, segments: { side: 0.016 } } );
		const pad = padMesh( g, 'back-pad', 21 );
		pad.applyMatrix4( basis( V( 0, railH / 2, B.overhang - B.length / 2 ), X, Y, Z ) );
		back.add( pad );

	}

	back.add( ...bBin.meshes( 'back-assembly', tags ) );
	back.position.copy( P );
	root.add( back );

	// ===================================================================================
	// Ladder (local origin = hinge H; local +Z = ladder axis towards the catch pin, +Y = notch edge)
	// ===================================================================================
	const ladder = new THREE.Group();
	ladder.name = 'ladder';
	const lBin = new Bin();
	const notchS = BACK_ANGLES.map( ( a ) => ladderPose( a ).s );
	{

		const hwd = LD.halfW, nc = LD.nc, sw = LD.slotW / 2;
		const sEnd = notchS[ notchS.length - 1 ] + LD.endMargin;
		const lean = LD.slotLean * D2R;
		const ad = [ Math.sin( lean ), Math.cos( lean ) ]; // slot axis (s, n), bottom -> mouth
		const pp = [ ad[ 1 ], - ad[ 0 ] ]; // perpendicular
		// outline in (s, n): hinge end arc -> rear edge -> far end -> notch edge back to hinge
		const pts = [];
		for ( let i = 0; i <= 12; i ++ ) {

			const a = ( 90 + ( 180 * i ) / 12 ) * D2R;
			pts.push( [ hwd * Math.cos( a ), hwd * Math.sin( a ) ] );

		}

		pts.push( [ sEnd - 0.012, - hwd ], [ sEnd, - hwd + 0.012 ], [ sEnd, hwd - 0.008 ], [ sEnd - 0.008, hwd ] );
		for ( let i = notchS.length - 1; i >= 0; i -- ) {

			const c = [ notchS[ i ], nc ];
			const tA = ( hwd - nc - sw * pp[ 1 ] ) / ad[ 1 ];
			const tB = ( hwd - nc + sw * pp[ 1 ] ) / ad[ 1 ];
			const A = [ c[ 0 ] + sw * pp[ 0 ] + tA * ad[ 0 ], hwd ];
			const Bp = [ c[ 0 ] - sw * pp[ 0 ] + tB * ad[ 0 ], hwd ];
			// small radius into the mouth
			pts.push( [ A[ 0 ] + 0.003, hwd ], [ c[ 0 ] + sw * pp[ 0 ] + ( tA - 0.004 ) * ad[ 0 ], nc + sw * pp[ 1 ] + ( tA - 0.004 ) * ad[ 1 ] ] );
			const a0 = Math.atan2( pp[ 1 ], pp[ 0 ] );
			for ( let k = 0; k <= 10; k ++ ) {

				const t = a0 - ( k / 10 ) * Math.PI;
				pts.push( [ c[ 0 ] + sw * Math.cos( t ), c[ 1 ] + sw * Math.sin( t ) ] );

			}

			pts.push( [ Bp[ 0 ] - 0.0005, hwd ] );

		}

		// triangular lightening hole between the hinge and the first notch
		const tri = [ [ 0.034, - 0.02 ], [ 0.07, - 0.02 ], [ 0.034, 0.018 ] ];
		plate( lBin, 'ladder', pts, V( SX * ( LD.x - LD.t / 2 ), 0, 0 ), Z, Y, V( SX, 0, 0 ), LD.t, [ [ 0, 0, 0.34 * I ], tri ], 0.0006 );
		// flange folded out along the plain edge
		lBin.add( 'ladder', G.createBevelBoxGeometry( { width: LD.flange, height: LD.t, depth: sEnd - 0.02, radius: 0.0012 } ), new THREE.Matrix4().makeTranslation( SX * ( LD.x + LD.t / 2 + LD.flange / 2 - 0.0002 ), - hwd - LD.t / 2 + 0.0006, ( sEnd - 0.02 ) / 2 + 0.008 ) );

	}

	ladder.add( ...lBin.meshes( 'ladder', tags ) );
	root.add( ladder );

	// ===================================================================================
	// Seat assembly (local origin = seat pivot; local z forward, y up)
	// ===================================================================================
	const seat = new THREE.Group();
	seat.name = 'seat-assembly';
	const sBin = new Bin();
	{

		const boardY = DIM.padHeight - ST.thickness - ST.crown; // board underside, flat
		const v0 = boardY - SP.y; // board underside in seat-local y
		const u0 = ST.rearZ - SP.z; // seat rear in seat-local z
		const panY = v0 - ST.panT / 2;
		const panLen = ST.length - 0.05;
		sBin.add( 'frame', G.createBevelBoxGeometry( { width: 0.15, height: ST.panT, depth: panLen, radius: 0.0012 } ), new THREE.Matrix4().makeTranslation( 0, panY, u0 + 0.018 + panLen / 2 ) );
		const vt = v0 - ST.panT; // plate top (under the pan)
		const r = 0.024;
		const pts = [ [ 0, vt ], [ 0.255, vt ], [ 0.255, - 0.04 ], [ 0.236, - 0.158 ], [ 0.07, - 0.112 ] ];
		for ( let i = 0; i <= 10; i ++ ) {

			const a = ( - 70 - ( 125 * i ) / 10 ) * D2R;
			pts.push( [ r * Math.cos( a ), r * Math.sin( a ) ] );

		}

		pts.push( [ - r, vt * 0.5 ] );
		const [ ku, kv ] = ST.popPin;
		for ( const sx of [ - 1, 1 ] ) {

			const holes = [ [ 0, 0, 0.34 * I ] ];
			if ( sx === SX ) holes.push( [ ku, kv, 0.0068 ] );
			plate( sBin, 'frame', pts, V( sx * ST.plateX, 0, 0 ), Z, Y, V( sx, 0, 0 ), ST.plateT, holes );
			// bolts: plate tabs to the pan brackets
			const xo = sx * ( ST.plateX + ST.plateT );
			for ( const [ bu, bv ] of [ [ 0.215, vt - 0.016 ], [ 0.205, - 0.122 ], [ 0.07, vt - 0.016 ] ] ) bolt( sBin, V( xo, bv, bu ), V( sx, 0, 0 ) );

		}

		// spring pop-pin on the +X plate: welded boss, zinc housing, black pull knob, pin through to the sector
		const x0 = SX * ( ST.plateX + ST.plateT );
		const prof = ( p2 ) => G.revolveProfile( p2, { segments: 32, creaseAngle: 40 } );
		const boss = prof( [ [ 0.0105, 0 ], [ 0.0165, 0 ], [ 0.0165, 0.007 ], [ 0.0155, 0.008 ], [ 0.0105, 0.008 ] ] );
		const housing = prof( [ [ 0, 0.008 ], [ 0.0105, 0.008 ], [ 0.0105, 0.034 ], [ 0.0095, 0.036 ], [ 0.004, 0.036 ], [ 0.004, 0.04 ], [ 0, 0.04 ] ] );
		const knob = prof( [ [ 0, 0.04 ], [ 0.006, 0.04 ], [ 0.009, 0.043 ], [ 0.017, 0.048 ], [ 0.019, 0.055 ], [ 0.018, 0.061 ], [ 0.013, 0.066 ], [ 0, 0.068 ] ] );
		const m = onSurface( V( x0, kv, ku ), V( SX, 0, 0 ) );
		sBin.add( 'frame', boss, m.clone() );
		sBin.add( 'pin', housing, m.clone() );
		sBin.add( 'knob', knob, m.clone() );
		rod( sBin, 'pin', SX * ( TH + 0.0022 ), SX * ( ST.plateX + 0.001 ), kv, ku, 0.0055 );

		// saddle seat pad
		const g = createSaddleSeatGeometry( {
			pad: { width: padW, length: ST.length, thickness: ST.thickness, crown: ST.crown, cornerRadius: 0.05, edgeRadius: 0.022, bottomRadius: 0.006, bulge: 0.002, wrap: 0.03, welt: false, segments: { side: 0.012, corner: 12 } },
			frontScale: ST.frontScale, dip: 0.006,
		} );
		const padG = padMesh( g, 'seat-pad', 22 );
		padG.applyMatrix4( basis( V( 0, v0, u0 + ST.length / 2 ), X, Y, Z ) );
		seat.add( padG );

	}

	seat.add( ...sBin.meshes( 'seat-assembly', tags ) );
	seat.position.copy( SP );
	root.add( seat );

	// ===================================================================================
	// Live adjustment
	// ===================================================================================
	const pose = { backAngle: null, seatAngle: null };
	function setAdjust( p = {} ) {

		const ba = snap( p.backAngle ?? pose.backAngle ?? DEFAULTS.backAngle, BACK_ANGLES );
		const sa = snap( p.seatAngle ?? pose.seatAngle ?? DEFAULTS.seatAngle, SEAT_ANGLES );
		back.rotation.set( ba * D2R, 0, 0 );
		const lp = ladderPose( ba );
		ladder.position.set( 0, lp.H[ 1 ], lp.H[ 0 ] );
		ladder.rotation.set( - lp.theta, 0, 0 );
		seat.rotation.set( - sa * D2R, 0, 0 );
		root.updateMatrixWorld( true );
		pose.backAngle = ba;
		pose.seatAngle = sa;
		root.userData.adjust = { backAngle: ba, seatAngle: sa, notch: BACK_ANGLES.indexOf( ba ), seatHole: SEAT_ANGLES.indexOf( sa ) };
		return root.userData.adjust;

	}

	root.userData.setAdjust = setAdjust;
	root.userData.options = { ...o, padWidth: PAD_WIDTHS[ o.padWidth ] ? o.padWidth : 'standard' };
	root.userData.notchS = notchS;
	root.userData.anchors = {
		backPivot: P.toArray(),
		seatPivot: SP.toArray(),
		catchPin: [ SX * TH, LD.pin[ 1 ], LD.pin[ 0 ] ],
	};
	setAdjust( { backAngle: o.backAngle, seatAngle: o.seatAngle } );

	return initFinish( root, meta, o.finish );

}
