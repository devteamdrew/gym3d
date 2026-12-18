// Ground base jammer (plate loaded), in the style of a commercial plate-loaded ground base
// jammer. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, Y up, metres; +Z = front; the user stands on the floor between the side
// frames, facing +Z, and drives the grips forward and up; +X = "right" by this project's convention = the
// user's LEFT hand):
//   SIDE FRAMES  two, each in a vertical plane yawed 25 deg so both converge towards the front. Side
//                coordinates (millimetres): s = forward in the plane, t = outward, y = up. A straight
//                rear upright, an arched tube off it that bends down to 50 deg and ends in a black cap, a
//                bent lower post from under the arch back and then forward to the base rail.
//   BASE         a rail per side (bent in plan) bolted through a flange plate to one front cross beam;
//                4 feet; grip treads; a band peg on each rail.
//   TOP BOXES    per side an outer tube and an inner flat bar, both tilted 35 deg, joined by two box
//                tubes; a two-bolt flange bearing on each. Three V-bent cross beams and a straight bar
//                join the two sides.
//   ARMS         two independent straight 1.5 x 3 in arms. The 1 in shaft is part of the arm and turns in
//                the two bearings; a flat link braces arm to shaft. Plate horn through the arm, bent foam
//                grip on a rod through its lower end. A rubber block bolted UNDER the arm lands on the
//                arch: that is the rest. Nothing on the real machine stops the press at the top: the
//                50 deg range (arm horizontal) is an estimate, and no stop is modelled.
//   STORAGE      3 horns per side.
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setArm( side, u ).
// userData.state = { left, right: { u, angle, contact: 'rest' | null } }. userData.rig = the lever rig.
// Plate anchors: userData.anchors.plateHorns (arm horns kind 'arm', live; storage horns kind 'storage'),
// userData.plateMounts(). Build options: load (45 lb plates per arm, 0..4), storage (4 x 45, 4 x 25,
// 4 x 10 lb on the 6 storage horns).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { PartBin, leverFrame, binMeshes, alongAxis, addRoundBar, createLeverRig, armMounts } from '../_shared/lever-arm.js';
import { cylY } from '../_shared/linear-carriage.js';
import { loadPlates, hornMounts } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const mm = 0.001;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Dimensions in MILLIMETRES, side coordinates (s, t, y) unless said otherwise. Sources on each value. */
export const DIM = {
	overall: { width: 79 * 25.4, depth: 66 * 25.4, height: 83 * 25.4 },
	yaw: 25,
	tube: { w: 38.1, d: 76.2 },
	t0: 456.5,
	foot: { len: 173, w: 57.7, top: 16, plate: 6 },
	upright: { s: - 880, top: 1866 },
	arch: { slope: 9.3, y0: 1808, s0: - 841.9, bend: 250, end: 610 },
	post: { top: [ - 322, 1507 ], knee: [ - 540, 1096 ], foot: [ - 180, 92 ], bend: 200 },
	rail: { y: 54, bendX: 451.7, bendZ: 111, frontX: 397.8, frontZ: 717, bend: 110 },
	beam: { z: 746, half: 586, footX: 546.5, bolts: [ 338.5, 452 ], flange: { x0: 319, x1: 472, t: 9.5, h: 82 } },
	cross: { z0: - 820.3, slope: 0.268, bend: 154, low: 517, mid: 1251, top: 1821 },
	strip: { s: - 872, w: 50.8, t: 9.5, y0: 440.6, y1: 1327.6 },
	topBar: { z: - 482.6, y: 1965, w: 50.8, h: 38.1 },
	box: {
		tilt: 35, outer: { t: 564.5, s: - 629, y: 1958, len: 446 }, inner: { t0: 200, th: 12.7, s: - 656.5, y: 1939, len: 507 },
		rear: { s: - 766 }, front: { s: - 623, y: 1965 }, mount: { th: 9.5, len: 165, t: 458, bolts: [ 401, 515 ] },
	},
	pivot: { s: - 512, t: 456, y: 2039 },
	bearing: { bolt: 48.5, outer: 37, inner: 23.5 },
	arm: { lean: 40, top: 35, len: 1118, range: 50, shaftR: 12.7, link: { t: 288.5, th: 12.7, bend: 383 }, flange: { at: 513, len: 127, w: 70, th: 9.5 } },
	block: { d0: 460, d1: 605, h: 82 },
	horn: { at: 844, tilt: 2.5, r: 24.2, t0: 495, usable: 186, ball: 709, pin: 690 },
	grip: { at: 1049, depth: 390, tip: [ 250, 1205 ], rodR: 12.7, foamR: 17, foamFrom: 130, bend: 42 },
	storage: {
		r: 24.2, collar: 508, end: 684, tilt: 2.5,
		low: { s: - 881, y: 403 }, mid: { s: - 687, y: 925 }, front: { s: - 352, y: 572 },
	},
};

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, load: 0, storage: false, wear: 0.1 };
export const MAX_PLATES = 4; // published: 4 x 45 lb per arm

// published plate mix (4 x 45, 4 x 25, 4 x 10 lb); which horn carries which follows the real machine
const STORAGE_MIX = { low: [ 25, 25 ], mid: [ 45, 45 ], front: [ 10, 10 ] };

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

/** Closed circle of points (weld beads round bars). */
function circleLoop( c, axis, r, k = 28 ) {

	const m = alongAxis( c, axis );
	return Array.from( { length: k }, ( _, i ) => V( r * Math.cos( ( i / k ) * Math.PI * 2 ), 0, r * Math.sin( ( i / k ) * Math.PI * 2 ) ).applyMatrix4( m ) );

}

/** Half-ball end of radius r, height h, closed at the base (axis +Y). */
function domeProfile( r, h, seg = 8 ) {

	const p = [ [ 0.0001, 0 ], [ r, 0 ] ];
	for ( let i = 1; i < seg; i ++ ) p.push( [ r * Math.cos( ( i / seg ) * Math.PI / 2 ), h * Math.sin( ( i / seg ) * Math.PI / 2 ) ] );
	p.push( [ 0.0001, h ] );
	return p;

}

function hardwareKit() {

	const ring = ( od, id, th, segments = 20 ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		washer: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		big: ring( 0.044, 0.53 * I, 0.004, 32 ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
	};

}

/** Builders bound to one bin (asset space, metres). */
function kit( bin, hw ) {

	return {
		/** Swept rectangular tube: w along side, d across it. */
		member( key, points, w, d, side, cutStart, cutEnd, bend = 0 ) {

			const pts = bend > 0 && points.length > 2 ? bentPath( points, bend, 14 ) : points;
			bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, side, cutStart, cutEnd, cornerSegments: 6 } ) );
			return pts;

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.0038 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane, cornerSegments: 4 } ), { radius, ripple: 0.2, pitch: 0.0075, segments: 5 } ) );

		},
		/** MIG fillet along any closed loop of points. */
		bead( key, loop, radius = 0.0032 ) {

			bin.add( key, createWeldBeadGeometry( loop, { radius, ripple: 0.2, pitch: 0.0072, segments: 5 } ) );

		},
		/** Plastic end cap, slightly proud of the tube, domed edge. */
		endCap( at, axis, side, w, d, key = 'cap' ) {

			const t = 0.005, ov = 0.0006;
			const g = G.createPlateGeometry( G.roundedRectShape( w + 2 * ov, d + 2 * ov, 2 * T11 + ov, 4 ), { thickness: t, bevel: t * 0.45, bevelSegments: 2, curveSegments: 4 } );
			g.rotateX( - Math.PI / 2 ).translate( 0, t / 2 - 0.0026, 0 ); // the lip overlaps the tube end
			bin.add( key, g, alongAxis( at, axis, side ) );

		},
		/** Rounded box centred on c with unit axes u, v (third axis = u x v). */
		box( key, c, u, v, su, sv, sn, r = 0.0012 ) {

			const rr = Math.min( r, su / 3, sv / 3, sn / 3 );
			bin.add( key, G.createBevelBoxGeometry( { width: su, height: sv, depth: sn, radius: rr, segments: 2 } ), basis( c, u.clone(), v.clone(), new THREE.Vector3().crossVectors( u, v ) ) );

		},
		/** Flat plate from an outline on axes u, v at origin, thickness along n (from the face); hole = centre bore radius. */
		plate( key, pts, origin, u, v, n, thick, bevel = 0.0008, hole = 0 ) {

			let uu = u.clone(), P = pts;
			if ( new THREE.Vector3().crossVectors( u, v ).dot( n ) < 0 ) {

				uu = u.clone().negate();
				P = pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse();

			}

			const shape = new THREE.Shape();
			P.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
			shape.closePath();
			if ( hole ) shape.holes.push( G.circlePath( hole, 0, 0 ) );
			bin.add( key, G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: 16 } ), basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v.clone(), n.clone() ) );

		},
		/** Hex bolt head + washer on a surface; washer + nut + stub on the far face. big: 44 mm black washer. */
		bolt( p, n, far, big = false ) {

			const w = big ? 0.004 : 0.1 * I;
			bin.add( big ? 'cap' : 'hw', ( big ? hw.big : hw.washer ).clone(), onSurface( p, n ) );
			bin.add( 'hw', hw.head.clone(), onSurface( p.clone().addScaledVector( n, w ), n, 0.3 ) );
			if ( far ) {

				const fn = n.clone().negate();
				bin.add( 'hw', hw.washer.clone(), onSurface( far, fn ) );
				bin.add( 'hw', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
				bin.add( 'hw', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

			}

		},
		/** Drilled-hole plug (or flush round bolt end) on a face. */
		hole( p, n, r = 0.0066, key = 'cap' ) {

			bin.add( key, G.createChamferedCylinderGeometry( { radius: r, length: 0.0014, chamfer: 0.0003, center: false, segments: 20 } ), alongAxis( p.clone().addScaledVector( n, - 0.0009 ), n ) );

		},
		/** Solid of revolution along axis from p; profile in metres. */
		turn( key, prof, p, axis, segments = 36, creaseAngle = 40 ) {

			bin.add( key, G.revolveProfile( prof, { segments, closed: true, creaseAngle } ), alongAxis( p, axis ) );

		},
	};

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]   left arm (-X) stroke 0 (resting on the arch) .. 1 (arm horizontal)
 * @param {number} [options.armRight=0]  right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]    both arms (overrides armLeft / armRight when > 0)
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..4), or [left, right]
 * @param {boolean} [options.storage=false] plates on the 6 storage horns (4 x 45, 4 x 25, 4 x 10 lb)
 * @param {number} [options.wear=0.1]    powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'ground-base-jammer';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.46, peel: 1.9, wear: o.wear * 0.3 } } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		tread: [ 'rubber', { seed: 25, params: { roughness: 0.9 } } ],
		block: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		foam: [ 'foam', { seed: 12, params: { roughness: 0.88 } } ],
		ball: [ 'rubber', { seed: 11, params: { roughness: 0.5 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		cast: [ 'plastic', { seed: 16, params: { roughness: 0.42 } } ],
	};
	const fb = new PartBin();
	const fk = kit( fb, hw );
	const W = D.tube.w * mm, H = D.tube.d * mm; // 1.5 x 3 in
	const cy = Math.cos( D.yaw * D2R ), sy = Math.sin( D.yaw * D2R );
	const railTop = 92 * mm, floorY = D.foot.top * mm;

	// foot: steel plate between two round-cornered rubber boots, on a rubber sole, two drilled holes
	const foot = ( c, along ) => {

		const F = D.foot, hl = F.len * mm / 2, hw2 = F.w * mm / 2;
		const top = F.top * mm, pt = F.plate * mm, boot = 0.019, rc = 0.017;
		const a = along.clone().normalize(), c0 = V( c.x, 0, c.z ), across = new THREE.Vector3().crossVectors( Y, a );
		// outline of one end from the straight cut at u0 out to the rounded corners (inset by k)
		const end = ( e, u0, k ) => {

			const p = [ [ e * u0, - hw2 + k ] ], R = rc - k;
			for ( const sv of [ - 1, 1 ] ) for ( let i = 0; i <= 6; i ++ ) {

				const g = ( sv < 0 ? i : 6 - i ) / 6 * Math.PI / 2; // 0 = side, 90 deg = end
				p.push( [ e * ( hl - rc + R * Math.sin( g ) ), sv * ( hw2 - rc + R * Math.cos( g ) ) ] );

			}

			p.push( [ e * u0, hw2 - k ] );
			return e > 0 ? p : p.reverse();

		};

		fk.plate( 'rubber', [ ...end( 1, 0, 0.0006 ), ...end( - 1, 0, 0.0006 ) ], c0.clone(), a, across, Y, top - pt, 0.0014 );
		fk.box( 'frame', c0.clone().setY( top - pt / 2 ), a, Y, 2 * ( hl - boot ), pt, F.w * mm - 0.002, 0.001 );
		for ( const e of [ - 1, 1 ] ) {

			fk.plate( 'rubber', end( e, hl - boot, 0 ), c0.clone().setY( 0.001 ), a, across, Y, top + 0.0005, 0.0026 );
			fk.hole( c0.clone().addScaledVector( a, e * 0.057 ).setY( top ), Y, 0.0075 );

		}

	};

	// black grip tread: round-cornered strip, raised rim, field of small diamond studs
	const tread = ( c, along, len = 0.229, w = 0.0365 ) => {

		const a = along.clone().normalize(), across = new THREE.Vector3().crossVectors( Y, a );
		const flat = new THREE.Matrix4().makeRotationX( - Math.PI / 2 ); // plates are built in XY: lay them down
		const at = ( h ) => basis( c.clone().setY( c.y + h ), a, Y.clone(), across.clone().negate() ).multiply( flat );
		fb.add( 'tread', G.createPlateGeometry( G.roundedRectShape( len, w, 0.006, 4 ), { thickness: 0.0034, bevel: 0.0008, bevelSegments: 2, curveSegments: 4 } ), at( 0.0017 ) );
		const rim = G.roundedRectShape( len, w, 0.006, 4 );
		rim.holes.push( new THREE.Path( G.roundedRectShape( len - 0.0052, w - 0.0052, 0.0036, 4 ).getPoints( 4 ).reverse() ) );
		fb.add( 'tread', G.createPlateGeometry( rim, { thickness: 0.0024, bevel: 0.0007, bevelSegments: 2, curveSegments: 4 } ), at( 0.0034 + 0.0008 ) );
		// studs: 4-sided pyramids with a flat top, 5.8 mm grid, every other row shifted
		const pos = [], nor = [], uv = [], p0 = 0.0058, b = 0.0027, tp = 0.0011, h = 0.0018, y0 = 0.0033;
		const nx = Math.floor( ( len - 0.012 ) / p0 ), nz = Math.floor( ( w - 0.0085 ) / ( p0 / 2 ) );
		const quad = ( A0, B0, C0, D0 ) => {

			const nn = B0.clone().sub( A0 ).cross( C0.clone().sub( A0 ) ).normalize();
			for ( const q of [ A0, B0, C0, A0, C0, D0 ] ) { pos.push( q.x, q.y, q.z ); nor.push( nn.x, nn.y, nn.z ); uv.push( q.x, q.z ); }

		};

		for ( let k = 0; k <= nz; k ++ ) for ( let i = 0; i < nx + ( k % 2 ); i ++ ) {

			const cx = ( i - ( nx - 1 + ( k % 2 ) ) / 2 ) * p0, cz = ( k - nz / 2 ) * p0 / 2;
			const ring = ( rr, y ) => [ [ 1, 0 ], [ 0, - 1 ], [ - 1, 0 ], [ 0, 1 ] ].map( ( [ u, v ] ) => V( cx + u * rr, y, cz + v * rr ) );
			const lo = ring( b, y0 ), hi = ring( tp, y0 + h );
			for ( let m = 0; m < 4; m ++ ) quad( lo[ m ], lo[ ( m + 1 ) % 4 ], hi[ ( m + 1 ) % 4 ], hi[ m ] );
			quad( hi[ 0 ], hi[ 1 ], hi[ 2 ], hi[ 3 ] );

		}

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
		g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
		g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
		fb.add( 'tread', g, basis( c.clone(), a, Y.clone(), across.clone().negate() ) );

	};

	// =================================================================================
	// front cross beam and its treads
	// =================================================================================
	const BM = D.beam, zb = BM.z * mm;
	{

		const hx = BM.half * mm;
		fk.member( 'frame', [ V( - hx, 54 * mm, zb ), V( hx, 54 * mm, zb ) ], H, W, Y );
		for ( const sx of [ - 1, 1 ] ) {

			fk.endCap( V( sx * hx, 54 * mm, zb ), V( sx, 0, 0 ), Y, H, W );
			tread( V( sx * ( hx - 0.1165 ), railTop, zb ), X );

		}

		tread( V( 0, railTop, zb ), X );

	}

	// =================================================================================
	// V-bent cross beams and the straight top bar (they join the two sides)
	// =================================================================================
	const sides = {};
	for ( const s of [ - 1, 1 ] ) {

		const S = V( - s * sy, 0, cy ), T = V( s * cy, 0, sy );
		sides[ s ] = { S, T, P: ( ps, pt, py ) => S.clone().multiplyScalar( ps * mm ).addScaledVector( T, pt * mm ).setY( py * mm ) };

	}

	const CR = D.cross, ST = D.strip;
	const tOut = D.t0 + D.tube.w / 2, tIn = D.t0 - D.tube.w / 2;
	const stripIn = tIn - ST.t; // t of the strip's inner face
	const innerIn = D.box.inner.t0;
	const cutT = ( s, t ) => ( { point: sides[ s ].P( 0, t, 0 ), normal: sides[ s ].T.clone() } );
	for ( const [ y, tEnd ] of [ [ CR.low, stripIn ], [ CR.mid, stripIn ], [ CR.top, innerIn ] ] ) {

		const at = ( x ) => V( x * mm, y * mm, ( CR.z0 + CR.slope * Math.abs( x ) ) * mm );
		// where the beam's centre line meets the plane t = tEnd (x cos + z sin = tEnd)
		const xEnd = ( tEnd - sy * CR.z0 ) / ( cy + sy * CR.slope );
		fk.member( 'frame', [ at( - xEnd ), at( 0 ), at( xEnd ) ], H, W, Y, cutT( - 1, tEnd ), cutT( 1, tEnd ), CR.bend * mm );
		for ( const s of [ - 1, 1 ] ) fk.weld( 'frame', at( s * xEnd ), V( s, 0, CR.slope ).normalize(), Y, H, W, cutT( s, tEnd ) );

	}

	{

		const TB = D.topBar, xe = ( innerIn - sy * TB.z ) / cy;
		fk.member( 'frame', [ V( - xe * mm, TB.y * mm, TB.z * mm ), V( xe * mm, TB.y * mm, TB.z * mm ) ], TB.h * mm, TB.w * mm, Y, cutT( - 1, innerIn ), cutT( 1, innerIn ) );
		for ( const s of [ - 1, 1 ] ) fk.weld( 'frame', V( s * xe * mm, TB.y * mm, TB.z * mm ), V( s, 0, 0 ), Y, TB.h * mm, TB.w * mm, cutT( s, innerIn ) );

	}

	// =================================================================================
	// each side
	// =================================================================================
	const storageBin = new PartBin();
	const storageAnchors = [];
	const arms = [];
	const A = D.arm, PV = D.pivot;
	const cl = Math.cos( A.lean * D2R ), sl = Math.sin( A.lean * D2R );
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const { S, T, P } = sides[ s ];
		const IN = ( a, b ) => S.clone().multiplyScalar( a ).addScaledVector( Y, b ); // in-plane direction

		// arm coordinates at rest: along the arm (d), in-plane normal up-front (h), outward (t)
		const d = IN( sl, - cl ), n = IN( cl, sl );
		const pivot = P( PV.s, PV.t, PV.y );
		const Q = ( dd, hh, t = PV.t ) => pivot.clone().addScaledVector( d, dd * mm ).addScaledVector( n, hh * mm ).addScaledVector( T, ( t - PV.t ) * mm );
		const archH = - ( D.tube.d + D.block.h ); // arch centre line below the arm axis (block between them)

		// ---- rear upright on its foot
		const U = D.upright;
		fk.member( 'frame', [ P( U.s, D.t0, D.foot.top ), P( U.s, D.t0, U.top ) ], W, H, T );
		fk.endCap( P( U.s, D.t0, U.top ), Y, T, W, H );
		const floorPlane = { point: V( 0, floorY, 0 ), normal: Y.clone() };
		fk.weld( 'frame', P( U.s, D.t0, D.foot.top ), Y, T, W, H, floorPlane );
		foot( P( U.s - 3, D.t0 - 1.5, 0 ), T );

		// ---- arch: off the upright's front face, bent down parallel to the resting arm
		const AC = D.arch;
		const ta = Math.tan( AC.slope * D2R );
		const faceU = { point: P( U.s + D.tube.d / 2, D.t0, 0 ), normal: S.clone() };
		const slopeDir = IN( Math.cos( AC.slope * D2R ), - Math.sin( AC.slope * D2R ) ), slopeUp = IN( Math.sin( AC.slope * D2R ), Math.cos( AC.slope * D2R ) );
		// vertex: the sloped centre line meets the line parallel to the arm
		const pn = PV.s * cl + PV.y * sl + archH;
		const sv = ( pn - sl * ( AC.y0 + ta * AC.s0 ) ) / ( cl - sl * ta );
		const archY = ( ss ) => AC.y0 - ta * ( ss - AC.s0 );
		const archStart = P( AC.s0, D.t0, AC.y0 );
		fk.member( 'frame', [ archStart.clone(), P( sv, D.t0, archY( sv ) ), Q( AC.end, archH, D.t0 ) ], W, H, T, faceU, null, AC.bend * mm );
		fk.endCap( Q( AC.end, archH, D.t0 ), d, T, W, H );
		fk.weld( 'frame', archStart, slopeDir, T, W, H, faceU );

		// ---- lower post: from under the arch back to the knee, then forward to the rail
		const PO = D.post;
		const under = { point: Q( 500, archH - D.tube.d / 2, D.t0 ), normal: n.clone() };
		const railPlane = { point: V( 0, railTop, 0 ), normal: Y.clone() };
		const pTop = P( PO.top[ 0 ], D.t0, PO.top[ 1 ] ), pKnee = P( PO.knee[ 0 ], D.t0, PO.knee[ 1 ] ), pFoot = P( PO.foot[ 0 ], D.t0, PO.foot[ 1 ] );
		fk.member( 'frame', [ pTop, pKnee, pFoot ], W, H, T, under, railPlane, PO.bend * mm );
		fk.weld( 'frame', pTop, pKnee.clone().sub( pTop ).normalize(), T, W, H, under );
		const postDir = pKnee.clone().sub( pFoot ).normalize(); // up the post
		fk.weld( 'frame', pFoot, postDir, T, W, H, railPlane );
		const postS = ( y ) => PO.foot[ 0 ] + ( y - PO.foot[ 1 ] ) * ( PO.knee[ 0 ] - PO.foot[ 0 ] ) / ( PO.knee[ 1 ] - PO.foot[ 1 ] );
		const postHalf = D.tube.d / 2 / postDir.y; // half width of the post cut level
		// gusset plate over the post foot and the rail
		{

			const q = [ [ postS( 148 ) - postHalf, 148 ], [ postS( 20 ) - postHalf, 20 ], [ postS( 20 ) + postHalf, 20 ], [ postS( 148 ) + postHalf, 148 ] ];
			fk.plate( 'frame', q.map( ( [ a, b ] ) => [ a * mm, b * mm ] ), P( 0, tOut, 0 ), S, Y, T, 0.25 * I );
			fk.bead( 'frame', q.map( ( [ a, b ] ) => P( a, tOut + 0.6, b ) ), 0.0028 );

		}

		// ---- base rail: straight from the upright, then bent in plan to the front beam
		const RL = D.rail;
		const rBend = V( s * RL.bendX * mm, RL.y * mm, RL.bendZ * mm ), rFront = V( s * RL.frontX * mm, RL.y * mm, RL.frontZ * mm );
		const rBack = P( U.s + D.tube.d / 2, D.t0, RL.y );
		fk.member( 'frame', [ rBack, rBend, rFront ], H, W, Y, faceU, { point: rFront.clone(), normal: Z.clone() }, RL.bend * mm );
		fk.weld( 'frame', rBack, S, Y, H, W, faceU );
		const rDir = rFront.clone().sub( rBend ).normalize();
		const rOut = new THREE.Vector3().crossVectors( Y, rDir ).normalize();
		if ( rOut.x * s < 0 ) rOut.negate();
		fk.weld( 'frame', rFront, rDir, Y, H, W, { point: rFront, normal: Z.clone() } );
		// flange plate + 2 through-bolts into the front beam
		{

			const F = BM.flange;
			fk.box( 'frame', V( s * ( F.x0 + F.x1 ) / 2 * mm, 55 * mm, ( RL.frontZ + F.t / 2 ) * mm ), X, Y, ( F.x1 - F.x0 ) * mm, F.h * mm, F.t * mm, 0.0012 );
			for ( const bx of BM.bolts ) fk.bolt( V( s * bx * mm, 54 * mm, ( BM.z + D.tube.w / 2 ) * mm ), Z, V( s * bx * mm, 54 * mm, RL.frontZ * mm ), true );

		}

		foot( V( s * BM.footX * mm, 0, zb ), Z );
		fk.weld( 'frame', V( s * BM.footX * mm, floorY, zb ), Y, X, ( D.foot.w - 8 ) * mm, W, floorPlane, 0.0025 );
		tread( rFront.clone().addScaledVector( rDir, - 0.1235 ).setY( railTop ), rDir );
		// band peg on the rail's outer face, plug on the inner face
		{

			const at = rBend.clone().lerp( rFront, ( 413 - RL.bendZ ) / ( RL.frontZ - RL.bendZ ) );
			const base = at.clone().addScaledVector( rOut, W / 2 );
			fb.add( 'frame', cylY( 0.0105, 0.077, { chamfer: 0.001, seg: 28 } ), alongAxis( base, rOut ) );
			fk.turn( 'frame', [ [ 0.0001, 0 ], [ 0.0262, 0 ], [ 0.0265, 0.0006 ], [ 0.0265, 0.0026 ], [ 0.0262, 0.0032 ], [ 0.0001, 0.0032 ] ], base.clone().addScaledVector( rOut, 0.077 ), rOut, 40 );
			fk.bead( 'frame', circleLoop( base, rOut, 0.0112 ), 0.0032 );
			fk.hole( at.clone().addScaledVector( rOut, - W / 2 ), rOut.clone().negate(), 0.0105 );

		}

		// ---- flange strip of the V beams on the upright's inner face
		fk.box( 'frame', P( ST.s, tIn - ST.t / 2, ( ST.y0 + ST.y1 ) / 2 ), S, Y, ST.w * mm, ( ST.y1 - ST.y0 ) * mm, ST.t * mm, 0.0012 );
		for ( const y of [ 1308, 884 ] ) fk.bolt( P( ST.s - 4, tOut, y ), T, P( ST.s - 4, stripIn, y ), true );

		// ---- storage horns: bracket plate, collar, chrome sleeve, black end
		const SR = D.storage;
		const tilt = SR.tilt * D2R, hornAxis = T.clone().multiplyScalar( Math.cos( tilt ) ).addScaledVector( Y, Math.sin( tilt ) );
		const brT = 0.375 * I;
		const addStorage = ( key, along ) => {

			const h = SR[ key ];
			const c = P( h.s, tOut, h.y );
			const across = new THREE.Vector3().crossVectors( T, along ).normalize();
			fk.box( 'frame', c.clone().addScaledVector( T, brT / 2 ), along, across, 6 * I, 2 * I, brT, 0.0012 );
			for ( const e of [ - 1, 1 ] ) {

				const b = c.clone().addScaledVector( along, e * 0.057 );
				const onStrip = key === 'low' && e > 0; // the upper bolt also holds the beam strip
				fk.bolt( b.clone().addScaledVector( T, brT ), T, b.clone().addScaledVector( T, - W - ( onStrip ? ST.t * mm : 0 ) ) );

			}

			const at = ( t ) => c.clone().addScaledVector( hornAxis, ( t - tOut ) * mm );
			const c0 = tOut + 9, r = SR.r * mm, cR = 0.035, cL = ( SR.collar - c0 ) * mm;
			fk.bead( 'frame', circleLoop( at( tOut + 9.8 ), T, 0.0362 ) );
			storageBin.add( 'sleeve', G.revolveProfile( [ [ r * 0.9, 0 ], [ cR, 0 ], [ cR, cL - 0.0015 ], [ cR - 0.0015, cL ], [ r * 0.9, cL ] ], { segments: 44, closed: true, creaseAngle: 40 } ), alongAxis( at( c0 ), hornAxis ) );
			storageBin.add( 'sleeve', cylY( r, ( SR.end - tOut - 12 ) * mm, { chamfer: 0.001, seg: 40 } ), alongAxis( at( tOut + 12 ), hornAxis ) );
			storageBin.add( 'ball', G.revolveProfile( [ [ 0.0001, 0 ], [ r + 0.001, 0 ], [ r + 0.0012, 0.0035 ], [ r * 0.9, 0.0068 ], [ r * 0.6, 0.0082 ], [ 0.0001, 0.0086 ] ], { segments: 40, closed: true, creaseAngle: 50 } ), alongAxis( at( SR.end ), hornAxis ) );
			storageAnchors.push( { name: `storage-${name}-${key}`, kind: 'storage', parent: null, start: at( SR.collar ), end: at( SR.end ), axis: hornAxis.clone(), diameter: 0.05, sleeveDiameter: 2 * r, length: ( SR.end - SR.collar ) * mm, maxPlate: null } );

		};

		// tube between the upright and the lower post that carries the middle horn
		{

			const y = SR.mid.y;
			const rear = new THREE.Vector3().crossVectors( T, postDir ).normalize();
			if ( rear.dot( S ) > 0 ) rear.negate();
			const face = { point: P( postS( y ), D.t0, y ).addScaledVector( rear, H / 2 ), normal: rear.clone() };
			const a = P( U.s + D.tube.d / 2, D.t0, y ), b = P( postS( y ) - postHalf, D.t0, y );
			fk.member( 'frame', [ a, b ], H, W, Y, faceU, face );
			fk.weld( 'frame', a, S, Y, H, W, faceU );
			fk.weld( 'frame', b, S, Y, H, W, face );

		}

		addStorage( 'low', Y.clone() );
		addStorage( 'mid', S.clone() );
		addStorage( 'front', postDir.clone() );

		// ---- top box: tilted outer tube, tilted inner bar, two box tubes between, mount plate on the arch
		const BX = D.box, OU = BX.outer, NR = BX.inner;
		const along = IN( Math.cos( BX.tilt * D2R ), Math.sin( BX.tilt * D2R ) );
		const acrossBox = new THREE.Vector3().crossVectors( T, along ).normalize();
		{

			const half = OU.len / 2 - 5;
			const a = P( OU.s, OU.t, OU.y ).addScaledVector( along, - half * mm ), b = P( OU.s, OU.t, OU.y ).addScaledVector( along, half * mm );
			fk.member( 'frame', [ a, b ], W, H, T );
			fk.endCap( a, along.clone().negate(), T, W, H );
			fk.endCap( b, along, T, W, H );
			fk.box( 'frame', P( NR.s, NR.t0 + NR.th / 2, NR.y ), along, acrossBox, NR.len * mm, 3 * I, NR.th * mm, 0.0015 );

		}

		const tA = NR.t0 + NR.th, tB = OU.t - D.tube.w / 2;
		const planeA = { point: P( 0, tA, 0 ), normal: T.clone() }, planeB = { point: P( 0, tB, 0 ), normal: T.clone() };
		const onArch = P( BX.rear.s, D.t0, archY( BX.rear.s ) ); // arch centre line under the rear box tube
		const atT = ( c, t ) => c.clone().addScaledVector( T, ( t - D.t0 ) * mm );
		{

			const plateC = atT( onArch, BX.mount.t ).addScaledVector( slopeUp, H / 2 + BX.mount.th * mm / 2 );
			fk.box( 'frame', plateC, T, slopeDir, BX.mount.len * mm, 3 * I, BX.mount.th * mm, 0.0012 );
			const rearC = onArch.clone().addScaledVector( slopeUp, H / 2 + BX.mount.th * mm + W / 2 );
			const a = atT( rearC, tA ), b = atT( rearC, tB );
			fk.member( 'frame', [ a, b ], H, W, slopeDir, planeA, planeB );
			fk.weld( 'frame', a, T, slopeDir, H, W, planeA );
			fk.weld( 'frame', b, T, slopeDir, H, W, planeB );
			for ( const t of BX.mount.bolts ) {

				const top = atT( rearC, t ).addScaledVector( slopeUp, W / 2 );
				fk.bolt( top, slopeUp, top.clone().addScaledVector( slopeUp, - W - BX.mount.th * mm ) );

			}

			// fillets between the arch and the mount plate
			for ( const e of [ - 1, 1 ] ) {

				const l0 = onArch.clone().addScaledVector( slopeUp, H / 2 ).addScaledVector( T, e * W / 2 );
				fk.bead( 'frame', [ - 0.036, 0.036 ].flatMap( ( k, i ) => [ l0.clone().addScaledVector( slopeDir, k ).addScaledVector( T, i ? 0.0004 : - 0.0004 ), l0.clone().addScaledVector( slopeDir, k ).addScaledVector( T, i ? - 0.0004 : 0.0004 ) ] ), 0.0028 );

			}

			const FR = BX.front;
			const fa = P( FR.s, tA, FR.y ), fc = P( FR.s, tB, FR.y );
			fk.member( 'frame', [ fa, fc ], H, W, S, planeA, planeB );
			fk.weld( 'frame', fa, T, S, H, W, planeA );
			fk.weld( 'frame', fc, T, S, H, W, planeB );
			// flush round bolt ends on the front faces near the tube ends (as in the render)
			fk.hole( P( FR.s + D.tube.d / 2, tA + 24, FR.y ), S, 0.0095, 'hw' );
			for ( const t of [ tA + 24, tB - 26 ] ) fk.hole( atT( rearC, t ).addScaledVector( slopeDir, H / 2 ), slopeDir, 0.0095, 'hw' );

		}

		// ---- two-bolt flange bearings (the shaft turns in them)
		const bearing = ( tFace, dirn, depth, tBolt, big ) => {

			const out = T.clone().multiplyScalar( dirn ); // from the mounting face towards the arm
			const c = P( PV.s, tFace, PV.y );
			const fl = 0.012, r1 = 0.0335, r2 = 0.0165, L = D.bearing.bolt * mm;
			// outline: hull of the hub circle and the two bolt lobes
			const shape = [], a0 = Math.acos( ( r1 - r2 ) / L );
			const arc = ( cx, r, from, to, k ) => { for ( let i = 0; i <= k; i ++ ) { const a = from + ( to - from ) * i / k; shape.push( [ cx + r * Math.cos( a ), r * Math.sin( a ) ] ); } };
			arc( L, r2, - a0, a0, 10 );
			arc( 0, r1, a0, Math.PI - a0, 8 );
			arc( - L, r2, Math.PI - a0, Math.PI + a0, 10 );
			arc( 0, r1, Math.PI + a0, 2 * Math.PI - a0, 8 );
			const dp = depth * mm, rb = A.shaftR * mm + 0.0003;
			fk.plate( 'cast', shape, c, along, acrossBox, out, fl, 0.002, rb + 0.001 );
			fk.turn( 'cast', [ [ rb, 0.004 ], [ 0.0335, 0.004 ], [ 0.0335, fl + 0.002 ], [ 0.0315, fl + 0.004 ], [ 0.0295, dp - 0.003 ], [ 0.027, dp ], [ 0.0215, dp ], [ 0.0205, dp - 0.0025 ], [ rb, dp - 0.0025 ] ], c, out, 44, 30 );
			for ( const e of [ - 1, 1 ] ) {

				const onP = P( PV.s, tBolt, PV.y ).addScaledVector( along, e * L );
				fk.bolt( onP, out.clone().negate(), c.clone().addScaledVector( along, e * L ).addScaledVector( out, fl ), big );

			}

		};

		bearing( tB, - 1, D.bearing.outer, OU.t + D.tube.w / 2, true );
		bearing( tA, 1, D.bearing.inner, NR.t0, false );

		// ---- over-travel strap round the shaft, off the front box tube's front face
		{

			const pts = [ [ - 585, 1957 ], [ - 500, 1988 ], [ - 465, 2022 ], [ - 465, 2056 ], [ - 493, 2088 ], [ - 530, 2102 ] ].map( ( [ a, b ] ) => P( a, 366.5, b ) );
			const face = { point: P( BX.front.s + D.tube.d / 2, 0, 0 ), normal: S.clone() };
			fb.add( 'frame', createSweptTubeGeometry( { points: bentPath( pts, 0.022, 6 ), width: 0.049, depth: 0.25 * I, side: T, radius: 0.0012, cornerSegments: 2, cutStart: face, capEnd: true } ) );
			fk.weld( 'frame', pts[ 0 ], pts[ 1 ].clone().sub( pts[ 0 ] ).normalize(), T, 0.049, 0.0075, face, 0.0026 );

		}

		// =================================================================================
		// the arm (built at rest, in its own bin)
		// =================================================================================
		const ab = new PartBin();
		const ak = kit( ab, hw );
		// turning axis: positive = press (arm swings forward and up)
		const axis = new THREE.Vector3().crossVectors( d, n ).normalize();
		const F = leverFrame( { pivot, axis, ref: d.clone(), out: T.clone() } );
		const aEnd = A.len - A.top - 5;
		ak.member( 'arm', [ Q( - A.top, 0 ), Q( aEnd, 0 ) ], W, H, T );
		ak.endCap( Q( - A.top, 0 ), d.clone().negate(), T, W, H, 'arm' );
		ak.endCap( Q( aEnd, 0 ), d, T, W, H );

		// shaft (part of the arm) and the ribbed black sleeves beside the bearings
		const sT0 = tA + 2, sT1 = tB - 2;
		ab.add( 'arm', cylY( A.shaftR * mm, ( sT1 - sT0 ) * mm, { chamfer: 0.001, seg: 36 } ), alongAxis( Q( 0, 0, sT0 ), T ) );
		const ribbed = ( t0, t1 ) => {

			const L = ( t1 - t0 ) * mm, r0 = A.shaftR * mm - 0.0002, R = 0.017, k = Math.round( L / 0.0038 );
			const prof = [ [ r0, 0 ], [ R - 0.0012, 0 ] ];
			for ( let i = 0; i < k; i ++ ) prof.push( [ R, ( i + 0.3 ) * L / k ], [ R, ( i + 0.6 ) * L / k ], [ R - 0.0013, ( i + 0.95 ) * L / k ] );
			prof.push( [ R - 0.0012, L ], [ r0, L ] );
			ak.turn( 'cast', prof, Q( 0, 0, t0 ), T, 32, 25 );

		};

		ribbed( PV.t + D.tube.w / 2, tB - D.bearing.outer - 0.8 );
		ribbed( tA + D.bearing.inner + 0.8, A.link.t - A.link.th / 2 );
		ak.bead( 'arm', circleLoop( Q( 0, 0, PV.t - D.tube.w / 2 ), T, 0.0132 ) );
		for ( const e of [ - 1, 1 ] ) ak.bead( 'arm', circleLoop( Q( 0, 0, A.link.t + e * A.link.th / 2 ), T, 0.0132 ), 0.0022 );
		// catch lug on the shaft, inside the strap
		{

			const a = 117 * D2R, rad = IN( Math.cos( a ), Math.sin( a ) ), tan = new THREE.Vector3().crossVectors( T, rad );
			ak.box( 'arm', Q( 0, 0, 367.5 ).addScaledVector( rad, 0.0225 ), rad, tan, 0.029, 0.0125, 0.065, 0.0012 );

		}

		// flat link: shaft to a flange on the arm's inner face
		{

			const LK = A.link, fl = A.flange, tFl = PV.t - D.tube.w / 2 - fl.th;
			const plane = { point: Q( 0, 0, tFl ), normal: T.clone() };
			const end = LK.bend + ( tFl - LK.t );
			const pts = bentPath( [ Q( - 20, 0, LK.t ), Q( LK.bend, 0, LK.t ), Q( end, 0, tFl ) ], 0.028, 8 );
			ab.add( 'arm', createSweptTubeGeometry( { points: pts, width: 3 * I, depth: LK.th * mm, side: n, radius: 0.0016, cornerSegments: 2, capStart: true, cutEnd: plane } ) );
			ak.weld( 'arm', Q( end, 0, tFl ), d.clone().add( T ).normalize(), n, 3 * I - 0.006, LK.th * mm, plane, 0.0028 );
			ak.box( 'arm', Q( fl.at, 0, tFl + fl.th / 2 ), d, n, fl.len * mm, fl.w * mm, fl.th * mm, 0.0012 );

		}

		// rubber rest block under the arm (its lower face lies exactly on the arch at rest)
		{

			const BL = D.block;
			ak.box( 'block', Q( ( BL.d0 + BL.d1 ) / 2, - D.tube.d / 2 - BL.h / 2 ), d, n, ( BL.d1 - BL.d0 ) * mm, BL.h * mm, W, 0.002 );
			for ( const dd of [ 498, 565 ] ) ak.bolt( Q( dd, D.tube.d / 2 ), n );

		}

		// plate horn: chrome sleeve right through the arm, black collar, ball ends
		const HN = D.horn;
		const hAxis = T.clone().multiplyScalar( Math.cos( HN.tilt * D2R ) ).addScaledVector( Y, Math.sin( HN.tilt * D2R ) );
		const hAt = ( t ) => Q( HN.at, 0 ).addScaledVector( hAxis, ( t - PV.t ) * mm );
		const hr = HN.r * mm;
		{

			const tBack = PV.t - D.tube.w / 2 - 7;
			ab.add( 'sleeve', cylY( hr, ( HN.ball - tBack ) * mm, { chamfer: 0.0008, seg: 44 } ), alongAxis( hAt( tBack ), hAxis ) );
			ak.turn( 'ball', domeProfile( hr + 0.0004, 0.024 ), hAt( HN.ball ), hAxis, 40, 50 );
			ak.turn( 'ball', domeProfile( hr + 0.0004, 0.022 ), hAt( tBack ), hAxis.clone().negate(), 40, 50 );
			const cR = 0.0355, cT0 = PV.t + D.tube.w / 2 - 1.5, cL = ( HN.t0 - cT0 ) * mm;
			ak.turn( 'sleeve', [ [ hr * 0.95, 0 ], [ cR, 0 ], [ cR, 0.0135 ], [ cR - 0.001, 0.0145 ], [ hr * 0.95, 0.0145 ] ], hAt( cT0 ), hAxis, 48 );
			ak.turn( 'ball', [ [ hr * 0.95, 0.0145 ], [ cR - 0.0012, 0.0145 ], [ cR - 0.0012, cL - 0.0025 ], [ cR - 0.0035, cL ], [ hr * 0.95, cL ] ], hAt( cT0 ), hAxis, 48 );
			ak.bead( 'arm', circleLoop( hAt( PV.t - D.tube.w / 2 ), T, hr + 0.0008 ), 0.0024 );
			// retaining pin: only fitted when plates are on (as on the real machine)
			const perArm = Array.isArray( o.load ) ? o.load[ s < 0 ? 0 : 1 ] : o.load;
			if ( Number( perArm ) > 0 ) {

				const up = Y.clone().addScaledVector( hAxis, - Y.dot( hAxis ) ).normalize();
				const c = hAt( HN.pin );
				ab.add( 'hw', cylY( 0.004, 0.092, { chamfer: 0.001, seg: 18 } ), alongAxis( c.clone().addScaledVector( up, - 0.054 ), up ) );
				ab.add( 'cast', cylY( 0.0065, 0.018, { chamfer: 0.001, seg: 22 } ), alongAxis( c.clone().addScaledVector( up, hr + 0.0005 ), up ) );
				ak.box( 'cast', c.clone().addScaledVector( up, hr + 0.0245 ), new THREE.Vector3().crossVectors( up, hAxis ), up, 0.034, 0.0125, 0.0125, 0.002 );

			}

		}

		// grip: rod out of the arm's lower face, bent inward and up, foam over all but the first part
		let gripMid;
		{

			const GR = D.grip;
			const vtx = Q( GR.at, - GR.depth );
			const tip = V( s * GR.tip[ 0 ] * mm, GR.tip[ 1 ] * mm, vtx.z );
			const path = bentPath( [ Q( GR.at, - D.tube.d / 2 + 4 ), vtx, tip ], GR.bend * mm, 14 );
			addRoundBar( ab, 'arm', path, { radius: GR.rodR * mm, bend: 0, caps: { start: false, end: false } } );
			const foamStart = Q( GR.at, - D.tube.d / 2 - GR.foamFrom ), lipR = GR.foamR * mm;
			addRoundBar( ab, 'foam', [ foamStart, ...path.slice( 1 ) ], { radius: lipR, bend: 0, radial: 28, caps: { start: false, end: false } } );
			ak.turn( 'foam', [ [ GR.rodR * mm, 0 ], [ lipR - 0.0012, 0 ], [ lipR, 0.0014 ], [ lipR, 0.004 ], [ GR.rodR * mm, 0.004 ] ], foamStart, n.clone().negate(), 28 );
			ak.turn( 'foam', domeProfile( lipR, 0.015 ), tip, tip.clone().sub( path[ path.length - 2 ] ).normalize(), 28, 50 );
			ak.bead( 'arm', circleLoop( Q( GR.at, - D.tube.d / 2 ), n, 0.0132 ), 0.0024 );
			// the rod's retaining stud on the opposite face
			ak.turn( 'arm', [ [ 0.0001, 0 ], [ 0.0085, 0 ], [ 0.0085, 0.0045 ], [ 0.0118, 0.005 ], [ 0.0122, 0.006 ], [ 0.0122, 0.0125 ], [ 0.0108, 0.0142 ], [ 0.0001, 0.0146 ] ], Q( GR.at, D.tube.d / 2 ), n, 28, 35 );
			gripMid = vtx.clone().lerp( tip, 0.55 );

		}

		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		arms.push( {
			name, group, pivot, axis, frame: F, s,
			shaft: [ P( PV.s, tA, PV.y ), P( PV.s, tB, PV.y ) ],
			horns: [ { name: `arm-${name}`, start: hAt( HN.t0 ), end: hAt( HN.t0 + HN.usable ), diameter: 0.05, sleeveDiameter: 2 * hr } ],
			gripLocal: gripMid.clone().sub( pivot ),
		} );

	}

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
		arms: arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, axis: a.axis, restAngle: 0, range: A.range, horns: a.horns } ) ),
		independent: true,
	} );
	root.userData.anchors = { plateHorns: [ ...rig.anchors, ...storageAnchors ], 'arm-left': arms[ 0 ].group, 'arm-right': arms[ 1 ].group };
	const sideState = ( r ) => ( { u: r.u, angle: r.angle, contact: r.contact === 'start' ? 'rest' : null } ); // no stop at the top
	const report = () => {

		root.userData.state = { left: sideState( rig.state.left ), right: sideState( rig.state.right ) };
		return root.userData.state;

	};

	const clampU = ( u ) => THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 );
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

	if ( Number( options.armsBoth ) > 0 ) rig.setAll( clampU( options.armsBoth ) );
	else {

		rig.setU( 'left', clampU( o.armLeft ) );
		rig.setU( 'right', clampU( o.armRight ) );

	}

	report();
	root.userData.rig = rig;
	root.userData.arms = arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, frame: a.frame, shaft: a.shaft, gripLocal: a.gripLocal } ) );
	root.userData.parts = { frame, arms: Object.fromEntries( arms.map( ( a ) => [ a.name, a.group ] ) ) };
	root.userData.dims = D;
	root.userData.options = { ...o };
	root.userData.plateMounts = () => [ ...armMounts( root, rig ), ...hornMounts( root ).filter( ( m ) => m.kind === 'storage' ) ];

	// plates carry their own finish: load them before the host finish so they stay out of its slots
	loadArms( root, rig, o.load );
	if ( o.storage === true || o.storage === 'true' || o.storage === 1 ) loadStorage( root );
	return initFinish( root, meta, options.finish );

}

function loadArms( root, rig, load ) {

	const per = Array.isArray( load ) ? load : [ load, load ];
	if ( ! per.some( ( k ) => Number( k ) > 0 ) ) return;
	const results = [];
	armMounts( root, rig ).forEach( ( m, i ) => {

		const k = THREE.MathUtils.clamp( Math.round( Number( per[ i ] ) || 0 ), 0, MAX_PLATES );
		if ( ! k ) return;
		try {

			results.push( loadPlates( m, Array( k ).fill( 45 ), { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[ground-base-jammer] plate loading failed on ${m.name}: ${e.message}` );

		}

	} );
	root.userData.loaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}

function loadStorage( root ) {

	const results = [];
	for ( const m of hornMounts( root ).filter( ( x ) => x.kind === 'storage' ) ) {

		try {

			results.push( loadPlates( m, STORAGE_MIX[ m.name.split( '-' ).pop() ] ?? [], { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[ground-base-jammer] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

	root.userData.storageLoaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
