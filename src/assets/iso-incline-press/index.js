// Iso-lateral incline press (plate loaded), in the style of a commercial plate-loaded iso-lateral incline press. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = where the lifter faces; Y up, metres; +X = "right" by this project's convention = the seated lifter's LEFT hand):
//   BASE        3x3 side rails (x = +-FX) on black foot blocks; at the front each rail sweeps outward to
//               a black foot with a rubber tread; rear / mid / front cross rails.
//   SIDE FRAMES per side a straight rear post (2 storage horns) and a bent front upright: up and back
//               from the rail to a knee near the rear post, up and forward to a radiused corner, then
//               an arch back into the rear post (1 low storage horn on its lower leg). Two cross
//               members tie the rear posts at the storage-horn heights.
//   TOP / TOWERS a full-width top beam over the rear posts carries, per side, a pivot tower: an outer
//               bearing plate (two bolts with rubber washers, a plain hole; plain outer face) and an inner
//               plate, a through axle (1.5 in) and a stop bar between the plates.
//   ARMS        two independent black lever arms (shared lever-arm.js) hanging from the TOP REAR:
//               bearing hub on the axle, a yoke prong from the hub's inner end, one beam bent once
//               (down and forward past the lifter), an Olympic horn low on the beam pointing out
//               (tilted up 15 deg), a J loop out of the beam end (down, swinging outward), a rubber grip inward.
//               The rig turns each arm about -X (positive = press: the grips go up and forward) through 38 deg. Start: the
//               beam's underside on a rubber pad on a stub off the upright's corner; stop: the beam's
//               tail behind the pivot comes down on a rubber pad on the tower stop bar.
//   SEAT / BACK fixed back pad leaning back 9 deg on a 3x3 spine (rises from the mid cross rail, tied
//               to the upper rear cross member); the seat rides a black 3.5 in sleeve that slides on
//               the spine (7 pop-pin positions, 1 in pitch).
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setSeatHeight( i ),
// setArm( side, u ). userData.state = { left, right: { u, angle, contact }, seatHeight, seatTop }.
// userData.rig = the lever rig. Plate anchors: userData.anchors.plateHorns (arm horns kind 'arm',
// parent 'arm-left' | 'arm-right', live; storage horns kind 'storage', parent null), anchors['arm-left'
// | 'arm-right'] = the arm groups; userData.plateMounts() = every plate mount (arm mounts follow the
// arm groups). Build options `load` (45 lb plates per arm, 0..5, or [left, right]) and `storage` (a
// plate mix on the 6 storage horns), both real iron-plates through _shared/plate-loading.js.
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
/** Point from inches in the side elevation: (z, y) plus an x in metres. */
const ZY = ( z, y, x = 0 ) => V( x, y * I, z * I );

/** Real-world dimensions (metres). SOURCE / MEASURED / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const overall = { depth: 46 * I, width: 55 * I, height: 75 * I };
	const floor = { pad: 0.006 };
	// side rails: bottom 1.75 in off the floor on black foot blocks; straight from the rear foot to
	// zSweep, then swept outward to the front foot
	const base = { x: 14.0 * I, w: 3 * I, h: 3 * I, y0: 1.75 * I, zRear: - 22.36 * I, zSweep: 6.0 * I, frontOut: 6.0 * I, zFront: 21.0 * I, cross: { rear: - 16.25 * I, front: 6.0 * I } };
	base.top = base.y0 + base.h;
	base.foot = { rear: { w: 3.5 * I, d: 3.0 * I, plate: [ 5 * I, 0.25 * I, 4.25 * I ] }, front: { w: 3.5 * I, d: 3.0 * I, plate: [ 5 * I, 0.25 * I, 4.25 * I ] }, tread: [ 3.6 * I, 0.3 * I, 6.5 * I ] };
	const post = { z: - 16.25 * I, w: 3 * I };
	const topBeam = { y: 61 * I, z: - 16.25 * I, w: 3 * I };
	const pivot = { y: 70.5 * I, z: - 15.25 * I };
	// arm: upper beam from the pivot at phi0 (deg below +Z, negative = down), one kink at `upper`,
	// then `lower` more at phi0 + kink; tail behind the pivot for the stop
	const arm = { off: 1.0 * I, w: 2.5 * I, d: 3.5 * I, phi0: - 41, range: 38, upper: 31.6 * I, kink: - 13, lower: 10.2 * I, tail: 3.6 * I, bend: 3 * I };
	// the arm plane overlaps the side frame: the beam passes IN FRONT of the upright's corner and rests
	// on it, which keeps the arm horns inside the published 55 in
	arm.x = base.x + arm.off;
	// pivot tower, in t (outboard of the arm's centre plane)
	const tower = { half: 6.6 * I, w: 3 * I, d: 4 * I, top: 75 * I - 0.0045, bolts: [ 73.0 * I, 67.6 * I ], hole: 64.4 * I, tieY: 65.6 * I };
	tower.faceIn = tower.half - tower.w / 2; // |t| of the plates' faces towards the hub
	const hub = { d: 0.1, t0: - 5.0 * I, t1: 4.45 * I };
	const shaft = { d: 1.5 * I };
	const prong = { t: - 3.6 * I, r1: 3.2 * I, r2: 11.5 * I, tEnd: - 0.3 * I, w: 2 * I, d: 3 * I };
	const horn = { r: 30 * I, tilt: 15, length: 0.235, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.018, flange: { size: 0.095, thickness: 0.375 * I } };
	// J loop: out of the beam's end face, down and swinging OUTWARD, then inward to the grip end
	const grip = { inner: 9.5 * I, r: 0.5 * I, foamR: 0.0185, ext: 1.2 * I, drop: 3.0 * I, outStep: 1.5 * I, up: 0.2, back: 0.32, bend: 1.2 * I, foam0: 1.7 * I };
	const bumper = { start: { r: 15.4 * I, half: 1.3 * I }, stop: [ - 3.35 * I, - 1.6 * I ], t: 1.0 * I, th: 0.022, back: 0.008 };
	// front upright centre line (z, y in inches), bent, from the rail top to the rear post
	// per-corner bend radii (in): the knee, then one broad arc over the two corner points into the arch
	const upright = { pts: [ [ - 4.0, 4.4 ], [ - 12.2, 35.0 ], [ - 2.6, 52.0 ], [ - 6.2, 57.6 ], [ - 16.25, 57.6 ] ], w: 3 * I, d: 3 * I, bends: [ 5, 5.75, 5.75 ] };
	const rearCross = [ 45 * I, 23 * I ];
	// storage horns per side: 2 on the rear post, 1 on the upright's lower leg
	const storage = { list: [ { on: 'post', y: 45 * I, maxPlate: null }, { on: 'post', y: 23 * I, maxPlate: null }, { on: 'upright', y: 10 * I, maxPlate: 0.33 } ], length: 0.18, sleeveD: 0.0485, collar: { diameter: 0.10, thickness: 0.012 }, cap: 0.018, flange: { size: 0.09, thickness: 0.375 * I }, mount: { t: 0.375 * I, w: 2.75 * I, h: 6.5 * I } };
	// back pad: front-surface bottom point (z, y in inches), leaning back `lean` deg from vertical
	const back = { lean: 9, bottom: [ - 0.4, 29.6 ], len: 30 * I, w: 10 * I, t: 3.25 * I, plateT: 0.008 };
	const spine = { w: 3 * I, topCut: 0.055, tieY: 45 * I };
	// seat: rides a black sleeve on the spine; seat top 25 in and rear edge 0.4 in in front of z = 0
	// at the default (middle) position
	const seat = { w: 16 * I, len: 14 * I, t: 3.25 * I, crown: 0.006, tilt: 6, top: 25 * I, rearZ: 1.8 * I, sleeve: { w: 3.5 * I, len: 10 * I, pin: 1.6 * I }, pitch: 1 * I, positions: 7, def: 3 };
	return { overall, floor, base, post, topBeam, pivot, arm, tower, hub, shaft, prong, horn, grip, bumper, upright, rearCross, storage, back, spine, seat };

} )();

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, seatHeight: DIM.seat.def, load: 0, storage: false, wear: 0.1 };
export const MAX_PLATES = 5; // published: 5 x 45 lb per arm

// plate mix for the storage preview, per side: 1 = rear post high, 2 = rear post low, 3 = upright foot
const STORAGE_MIX = [ [ 45, 45 ], [ 25, 25 ], [ 10, 10 ] ];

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
		nut: G.createHexNutGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I, boreRadius: 0.25 * I } ),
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

	return {
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		member( key, points, w, d, side, cutStart, cutEnd, bend = 0 ) {

			const pts = bend > 0 && points.length > 2 ? bentPath( points, bend, 14 ) : points;
			bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, side, cutStart, cutEnd } ) );
			return pts;

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane: rippled bead on the cut outline. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.003 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius, pitch: 0.0075, segments: 5 } ) );

		},
		endCap( at, axis, side, w, d ) {

			// light cap: a thin bevelled plate proud of the tube end (the plug would be hidden)
			bin.add( 'cap', G.createBevelBoxGeometry( { width: w + 0.001, height: 0.004, depth: d + 0.001, radius: 0.0016 } ).translate( 0, 0.002, 0 ), alongAxis( at, axis, side ) );

		},
		/** Bevelled box centred at c with its width along ex, height along ey, depth along ex x ey. */
		box( key, c, ex, ey, size, r = 0.0015 ) {

			const ez = new THREE.Vector3().crossVectors( ex, ey ).normalize();
			bin.add( key, G.createBevelBoxGeometry( { width: size[ 0 ], height: size[ 1 ], depth: size[ 2 ], radius: Math.min( r, ...size.map( ( s ) => s / 3 ) ) } ), basis( c, ex.clone().normalize(), ey.clone().normalize(), ez ) );

		},
		/** Hex bolt head + washer on a surface; optional washer + nut + stub on the far face. */
		bolt( p, n, far, washerKey = 'hw' ) {

			bin.add( washerKey, hw.washer.clone(), onSurface( p, n ) );
			bin.add( 'hw', hw.head.clone(), onSurface( p.clone().addScaledVector( n, 0.1 * I ), n, 0.3 ) );
			if ( far ) {

				const fn = n.clone().negate();
				bin.add( 'hw', hw.washer.clone(), onSurface( far, fn ) );
				bin.add( 'hw', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
				bin.add( 'hw', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

			}

		},
	};

}

/** bentPath with a radius per interior corner (radii[i] for corners[i + 1]). */
function bentPathR( corners, radii, segments = 10 ) {

	const out = [ corners[ 0 ].clone() ];
	for ( let i = 1; i < corners.length - 1; i ++ ) {

		const p = corners[ i ], radius = radii[ i - 1 ];
		const a = corners[ i - 1 ].clone().sub( p ).normalize();
		const b = corners[ i + 1 ].clone().sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		const turn = Math.PI - ang;
		if ( turn < 1e-4 || ! ( radius > 0 ) ) {

			out.push( p.clone() );
			continue;

		}

		const tlen = radius / Math.tan( ang / 2 );
		const p0 = p.clone().addScaledVector( a, tlen ), p1 = p.clone().addScaledVector( b, tlen );
		const centre = p.clone().addScaledVector( a.clone().add( b ).normalize(), radius / Math.sin( ang / 2 ) );
		const v0 = p0.sub( centre ), v1 = p1.sub( centre );
		for ( let k = 0; k <= segments; k ++ ) {

			const t = k / segments;
			const s0 = Math.sin( ( 1 - t ) * turn ) / Math.sin( turn ), s1 = Math.sin( t * turn ) / Math.sin( turn );
			out.push( centre.clone().addScaledVector( v0, s0 ).addScaledVector( v1, s1 ) );

		}

	}

	out.push( corners[ corners.length - 1 ].clone() );
	return out;

}

/** Closest point of a polyline to a line (p0 + k d): { k, q, dist }. */
function closestOnPath( path, p0, d ) {

	let best = { dist: Infinity };
	for ( let i = 0; i < path.length - 1; i ++ ) {

		for ( let j = 0; j <= 8; j ++ ) {

			const q = path[ i ].clone().lerp( path[ i + 1 ], j / 8 );
			const k = q.clone().sub( p0 ).dot( d );
			const dist = p0.clone().addScaledVector( d, k ).distanceTo( q );
			if ( dist < best.dist ) best = { k, q, dist };

		}

	}

	return best;

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]     left arm (-X) stroke 0 (start, on its bumper) .. 1 (full press)
 * @param {number} [options.armRight=0]    right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]      both arms (overrides armLeft / armRight when > 0)
 * @param {number} [options.seatHeight=3]  seat pop-pin position 0 (lowest) .. 6
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..5), or [left, right]
 * @param {boolean} [options.storage=false] plates on the 6 storage horns (45 / 25 / 10 lb pairs)
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'iso-incline-press';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.34, wear: o.wear * 0.7 } } ],
		hub: [ 'arm', { seed: 7, params: { roughness: 0.3, wear: o.wear * 0.5 } } ],
		black: [ 'arm', { seed: 16, params: { roughness: 0.38, wear: o.wear * 0.6 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		washerR: [ 'rubber', { seed: 14, params: { roughness: 0.5 } } ],
		bumperStart: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		bumperStop: [ 'rubber', { seed: 19, params: { roughness: 0.6 } } ],
		collar: [ 'rubber', { seed: 10, params: { roughness: 0.55 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.82 } } ],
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
	const FX = B.x, A = D.arm;

	// ---- back pad / spine geometry first (the mid cross rail sits under the spine) ----
	const BK = D.back;
	const lean = BK.lean * D2R;
	const dP = V( 0, Math.cos( lean ), - Math.sin( lean ) ); // up the pad / spine
	const nP = V( 0, Math.sin( lean ), Math.cos( lean ) ); // pad face normal (towards the lifter)
	const padBottom = ZY( BK.bottom[ 0 ], BK.bottom[ 1 ] );
	const SP = D.spine;
	const spineOff = BK.t + BK.plateT + SP.w / 2;
	const S0 = padBottom.clone().addScaledVector( nP, - spineOff ); // spine axis at the pad bottom
	const spineAt = ( y ) => S0.clone().addScaledVector( dP, ( y - S0.y ) / dP.y );
	const spineBase = spineAt( B.top );
	const crossZ = { rear: B.cross.rear, mid: spineBase.z, front: B.cross.front };
	// seat sleeve travel along the spine (s = distance from the spine base at the rail top)
	const SE = D.seat;
	const uS = dP.clone(), fS = nP.clone();
	const sAt = ( s ) => spineBase.clone().addScaledVector( uS, s );
	const sPad = ( S0.y - spineBase.y ) / uS.y; // the pad's bottom edge, along the spine
	const top0 = sPad - 0.4 * I - ( SE.positions - 1 ) * SE.pitch; // sleeve top at position 0
	const sleeveBottom = ( i ) => top0 + i * SE.pitch - SE.sleeve.len;
	const holeS = Array.from( { length: SE.positions }, ( _, i ) => sleeveBottom( i ) + SE.sleeve.pin );

	// =================================================================================
	// base
	// =================================================================================
	const xIn = FX - B.w / 2;
	const yc = fy + B.h / 2;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * FX;
		const xF = sx * ( FX + B.frontOut );
		const path = fk.member( 'frame', [ V( x, yc, B.zRear ), V( x, yc, B.zSweep ), V( xF, yc, B.zFront ) ], B.h, B.w, Y, null, null, 5 * I );
		const dF = path[ path.length - 1 ].clone().sub( path[ path.length - 2 ] ).normalize();
		fk.endCap( V( x, yc, B.zRear ), V( 0, 0, - 1 ), Y, B.h, B.w );
		fk.endCap( path[ path.length - 1 ], dF, Y, B.h, B.w );
		// rear foot: black block under the rail end on a floor plate with a rubber pad
		{

			const F = B.foot.rear, z = B.zRear + F.d / 2 + 0.002;
			const pt = F.plate[ 1 ];
			fb.add( 'black', boxAt( x, D.floor.pad + pt / 2, z, F.plate[ 0 ], pt, F.plate[ 2 ], 0.0015 ) );
			fb.add( 'black', boxAt( x, D.floor.pad + pt + ( fy - D.floor.pad - pt ) / 2 + 0.001, z, F.w, fy - D.floor.pad - pt + 0.002, F.d, 0.0015 ) );
			fb.add( 'rubber', boxAt( x, D.floor.pad / 2, z, F.plate[ 0 ] + 0.004, D.floor.pad, F.plate[ 2 ] + 0.004, 0.0015 ) );
			for ( const a of [ - 1, 1 ] ) fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( V( x + a * 0.05, D.floor.pad + pt, z ), Y ) );

		}

		// front foot: black block under the swept end (along the sweep), rubber tread on top
		{

			const F = B.foot.front, e = path[ path.length - 1 ];
			const ex = new THREE.Vector3().crossVectors( Y, dF ).normalize();
			const c = e.clone().addScaledVector( dF, - F.d / 2 - 0.004 );
			const pt = F.plate[ 1 ];
			const pc = c.clone().setY( D.floor.pad + pt / 2 ).addScaledVector( dF, 0.015 );
			fk.box( 'black', pc, ex, Y, F.plate );
			fk.box( 'black', c.clone().setY( D.floor.pad + pt + ( fy - D.floor.pad - pt ) / 2 + 0.001 ), ex, Y, [ F.w, fy - D.floor.pad - pt + 0.002, F.d ] );
			fk.box( 'rubber', pc.clone().setY( D.floor.pad / 2 ), ex, Y, [ F.plate[ 0 ] + 0.004, D.floor.pad, F.plate[ 2 ] + 0.004 ] );
			for ( const a of [ - 1, 1 ] ) fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( pc.clone().addScaledVector( ex, a * 0.05 ).addScaledVector( dF, 0.03 ).setY( D.floor.pad + pt ), Y ) );
			// rubber tread on the rail top near the front end
			const tr = B.foot.tread;
			fk.box( 'rubber', e.clone().addScaledVector( dF, - tr[ 2 ] / 2 - 0.006 ).setY( B.top + tr[ 1 ] / 2 - 0.0005 ), ex, Y, tr, 0.002 );

		}

		// bolts through the side rail into each cross rail
		for ( const z of Object.values( crossZ ) ) for ( const y of [ fy + 0.022, fy + 0.054 ] ) fk.bolt( V( sx * ( FX + B.w / 2 ), y, z ), V( sx, 0, 0 ) );

	}

	for ( const z of Object.values( crossZ ) ) fk.tube( 'frame', V( - xIn, yc, z ), X, Y, { width: B.h, depth: B.w, length: 2 * xIn } );

	// =================================================================================
	// side frames: rear posts, bent front uprights, rear cross members, top beam, welds
	// =================================================================================
	const PO = D.post, TB = D.topBeam;
	const postTop = TB.y - TB.w / 2;
	const postFront = { point: V( 0, 0, PO.z + PO.w / 2 ), normal: Z.clone() };
	const UP = D.upright;
	const uprightPath = {};
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * FX;
		fk.tube( 'frame', V( x, B.top - 0.004, PO.z ), Y, X, { width: PO.w, depth: PO.w, length: postTop - B.top + 0.004 } );
		fk.weld( 'frame', V( x, B.top - 0.01, PO.z ), Y, X, PO.w, PO.w, railTop );
		const pts = bentPathR( UP.pts.map( ( [ z, y ] ) => ZY( z, y, x ) ), UP.bends.map( ( r ) => r * I ), 16 );
		const path = fk.member( 'frame', pts, UP.w, UP.d, X, railTop, postFront, 0 );
		uprightPath[ sx ] = path;
		const dirUp = path[ 1 ].clone().sub( path[ 0 ] ).normalize();
		fk.weld( 'frame', path[ 0 ].clone().addScaledVector( dirUp, ( B.top - path[ 0 ].y ) / dirUp.y ), dirUp, X, UP.w, UP.d, railTop );
		const n = path.length;
		const dirBack = path[ n - 1 ].clone().sub( path[ n - 2 ] ).normalize();
		fk.weld( 'frame', path[ n - 2 ], dirBack, X, UP.w, UP.d, postFront );

	}

	// rear cross members between the posts at the storage horn heights
	const xPostIn = FX - PO.w / 2;
	for ( const y of D.rearCross ) {

		fk.tube( 'frame', V( - xPostIn, y, PO.z ), X, Y, { width: 2.5 * I, depth: 3 * I, length: 2 * xPostIn } );
		for ( const sx of [ - 1, 1 ] ) fk.weld( 'frame', V( sx * ( xPostIn + 0.01 ), y, PO.z ), V( - sx, 0, 0 ), Y, 2.5 * I, 3 * I, { point: V( sx * xPostIn, 0, 0 ), normal: V( - sx, 0, 0 ) } );

	}

	// top beam over the rear posts, full width (the pivot towers stand on its ends)
	const TW = D.tower;
	const beamHalf = A.x + TW.half + TW.w / 2;
	fk.tube( 'frame', V( - beamHalf, TB.y, TB.z ), X, Y, { width: TB.w, depth: TB.w, length: 2 * beamHalf } );
	for ( const sx of [ - 1, 1 ] ) {

		fk.endCap( V( sx * beamHalf, TB.y, TB.z ), V( sx, 0, 0 ), Y, TB.w, TB.w );
		fk.weld( 'frame', V( sx * FX, postTop + 0.01, PO.z ), Y.clone().negate(), X, PO.w, PO.w, { point: V( 0, postTop, 0 ), normal: Y.clone().negate() } );
		for ( const dy of [ - 0.018, 0.018 ] ) fk.bolt( V( sx * FX, TB.y + dy, TB.z + TB.w / 2 ), Z.clone() );

	}

	// tie tube between the inner tower plates (the bar across the top between the towers)
	{

		const xi = A.x - TW.half - TW.w / 2;
		fk.tube( 'frame', V( - xi - 0.004, D.tower.tieY, D.pivot.z ), X, Y, { width: 2 * I, depth: 3 * I, length: 2 * xi + 0.008 } );
		for ( const sx of [ - 1, 1 ] ) fk.weld( 'frame', V( sx * ( xi - 0.01 ), D.tower.tieY, D.pivot.z ), V( sx, 0, 0 ), Y, 2 * I, 3 * I, { point: V( sx * xi, 0, 0 ), normal: V( sx, 0, 0 ) } );

	}

	// =================================================================================
	// storage horns (6): 2 on each rear post, 1 on each upright's lower leg, on bolted mount plates
	// =================================================================================
	const storageBin = new PartBin();
	const storageAnchors = [];
	const ST = D.storage;
	const uprightZAt = ( sx, y ) => {

		const path = uprightPath[ sx ];
		for ( let i = 1; i < path.length; i ++ ) {

			const a = path[ i - 1 ], b = path[ i ];
			if ( ( a.y - y ) * ( b.y - y ) <= 0 && a.y !== b.y ) return a.z + ( b.z - a.z ) * ( y - a.y ) / ( b.y - a.y );

		}

		return path[ 0 ].z;

	};

	for ( const sx of [ - 1, 1 ] ) {

		ST.list.forEach( ( h, k ) => {

			const z = h.on === 'post' ? PO.z : uprightZAt( sx, h.y );
			const face = sx * ( FX + PO.w / 2 );
			const out = V( sx, 0, 0 );
			// mount plate (frame) with two bolts above / below the horn
			const M = ST.mount;
			fb.add( 'plate', G.createBevelBoxGeometry( { width: M.t, height: M.h, depth: M.w, radius: 0.0015 } ), basis( V( face + sx * M.t / 2, h.y, z ), X, Y, Z ) );
			for ( const a of [ - 1, 1 ] ) fk.bolt( V( face + sx * M.t, h.y + a * ( M.h / 2 - 0.022 ), z ), out );
			const base = V( face + sx * M.t, h.y, z );
			const horn = addPlateHorn( storageBin, { base, out, length: ST.length, sleeveDiameter: ST.sleeveD, collar: ST.collar, cap: ST.cap, flange: ST.flange, side: Y, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'plate' } } );
			storageAnchors.push( {
				name: `storage-${sx < 0 ? 'left' : 'right'}-${k + 1}`, kind: 'storage', parent: null,
				start: horn.start.clone(), end: horn.end.clone(), axis: horn.end.clone().sub( horn.start ).normalize(),
				diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter, length: horn.length, maxPlate: h.maxPlate,
			} );

		} );

	}

	// =================================================================================
	// back pad, spine, spine tie
	// =================================================================================
	const padGeo = createUpholsteredPadGeometry( { width: BK.w, length: BK.len, thickness: BK.t, crown: 0.006, cornerRadius: 0.045, edgeRadius: 0.024, taper: 0, segments: { side: 0.019 } } );
	// pad local +Z = down the pad (towards the seat), +Y = nP
	const padC = padBottom.clone().addScaledVector( dP, BK.len / 2 ).addScaledVector( nP, - BK.t );
	padGeo.applyMatrix4( basis( padC, X, nP, dP.clone().negate() ) );
	const padParts = splitGroups( padGeo );
	const padGroup = new THREE.Group();
	padGroup.name = 'back-pad';
	padGroup.add( finishTag( new THREE.Mesh( padParts[ 0 ] ), 'upholstery', { seed: 21 } ), finishTag( new THREE.Mesh( padParts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
	padGroup.children[ 0 ].name = 'back pad (vinyl)';
	padGroup.children[ 1 ].name = 'back pad (board)';
	root.add( padGroup );
	const sTopPt = padBottom.clone().addScaledVector( dP, BK.len - SP.topCut ).addScaledVector( nP, - spineOff );
	{

		// mounting plate behind the board, 6 bolts
		const plateC = padC.clone().addScaledVector( nP, - BK.plateT / 2 - 0.0005 );
		fb.add( 'plate', G.createBevelBoxGeometry( { width: 0.15, height: BK.plateT, depth: BK.len - 0.12, radius: 0.002 } ), basis( plateC, X, nP, dP.clone().negate() ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 0, 1 ] ) fk.bolt( padC.clone().addScaledVector( nP, - BK.plateT - 0.0005 ).addScaledVector( X, a * 0.058 ).addScaledVector( dP, b * 0.29 ), nP.clone().negate() );
		// spine: from inside the mid cross rail up to the pad top
		fk.member( 'frame', [ spineAt( B.top - 0.03 ), sTopPt ], SP.w, SP.w, X, railTop, null );
		fk.endCap( sTopPt, dP, X, SP.w, SP.w );
		fk.weld( 'frame', spineAt( B.top + 0.005 ), dP, X, SP.w, SP.w, railTop );
		// pop-pin holes in the spine's +X face (dark plugs; the swept member is not drilled)
		for ( const sh of holeS ) fb.add( 'hw', G.createChamferedCylinderGeometry( { radius: 0.0066, length: 0.0012, chamfer: 0.0002, center: false, segments: 18 } ), alongAxis( sAt( sh ).add( V( SP.w / 2 - 0.0009, 0, 0 ) ), X ) );
		// tie: spine back face -> upper rear cross member front face (horizontal, 2 x 2.5 in)
		const ty = SP.tieY;
		const sp = spineAt( ty );
		const zBack = sp.z - ( SP.w / 2 ) / Math.cos( lean ) + 0.004;
		const zEnd = PO.z + 1.5 * I - 0.002;
		fk.tube( 'frame', V( 0, ty, zEnd ), Z, X, { width: 2 * I, depth: 2.5 * I, length: zBack - zEnd } );
		fk.weld( 'frame', V( 0, ty, zEnd + 0.01 ), Z.clone().negate(), X, 2 * I, 2.5 * I, { point: V( 0, 0, zEnd ), normal: Z.clone() } );

	}

	// =================================================================================
	// pivot towers, arms (shared lever-arm.js), bumpers
	// =================================================================================
	const PV = ZY( D.pivot.z / I, D.pivot.y / I );
	const arms = [];
	const bumperMeshes = { left: { start: [], stop: [] }, right: { start: [], stop: [] } };
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const pivot = V( s * A.x, PV.y, PV.z );
		const F = leverFrame( { pivot, axis: V( - 1, 0, 0 ), ref: Z.clone(), out: V( s, 0, 0 ) } );
		const xt = ( t ) => s * ( A.x + t ); // t (outboard of the arm plane) -> x
		const ab = new PartBin();

		// ---- tower: outer bearing plate + inner plate on the top beam, end caps, welds, bolts
		const plateBot = TB.y + TB.w / 2 - 0.004;
		for ( const tc of [ TW.half, - TW.half ] ) {

			const x = xt( tc );
			const top = tc > 0 ? TW.top : TW.top - 1.0 * I;
			fk.tube( 'frame', V( x, plateBot, PV.z ), Y, X, { width: TW.w, depth: TW.d, length: top - plateBot } );
			fk.endCap( V( x, top, PV.z ), Y, X, TW.w, TW.d );
			fk.weld( 'frame', V( x, plateBot + 0.01, PV.z ), Y, X, TW.w, TW.d, { point: V( 0, plateBot + 0.004, 0 ), normal: Y.clone() } );

		}

		{

			// outer plate face: two bolts with black rubber washers, a plain hole, the axle nut
			const xo = xt( TW.half + TW.w / 2 );
			const on = V( s, 0, 0 );
			for ( const y of TW.bolts ) {

				const p = V( xo, y, PV.z );
				fb.add( 'washerR', G.revolveProfile( [ [ 0.006, 0 ], [ 0.0245, 0 ], [ 0.026, 0.0025 ], [ 0.026, 0.006 ], [ 0.006, 0.006 ] ], { segments: 32, closed: true, creaseAngle: 40 } ), onSurface( p, on ) );
				fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.34 * I } ), onSurface( p.clone().addScaledVector( on, 0.006 ), on, 0.4 ) );

			}

			fb.add( 'cap', G.createChamferedCylinderGeometry( { radius: 0.0085, length: 0.0012, chamfer: 0.0002, center: false, segments: 20 } ), onSurface( V( xo - s * 0.0009, TW.hole, PV.z ), on ) );
			// fixed stub of the axle into the outer plate; the outer face stays plain (only
			// the two rubber-washered bolts and the plain hole show there), the nut is on the inner plate
			const t0 = TW.faceIn - 0.001, t1 = TW.half + TW.w / 2 - 0.004;
			fb.add( 'shaft', G.createChamferedCylinderGeometry( { radius: D.shaft.d / 2, length: t1 - t0, chamfer: 0.0015, center: false, segments: 36 } ), alongAxis( V( xt( t0 ), PV.y, PV.z ), on, Y ) );
			// UHMW thrust washer on the outer plate's inner face (faces the hub cap)
			fb.add( 'uhmw', G.createWasherGeometry( { outerDiameter: 0.075, innerDiameter: D.shaft.d + 0.001, thickness: 0.003 } ), onSurface( V( xt( TW.faceIn ), PV.y, PV.z ), on.clone().negate() ) );
			// inner plate: washer + nut on the axle on its inboard face
			const xi = xt( - TW.half - TW.w / 2 );
			fb.add( 'hw', G.createWasherGeometry( { outerDiameter: 2.6 * I, innerDiameter: D.shaft.d + 0.001, thickness: 0.004 } ), onSurface( V( xi, PV.y, PV.z ), on.clone().negate() ) );
			fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.6 * I, boreRadius: D.shaft.d / 2 - 0.001 } ), onSurface( V( xi - s * 0.004, PV.y, PV.z ), on.clone().negate(), 0.2 ) );

		}

		// ---- hub on the through axle (shaft from the inner plate's inboard face)
		const hub = addPivotHub( {
			frame: F, fixed: fb, arm: ab, shaft: [ - TW.half - TW.w / 2 - 0.012, D.hub.t1 ], hub: [ D.hub.t0, D.hub.t1 ],
			shaftDiameter: D.shaft.d, hubDiameter: D.hub.d, nipplePhi: A.phi0 + 90,
			keys: { shaft: 'shaft', washer: 'uhmw', hub: 'hub', cap: 'cap', hw: 'hw' },
		} );

		// ---- the beam: tail behind the pivot, straight down and forward, one kink, to the grip end
		const Tl = F.point( A.tail, A.phi0 + 180 ), Kp = F.point( A.upper, A.phi0 );
		const dLow = F.dir( A.phi0 + A.kink );
		const E = Kp.clone().addScaledVector( dLow, A.lower );
		const beam = addMember( ab, 'arm', [ Tl, Kp, E ], { width: A.w, depth: A.d, side: X, bend: A.bend, caps: { start: true, end: true }, capKey: 'cap' } );
		const dE = E.clone().sub( beam[ beam.length - 2 ] ).normalize();

		// ---- yoke prong: from the hub's inner part, out along the beam, angled in to meet it
		const PR = D.prong;
		addMember( ab, 'arm', [ F.point( 0.024, A.phi0, PR.t ), F.point( PR.r1, A.phi0, PR.t ), F.point( PR.r2, A.phi0, PR.tEnd ) ], { width: PR.w, depth: PR.d, side: X, bend: 1.5 * I, caps: {} } );
		{

			// MIG fillet where the prong meets the beam's inner face
			const pEnd = F.point( PR.r2, A.phi0, PR.tEnd ), pPrev = F.point( PR.r1, A.phi0, PR.t );
			const dPr = pEnd.clone().sub( pPrev ).normalize();
			ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: pPrev, dir: dPr, side: X, width: PR.w, depth: PR.d, radius: 2 * T11, plane: { point: F.point( 0, 0, - A.w / 2 ), normal: V( - s, 0, 0 ) } } ), { radius: 0.003 } ) );

		}

		// ---- J grip: out of the beam's end face, down, then inward (slightly up and back), rubber grip
		const GR = D.grip;
		const inw = V( - s, 0, 0 );
		const g0 = E.clone().addScaledVector( dE, - 1.0 * I );
		const g1 = E.clone().addScaledVector( dE, GR.ext );
		const g2 = g1.clone().addScaledVector( Y, - GR.drop ).addScaledVector( inw, - GR.outStep );
		const span = Math.abs( g2.x ) - GR.inner;
		const g3 = g2.clone().addScaledVector( inw, span ).addScaledVector( Y, GR.up * span ).addScaledVector( Z, - GR.back * span );
		addRoundBar( ab, 'arm', [ g0, g1, g2, g3 ], { radius: GR.r, bend: GR.bend, caps: { start: false, end: false } } );
		const gDir = g3.clone().sub( g2 ).normalize();
		const f0 = g2.clone().addScaledVector( gDir, GR.foam0 );
		addRoundBar( ab, 'foam', [ f0, g3.clone().addScaledVector( gDir, 0.006 ) ], { radius: GR.foamR, caps: { start: false, end: true }, capKey: 'tip' } );

		// ---- plate horn on the beam's outer face, tilted up `tilt` deg, on a boss that fills the wedge
		const HN = D.horn;
		const tl = HN.tilt * D2R;
		const hOut = V( s * Math.cos( tl ), 0, 0 ).addScaledVector( F.normal( A.phi0 ), Math.sin( tl ) ).normalize();
		const face = F.point( HN.r, A.phi0, A.w / 2 );
		const hBase = face.clone().addScaledVector( hOut, ( HN.flange.size / 2 ) * Math.tan( tl ) + 0.0005 );
		ab.add( 'arm', G.createChamferedCylinderGeometry( { radius: HN.flange.size / 2 - 0.003, length: 0.035, chamfer: 0.001, center: false, segments: 40 } ), alongAxis( hBase.clone().addScaledVector( hOut, - 0.035 ), hOut, F.dir( A.phi0 ) ) );
		const horn = addPlateHorn( ab, { base: hBase, out: hOut, length: HN.length, sleeveDiameter: HN.sleeveD, collar: HN.collar, cap: HN.cap, flange: HN.flange, side: F.dir( A.phi0 ), keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );
		// bolts on the beam's top face above the horn, and a rubber stop dome on the top face in line with
		// the horn
		const nTop = F.normal( A.phi0 );
		for ( const r of [ HN.r - 6.5 * I, HN.r - 9.0 * I, 9.5 * I ] ) ab.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.22 * I } ), onSurface( F.point( r, A.phi0, 0 ).addScaledVector( nTop, A.d / 2 ), nTop, 0.3 ) );
		{

			const R = 0.8 * I, neck = 0.25 * I, prof = [ [ 0, 0 ], [ 0.55 * R, 0 ], [ 0.55 * R, neck ], [ 0.98 * R, neck + 0.0008 ] ];
			for ( let k = 0; k <= 8; k ++ ) {

				const a = ( k / 8 ) * Math.PI / 2;
				prof.push( [ R * Math.cos( a ), neck + 0.002 + R * 0.92 * Math.sin( a ) ] );

			}

			ab.add( 'rubber', G.revolveProfile( prof, { segments: 24, closed: false, creaseAngle: 50 } ), onSurface( F.point( HN.r, A.phi0, 0 ).addScaledVector( nTop, A.d / 2 - 0.0005 ), nTop ) );

		}

		// ---- start bumper (beam underside on a pad on a stub off the upright corner) and stop bumper
		// (tail underside at full stroke on a pad on the tower stop bar)
		const BU = D.bumper;
		const bb = new PartBin();
		const rs = BU.start.r;
		const bStart = addStopBumper( bb, { frame: F, phi: A.phi0, offset: - A.d / 2, side: 'start', r: [ rs - BU.start.half, rs + BU.start.half ], t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStart', plate: 'plate', hw: 'hw' } } );
		const bStop = addStopBumper( bb, { frame: F, phi: A.phi0 + A.range, offset: - A.d / 2, side: 'start', r: BU.stop, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStop', plate: 'plate', hw: 'hw' } } );
		{

			// stub: a block from the start bumper's backing down to the upright's centre line
			const n = bStart.back.normal, p = bStart.back.point;
			const c = closestOnPath( uprightPath[ s ], p.clone().setX( s * FX ), n );
			const len = Math.max( 0.02, c.k + 0.004 );
			const xa = FX - 0.6 * I, xb = A.x + A.w / 2 - 0.08 * I;
			const cc = p.clone().addScaledVector( n, len / 2 - 0.0005 ).setX( s * ( xa + xb ) / 2 );
			fk.box( 'plate', cc, F.dir( A.phi0 ), n, [ 2 * BU.start.half + 0.02, len, xb - xa ], 0.002 );
			fk.endCap( cc.clone().setX( s * ( xb + 0.0005 ) ), V( s, 0, 0 ), F.dir( A.phi0 ), 2 * BU.start.half + 0.02, len );
			// stop bar between the tower plates, under the stop bumper backing
			const ns = bStop.back.normal, ps = bStop.back.point;
			const bar = 2 * I;
			const bc = ps.clone().addScaledVector( ns, bar / 2 - 0.0005 );
			const x0 = xt( - TW.faceIn - 0.002 ), len2 = 2 * TW.faceIn + 0.004;
			fb.add( 'frame', G.createTubeGeometry( { width: bar, depth: bar, length: len2, wall: T11 } ), alongAxis( bc.clone().setX( x0 ), V( s, 0, 0 ), ns ) );

		}

		const bMeshes = binMeshes( bb, `${name} bumpers`, tags );
		for ( const m of bMeshes ) {

			root.add( m );
			if ( /\(bumperStart\)/.test( m.name ) ) bumperMeshes[ name ].start.push( m );
			if ( /\(bumperStop\)/.test( m.name ) ) bumperMeshes[ name ].stop.push( m );

		}

		// the arm group (sits on the pivot, children in pivot-relative coordinates)
		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		const gripMid = f0.clone().lerp( g3, 0.5 );
		arms.push( {
			name, group, pivot, axis: V( - 1, 0, 0 ), range: A.range, frame: F, hub, s,
			horns: [ { name: `arm-${name}`, start: horn.start, end: horn.end, diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter, extra: { maxPlate: null } } ],
			gripLocal: gripMid.sub( pivot ), gripInner: g3.clone(), hornTip: horn.tip.clone(),
		} );

	}

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	for ( const m of storageBin.meshes( 'storage horns', tags ) ) frame.add( m );
	root.add( frame );
	for ( const k of Object.values( hw ) ) k.dispose();

	// =================================================================================
	// seat (black sleeve on the spine; moves with the pop-pin position along the spine)
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	root.add( seatGroup );
	const st0 = SE.tilt * D2R;
	const nSeat = V( 0, Math.cos( st0 ), - Math.sin( st0 ) ); // top normal (front end higher)
	const eSeat = V( 0, Math.sin( st0 ), Math.cos( st0 ) ); // along the seat, towards the front
	// seat board underside centre at the default position, then back to position 0
	const UcDef = V( 0, SE.top - SE.t - SE.crown, SE.rearZ + SE.len / 2 );
	const Uc = UcDef.clone().addScaledVector( uS, - SE.def * SE.pitch );
	const seatTop0 = Uc.y + SE.t + SE.crown;
	const seatTop = ( i ) => seatTop0 + i * SE.pitch * uS.y;
	{

		const sb = new PartBin();
		const shw = hardwareKit();
		const sk = kit( sb, shw );
		const sg = createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.06, edgeRadius: 0.024, taper: 0.02, segments: { side: 0.018 } } );
		sg.applyMatrix4( basis( Uc, X, nSeat, eSeat ) );
		// seat frame: mounting plate under the board, a 2 x 3 tube from the sleeve's front face
		const plateT = 0.25 * I;
		const pc = Uc.clone().addScaledVector( nSeat, - plateT / 2 - 0.0003 );
		sk.box( 'frame', pc, X, nSeat, [ 0.30, plateT, 0.28 ], 0.0015 );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( pc.clone().addScaledVector( nSeat, - plateT / 2 ).addScaledVector( X, a * 0.11 ).addScaledVector( eSeat, b * 0.10 ), nSeat.clone().negate() ) );
		const tubeH = 3 * I, tubeW = 2 * I;
		const axisY = pc.clone().addScaledVector( nSeat, - plateT / 2 - tubeH / 2 );
		// where the tube line meets the sleeve's front face
		const sleeveAxisAt = ( p ) => {

			// spine axis point at the same height as p
			const k = ( p.y - spineBase.y ) / uS.y;
			return sAt( k );

		};

		const sa = sleeveAxisAt( axisY );
		const front = sa.clone().addScaledVector( fS, SE.sleeve.w / 2 );
		const kz = ( front.z - axisY.z ) / eSeat.z;
		const tStart = axisY.clone().addScaledVector( eSeat, kz );
		const tEnd = Uc.clone().addScaledVector( eSeat, SE.len / 2 - 0.05 ).addScaledVector( nSeat, - plateT - tubeH / 2 );
		const facePlane = { point: front.clone().addScaledVector( fS, - 0.0015 ), normal: fS.clone() };
		sk.member( 'frame', [ tStart.clone().addScaledVector( eSeat, - 0.03 ), tEnd ], tubeH, tubeW, nSeat, facePlane, null );
		sk.endCap( tEnd, eSeat, X, tubeW, tubeH );
		sk.weld( 'frame', tStart.clone().addScaledVector( eSeat, 0.012 ), eSeat.clone().negate(), X, tubeW, tubeH, { point: front, normal: fS.clone() } );

		// black sleeve (3.5 in) on the spine + UHMW bushing at its mouth
		const SL = SE.sleeve;
		const sBot = sleeveBottom( 0 );
		sk.tube( 'black', sAt( sBot ), uS, X, { width: SL.w, depth: SL.w, length: SL.len } );
		const bush = 0.012;
		sb.add( 'uhmw', G.createTubeGeometry( { width: SL.w - 2 * T11 + 0.0002, depth: SL.w - 2 * T11 + 0.0002, length: bush, wall: ( SL.w - 2 * T11 - SP.w ) / 2 - 0.0005 } ), alongAxis( sAt( sBot + 0.001 ), uS, X ) );
		// pop-pin on the sleeve's +X face (engages the spine holes)
		const pinAt = sAt( sBot + SL.pin ).add( V( SL.w / 2, 0, 0 ) );
		sb.add( 'black', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, X ) );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().add( V( 0.012, 0, 0 ) ), dir: X.clone(), keys: { body: 'hw', knob: 'knob' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) sb.add( k, g );
		pinBin.map.clear();
		const parts = splitGroups( sg );
		seatGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 22 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		seatGroup.children[ 0 ].name = 'seat pad (vinyl)';
		seatGroup.children[ 1 ].name = 'seat pad (board)';
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );
		for ( const k of Object.values( shw ) ) k.dispose();

	}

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

	const st = { seat: THREE.MathUtils.clamp( Math.round( Number( o.seatHeight ) ), 0, SE.positions - 1 ) };
	if ( ! Number.isFinite( st.seat ) ) st.seat = SE.def;
	const report = () => {

		const r = rig.state;
		root.userData.state = {
			left: { ...r.left }, right: { ...r.right },
			seatHeight: st.seat, seatTop: seatTop( st.seat ),
		};
		return root.userData.state;

	};

	const clampU = ( u ) => THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 );
	const setSeat = ( i ) => {

		const v = Math.round( Number( i ) );
		st.seat = THREE.MathUtils.clamp( Number.isFinite( v ) ? v : SE.def, 0, SE.positions - 1 );
		seatGroup.position.copy( uS ).multiplyScalar( st.seat * SE.pitch );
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

	const both = options.armsBoth;
	if ( both !== undefined && both !== null && Number( both ) > 0 ) rig.setAll( clampU( both ) );
	else {

		rig.setU( 'left', clampU( o.armLeft ) );
		rig.setU( 'right', clampU( o.armRight ) );

	}

	setSeat( st.seat );

	root.userData.rig = rig;
	root.userData.arms = arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, frame: a.frame, hub: a.hub, gripLocal: a.gripLocal, gripInner: a.gripInner, hornTip: a.hornTip } ) );
	root.userData.parts = { frame, seat: seatGroup, backPad: padGroup, arms: Object.fromEntries( arms.map( ( a ) => [ a.name, a.group ] ) ) };
	root.userData.bumpers = bumperMeshes;
	root.userData.dims = D;
	root.userData.seatAxis = { base: spineBase.clone(), dir: uS.clone(), holes: holeS.slice(), top0, padS: sPad };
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

		const n = THREE.MathUtils.clamp( Math.round( Number( per[ i ] ) || 0 ), 0, MAX_PLATES );
		if ( ! n ) return;
		try {

			results.push( loadPlates( m, Array( n ).fill( 45 ), { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-incline-press] plate loading failed on ${m.name}: ${e.message}` );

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

			console.warn( `[iso-incline-press] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

	root.userData.storageLoaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
