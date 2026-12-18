// Iso-lateral row (plate loaded, chest supported), in the style of a commercial plate-loaded iso-lateral row. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the horn end, the user sits at the rear facing +Z;
// Y up, metres; +X = "right" by this project's convention = the seated user's LEFT hand):
//   BASE        two 2x3 long rails (x = +-0.25) between 2x3 front and rear cross rails that carry the
//               feet; a seat cross tube; bolt-together look.
//   A-FRAMES    per side a 2x3 post with front and rear 2x2 braces, two bolted lug plates on the post
//               top carrying the arm's stub shaft (pivot ESTIMATED at 70 cm from the front, 52 cm up),
//               a 2x3 cross tube between the posts with two angled foot rests, and the brackets of the
//               arm's start and stop bumpers.
//   SPINE       2x3 tube from the cross tube up and back to the fixed chest pad (top = the published
//               52 in height).
//   SEAT        saddle pad on a 2 in post sliding in a 2-1/2 in sleeve, 6 pop-pin positions.
//   ARMS        two independent black lever arms (shared lever-arm.js): bearing hub on a stub shaft,
//               lower member to the plate horn, main member from the horn up and back to the handle
//               crossbar, curved rear member from the hub to the top bend; foam neutral + outer grips;
//               Olympic horn with a rubber bumper collar. Built in the START pose; the rig turns each
//               arm about -X (positive = pull) through 45 deg.
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setSeatHeight( i ),
// setArm( side, u ). userData.state = { left, right: { u, angle, contact }, seatHeight, seatTop }.
// userData.rig = the lever rig. Plate anchors: userData.anchors.plateHorns (kind 'arm', the leg-press
// convention, live), anchors['arm-left' | 'arm-right'] = the arm groups. Build option `load` = 45 lb
// plates per arm (0..5) through _shared/plate-loading.js (loaded after the finish init).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import {
	PartBin, leverFrame, binMeshes, alongAxis, addPivotHub, addMember, addRoundBar, addPlateHorn,
	addStopBumper, addPopPin, createLeverRig, armMounts,
} from '../_shared/lever-arm.js';
import { boxAt } from '../_shared/linear-carriage.js';
import { loadPlates } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const overall = { length: 61 * I, width: 50 * I, height: 52 * I };
	const floor = { pad: 0.006, plate: 0.375 * I };
	floor.y = floor.pad + floor.plate;
	const base = { railX: 0.55, w: 2 * I, h: 3 * I, footX: 0.55, floorZ: [ 0.40, - 0.25 ] };
	base.crossHalf = base.railX + base.w / 2;
	base.top = floor.y + base.h;
	base.crossZ = overall.length / 2 - 0.045; // foot pads (90 mm) reach the published length
	const pivot = { z: 0.075, y: 0.52 };
	const arm = { x: 0.338, w: 2 * I, d: 3 * I, mainD: 3.5 * I, range: 45, bend: 0.08 };
	// design pose = the finish of the pull (the side view), points relative to the pivot (dz, dy)
	const design = { H: [ 0.40, 0.20 ], B: [ - 0.06, 0.52 ], M: [ - 0.34, 0.52 ], K: [ 0.03, 0.25 ], ext: 0.05 };
	const handle = {
		cross: { dz: - 0.315, dy: 0.52, w: 2 * I, inner: 0.215 },
		neutral: { dz: - 0.31, x: 0.245, y0: 0.545, y1: 0.80 },
		outer: [ [ - 0.31, 0.545, 0.335 ], [ - 0.29, 0.74, 0.335 ], [ - 0.25, 0.79, 0.26 ], [ - 0.22, 0.795, 0.15 ] ],
		r: 0.016,
	};
	const horn = { length: 0.232, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.018, flange: { size: 0.085, thickness: 0.375 * I } };
	const aframe = { x: 0.25, post: { w: 2 * I, d: 3 * I, top: 0.59, bottom: 0.255 }, brace: { w: 2 * I, front: 0.40, rear: - 0.25, y: 0.30 }, cross: { y: 0.30, h: 3 * I, d: 2 * I } };
	const lug = { t: 0.25 * I, outline: [ [ - 0.045, 0.36 ], [ 0.24, 0.36 ], [ 0.24, 0.44 ], [ 0.15, 0.60 ], [ 0.06, 0.71 ], [ - 0.045, 0.71 ] ] };
	const shaft = { d: 1.5 * I, x0: 0.205 };
	const hub = { d: 0.10, half: 0.045 };
	const bumper = { r: [ 0.10, 0.17 ], t: 0.02, th: 0.022, back: 0.008 };
	const pad = { w: 0.24, len: 0.40, t: 0.075, tilt: 15, z: - 0.30, top: 1.30 };
	const seat = { w: 0.36, len: 0.30, t: 0.07, tilt: 8, top: 0.87, z: - 0.585, pitch: 1.5 * I, positions: 6, def: 2, sleeve: { w: 2.5 * I, top: 0.60, pinY: 0.56 }, post: { w: 2 * I, len: 0.45 } };
	const footrest = { x: 0.115, w: 0.11, len: 0.15, slope: 35, y: 0.37, z: 0.005 };
	return { overall, floor, base, pivot, arm, design, handle, horn, aframe, lug, shaft, hub, bumper, pad, seat, footrest };

} )();

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, seatHeight: DIM.seat.def, load: 0, wear: 0.1 };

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

	return {
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		member( key, points, w, d, side, cutStart, cutEnd ) {

			bin.add( key, createSweptTubeGeometry( { points, width: w, depth: d, side, cutStart, cutEnd } ) );

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane: rippled bead on the cut outline. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.003 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius } ) );

		},
		endCap( at, axis, side, w, d ) {

			bin.add( 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11 } ), alongAxis( at, axis, side ) );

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
	};

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]     left arm (-X) stroke 0 (start, on its bumper) .. 1 (full pull)
 * @param {number} [options.armRight=0]    right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]      both arms (overrides armLeft / armRight when given)
 * @param {number} [options.seatHeight=2]  seat pop-pin position 0 (lowest) .. 5
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..5), or [left, right]
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'iso-row';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.34, wear: o.wear * 0.7 } } ],
		hub: [ 'arm', { seed: 7, params: { roughness: 0.3, wear: o.wear * 0.5 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		bumper: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		collar: [ 'rubber', { seed: 10, params: { roughness: 0.55 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.82 } } ],
		tread: [ 'rubber', { seed: 14, params: { roughness: 0.75 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
		plate: [ 'frame', { seed: 15, params: { roughness: 0.42, wear: o.wear } } ],
	};

	// =================================================================================
	// static frame
	// =================================================================================
	const fb = new PartBin();
	const fk = kit( fb, hw );
	const B = D.base;
	const fy = D.floor.y;
	// cross rails (front, rear) + feet
	for ( const sz of [ - 1, 1 ] ) {

		const z = sz * B.crossZ;
		fk.tube( 'frame', V( - B.crossHalf, fy + B.h / 2, z ), X, Y, { width: B.h, depth: B.w, length: 2 * B.crossHalf } );
		for ( const sx of [ - 1, 1 ] ) {

			fk.endCap( V( sx * B.crossHalf, fy + B.h / 2, z ), V( sx, 0, 0 ), Y, B.h, B.w );
			// foot plate + rubber pad under the rail end
			fb.add( 'frame', boxAt( sx * B.footX, D.floor.pad + D.floor.plate / 2, z, 0.11, D.floor.plate, 0.085, 0.0015 ) );
			fb.add( 'rubber', boxAt( sx * B.footX, D.floor.pad / 2, z, 0.115, D.floor.pad, 0.09, 0.0015 ) );
			fb.add( 'rubber', boxAt( sx * ( B.footX + 0.062 ), fy + 0.028, z, 0.012, 0.05, 0.09, 0.002 ) ); // bumper block on the foot
			// bolts through the cross rail into the long rail
			for ( const y of [ fy + 0.022, fy + 0.054 ] ) fk.bolt( V( sx * B.railX, y, z + sz * B.w / 2 ), V( 0, 0, sz ) );

		}

	}

	// long rails (outer), floor cross tubes under the A-frame legs, seat cross tube
	const zIn = B.crossZ - B.w / 2;
	const xIn = B.railX - B.w / 2;
	for ( const sx of [ - 1, 1 ] ) {

		fk.tube( 'frame', V( sx * B.railX, fy + B.h / 2, - zIn ), Z, X, { width: B.w, depth: B.h, length: 2 * zIn } );
		for ( const z of [ ...B.floorZ, D.seat.z ] ) fk.bolt( V( sx * ( B.railX + B.w / 2 ), fy + B.h / 2, z ), V( sx, 0, 0 ) );

	}

	const SE = D.seat;
	for ( const z of [ ...B.floorZ, SE.z ] ) fk.tube( 'frame', V( - xIn, fy + B.h / 2, z ), X, Y, { width: B.h, depth: B.w, length: 2 * xIn } );

	// ---- A-frames, lug plates, cross tube ----------------------------------------------------
	const AF = D.aframe, PV = D.pivot;
	const lugFaces = [];
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * AF.x;
		const post = AF.post;
		fk.tube( 'frame', V( x, post.bottom, PV.z ), Y, X, { width: post.w, depth: post.d, length: post.top - post.bottom } );
		fk.endCap( V( x, post.bottom, PV.z ), Y.clone().negate(), X, post.w, post.d );
		fk.endCap( V( x, post.top, PV.z ), Y, X, post.w, post.d );
		// braces: from the rail top to the post faces (cut planes on both ends)
		const railTop = { point: V( 0, B.top, 0 ), normal: Y };
		for ( const [ zf, face ] of [ [ B.floorZ[ 0 ], PV.z + post.d / 2 ], [ B.floorZ[ 1 ], PV.z - post.d / 2 ] ] ) {

			const a = V( x, B.top - 0.03, zf ), b = V( x, post.bottom + 0.035, face );
			const d = b.clone().sub( a ).normalize();
			const a2 = a.clone().addScaledVector( d, - 0.02 ), b2 = b.clone().addScaledVector( d, 0.05 );
			const facePl = { point: V( 0, 0, face ), normal: V( 0, 0, Math.sign( face - zf ) ) };
			fk.member( 'frame', [ a2, b2 ], AF.brace.w, AF.brace.w, X, railTop, facePl );
			fk.weld( 'frame', a, d, X, AF.brace.w, AF.brace.w, { point: V( 0, B.top, 0 ), normal: Y } );
			fk.weld( 'frame', b, d, X, AF.brace.w, AF.brace.w, { point: V( 0, 0, face ), normal: facePl.normal.clone().negate() } );

		}

		// lug plates both faces of the post: pivot hole, 3 clamp bolts
		const tL = D.lug.t;
		const outer = sx * ( AF.x + post.w / 2 ), inner = sx * ( AF.x - post.w / 2 );
		const holes = [ [ PV.z, PV.y, D.shaft.d / 2 + 0.0004 ] ];
		const clamp = [ [ PV.z, 0.405 ], [ PV.z - 0.02, 0.455 ], [ PV.z + 0.10, 0.40 ] ];
		for ( const face of [ outer, inner ] ) {

			const n = V( Math.sign( face ) * ( face === outer ? 1 : - 1 ), 0, 0 );
			fk.plate( 'plate', D.lug.outline, V( face, 0, 0 ), Z, Y, n, tL, holes );

		}

		for ( const [ z, y ] of clamp ) {

			const no = V( sx, 0, 0 );
			if ( z > PV.z + post.d / 2 ) continue;
			fk.bolt( V( outer + sx * tL, y, z ), no, V( inner - sx * tL, y, z ) );

		}

		lugFaces.push( { sx, outer: outer + sx * tL, inner: inner - sx * tL } );

	}

	// cross tube between the posts + foot rests
	{

		const C = AF.cross, half = AF.x - AF.post.w / 2;
		fk.tube( 'frame', V( - half, C.y, PV.z ), X, Y, { width: C.h, depth: C.d, length: 2 * half } );
		const FR = D.footrest;
		const sl = FR.slope * D2R;
		const eL = V( 0, Math.sin( sl ), - Math.cos( sl ) ); // up the foot rest (towards the rear)
		const nF = V( 0, Math.cos( sl ), Math.sin( sl ) );
		for ( const sx of [ - 1, 1 ] ) {

			const c = V( sx * FR.x, FR.y, FR.z );
			fb.add( 'frame', G.createBevelBoxGeometry( { width: FR.w, height: 0.006, depth: FR.len, radius: 0.0015 } ), basis( c, X, nF, eL.clone().negate() ) );
			fb.add( 'tread', G.createBevelBoxGeometry( { width: FR.w - 0.008, height: 0.005, depth: FR.len - 0.01, radius: 0.0018 } ), basis( c.clone().addScaledVector( nF, 0.0055 ), X, nF, eL.clone().negate() ) );
			// support web from the cross tube's rear face to the underside of the rest
			const top = c.clone().addScaledVector( nF, - 0.003 );
			const wz0 = PV.z - C.d / 2;
			const pts = [ [ wz0, C.y - 0.03 ], [ wz0, C.y + C.h / 2 ], [ top.z + eL.z * 0.06, top.y + eL.y * 0.06 ], [ top.z - eL.z * 0.065, top.y - eL.y * 0.065 ] ];
			fk.plate( 'frame', pts.map( ( [ z, y ] ) => [ z, y ] ), V( sx * FR.x - 0.004, 0, 0 ), Z, Y, X, 0.008 );

		}

	}

	// ---- spine + chest pad ---------------------------------------------------------------------
	const PD = D.pad;
	const tilt = PD.tilt * D2R;
	const eLen = V( 0, Math.cos( tilt ), Math.sin( tilt ) ); // up the pad (top leans forward)
	const nP = V( 0, Math.sin( tilt ), - Math.cos( tilt ) ); // pad face normal (towards the user)
	const padGeo = createUpholsteredPadGeometry( { width: PD.w, length: PD.len, thickness: PD.t, crown: 0.006, cornerRadius: 0.04, edgeRadius: 0.022, segments: { side: 0.014 } } );
	// place so the pad's highest point is the published height
	const padM = basis( V(), X, nP, eLen );
	padGeo.applyMatrix4( padM );
	padGeo.computeBoundingBox();
	const Cpad = V( 0, PD.top - padGeo.boundingBox.max.y, PD.z );
	padGeo.translate( Cpad.x, Cpad.y, Cpad.z );
	{

		// mount plate behind the pad board, spine from the cross tube to the plate
		const plateT = 0.008;
		fb.add( 'frame', G.createBevelBoxGeometry( { width: 0.15, height: plateT, depth: 0.30, radius: 0.002 } ), basis( Cpad.clone().addScaledVector( nP, - plateT / 2 - 0.0005 ), X, nP, eLen ) );
		const C = AF.cross;
		const s0 = V( 0, C.y, PV.z );
		const s1 = Cpad.clone().addScaledVector( nP, - 0.09 ).addScaledVector( eLen, - 0.02 );
		const back = { point: Cpad.clone().addScaledVector( nP, - plateT - 0.0005 ), normal: nP.clone().negate() };
		const spineDir = s1.clone().sub( s0 ).normalize();
		fk.member( 'frame', [ s0, s1.clone().addScaledVector( spineDir, 0.12 ) ], 2 * I, 3 * I, X, { point: V( 0, C.y + C.h / 2, 0 ), normal: Y.clone().negate() }, { point: back.point, normal: nP.clone() } );
		// pad bolts (4) through the plate into the board
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) fk.bolt( Cpad.clone().addScaledVector( nP, - plateT - 0.0005 ).addScaledVector( X, a * 0.05 ).addScaledVector( eLen, b * 0.11 ), nP.clone().negate() );

	}

	// pad meshes
	const padParts = splitGroups( padGeo );
	const padGroup = new THREE.Group();
	padGroup.name = 'chest-pad';
	padGroup.add( finishTag( new THREE.Mesh( padParts[ 0 ] ), 'upholstery', { seed: 21 } ), finishTag( new THREE.Mesh( padParts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
	padGroup.children[ 0 ].name = 'chest pad (vinyl)';
	padGroup.children[ 1 ].name = 'chest pad (board)';
	root.add( padGroup );

	// ---- seat sleeve (static) + brace + pop-pin --------------------------------------------------
	const SL = SE.sleeve;
	fk.tube( 'frame', V( 0, B.top, SE.z ), Y, X, { width: SL.w, depth: SL.w, length: SL.top - B.top, holes: [ { faces: [ 'front' ], diameter: 0.0135, positions: [ SL.pinY - B.top ] } ] } );
	// UHMW guide collar on the sleeve mouth (the post slides through it; 0.5 mm clearance)
	fb.add( 'uhmw', G.createTubeGeometry( { width: SL.w + 0.003, depth: SL.w + 0.003, length: 0.012, wall: ( SL.w + 0.003 - SE.post.w ) / 2 - 0.0005 } ), alongAxis( V( 0, SL.top - 0.004, SE.z ), Y, X ) );
	// rear brace: rear cross rail -> sleeve back face
	{

		const a = V( 0, B.top - 0.03, - B.crossZ + 0.005 ), b = V( 0, 0.33, SE.z - SL.w / 2 );
		const d = b.clone().sub( a ).normalize();
		fk.member( 'frame', [ a, b.clone().addScaledVector( d, 0.05 ) ], 2 * I, 2 * I, X, { point: V( 0, B.top, 0 ), normal: Y }, { point: V( 0, 0, SE.z - SL.w / 2 ), normal: Z } );
		fk.weld( 'frame', a, d, X, 2 * I, 2 * I, { point: V( 0, B.top, 0 ), normal: Y } );
		fk.weld( 'frame', b, d, X, 2 * I, 2 * I, { point: V( 0, 0, SE.z - SL.w / 2 ), normal: Z.clone().negate() } );

	}

	fk.weld( 'frame', V( 0, B.top + 0.05, SE.z ), Y, X, SL.w, SL.w, { point: V( 0, B.top, 0 ), normal: Y } );

	// pop-pin boss + pin on the sleeve front
	const pinAt = V( 0, SL.pinY, SE.z + SL.w / 2 );
	fb.add( 'frame', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, Z ) );
	const pinBin = new PartBin();
	addPopPin( pinBin, { at: pinAt.clone().addScaledVector( Z, 0.012 ), dir: Z, keys: { body: 'hw', knob: 'knob' } } );
	for ( const [ k, list ] of pinBin.map ) for ( const g of list ) fb.add( k, g );
	pinBin.map.clear();

	// =================================================================================
	// arms (shared lever-arm.js)
	// =================================================================================
	const A = D.arm, DS = D.design;
	const arms = [];
	const bumperMeshes = { left: { start: [], stop: [] }, right: { start: [], stop: [] } };
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const pivot = V( s * A.x, PV.y, PV.z );
		const F = leverFrame( { pivot, axis: V( - 1, 0, 0 ), ref: Z, out: V( s, 0, 0 ) } );
		const rest = - A.range; // design pose (finish) -> start pose
		const pol = ( [ dz, dy ] ) => ( { r: Math.hypot( dz, dy ), phi: Math.atan2( dy, dz ) / D2R } );
		const W = ( dzdy, xo = 0 ) => {

			const p = pol( dzdy );
			return F.point( p.r, p.phi + rest, xo );

		};

		const ab = new PartBin();
		// hub on the stub shaft
		const hub = addPivotHub( {
			frame: F, fixed: fb, arm: ab, shaft: [ D.shaft.x0 - A.x, D.hub.half - 0.006 ], hub: [ - D.hub.half, D.hub.half ],
			shaftDiameter: D.shaft.d, hubDiameter: D.hub.d, nipplePhi: 120,
			keys: { shaft: 'shaft', washer: 'uhmw', hub: 'hub', cap: 'cap', hw: 'hw' },
		} );
		// shaft nut + washer on the inner lug face
		const lf = lugFaces.find( ( l ) => l.sx === s );
		const inFace = V( lf.inner, PV.y, PV.z );
		fb.add( 'hw', G.createWasherGeometry( { outerDiameter: 2.6 * I, innerDiameter: D.shaft.d + 0.001, thickness: 0.004 } ), onSurface( inFace, V( - s, 0, 0 ) ) );
		fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.9 * I, boreRadius: D.shaft.d / 2 - 0.001 } ), onSurface( inFace.clone().add( V( - s * 0.004, 0, 0 ) ), V( - s, 0, 0 ), 0.2 ) );

		// members (arm plane; width 2 in along X, depth 3 in in the plane)
		const H = W( DS.H ), Bp = W( DS.B ), M = W( DS.M ), K = W( DS.K );
		const hb = H.clone().sub( Bp ).normalize();
		const Hx = H.clone().addScaledVector( hb, DS.ext );
		const main = addMember( ab, 'arm', [ Hx, Bp, M ], { width: A.w, depth: A.mainD, side: X, bend: A.bend, caps: { start: true, end: true }, capKey: 'cap' } );
		void main;
		// main member centre plane at H (for the flush joints)
		const nMainH = new THREE.Vector3().crossVectors( X, hb ).normalize();
		addMember( ab, 'arm', [ pivot.clone(), H.clone() ], { width: A.w, depth: A.d, side: X, cutEnd: { point: H.clone(), normal: nMainH } } );
		const bm = M.clone().sub( Bp ).normalize();
		const tB = hb.clone().negate().add( bm ).normalize(); // mean tangent of the main member at B
		const nMainB = new THREE.Vector3().crossVectors( X, tB ).normalize();
		addMember( ab, 'arm', [ pivot.clone(), K, Bp.clone() ], { width: A.w, depth: A.d, side: X, bend: 0.08, cutEnd: { point: Bp.clone(), normal: nMainB } } );
		// MIG fillets where the lower and rear members land on the main member's face
		const armWeld = ( at, from, n ) => {

			const dir = at.clone().sub( from ).normalize();
			const nf = n.clone().multiplyScalar( Math.sign( n.dot( from.clone().sub( at ) ) ) || 1 );
			const plane = { point: at.clone().addScaledVector( nf, A.mainD / 2 ), normal: nf };
			ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: at, dir, side: X, width: A.w, depth: A.d, radius: 2 * T11, plane } ), { radius: 0.003 } ) );

		};

		armWeld( H, pivot, nMainH );
		armWeld( Bp, K, nMainB );

		// handle crossbar + grips
		const HD = D.handle;
		const xo = ( ax ) => ax - A.x; // absolute |x| -> outboard offset from the arm plane
		const cb0 = W( [ HD.cross.dz, HD.cross.dy ], A.w / 2 ), cb1 = W( [ HD.cross.dz, HD.cross.dy ], xo( HD.cross.inner ) );
		addMember( ab, 'arm', [ cb0, cb1 ], { width: HD.cross.w, depth: HD.cross.w, side: bm, caps: { end: true }, capKey: 'cap' } );
		addRoundBar( ab, 'foam', [ W( [ HD.neutral.dz, HD.neutral.y0 ], xo( HD.neutral.x ) ), W( [ HD.neutral.dz, HD.neutral.y1 ], xo( HD.neutral.x ) ) ], { radius: HD.r, caps: { end: true }, capKey: 'tip' } );
		addRoundBar( ab, 'foam', HD.outer.map( ( [ dz, dy, ax ] ) => W( [ dz, dy ], xo( ax ) ) ), { radius: HD.r, bend: 0.05, caps: { end: true }, capKey: 'tip' } );

		// plate horn on the main member's outer face at H
		const HN = D.horn;
		const horn = addPlateHorn( ab, { base: W( DS.H, A.w / 2 ), out: V( s, 0, 0 ), length: HN.length, sleeveDiameter: HN.sleeveD, collar: HN.collar, cap: HN.cap, flange: HN.flange, side: hb, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );

		// start / stop bumpers (fixed) + brackets to the outer lug plate
		const BU = D.bumper;
		const phiLower = pol( DS.H ).phi + rest; // lower member, radial
		const phiRear = pol( DS.K ).phi + rest + A.range; // rear member's straight part at the stop
		const bb = new PartBin();
		const bStart = addStopBumper( bb, { frame: F, phi: phiLower, offset: - A.d / 2, side: 'start', r: BU.r, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumper', plate: 'plate', hw: 'hw' } } );
		const bStop = addStopBumper( bb, { frame: F, phi: phiRear, offset: A.d / 2, side: 'stop', r: BU.r, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumper', plate: 'plate', hw: 'hw' } } );
		for ( const bmp of [ bStart, bStop ] ) {

			// 2x2 bracket along X from the outer lug plate to the bumper's backing plate
			const c = bmp.back.point.clone().addScaledVector( bmp.back.normal, I );
			const x0 = lf.outer - s * 0.0005, x1 = s * ( A.x + BU.t + 0.006 );
			const p0 = V( x0, c.y, c.z ), p1 = V( x1, c.y, c.z );
			const rad = F.dir( bmp.phi );
			fb.add( 'frame', G.createTubeGeometry( { width: 2 * I, depth: 2 * I, length: Math.abs( x1 - x0 ), wall: T11, capped: true } ), alongAxis( s > 0 ? p0 : p1, X, rad ) );

		}

		const bMeshes = binMeshes( bb, `${name} bumpers`, tags );
		for ( const m of bMeshes ) {

			root.add( m );
			if ( /\(bumper\)/.test( m.name ) ) {

				// split per bumper is not needed: one rubber mesh holds both; contact check uses it whole
				bumperMeshes[ name ].start.push( m );
				bumperMeshes[ name ].stop.push( m );

			}

		}

		// the arm group (sits on the pivot, children in pivot-relative coordinates)
		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		arms.push( {
			name, group, pivot, axis: V( - 1, 0, 0 ), range: A.range, frame: F, hub, s,
			horns: [ { name: `arm-${name}`, start: horn.start, end: horn.end, diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter } ],
			gripLocal: W( [ HD.neutral.dz, ( HD.neutral.y0 + HD.neutral.y1 ) / 2 ], xo( HD.neutral.x ) ).sub( pivot ),
		} );

	}

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	root.add( frame );
	for ( const k of Object.values( hw ) ) k.dispose();

	// =================================================================================
	// seat (moves with the pop-pin position)
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	root.add( seatGroup );
	const seatTop = ( i ) => SE.top + ( i - SE.def ) * SE.pitch;
	{

		const sb = new PartBin();
		const sk = kit( sb, hardwareKit() );
		const st = SE.tilt * D2R;
		const nS = V( 0, Math.cos( st ), Math.sin( st ) ); // top normal (front end lower)
		const eS = V( 0, - Math.sin( st ), Math.cos( st ) );
		const sg = createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: 0.008, cornerRadius: 0.06, edgeRadius: 0.024, taper: 0.08, segments: { side: 0.014 } } );
		sg.applyMatrix4( basis( V(), X, nS, eS ) );
		sg.computeBoundingBox();
		// pad top centre at seatTop( def ): the crown point = origin + nS * (t + crown)
		const O = V( 0, seatTop( SE.def ) - ( SE.t + 0.008 ) * nS.y, SE.z + 0.005 );
		sg.translate( O.x, O.y, O.z );
		// mounting plate under the board, post top under the plate
		const plT = 0.006;
		sb.add( 'frame', G.createBevelBoxGeometry( { width: 0.2, height: plT, depth: 0.24, radius: 0.0015 } ), basis( O.clone().addScaledVector( nS, - plT / 2 - 0.0005 ), X, nS, eS ) );
		const postTop = O.y - 0.012 - 0.03;
		const PO = SE.post;
		const postBottom = postTop - PO.len;
		const holeY = Array.from( { length: SE.positions }, ( _, i ) => SE.sleeve.pinY - ( postBottom + ( i - SE.def ) * SE.pitch ) );
		sk.tube( 'frame', V( 0, postBottom, SE.z ), Y, X, { width: PO.w, depth: PO.w, length: PO.len, holes: [ { faces: [ 'front', 'back' ], diameter: 0.0125, positions: holeY } ] } );
		// saddle bracket: post top -> mounting plate (wedge block)
		sb.add( 'frame', G.createBevelBoxGeometry( { width: 0.07, height: 0.044, depth: 0.12, radius: 0.002 } ), basis( V( 0, postTop + 0.012, SE.z + 0.004 ), X, nS, eS ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( O.clone().addScaledVector( nS, - plT - 0.0005 ).addScaledVector( X, a * 0.075 ).addScaledVector( eS, b * 0.09 ), nS.clone().negate() ) );
		const parts = splitGroups( sg );
		seatGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 22 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		seatGroup.children[ 0 ].name = 'seat pad (vinyl)';
		seatGroup.children[ 1 ].name = 'seat pad (board)';
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );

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
	const anchors = { plateHorns: rig.anchors, 'arm-left': arms[ 0 ].group, 'arm-right': arms[ 1 ].group };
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

		st.seat = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, SE.positions - 1 );
		seatGroup.position.y = seatTop( st.seat ) - seatTop( SE.def );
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
	root.userData.arms = arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, frame: a.frame, hub: a.hub, gripLocal: a.gripLocal } ) );
	root.userData.parts = { frame, seat: seatGroup, chestPad: padGroup, arms: Object.fromEntries( arms.map( ( a ) => [ a.name, a.group ] ) ) };
	root.userData.bumpers = bumperMeshes;
	root.userData.dims = D;
	root.userData.options = { ...o };
	root.userData.plateMounts = () => armMounts( root, rig );

	// Plates carry their own finish (iron-plates): they are loaded after the host's finish init so
	// the host's slots never adopt them.
	initFinish( root, meta, options.finish );
	loadArms( root, rig, o.load );
	return root;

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

			console.warn( `[iso-row] plate loading failed on ${m.name}: ${e.message}` );

		}

	} );
	root.userData.loaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
