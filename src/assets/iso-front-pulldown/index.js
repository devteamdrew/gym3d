// Iso-lateral front lat pulldown (plate loaded), in the style of a commercial plate-loaded iso-lateral front lat pulldown. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the seat / hoop end; the user sits facing +Z with the
// pivots BEHIND and above the head; Y up, metres; +X = "right" by this project's convention):
//   BASE        2x4 side rails (x = +-0.395) on 6 rubber feet, 2x3 cross rails (front, hoop, legs,
//               rear), a centre rail under the hoop, rubber foot strips on the two front cross rails.
//   A-FRAME     per side a bent front leg (kink at 0.73 m) and a rear leg (45 deg brace, then nearly
//               vertical to the rear), both in a plane splayed 10 deg out (x 0.19 at the top, 0.395 at
//               the rail), welded under the top crossbeam; two Z ties per side, two X ties across the
//               front legs. 3 storage horns per side, square to the leg face (10 deg up).
//   TOP         a V-bent 3x4 crossbeam (low in the middle), an outer and an inner post per side. A
//               1.5 in shaft runs from the outer post to the inner post through flange bearings, with
//               spacers either side of the arm hub; threaded ends with nuts.
//   ARMS        two independent straight black 2x4 lever arms (shared lever-arm.js) through the
//               pivots (y 1.58, z -0.15): the long end forward and up over the seat to a handle bar
//               that sweeps forward and inward to a foam grip with a down-turned end; the short end
//               back to the Olympic loading horn (outward). Built in the START pose (46 deg up); the
//               rig turns each arm about +X (positive = pull: handle down, horn up) through 80 deg.
//               Start bumper on a wedge on the crossbeam top under the rear end, stop bumper on a wedge
//               in front of the crossbeam under the handle end.
//   HOOP        an inverted-U 3x2 frame at x = 0 (legs at z 0.72 and 0.415, top 1.09 m): torso pad on
//               the rear leg, seat carriage (sleeve, gussets, saddle, pop-pin) sliding on the rear leg
//               (8 holes, 1 in pitch), thigh-hold swing arm pivoting on the front leg (6 pop-pin
//               positions, 4 deg each) with two thigh pads and a lift knob.
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setArm( side, u ),
// setSeatHeight( i ), setThighPad( i ). userData.state = { left, right: { u, angle, contact },
// seatHeight, seatTop, thighPad, thighAngle }. userData.rig = the lever rig. Plate anchors:
// userData.anchors.plateHorns (arm horns kind 'arm', parent 'arm-left' | 'arm-right', live; storage
// horns kind 'storage', parent null), anchors['arm-left' | 'arm-right'] = the arm groups. Build
// options `load` (45 lb plates per arm, 0..5, or [left, right]) and `storage` (the storage mix on the
// 6 storage horns), both real iron-plates through _shared/plate-loading.js.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import {
	PartBin, leverFrame, binMeshes, alongAxis, addPivotHub, addMember, addRoundBar, addPlateHorn,
	addStopBumper, addPopPin, createLeverRig, armMounts,
} from '../_shared/lever-arm.js';
import { boxAt } from '../_shared/linear-carriage.js';
import { loadPlates, hornMounts } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	// published 65 x 49 x 79 in (L x W x H)
	const overall = { depth: 65 * I, width: 49 * I, height: 79 * I };
	const foot = { h: 0.05, w: 0.075, d: 0.09, z: [ 0.775, 0.36, - 0.775 ] };
	const base = { railX: 0.395, w: 2 * I, h: 4 * I, zEnd: 0.8215, cross: { front: 0.785, hoop: 0.415, legs: - 0.10, rear: - 0.785 }, crossW: 2 * I, crossH: 3 * I };
	base.y0 = foot.h;
	base.top = foot.h + base.h;
	// pivot (both arms coaxial, axis X)
	const pivot = { y: 1.58, z: - 0.15 };
	// V crossbeam (3 in tall, 4 in deep), centre line y = yC + k |x|; posts stand on its ends
	// (the V beam ends inside a short fore-aft yoke bar under each outer post: 2.5 x 4 in, 0.24 long)
	const beam = { z: - 0.17, h: 3 * I, d: 4 * I, k: 0.148, half: 0.5 };
	const post = { x: 0.5, w: 2.5 * I, d: 4 * I, top: 1.72 };
	const yoke = { w: 2.5 * I, h: 4 * I, len: 0.24 };
	const inner = { x: 0.10, w: 2.5 * I, d: 4 * I, top: 1.66 };
	// arm: straight 2x4 beam, front length Lf (to the end face), rear length Lr; rest angle phi0
	// (from +Z, positive = down), ROM; horn on the rear end, outward
	const arm = { w: 2 * I, d: 4 * I, phi0: - 46, range: 80, Lr: 0.635 };
	const horn = { r: 0.58, length: 0.25, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.018, flange: { size: 0.095, thickness: 0.375 * I } };
	// arm x so the arm horn tip lands on the published 49 in width
	arm.x = overall.width / 2 - arm.w / 2 - horn.flange.thickness - horn.collar.thickness - horn.length - horn.cap;
	// front length so the top of the end cap is the published 79 in at rest
	{

		const a = - arm.phi0 * D2R; // 46 deg above horizontal
		arm.Lf = ( overall.height - pivot.y - Math.cos( a ) * ( arm.d / 2 + 0.0005 ) ) / Math.sin( a ) - 0.004;

	}

	// crossbeam height: its rear-top edge at the arm sits 34 mm under the arm's rear face at rest
	// (room for the start bumper + backing on its wedge)
	{

		// F.normal( phi0 ) = dir( phi0 + 90 ) = cos( phi0 + 90 ) Z - sin( phi0 + 90 ) Y (ref +Z, up -Y)
		const nz = Math.cos( ( arm.phi0 + 90 ) * D2R ), ny = - Math.sin( ( arm.phi0 + 90 ) * D2R );
		const zc = beam.z - beam.d / 2;
		const off = arm.d / 2 + 0.034;
		const yTop = pivot.y + ( off - ( zc - pivot.z ) * nz ) / ny;
		beam.yC = yTop - beam.h / 2 - beam.k * arm.x;

	}

	beam.yAt = ( x ) => beam.yC + beam.k * Math.abs( x ); // centre line
	const shaft = { d: 1.5 * I, hub: { d: 0.12, half: 0.045 } };
	const grip = { r: 0.5 * I, foamR: 0.0185 };
	const bumper = { start: [ - 0.19, - 0.12 ], stop: [ 0.10, 0.17 ], t: 0.022, th: 0.022, back: 0.008 };
	// A-frame legs: plane per side from x = top.x at the crossbeam underside to the rail centre at the
	// rail top; centre lines (z, y), ESTIMATED from the side view
	const leg = { w: 2.5 * I, d: 4 * I, topX: 0.19, front: [ [ - 0.165, 1.33 ], [ - 0.245, 0.73 ], [ - 0.10, base.top - 0.03 ] ], rear: [ [ - 0.18, 1.25 ], [ - 0.44, 0.99 ], [ - 0.60, base.top - 0.03 ] ], bendF: 0.10, bendR: 0.15 };
	leg.topY = beam.yAt( leg.topX ) - beam.h / 2;
	leg.xAt = ( y ) => leg.topX + ( base.railX - leg.topX ) * ( leg.topY - y ) / ( leg.topY - base.top );
	leg.tilt = Math.atan2( base.railX - leg.topX, leg.topY - base.top );
	const ties = { z: [ 0.74, 0.40 ], x: [ 0.86, 0.60 ], w: 2 * I };
	// storage horns per side (square to the leg's outer face): 1 low on the front leg, 2 on the rear leg
	const storage = { list: [ { on: 'front', y: 0.315 }, { on: 'rear', y: 0.69 }, { on: 'rear', y: 0.26 } ], length: 0.15, sleeveD: 0.0485, collar: { diameter: 0.10, thickness: 0.012 }, cap: 0.018, flange: { size: 0.09, thickness: 0.375 * I } };
	// hoop (inverted U at x = 0): 3 in across X, 2 in along Z
	const hoop = { w: 3 * I, d: 2 * I, zF: 0.72, zR: 0.415, top: 1.09, bend: 0.075, split: 0.95 };
	const torso = { w: 0.20, h: 0.27, t: 0.065, plateT: 0.006 };
	// seat: saddle on a carriage sliding on the hoop rear leg, 8 pop-pin holes at 1 in pitch
	const seat = { w: 0.32, len: 0.31, t: 0.075, crown: 0.012, taper: - 0.19, zFront: 0.36, top0: 0.53, pitch: 1 * I, positions: 8, def: 3, sleeve: { len: 0.15, below: 0.111, pin: 0.075 } };
	// thigh hold: swing arm on the hoop front leg, 6 pop-pin positions 4 deg apart (0 = highest)
	const thigh = { pivot: [ 0.885, 0.72 ], positions: 6, step: 4, def: 1, pinR: 0.065, pinPhi0: 10, pad: { len: 0.23, w: 0.105, t: 0.06, x: 0.12 }, split: [ 0.52, 0.855 ], padC: [ 0.49, 0.80 ] };
	return { overall, foot, base, pivot, beam, post, yoke, inner, arm, horn, shaft, grip, bumper, leg, ties, storage, hoop, torso, seat, thigh };

} )();

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, seatHeight: DIM.seat.def, thighPad: DIM.thigh.def, load: 0, storage: false, wear: 0.1 };

// storage preview per side: horn 1 (low, front leg) .. 3 (low, rear leg); official suggested mix is
// 6 x 45, 4 x 25, 4 x 10 lb
const STORAGE_MIX = [ [ 10, 10 ], [ 45, 45, 45 ], [ 25, 25 ] ];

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

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		washer: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
	};

}

function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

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

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius, pitch: 0.0095, segments: 4 } ) );

		},
		endCap( at, axis, side, w, d ) {

			bin.add( 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11, plug: 0 } ), alongAxis( at, axis, side ) );

		},
		/** Flat plate from an outline (a, b) on axes u, v at origin, thickness along n (from the face). */
		plate( key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008 ) {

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
			const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: 16 } );
			bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v.clone(), n.clone() ) );

		},
		/** Hex bolt head + washer on a surface; optional washer + nut + stub on the far face. */
		bolt( p, n, far, key = 'hw' ) {

			bin.add( key, hw.washer.clone(), onSurface( p, n ) );
			bin.add( key, hw.head.clone(), onSurface( p.clone().addScaledVector( n, 0.1 * I ), n, 0.3 ) );
			if ( far ) {

				const fn = n.clone().negate();
				bin.add( key, hw.washer.clone(), onSurface( far, fn ) );
				bin.add( key, hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
				bin.add( key, hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

			}

		},
	};
	return K;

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

/** Point on a polyline where it crosses height y (first crossing from the top), plus the local tangent. */
function atHeight( path, y ) {

	for ( let i = 1; i < path.length; i ++ ) {

		const a = path[ i - 1 ], b = path[ i ];
		if ( ( a.y - y ) * ( b.y - y ) <= 0 && a.y !== b.y ) {

			const t = ( y - a.y ) / ( b.y - a.y );
			return { p: a.clone().lerp( b, t ), t: b.clone().sub( a ).normalize() };

		}

	}

	return { p: path[ path.length - 1 ].clone(), t: path[ path.length - 1 ].clone().sub( path[ path.length - 2 ] ).normalize() };

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]     left arm (-X) stroke 0 (start, on its bumper) .. 1 (full pull)
 * @param {number} [options.armRight=0]    right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]      both arms (overrides armLeft / armRight when > 0)
 * @param {number} [options.seatHeight=3]  seat pop-pin hole 0 (lowest) .. 7
 * @param {number} [options.thighPad=1]    thigh-hold position 0 (highest) .. 5
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..5), or [left, right]
 * @param {boolean} [options.storage=false] plates on the 6 storage horns (10 / 45 / 25 lb mix)
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'iso-front-pulldown';
	const hw = hardwareKit();
	// 2.6 in shaft-end washer, revolved (28 segments; the stock washer is 1.5k tris)
	const bigWasher = G.revolveProfile( [ [ D.shaft.d / 2 + 0.0005, 0 ], [ 1.3 * I - 0.001, 0 ], [ 1.3 * I, 0.0015 ], [ 1.3 * I, 0.004 ], [ D.shaft.d / 2 + 0.0005, 0.004 ] ], { segments: 28, closed: true, creaseAngle: 40 } );
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.34, wear: o.wear * 0.7 } } ],
		black: [ 'arm', { seed: 16, params: { roughness: 0.38, wear: o.wear * 0.6 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		bumperStart: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		bumperStop: [ 'rubber', { seed: 19, params: { roughness: 0.6 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
		plate: [ 'frame', { seed: 15, params: { roughness: 0.42, wear: o.wear } } ],
	};

	const fb = new PartBin();
	const fk = kit( fb, hw );
	const B = D.base;
	const fy = B.y0;
	const railTop = { point: V( 0, B.top, 0 ), normal: Y.clone() };

	// =================================================================================
	// base
	// =================================================================================
	const xIn = B.railX - B.w / 2;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * B.railX;
		fk.tube( 'frame', V( x, fy + B.h / 2, - B.zEnd ), Z, Y, { width: B.h, depth: B.w, length: 2 * B.zEnd } );
		for ( const sz of [ - 1, 1 ] ) fk.endCap( V( x, fy + B.h / 2, sz * B.zEnd ), V( 0, 0, sz ), Y, B.h, B.w );
		for ( const z of D.foot.z ) {

			// rubber foot block with a steel pad on top, two bolts up into the rail
			fb.add( 'rubber', boxAt( x, D.foot.h * 0.4, z, D.foot.w, D.foot.h * 0.8, D.foot.d, 0.004 ) );
			fb.add( 'frame', boxAt( x, D.foot.h * 0.9, z, D.foot.w - 0.006, D.foot.h * 0.2, D.foot.d - 0.006, 0.0015 ) );

		}

		// bolts through the side rail into each cross rail (outer face)
		for ( const z of Object.values( B.cross ) ) for ( const dy of [ - 0.022, 0.022 ] ) fk.bolt( V( sx * ( B.railX + B.w / 2 ), fy + B.h / 2 + dy, z ), V( sx, 0, 0 ) );

	}

	const crossY = B.top - B.crossH / 2;
	for ( const z of Object.values( B.cross ) ) fk.tube( 'frame', V( - xIn, crossY, z ), X, Y, { width: B.crossH, depth: B.crossW, length: 2 * xIn } );
	// centre rail under the hoop (hoop cross rail -> front cross rail)
	{

		const z0 = B.cross.hoop + B.crossW / 2, z1 = B.cross.front - B.crossW / 2;
		fk.tube( 'frame', V( 0, crossY, z0 ), Z, Y, { width: B.crossH, depth: B.crossW, length: z1 - z0 } );

	}

	// rubber foot strips on the two front cross rails
	for ( const z of [ B.cross.front, B.cross.hoop ] ) for ( const sx of [ - 1, 1 ] ) {

		const sw = 0.17, sd = B.crossW - 0.006, st = 0.005;
		fb.add( 'rubber', boxAt( sx * 0.215, B.top + st / 2, z, sw, st, sd, 0.0015 ) );

	}

	// =================================================================================
	// top: V crossbeam + outer and inner posts
	// =================================================================================
	const CB = D.beam;
	const beamPts = [ V( - CB.half, CB.yAt( CB.half ), CB.z ), V( 0, CB.yC, CB.z ), V( CB.half, CB.yAt( CB.half ), CB.z ) ];
	fk.member( 'frame', beamPts, CB.d, CB.h, Z, null, null, 0.06 );
	// yoke bars: short fore-aft 2.5 x 4 in bars under the outer posts; the V beam ends inside them
	// (top flush with the beam top at the post), capped both ends, welded round the beam
	const YK = D.yoke;
	const yokeTop = CB.yAt( D.post.x ) + CB.h / 2;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * D.post.x;
		const yc = yokeTop - YK.h / 2;
		fk.tube( 'frame', V( x, yc, CB.z - YK.len / 2 ), Z, Y, { width: YK.h, depth: YK.w, length: YK.len } );
		for ( const sz of [ - 1, 1 ] ) fk.endCap( V( x, yc, CB.z + sz * YK.len / 2 ), V( 0, 0, sz ), Y, YK.h, YK.w );
		const xi = D.post.x - YK.w / 2;
		const inner = V( sx * xi, CB.yAt( xi ), CB.z );
		fk.weld( 'frame', inner, V( - sx, - CB.k, 0 ).normalize(), Z, CB.d, CB.h, { point: inner, normal: V( - sx, 0, 0 ) } );
		// two bolts through the yoke side faces (bearing-block style), front and rear of the post
		for ( const dz of [ - 0.095, 0.095 ] ) fk.bolt( V( sx * ( D.post.x + YK.w / 2 ), yc, CB.z + dz ), V( sx, 0, 0 ) );

	}
	// top / underside plane of the crossbeam half on side sx
	const beamPlane = ( sx, top ) => {

		const nrm = V( - sx * CB.k, 1, 0 ).normalize();
		const p = V( 0, CB.yC, CB.z ).addScaledVector( nrm, ( top ? 1 : - 1 ) * CB.h / 2 / 1 );
		return { point: p, normal: nrm };

	};

	const posts = [ { ...D.post, kind: 'outer' }, { ...D.inner, kind: 'inner' } ];
	for ( const sx of [ - 1, 1 ] ) for ( const P of posts ) {

		const x = sx * P.x;
		// inner posts stand on the sloping beam top, outer posts on the level yoke bar
		const cut = P.kind === 'outer' ? { point: V( 0, yokeTop, 0 ), normal: Y.clone() } : beamPlane( sx, true );
		const bottom = V( x, CB.yAt( P.x ) - 0.01, CB.z );
		fk.member( 'frame', [ bottom, V( x, P.top, CB.z ) ], P.w, P.d, X, cut, null );
		fk.endCap( V( x, P.top, CB.z ), Y, X, P.w, P.d );
		// weld where the post stands on the crossbeam / yoke
		fk.weld( 'frame', V( x, P.kind === 'outer' ? yokeTop : CB.yAt( P.x ) + CB.h / 2, CB.z ), Y, X, P.w, P.d, cut );

	}

	// =================================================================================
	// A-frame legs (per side), ties, welds
	// =================================================================================
	const LG = D.leg;
	const sideN = ( sx ) => V( sx * Math.cos( LG.tilt ), Math.sin( LG.tilt ), 0 ); // leg plane normal, outward
	const legPt = ( sx, [ z, y ] ) => V( sx * LG.xAt( y ), y, z );
	const legPaths = {};
	for ( const sx of [ - 1, 1 ] ) {

		const sn = sideN( sx );
		const under = beamPlane( sx, false );
		const front = fk.member( 'frame', LG.front.map( ( p ) => legPt( sx, p ) ), LG.w, LG.d, sn, under, railTop, LG.bendF );
		const rear = fk.member( 'frame', LG.rear.map( ( p ) => legPt( sx, p ) ), LG.w, LG.d, sn, null, railTop, LG.bendR );
		legPaths[ sx ] = { front, rear };
		// welds: legs on the rail, front leg under the crossbeam, rear leg out of the front leg's back face
		for ( const path of [ front, rear ] ) {

			const n = path.length;
			const dirUp = path[ n - 2 ].clone().sub( path[ n - 1 ] ).normalize();
			const at = path[ n - 1 ].clone().addScaledVector( dirUp, ( B.top - path[ n - 1 ].y ) / dirUp.y );
			fk.weld( 'frame', at, dirUp, sn, LG.w, LG.d, railTop );

		}

		{

			const d0 = front[ 0 ].clone().sub( front[ 1 ] ).normalize();
			const at = front[ 0 ].clone().addScaledVector( d0, ( LG.topY - front[ 0 ].y ) / d0.y );
			fk.weld( 'frame', at, d0, sn, LG.w, LG.d, under );
			// rear leg leaves the front leg's rear face
			const { p: fp, t: ft } = atHeight( front, 1.2 );
			const inPlane = new THREE.Vector3().crossVectors( sn, ft ).normalize();
			const back = inPlane.z < 0 ? inPlane : inPlane.negate();
			const facePlane = { point: fp.clone().addScaledVector( back, LG.d / 2 ), normal: back };
			const r0 = rear[ 0 ], r1 = rear[ 1 ];
			const rd = r1.clone().sub( r0 ).normalize();
			fk.weld( 'frame', r0, rd, sn, LG.w, LG.d, facePlane );

		}

	}

	/** Face plane of a leg at height y: the face whose outward normal points most along `toward`. */
	const legFace = ( path, sx, y, toward ) => {

		const { p, t } = atHeight( path, y );
		const sn = sideN( sx );
		const inPlane = new THREE.Vector3().crossVectors( sn, t ).normalize();
		const cands = [ [ inPlane, LG.d / 2 ], [ inPlane.clone().negate(), LG.d / 2 ], [ sn, LG.w / 2 ], [ sn.clone().negate(), LG.w / 2 ] ];
		cands.sort( ( a, b ) => b[ 0 ].dot( toward ) - a[ 0 ].dot( toward ) );
		const [ nrm, h ] = cands[ 0 ];
		return { point: p.clone().addScaledVector( nrm, h ), normal: nrm.clone(), centre: p };

	};

	const TI = D.ties;
	for ( const sx of [ - 1, 1 ] ) {

		const sn = sideN( sx );
		// Z ties between the front and the rear leg of one side (in the leg plane)
		for ( const y of TI.z ) {

			const fF = legFace( legPaths[ sx ].front, sx, y, V( 0, 0, - 1 ) );
			const fR = legFace( legPaths[ sx ].rear, sx, y, V( 0, 0, 1 ) );
			const x = sx * LG.xAt( y );
			const a = V( x, y, fF.centre.z ), b = V( x, y, fR.centre.z );
			fk.member( 'frame', [ a, b ], TI.w, TI.w, sn, fF, fR );
			fk.weld( 'frame', a, V( 0, 0, - 1 ), sn, TI.w, TI.w, fF, 0.0025 );
			fk.weld( 'frame', b, V( 0, 0, 1 ), sn, TI.w, TI.w, fR, 0.0025 );

		}

	}

	// X ties across the two front legs
	for ( const y of TI.x ) {

		const fL = legFace( legPaths[ - 1 ].front, - 1, y, X );
		const fR = legFace( legPaths[ 1 ].front, 1, y, X.clone().negate() );
		const z = ( fL.centre.z + fR.centre.z ) / 2;
		const a = V( fL.centre.x, y, z ), b = V( fR.centre.x, y, z );
		fk.member( 'frame', [ a, b ], TI.w, TI.w, Z, fL, fR );
		fk.weld( 'frame', a, X, Z, TI.w, TI.w, fL, 0.0025 );
		fk.weld( 'frame', b, X.clone().negate(), Z, TI.w, TI.w, fR, 0.0025 );

	}

	// =================================================================================
	// storage horns (6): square to the leg's outer face
	// =================================================================================
	const storageBin = fb;
	const storageAnchors = [];
	const ST = D.storage;
	for ( const sx of [ - 1, 1 ] ) {

		const sn = sideN( sx );
		ST.list.forEach( ( h, k ) => {

			const path = legPaths[ sx ][ h.on ];
			const { p } = atHeight( path, h.y );
			const base = p.clone().addScaledVector( sn, LG.w / 2 - 0.0015 );
			const side = new THREE.Vector3().crossVectors( Z, sn ).normalize();
			const horn = addPlateHorn( storageBin, { base, out: sn.clone(), length: ST.length, sleeveDiameter: ST.sleeveD, collar: ST.collar, cap: ST.cap, flange: ST.flange, side, keys: { sleeve: 'sleeve', collar: 'tip', tip: 'tip', flange: 'plate' } } );
			// gusset under the horn (a small triangle plate welded to the leg face and the sleeve)
			storageAnchors.push( {
				name: `storage-${sx < 0 ? 'left' : 'right'}-${k + 1}`, kind: 'storage', parent: null,
				start: horn.start.clone(), end: horn.end.clone(), axis: horn.end.clone().sub( horn.start ).normalize(),
				diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter, length: horn.length, maxPlate: null,
			} );

		} );

	}

	// =================================================================================
	// hoop (seat end): straight legs (the rear one drilled for the seat pin, the front one for the
	// thigh-hold pin) + a bent top
	// =================================================================================
	const HP = D.hoop;
	const SE = D.seat;
	const TH = D.thigh;
	const hTopC = HP.top - HP.d / 2; // centre line height of the top run
	const pinHoleY = ( i ) => SE.top0 + i * SE.pitch - SE.sleeve.below - SE.sleeve.len + SE.sleeve.pin;
	{

		const yb = B.top - 0.004;
		const seatHoles = { faces: [ 'right' ], diameter: 0.0135, positions: Array.from( { length: SE.positions }, ( _, i ) => pinHoleY( i ) - yb ), segments: 20 };
		fk.tube( 'frame', V( 0, yb, HP.zR ), Y, X, { width: HP.w, depth: HP.d, length: HP.split - yb, holes: seatHoles } );
		// thigh-hold pin holes: on a circle round the pivot, below it (pinPhi0 - i * step from straight down)
		const [ pyT, pzT ] = TH.pivot;
		const thighHoles = Array.from( { length: TH.positions }, ( _, i ) => {

			const a = ( - 90 + TH.pinPhi0 - i * TH.step ) * D2R; // angle from -Z (rear) towards +Y
			const dz = - Math.cos( a ) * TH.pinR, dy = Math.sin( a ) * TH.pinR;
			// 'right' face: s runs towards -Z (FACES.right.u = (0,0,-1))
			return { faces: [ 'right' ], diameter: 0.0135, positions: [ pyT + dy - yb ], offset: - ( pzT + dz - HP.zF ), segments: 20 };

		} );
		fk.tube( 'frame', V( 0, yb, HP.zF ), Y, X, { width: HP.w, depth: HP.d, length: HP.split - yb, holes: [ ...thighHoles, { faces: [ 'right', 'left' ], diameter: 0.0165, positions: [ pyT - yb ], segments: 24 } ] } );
		fk.member( 'frame', [ V( 0, HP.split, HP.zR ), V( 0, hTopC, HP.zR ), V( 0, hTopC, HP.zF ), V( 0, HP.split, HP.zF ) ], HP.w, HP.d, X, null, null, HP.bend );
		for ( const z of [ HP.zR, HP.zF ] ) fk.weld( 'frame', V( 0, B.top, z ), Y, X, HP.w, HP.d, railTop );
		// black seat-height strip on the rear leg's -X face (1 mm, fits inside the carriage
		// sleeve's 1.5 mm clearance) with a zinc tick at every pop-pin hole
		{

			const xs = - HP.w / 2 - 0.0005;
			const y0 = pinHoleY( 0 ) - 0.04, y1 = pinHoleY( SE.positions - 1 ) + 0.04;
			fb.add( 'black', new THREE.BoxGeometry( 0.001, y1 - y0, 0.036 ).translate( xs, ( y0 + y1 ) / 2, HP.zR ) );
			for ( let i = 0; i < SE.positions; i ++ ) fb.add( 'hw', new THREE.BoxGeometry( 0.0003, 0.0028, i % 2 ? 0.012 : 0.02 ).translate( xs - 0.00065, pinHoleY( i ), HP.zR + 0.004 ) );

		}

	}

	// torso pad on the hoop rear leg (faces the user, -Z)
	const TO = D.torso;
	const torsoGroup = new THREE.Group();
	torsoGroup.name = 'torso-pad';
	{

		const zb = HP.zR - HP.d / 2 - TO.plateT;
		const cy = HP.top - TO.h / 2;
		const g = createUpholsteredPadGeometry( { width: TO.w, length: TO.h, thickness: TO.t, crown: 0.006, cornerRadius: 0.045, edgeRadius: 0.022, segments: { side: 0.018, corner: 6, top: 6 } } );
		g.applyMatrix4( basis( V( 0, cy, zb ), X, V( 0, 0, - 1 ), Y ) );
		const parts = splitGroups( g );
		torsoGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 24 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		torsoGroup.children[ 0 ].name = 'torso pad (vinyl)';
		torsoGroup.children[ 1 ].name = 'torso pad (board)';
		// mounting plate behind the board, 4 bolts into the board
		fb.add( 'frame', G.createBevelBoxGeometry( { width: 0.12, height: TO.h - 0.06, depth: TO.plateT, radius: 0.0015 } ), basis( V( 0, cy, zb + TO.plateT / 2 ), X, Y, Z ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( V( a * 0.05, cy + b * 0.08, zb + TO.plateT ), Z ) );
		root.add( torsoGroup );

	}

	// =================================================================================
	// arms (shared lever-arm.js), pivot shafts, bearings, bumpers
	// =================================================================================
	const A = D.arm;
	const arms = [];
	const bumperMeshes = { left: { start: [], stop: [] }, right: { start: [], stop: [] } };
	const PV = V( 0, D.pivot.y, D.pivot.z );
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const pivot = V( s * A.x, PV.y, PV.z );
		const F = leverFrame( { pivot, axis: X, ref: Z, out: V( s, 0, 0 ) } );
		const tOf = ( ax ) => ax - A.x; // |x| -> t (outboard of the arm plane)
		const ab = new PartBin();
		const SH = D.shaft;
		// shaft: inner post (inner face - 15 mm) .. outer post (outer face + 28 mm), hub in the middle
		const tIn = tOf( D.inner.x - D.inner.w / 2 - 0.015 ), tOut = tOf( D.post.x + D.post.w / 2 + 0.028 );
		const hub = addPivotHub( {
			frame: F, fixed: fb, arm: ab, shaft: [ tIn, SH.hub.half ], hub: [ - SH.hub.half, SH.hub.half ],
			shaftDiameter: SH.d, hubDiameter: SH.hub.d, nipplePhi: A.phi0 - 90,
			keys: { shaft: 'shaft', washer: 'uhmw', hub: 'arm', cap: 'void', hw: 'hw' },
		} );
		ab.map.delete( 'void' ); // the shaft runs through to the outer post: no domed cap
		const shaftEnd = F.point( 0, 0, tOut );
		{

			const t0 = SH.hub.half - 0.006;
			fb.add( 'shaft', G.createChamferedCylinderGeometry( { radius: SH.d / 2, length: tOut - t0, chamfer: 0.0015, center: false, segments: 36 } ), alongAxis( F.point( 0, 0, t0 ), F.out, Y ) );
			// thrust washer on the outer hub face too
			fb.add( 'uhmw', G.createSleeveGeometry( { radius: SH.hub.d * 0.42, innerRadius: hub.bore + 0.0002, length: 0.004, center: false, segments: 36 } ), alongAxis( F.point( 0, 0, SH.hub.half + 0.0003 ), F.out, Y ) );
			// flange bearings on the post faces facing the arm, spacers between them and the washers
			const bearings = [ { t: tOf( D.post.x - D.post.w / 2 ), dir: - 1 }, { t: tOf( D.inner.x + D.inner.w / 2 ), dir: 1 } ];
			for ( const b of bearings ) {

				const nrm = F.out.clone().multiplyScalar( b.dir ); // from the post face towards the arm
				const face = F.point( 0, 0, b.t );
				const ft = 0.012;
				const fl = new THREE.Shape();
				const R1 = 0.032, R2 = 0.016, L = 0.058;
				// 2-bolt diamond flange (bolts above and below the shaft): hull of a circle and two lobes
				const samples = [];
				for ( let i = 0; i < 40; i ++ ) {

					const a = ( i / 40 ) * Math.PI * 2;
					samples.push( [ R1 * Math.cos( a ), R1 * Math.sin( a ) ] );
					for ( const sgn of [ - 1, 1 ] ) samples.push( [ R2 * Math.cos( a ), sgn * L + R2 * Math.sin( a ) ] );

				}

				const outline = hull2( samples );
				outline.forEach( ( [ a, bb ], i ) => ( i ? fl.lineTo( a, bb ) : fl.moveTo( a, bb ) ) );
				fl.closePath();
				fl.holes.push( G.circlePath( SH.d / 2 + 0.0008 ) );
				const fg = G.createPlateGeometry( fl, { thickness: ft, bevel: 0.0012, bevelSegments: 2, curveSegments: 16 } );
				// plate (u = Z, v = Y) extruded along nrm
				fb.add( 'black', fg, basis( face.clone().addScaledVector( nrm, ft / 2 ), Z.clone().multiplyScalar( - b.dir * s ), Y.clone(), nrm.clone() ) );
				// bearing boss towards the arm
				const bossL = 0.018;
				fb.add( 'black', G.createSleeveGeometry( { radius: 0.031, innerRadius: SH.d / 2 + 0.0004, length: bossL, center: false, segments: 32 } ), alongAxis( face.clone().addScaledVector( nrm, ft - 0.001 ), nrm, Y ) );
				// two flange bolts (heads on the flange, nuts on the far post face)
				const postW = b.dir < 0 ? D.post.w : D.inner.w;
				for ( const sy of [ - 1, 1 ] ) {

					const p = face.clone().addScaledVector( nrm, ft ).add( V( 0, sy * L, 0 ) );
					const far = face.clone().addScaledVector( nrm, - postW ).add( V( 0, sy * L, 0 ) );
					fk.bolt( p, nrm.clone(), far );

				}

				// spacer: boss face -> thrust washer
				const tB = b.t + b.dir * ( ft + bossL - 0.001 );
				const tW = b.dir < 0 ? SH.hub.half + 0.0043 : - SH.hub.half - 0.0043;
				const t0 = Math.min( tB, tW ) + 0.0004, t1 = Math.max( tB, tW ) - 0.0004;
				fb.add( 'black', G.createSleeveGeometry( { radius: 0.03, innerRadius: SH.d / 2 + 0.0003, length: t1 - t0, center: false, segments: 32 } ), alongAxis( F.point( 0, 0, t0 ), F.out, Y ) );

			}

			// threaded ends: washer + jam nut on the outer face of the outer post and the inner face
			// of the inner post
			for ( const [ t, dir ] of [ [ tOf( D.post.x + D.post.w / 2 ), 1 ], [ tOf( D.inner.x - D.inner.w / 2 ), - 1 ] ] ) {

				const nrm = F.out.clone().multiplyScalar( dir );
				const p = F.point( 0, 0, t );
				fb.add( 'hw', bigWasher.clone(), onSurface( p, nrm ) );
				fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.9 * I, boreRadius: SH.d / 2 - 0.001 } ), onSurface( p.clone().addScaledVector( nrm, 0.004 ), nrm, 0.2 ) );

			}

		}

		// the beam: straight 2x4 from the rear end through the pivot to the handle end
		const Rr = F.point( - A.Lr, A.phi0 ), Ef = F.point( A.Lf, A.phi0 );
		addMember( ab, 'arm', [ Rr, Ef ], { width: A.w, depth: A.d, side: X, caps: { start: true, end: true }, capKey: 'cap' } );
		// two bolts near the handle end (handle bar mount) on the outer face
		for ( const r of [ A.Lf - 0.03, A.Lf - 0.075 ] ) {

			const p = F.point( r, A.phi0, A.w / 2 );
			ab.add( 'hw', hw.washer.clone(), onSurface( p, F.out.clone() ) );
			ab.add( 'hw', hw.head.clone(), onSurface( p.clone().addScaledVector( F.out, 0.1 * I ), F.out.clone(), 0.3 ) );

		}

		// handle: out of the beam's inner face near the end, forward and inward (horizontal at rest),
		// foam grip on the straight run, down-turned end
		const GR = D.grip;
		const E = F.point( A.Lf - 0.055, A.phi0 );
		const ex = E.y, ez = E.z;
		const hx = ( v ) => s * v;
		// longer cambered grip (rises to a crown, then a short down-turn). Inner ends 21 cm apart
		// (front view: about 18 cm, handle gap / arm spacing = 0.29), held just outside the 20 cm torso
		// pad so the down-turns straddle it at full pull
		const h0 = V( hx( A.x - 0.012 ), ex, ez );
		const h1 = V( hx( A.x - A.w / 2 - 0.028 ), ex + 0.002, ez + 0.004 );
		const h2 = V( hx( 0.235 ), ex + 0.014, ez + 0.07 );
		const hm = V( hx( 0.172 ), ex + 0.024, ez + 0.165 );
		const h3 = V( hx( 0.126 ), ex + 0.006, ez + 0.258 );
		const h4 = V( hx( 0.122 ), ex - 0.05, ez + 0.285 );
		addRoundBar( ab, 'arm', [ h0, h1, h2, hm, h3, h4 ], { radius: GR.r, bend: 0.04, caps: { start: false, end: true }, capKey: 'tip' } );
		const gA = h2.clone().lerp( hm, 0.2 ), gB = hm.clone().lerp( h3, 0.8 );
		addRoundBar( ab, 'tip', [ gA, hm, gB ], { radius: GR.foamR, bend: 0.04, caps: { start: true, end: true }, capKey: 'tip' } );
		// MIG fillet where the handle leaves the beam
		ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: h1, dir: V( - s, 0, 0 ), side: Y, width: 2 * GR.r, depth: 2 * GR.r, radius: GR.r * 0.98, plane: { point: V( hx( A.x - A.w / 2 ), ex, ez ), normal: V( - s, 0, 0 ) } } ), { radius: 0.0025 } ) );

		// plate horn on the beam's outer face at the rear end
		const HN = D.horn;
		const horn = addPlateHorn( ab, { base: F.point( - HN.r, A.phi0, A.w / 2 ), out: V( s, 0, 0 ), length: HN.length, sleeveDiameter: HN.sleeveD, collar: HN.collar, cap: HN.cap, flange: HN.flange, side: F.dir( A.phi0 ), keys: { sleeve: 'sleeve', collar: 'tip', tip: 'tip', flange: 'arm' } } );

		// start bumper: under the rear end at rest (the rear end comes down onto it), on a wedge on
		// the crossbeam top; stop bumper: under the handle end at full pull, on a wedge in front of
		// the crossbeam
		const BU = D.bumper;
		const bb = fb;
		const phiS = A.phi0 + A.range;
		const bStart = addStopBumper( bb, { frame: F, phi: A.phi0, offset: A.d / 2, side: 'stop', r: BU.start, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStart', plate: 'plate', hw: 'hw' } } );
		const bStop = addStopBumper( bb, { frame: F, phi: phiS, offset: A.d / 2, side: 'stop', r: BU.stop, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStop', plate: 'plate', hw: 'hw' } } );
		{

			// wedge plates in the arm plane (u = Z, v = Y), from the bumper backing down into the crossbeam
			const back = ( bmp, r ) => r.map( ( rr ) => {

				const p = F.pivot.clone().addScaledVector( F.dir( bmp.phi ), rr ).addScaledVector( bmp.back.normal, Math.abs( bmp.offset ) + BU.th + BU.back - 0.0005 );
				return [ p.z, p.y ];

			} );
			const yTop = CB.yAt( A.x ) + CB.h / 2 - 0.004;
			const zf = CB.z + CB.d / 2, zr = CB.z - CB.d / 2;
			const wt = 2 * BU.t + 0.012;
			const [ a0, a1 ] = back( bStart, [ BU.start[ 0 ] - 0.008, BU.start[ 1 ] + 0.008 ] );
			const w1 = hull2( [ a0, a1, [ Math.max( zr + 0.004, Math.min( a0[ 0 ], a1[ 0 ] ) ), yTop ], [ Math.min( zf - 0.01, Math.max( a0[ 0 ], a1[ 0 ] ) + 0.01 ), yTop ] ] );
			fk.plate( 'plate', w1, V( s * A.x - wt / 2, 0, 0 ), Z, Y, X, wt );
			const [ c0, c1 ] = back( bStop, [ BU.stop[ 0 ] - 0.008, BU.stop[ 1 ] + 0.008 ] );
			const w2 = hull2( [ c0, c1, [ zf - 0.03, yTop ], [ Math.max( c0[ 0 ], c1[ 0 ] ), yTop ], [ zf - 0.03, yTop - 0.02 ], [ zf + 0.0005, yTop - 0.02 ] ] );
			fk.plate( 'plate', w2, V( s * A.x - wt / 2, 0, 0 ), Z, Y, X, wt );

		}

		// the arm group (sits on the pivot, children in pivot-relative coordinates)
		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		const gripMid = gA.clone().lerp( gB, 0.5 );
		arms.push( {
			name, group, pivot, axis: X.clone(), range: A.range, frame: F, s,
			hub: { ...hub, shaftEnd: shaftEnd.clone() },
			horns: [ { name: `arm-${name}`, start: horn.start, end: horn.end, diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter } ],
			gripLocal: gripMid.sub( pivot ),
		} );

	}

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) {

		frame.add( m );
		// one start and one stop bumper mesh carries both arms' bumpers (each arm only ever meets its own)
		for ( const name of [ 'left', 'right' ] ) {

			if ( /\(bumperStart\)/.test( m.name ) ) bumperMeshes[ name ].start.push( m );
			if ( /\(bumperStop\)/.test( m.name ) ) bumperMeshes[ name ].stop.push( m );

		}

	}

	root.add( frame );

	// =================================================================================
	// seat (carriage on the hoop rear leg; moves with the pop-pin hole)
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	root.add( seatGroup );
	const seatTop = ( i ) => SE.top0 + i * SE.pitch;
	{

		const sb = new PartBin();
		const sk = kit( sb, hw );
		const top = seatTop( 0 );
		const SL = SE.sleeve;
		const sTop = top - SL.below, sBot = sTop - SL.len;
		const cl = 0.0015; // clearance per side
		const sw = HP.w + 2 * ( T11 + cl ), sd = HP.d + 2 * ( T11 + cl );
		sk.tube( 'frame', V( 0, sBot, HP.zR ), Y, X, { width: sw, depth: sd, length: SL.len } );
		// UHMW liner strips inside the sleeve mouth (top and bottom)
		for ( const y of [ sBot + 0.006, sTop - 0.006 ] ) sb.add( 'uhmw', G.createTubeGeometry( { width: sw - 2 * T11 - 0.0004, depth: sd - 2 * T11 - 0.0004, length: 0.008, wall: cl - 0.0002 } ), alongAxis( V( 0, y - 0.004, HP.zR ), Y, X ) );
		// seat board, mounting plate, gussets from the sleeve's rear face
		const padH = SE.t + SE.crown;
		const boardY = top - padH;
		const zc = SE.zFront - SE.len / 2;
		const plateT = 0.006;
		sb.add( 'frame', G.createBevelBoxGeometry( { width: 0.18, height: plateT, depth: 0.24, radius: 0.0015 } ), basis( V( 0, boardY - plateT / 2, zc + 0.02 ), X, Y, Z ) );
		const zBack = HP.zR - sd / 2;
		for ( const gx of [ - 0.042, 0.042 ] ) {

			const tri = [ [ zBack + 0.0005, sTop ], [ zBack + 0.0005, sBot + 0.02 ], [ zc - 0.05, boardY - plateT ], [ zBack + 0.0005, boardY - plateT ] ];
			sk.plate( 'frame', hull2( tri ), V( gx - 0.003, 0, 0 ), Z, Y, X, 0.006 );

		}

		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( V( a * 0.07, boardY - plateT, zc + 0.02 + b * 0.09 ), Y.clone().negate() ) );
		// saddle pad (narrower front)
		const sg = createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.08, edgeRadius: 0.026, taper: SE.taper, segments: { side: 0.016, corner: 7, top: 7 } } );
		sg.applyMatrix4( basis( V( 0, boardY, zc ), X, Y, Z ) );
		const parts = splitGroups( sg );
		seatGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 22 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		seatGroup.children[ 0 ].name = 'seat pad (vinyl)';
		seatGroup.children[ 1 ].name = 'seat pad (board)';
		// pop-pin on the sleeve's +X face (engages the leg holes)
		const pinY = sBot + SL.pin;
		const pinAt = V( sw / 2, pinY, HP.zR );
		sb.add( 'frame', G.createChamferedCylinderGeometry( { radius: 0.016, length: 0.01, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, X ) );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().addScaledVector( X, 0.01 ), dir: X.clone(), keys: { body: 'hw', knob: 'knob' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) sb.add( k, g );
		pinBin.map.clear();
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );

	}

	// =================================================================================
	// thigh hold: swing arm on the hoop front leg (rotates about X through the pivot)
	// =================================================================================
	const thighGroup = new THREE.Group();
	thighGroup.name = 'thigh-arm';
	const [ tpy, tpz ] = TH.pivot;
	const TP = V( 0, tpy, tpz );
	thighGroup.position.copy( TP );
	root.add( thighGroup );
	{

		const tb = new PartBin();
		const tk = kit( tb, hw );
		const cg = 0.0025; // clevis plate gap to the leg
		const cx = HP.w / 2 + cg; // inner face of each clevis plate
		const ct = 0.008;
		// clevis plates: round about the pivot, running back to the main tube
		for ( const sx of [ - 1, 1 ] ) {

			const out = [];
			for ( let i = 0; i < 32; i ++ ) {

				const a = ( i / 32 ) * Math.PI * 2;
				out.push( [ tpz + 0.042 * Math.cos( a ), tpy + 0.042 * Math.sin( a ) ] );
				// lobe round the pop-pin
				const ap = ( - 90 + TH.pinPhi0 ) * D2R;
				out.push( [ tpz - Math.cos( ap ) * TH.pinR + 0.022 * Math.cos( a ), tpy + Math.sin( ap ) * TH.pinR + 0.022 * Math.sin( a ) ] );

			}

			const poly = hull2( [ ...out, [ tpz - 0.17, tpy + 0.03 ], [ tpz - 0.17, tpy - 0.045 ] ] );
			tk.plate( 'frame', poly, V( sx > 0 ? cx : - cx - ct, 0, 0 ), Z, Y, X, ct );

		}

		// pivot bolt through the clevis and the leg
		tb.add( 'hw', G.createChamferedCylinderGeometry( { radius: 0.008, length: 2 * ( cx + ct ) + 0.012, chamfer: 0.0008, center: true, segments: 20 } ), alongAxis( TP.clone(), X ) );
		for ( const sx of [ - 1, 1 ] ) {

			const n = V( sx, 0, 0 );
			const p = V( sx * ( cx + ct ), tpy, tpz );
			tb.add( 'hw', G.createWasherGeometry( { outerDiameter: 0.034, innerDiameter: 0.0165, thickness: 0.003 } ), onSurface( p, n ) );
			tb.add( 'hw', ( sx > 0 ? G.createHexNutGeometry( { acrossFlats: 0.75 * I, height: 0.4 * I, boreRadius: 0.0075 } ) : G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3 * I } ) ), onSurface( p.clone().addScaledVector( n, 0.003 ), n, 0.3 ) );

		}

		// main tube (3 x 2, same width as the leg) back and slightly down to the split
		const [ spz, spy ] = TH.split;
		const m0 = V( 0, tpy + 0.004, tpz - 0.048 ), m1 = V( 0, spy, spz );
		tk.member( 'frame', [ m0, m1 ], HP.w, 2 * I, X, null, null );
		tk.endCap( m1, m1.clone().sub( m0 ).normalize(), X, HP.w, 2 * I );
		// branches out to the two pads (1.25 in round tube), pad plates, pads facing down
		const PD = TH.pad;
		const [ pcz, pcy ] = TH.padC;
		const padParts = [ [], [] ];
		for ( const sx of [ - 1, 1 ] ) {

			const b0 = V( sx * 0.02, spy - 0.012, spz + 0.03 );
			const b1 = V( sx * 0.07, spy - 0.02, spz - 0.01 );
			const b2 = V( sx * PD.x, pcy + 0.02, pcz );
			addRoundBar( tb, 'frame', [ b0, b1, b2 ], { radius: 0.625 * I, bend: 0.03, caps: { start: false, end: false } } );
			// pad plate + pad
			const plateY = pcy + 0.004;
			// a narrow bracket strip under the branch end (the real pad shows its black board)
			tb.add( 'frame', G.createBevelBoxGeometry( { width: 0.04, height: 0.006, depth: 0.12, radius: 0.0015 } ), basis( V( sx * PD.x, plateY + 0.003, pcz ), X, Y, Z ) );
			const pg = createUpholsteredPadGeometry( { width: PD.w, length: PD.len, thickness: PD.t, crown: 0.004, cornerRadius: 0.03, edgeRadius: 0.02, segments: { side: 0.02, corner: 6, top: 6 } } );
			pg.applyMatrix4( basis( V( sx * PD.x, plateY, pcz ), X, Y.clone().negate(), Z.clone().negate() ) );
			pg.translate( - TP.x, - TP.y, - TP.z );
			const [ pv, pbd ] = splitGroups( pg );
			padParts[ 0 ].push( pv.toNonIndexed() );
			padParts[ 1 ].push( pbd.toNonIndexed() );

		}

		const mergeList = ( list ) => {

			const out = new THREE.BufferGeometry();
			for ( const k of [ 'position', 'normal', 'uv' ] ) {

				if ( ! list[ 0 ].attributes[ k ] ) continue;
				const n = list[ 0 ].attributes[ k ].itemSize;
				const arr = new Float32Array( list.reduce( ( a, gg ) => a + gg.attributes[ k ].array.length, 0 ) );
				let off = 0;
				for ( const gg of list ) { arr.set( gg.attributes[ k ].array, off ); off += gg.attributes[ k ].array.length; }
				out.setAttribute( k, new THREE.BufferAttribute( arr, n ) );

			}

			return out;

		};

		const mv = finishTag( new THREE.Mesh( mergeList( padParts[ 0 ] ) ), 'upholstery', { seed: 25 } );
		mv.name = 'thigh pads (vinyl)';
		const mb = finishTag( new THREE.Mesh( mergeList( padParts[ 1 ] ) ), 'rubber', { seed: 23, params: { roughness: 0.7 } } );
		mb.name = 'thigh pads (board)';
		thighGroup.add( mv, mb );
		// lift knob: short bar up from the split with a rubber grip
		const k0 = V( 0, spy + 0.025, spz + 0.03 ), k1 = V( 0, spy + 0.13, spz + 0.015 );
		addRoundBar( tb, 'frame', [ k0, k1.clone().lerp( k0, 0.45 ) ], { radius: 0.5 * I, caps: { start: false, end: false } } );
		addRoundBar( tb, 'knob', [ k1.clone().lerp( k0, 0.5 ), k1 ], { radius: 0.017, caps: { start: true, end: true }, capKey: 'knob' } );
		// pop-pin on the +X clevis plate into the leg holes (index 0 = built pose)
		const a = ( - 90 + TH.pinPhi0 ) * D2R;
		const pinAt = V( cx + ct, tpy + Math.sin( a ) * TH.pinR, tpz - Math.cos( a ) * TH.pinR );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt, dir: X.clone(), keys: { body: 'hw', knob: 'knob' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) tb.add( k, g );
		pinBin.map.clear();
		for ( const m of binMeshes( tb, 'thigh arm', tags, TP ) ) thighGroup.add( m );

	}

	for ( const k of Object.values( hw ) ) k.dispose();
	bigWasher.dispose();

	root.traverse( ( m ) => {

		if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

	} );

	// =================================================================================
	// rig + live state
	// =================================================================================
	const rig = createLeverRig( {
		arms: arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, axis: a.axis, restAngle: 0, range: a.range, horns: a.horns } ) ),
		independent: true,
	} );
	const anchors = { plateHorns: [ ...rig.anchors, ...storageAnchors ], 'arm-left': arms[ 0 ].group, 'arm-right': arms[ 1 ].group };
	root.userData.anchors = anchors;

	const clampI = ( v, n, def ) => {

		const i = Math.round( Number( v ) );
		return Number.isFinite( i ) ? THREE.MathUtils.clamp( i, 0, n - 1 ) : def;

	};

	const st = { seat: clampI( o.seatHeight, SE.positions, SE.def ), thigh: clampI( o.thighPad, TH.positions, TH.def ) };
	const report = () => {

		const r = rig.state;
		root.userData.state = {
			left: { ...r.left }, right: { ...r.right },
			seatHeight: st.seat, seatTop: seatTop( st.seat ),
			thighPad: st.thigh, thighAngle: - st.thigh * TH.step,
		};
		return root.userData.state;

	};

	const clampU = ( u ) => THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 );
	const setSeat = ( i ) => {

		st.seat = clampI( i, SE.positions, st.seat );
		seatGroup.position.set( 0, st.seat * SE.pitch, 0 );
		return report();

	};

	const setThigh = ( i ) => {

		st.thigh = clampI( i, TH.positions, st.thigh );
		thighGroup.quaternion.setFromAxisAngle( X, - st.thigh * TH.step * D2R );
		return report();

	};

	root.userData.setArm = ( side, u ) => {

		rig.setU( side, clampU( u ) );
		return report();

	};

	root.userData.setArmLeft = ( u ) => root.userData.setArm( 'left', u );
	root.userData.setArmRight = ( u ) => root.userData.setArm( 'right', u );
	root.userData.setArmsBoth = ( u ) => {

		rig.setAll( clampU( u ) );
		return report();

	};

	root.userData.setSeatHeight = setSeat;
	root.userData.setThighPad = setThigh;

	const both = options.armsBoth;
	if ( both !== undefined && both !== null && Number( both ) > 0 ) rig.setAll( clampU( both ) );
	else {

		rig.setU( 'left', clampU( o.armLeft ) );
		rig.setU( 'right', clampU( o.armRight ) );

	}

	setSeat( st.seat );
	setThigh( st.thigh );

	root.userData.rig = rig;
	root.userData.arms = arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, frame: a.frame, hub: a.hub, gripLocal: a.gripLocal } ) );
	root.userData.parts = { frame, seat: seatGroup, thigh: thighGroup, torsoPad: torsoGroup, arms: Object.fromEntries( arms.map( ( a ) => [ a.name, a.group ] ) ) };
	root.userData.bumpers = bumperMeshes;
	root.userData.dims = D;
	root.userData.seatAxis = { holes: Array.from( { length: SE.positions }, ( _, i ) => pinHoleY( i ) ), pinY: ( i ) => pinHoleY( 0 ) + i * SE.pitch };
	root.userData.thighPivot = TP.clone();
	root.userData.options = { ...o };
	root.userData.plateMounts = () => [ ...armMounts( root, rig ), ...hornMounts( root ).filter( ( m ) => m.kind === 'storage' ) ];

	// Plates carry their own finish (iron-plates, their own initFinish): initFinish skips nested
	// finished groups, so loading before the host finish keeps the plates out of the host's slots.
	loadArms( root, rig, o.load );
	if ( o.storage === true || o.storage === 'true' || o.storage === 1 ) loadStorage( root );
	return initFinish( root, meta, options.finish );

}

function loadArms( root, rig, load ) {

	const per = Array.isArray( load ) ? load : [ load, load ];
	if ( ! per.some( ( n ) => Number( n ) > 0 ) ) return;
	const mounts = armMounts( root, rig );
	const results = [];
	mounts.forEach( ( m, i ) => {

		const n = THREE.MathUtils.clamp( Math.round( Number( per[ i ] ) || 0 ), 0, 5 );
		if ( ! n ) return;
		try {

			results.push( loadPlates( m, Array( n ).fill( 45 ), { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-front-pulldown] plate loading failed on ${m.name}: ${e.message}` );

		}

	} );
	root.userData.loaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}

function loadStorage( root ) {

	const mounts = hornMounts( root ).filter( ( m ) => m.kind === 'storage' );
	const results = [];
	for ( const m of mounts ) {

		const k = Number( m.name.split( '-' ).pop() ) - 1;
		try {

			results.push( loadPlates( m, STORAGE_MIX[ k ], { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-front-pulldown] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

	root.userData.storageLoaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
