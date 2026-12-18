// Counterbalanced plate-loaded Smith machine with a 7 degree angled bar path, in the style of a commercial Smith machine. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (per side, the right side is +X, the left side is its mirror):
//   FRONT UPRIGHT  3"x4" 11 ga tube, leaning back 7 deg (its top is 0.27 m behind its foot); the
//                  galvanised gun-rack plate (13 scalloped notches) is bolted to its inner face and
//                  sticks out behind it. A chrome guide rod runs parallel to it, 0.21 m behind.
//   SIDE BEAM + REAR POST  one 3"x3" tube: from the upright's rear face back along the top, bent
//                  (R 150 mm) down into the rear post, which leans forward 5 deg.
//   SHROUD         black sheet cover in front of the rear post (front U cover + rear cover + top cap)
//                  hiding the counterweight on its own guide rod; 4 plate horns on its outer side.
//   CARRIAGE       black housing on two linear bearings riding the guide rod, with a horizontal
//                  bearing tube welded to its front: the Smith bar turns in it. A cam lever on the bar
//                  carries a pin that drops into a gun-rack notch when the bar is rotated forward.
//   BAR STOP       sleeve on the guide rod with a rubber bumper on top, an arm whose pin sits in a
//                  gun-rack notch, and a knurled handle.
//   COUNTERBALANCE cable from a stud on the carriage up over P1 (on top of the side beam, front
//                  corner), back down to P2 (at the beam/post bend) and down to the counterweight
//                  inside the shroud: 1:1, the weight drops exactly as far as the bar rises.
//                  Shared solver: ../_shared/cable-system.js (one pull rig per side).
//
// Frames used below:  P(x, u, w) = front-upright frame: u along the upright axis (up), w the
// perpendicular in the side plane pointing to the REAR, origin on the upright axis at the foot top.
// Q(x, v, f) = rear-post frame: v along the post (up), f perpendicular pointing to the FRONT.
//
// Live (no rebuild): root.userData.setBarHeight( t ), setBarRotation( 'locked' | 'free' ),
// setStopPosition( notch ). They move carriages, bar, levers, cables and counterweights together.
// root.userData.state = { t, u, barY, locked, notch, stop, stopContact, weightDrop, ... }.
// root.userData.anchors.plateSleeves = { left, right }: sleeve axis start/end (asset space),
// diameter, inner collar face; updated in place by the setters.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { createPulley, placePulley, sheavePitchRadius, senseFor, createPullRig, CableMesh } from '../_shared/cable-system.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const T14 = G.GAUGE[ 14 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const lean = 7 * D2R, rlean = 5 * D2R;
	const c7 = Math.cos( lean ), s7 = Math.sin( lean ), c5 = Math.cos( rlean ), s5 = Math.sin( rlean );
	const foot = { pad: 0.006, w: 4 * I, h: 2 * I, len: 49 * I, x: 0.714 };
	const yFt = foot.pad + foot.h; // top of the foot tubes
	const cable = { d: 0.006 };
	const sheave = { od: 4.5 * I, width: 1 * I, gap: 0.006, plate: 0.1875 * I };
	sheave.r = sheavePitchRadius( { od: sheave.od, cableDiameter: cable.d } );
	const up = { w: 3 * I, d: 4 * I, x: 0.70, z0: 0.50, top: 2.29 };
	const beam = { s: 3 * I, y: 2.232, bendR: 0.15 };
	const post = { s: 3 * I, z0: - 0.53 };
	const XC = up.x + up.w / 2 + sheave.plate + sheave.gap + sheave.width / 2; // cable plane
	const rod = { x: 0.72, w: 0.21, r: 0.625 * I };
	const bar = {
		w: 0.15, r: 0.0143, end: 86.5 * I / 2, sleeveR: 0.025, collarR: 0.032,
		collarIn: 0.777, sleeveStart: 0.792, knurl: [ 0.20, 0.58 ], tube: [ 0.668, 0.772 ], tubeR: 0.03, boreR: 0.016,
	};
	const car = { hR: 0.035, hRi: 0.025, hH: 0.09 };
	const rack = { t: 0.25 * I, wf: - 0.035, wg: 0.122, wp: 0.094, n: 13, pitch: 0.14, u0: 0.12, rs: 0.0115, bot: 0.05 };
	rack.x = up.x - up.w / 2 - rack.t / 2; // plate centre (right side)
	rack.top = rack.u0 + ( rack.n - 1 ) * rack.pitch + 0.13;
	rack.mouth = [ 0.02, 0.04 ]; // slot axis (w, u) from the pocket up and back to the mouth (J hook, 63 deg)
	const lever = { x: 0.642, t: 0.012, L: 0.095, pinR: 0.008, free: - 20 * D2R };
	lever.lock = Math.asin( ( bar.w - rack.wp ) / lever.L );
	const drop = rack.rs - lever.pinR; // a seated pin rests on the bottom of its pocket
	const lockOffset = drop + lever.L * Math.cos( lever.lock ); // bar axis u = notch u - lockOffset
	const stop = { x0: 0.666, t: 0.012, sleeve: [ - 0.06, 0.02 ], bumper: 0.03, handleW: 0.14 };
	const stopCatch = - drop + stop.sleeve[ 1 ] + stop.bumper + car.hH; // lowest bar axis u = notch u + stopCatch
	const uRodTop = ( beam.y - beam.s / 2 - yFt + rod.w * s7 ) / c7;
	const rodTop = { boss: [ uRodTop - 0.02, uRodTop + 0.012 ], collar: [ uRodTop - 0.05, uRodTop - 0.02 ], bumper: [ uRodTop - 0.08, uRodTop - 0.05 ] };
	const uMax = rodTop.bumper[ 0 ] - car.hH;
	const uMin = rack.u0 + stopCatch;
	const travel = uMax - uMin;
	const anchorU = car.hH + 0.035; // cable stud tip above the bar axis
	const p1 = { u: ( 2.29 - yFt + ( rod.w + sheave.r ) * s7 ) / c7, w: rod.w + sheave.r };
	// counterweight (rear-post frame)
	const cw = { fRod: 0.075, fC: 0.13, rodR: 0.5 * I, x: XC, half: 0.05, f: [ 0.088, 0.172 ], body: [ - 0.17, - 0.025 ], bushR: 0.022 };
	cw.rodFoot = cw.fRod * s5 / c5; // v where the weight rod meets the foot top
	cw.base = 0.006;
	cw.bumper = [ cw.rodFoot + cw.base / c5, cw.rodFoot + cw.base / c5 + 0.03 ];
	cw.v0 = cw.bumper[ 1 ] - cw.body[ 0 ] + travel + 0.004; // eye height at the bar's lowest position
	cw.rodTop = 1.985;
	const p2 = { v: 2.09, f: cw.fC + sheave.r };
	const shroud = { half: 0.11, front: 0.198, rear: - 0.042, t: T14, vb: 0.022, vt: 2.0, horns: [ 0.36, 0.81, 1.26, 1.71 ], hornF: 0.05 };
	return {
		length: 49 * I, width: 86.5 * I, height: 92.8 * I,
		lean, rlean, c7, s7, c5, s5, foot, yFt, cable, sheave, up, beam, post, XC, rod, bar, car, rack, lever,
		drop, lockOffset, stop, stopCatch, uRodTop, rodTop, uMax, uMin, travel, anchorU, p1, cw, p2, shroud,
		frontBeam: { y: 2.215 }, rearBeam: { y: 1.94 },
	};

} )();

export const DEFAULTS = { barHeight: 0.45, barRotation: 'locked', stopPosition: 1, shrouds: true, wear: 0.1 };

const F = DIM;
/** Front-upright frame: u along the upright (up), w perpendicular, to the rear. */
export const P = ( x, u, w ) => V( x, F.yFt + u * F.c7 - w * F.s7, F.up.z0 - u * F.s7 - w * F.c7 );
/** Rear-post frame: v along the post (up), f perpendicular, to the front. */
export const Q = ( x, v, f ) => V( x, F.yFt + v * F.c5 - f * F.s5, F.post.z0 + v * F.s5 + f * F.c5 );
export const U_HAT = V( 0, F.c7, - F.s7 ), W_HAT = V( 0, - F.s7, - F.c7 );
export const R_HAT = V( 0, F.c5, F.s5 ), F_HAT = V( 0, - F.s5, F.c5 );

/** Bar axis u when the cam lever is seated in notch k. */
export const seatU = ( k ) => F.rack.u0 + k * F.rack.pitch - F.lockOffset;
/** Lowest bar axis u with the bar stops pinned in notch i. */
export const stopLimitU = ( i ) => F.rack.u0 + i * F.rack.pitch + F.stopCatch;
/** Notch pocket centre (w, u). */
export const pocket = ( k ) => [ F.rack.wp, F.rack.u0 + k * F.rack.pitch ];

// ---------------------------------------------------------------------------------
// helpers

const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

function alongAxis( origin, axis, side ) {

	const yv = axis.clone().normalize();
	const xv = side.clone().addScaledVector( yv, - side.dot( yv ) ).normalize();
	const zv = new THREE.Vector3().crossVectors( xv, yv );
	return basis( origin, xv, yv, zv );

}

function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

function clean( geo ) {

	for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
	if ( ! geo.attributes.uv ) geo.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
	if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
	return geo;

}

/** Collects geometries per key and merges them into one mesh per key. */
class Bin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		clean( geo );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( geo );
		return geo;

	}

	meshes( prefix, tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			const [ slot, tag, extra ] = tags[ key ];
			finishTag( mesh, slot, tag );
			if ( extra ) Object.assign( mesh.userData, extra );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

/** Rounded-corner polygon: corners [[x,y,r]], r = 0 keeps the corner sharp. */
function roundedPoly( corners, seg = 6 ) {

	const out = [];
	const n = corners.length;
	for ( let i = 0; i < n; i ++ ) {

		const [ x, y, r ] = corners[ i ];
		if ( ! r ) {

			out.push( [ x, y ] );
			continue;

		}

		const p = V( x, y, 0 );
		const a = V( ...corners[ ( i - 1 + n ) % n ].slice( 0, 2 ), 0 ).sub( p ).normalize();
		const b = V( ...corners[ ( i + 1 ) % n ].slice( 0, 2 ), 0 ).sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		if ( ang > Math.PI - 1e-3 ) {

			out.push( [ x, y ] );
			continue;

		}

		const tl = r / Math.tan( ang / 2 );
		const bis = a.clone().add( b ).normalize();
		const c = p.clone().addScaledVector( bis, r / Math.sin( ang / 2 ) );
		const p0 = p.clone().addScaledVector( a, tl ), p1 = p.clone().addScaledVector( b, tl );
		const v0 = p0.clone().sub( c ), v1 = p1.clone().sub( c );
		const a0 = Math.atan2( v0.y, v0.x ), a1 = Math.atan2( v1.y, v1.x );
		let d = a1 - a0;
		while ( d > Math.PI ) d -= 2 * Math.PI;
		while ( d < - Math.PI ) d += 2 * Math.PI;
		for ( let k = 0; k <= seg; k ++ ) {

			const t = a0 + ( d * k ) / seg;
			out.push( [ c.x + r * Math.cos( t ), c.y + r * Math.sin( t ) ] );

		}

	}

	return out;

}

function shapeOf( pts, holes = [] ) {

	const shape = new THREE.Shape();
	pts.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
	shape.closePath();
	for ( const h of holes ) {

		const path = new THREE.Path();
		if ( h.length === 3 && ! Array.isArray( h[ 0 ] ) ) path.absarc( h[ 0 ], h[ 1 ], h[ 2 ], 0, Math.PI * 2, true );
		else h.forEach( ( [ a, b ], i ) => ( i ? path.lineTo( a, b ) : path.moveTo( a, b ) ) );
		shape.holes.push( path );

	}

	return shape;

}

/** Flat plate: outline (a, b) laid along axes ax, ay through `origin`; thickness centred on the plane. */
function plateGeo( pts, origin, ax, ay, thick, o = {} ) {

	const n = new THREE.Vector3().crossVectors( ax, ay ).normalize();
	const g = G.createPlateGeometry( shapeOf( pts, o.holes ), { thickness: thick, bevel: o.bevel ?? Math.min( 0.0008, thick * 0.3 ), bevelSegments: 2, curveSegments: 12, creaseAngle: o.crease ?? 35 } );
	return g.applyMatrix4( basis( origin, ax.clone().normalize(), ay.clone().normalize(), n ) );

}

/** Box with rounded edges, sizes along the given unit axes (ay x... any orthonormal pair). */
function boxGeo( centre, ax, ay, sa, sb, sc, r = 0.0008 ) {

	const n = new THREE.Vector3().crossVectors( ax, ay ).normalize();
	const g = G.createBevelBoxGeometry( { width: sa, height: sb, depth: sc, radius: Math.min( r, sa / 3, sb / 3, sc / 3 ) } );
	return g.applyMatrix4( basis( centre, ax.clone().normalize(), ay.clone().normalize(), n ) );

}

/** Solid round bar / sleeve along `axis` from `start` (length L). */
const cyl = ( start, axis, r, L, o = {} ) => G.createChamferedCylinderGeometry( { radius: r, length: L, chamfer: o.chamfer ?? Math.min( 0.0008, r * 0.2 ), fillet: o.fillet, center: false, segments: o.seg ?? 32 } )
	.applyMatrix4( alongAxis( start, axis, Math.abs( axis.x ) > 0.9 ? Y : X ) );
const ring = ( start, axis, r, ri, L, o = {} ) => G.createSleeveGeometry( { radius: r, innerRadius: ri, length: L, chamfer: o.chamfer ?? 0.0006, center: false, segments: o.seg ?? 40 } )
	.applyMatrix4( alongAxis( start, axis, Math.abs( axis.x ) > 0.9 ? Y : X ) );

const lathe = ( profile, o = {} ) => G.orientAxis( G.revolveProfile( profile, { segments: o.segments ?? 64, creaseAngle: o.crease ?? 30, closed: !! o.closed } ), 'x' );

/** Mirror a geometry through the YZ plane (x -> -x), keeping triangles front-facing. */
function mirrorX( geo ) {

	const g = geo.clone();
	g.scale( - 1, 1, 1 );
	const idx = g.index.array;
	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = idx[ i + 1 ];
		idx[ i + 1 ] = idx[ i + 2 ];
		idx[ i + 2 ] = t;

	}

	g.index.needsUpdate = true;
	return g;

}

/** Round tube swept along a polyline (static), via the cable mesh writer. */
function roundTube( points, radius, radial = 28 ) {

	const cm = new CableMesh( { radius, radialSegments: radial, rings: points.length } );
	cm.setPolyline( points );
	const g = cm.geometry ?? cm.mesh.geometry;
	for ( const k of [ 'cableST', 'cableT' ] ) if ( g.attributes[ k ] ) g.deleteAttribute( k );
	return g;

}

function hardwareKit() {

	const ringP = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.235 * I } ),
		smallHead: G.createHexBoltHeadGeometry( { acrossFlats: 0.4375 * I, height: 0.19 * I } ),
		button: G.revolveProfile( [ [ 0, 0.0042 ], [ 0.0028, 0.0040 ], [ 0.0052, 0.0028 ], [ 0.0068, 0.0010 ], [ 0.0071, 0 ], [ 0, 0 ] ], { segments: 20, creaseAngle: 60 } ),
		lockWasher: ringP( 0.68 * I, 0.39 * I, 0.094 * I ),
		flatWasher: ringP( 0.81 * I, 0.41 * I, 0.08 * I ),
		smallWasher: ringP( 0.6 * I, 0.3 * I, 0.06 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.33 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.18 * I, length: 0.28 * I, chamfer: 0.025 * I, center: false, segments: 14 } ),
	};

}

// ---------------------------------------------------------------------------------
// gun rack

/** Gun-rack plate outline in (w, u), notches open up and to the rear. */
export function gunRackOutline() {

	const R = F.rack;
	const s = new THREE.Vector2( ...R.mouth ).normalize(); // slot axis, pocket -> mouth
	const n = new THREE.Vector2( - s.y, s.x ); // up-front normal of the slot
	const pts = [ [ R.wf, R.bot, 0.008 ], [ R.wg, R.bot, 0.008 ] ];
	const wall = ( uk, sign ) => {

		const c = new THREE.Vector2( R.wp, uk ).addScaledVector( n, sign * R.rs );
		return c.addScaledVector( s, ( R.wg - c.x ) / s.x );

	};

	let prevU = null;
	for ( let k = 0; k < R.n; k ++ ) {

		const uk = R.u0 + k * R.pitch;
		const L = wall( uk, - 1 ), Uw = wall( uk, 1 );
		if ( prevU ) pts.push( [ R.wg - 0.003, ( prevU.y + L.y ) / 2, 0.06 ] ); // rear edge of the J finger between two notches
		pts.push( [ L.x, L.y, 0.0065 ] );
		const a0 = Math.atan2( - n.y, - n.x );
		for ( let i = 0; i <= 14; i ++ ) {

			const a = a0 - ( Math.PI * i ) / 14; // clockwise round the pocket, through its front
			pts.push( [ R.wp + R.rs * Math.cos( a ), uk + R.rs * Math.sin( a ), 0 ] );

		}

		pts.push( [ Uw.x, Uw.y, 0.004 ] );
		prevU = Uw;

	}

	pts.push( [ R.wg, R.top, 0.012 ], [ R.wf, R.top, 0.012 ] );
	return roundedPoly( pts, 5 );

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.barHeight=0.45]        travel position 0 (lowest, stops at notch 0) .. 1 (top)
 * @param {'locked'|'free'} [options.barRotation='locked']  locked: cam levers seated in the nearest
 *                                                  notch at or below barHeight (the bar is placed there)
 * @param {number} [options.stopPosition=1]        gun-rack notch (0..12) the bar stops are pinned in
 * @param {boolean} [options.shrouds=true]       false hides the shroud covers (cutaway: counterweights and cables visible)
 * @param {number} [options.wear=0.1]              powder-coat edge wear
 * @param {string|object} [options.finish]         finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const root = new THREE.Group();
	root.name = 'smith-machine';

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		rack: [ 'rack', { seed: 2, params: { roughness: 0.32 } } ],
		accent: [ 'accent', { seed: 3, params: { roughness: 0.5, wear: 0.06 } } ],
		sheet: [ 'accent', { seed: 4, params: { roughness: 0.55, wear: 0.03 } } ],
		knurled: [ 'accent', { seed: 5, params: { roughness: 0.62, wear: 0.02 } } ],
		rod: [ 'metal', { seed: 6 } ],
		chrome: [ 'metal', { seed: 7 } ],
		hw: [ 'hardware', { seed: 8 } ],
		rubber: [ 'rubber', { seed: 9 } ],
		cap: [ 'plastic', { seed: 10, params: { roughness: 0.5 } } ],
		seal: [ 'plastic', { seed: 11, params: { roughness: 0.35 } } ],
		weight: [ 'accent', { seed: 12, params: { roughness: 0.7, wear: 0.02 } } ],
	};
	const hw = hardwareKit();
	const frame = new Bin();
	const shroudBin = new Bin(); // shroud covers + everything mounted on them (hidden together in cutaway)
	const UH = U_HAT, WH = W_HAT, RH = R_HAT, FH = F_HAT;

	function bolt( bin, p, n, far, small = false ) {

		const lw = 0.094 * I;
		bin.add( 'hw', ( small ? hw.smallWasher : hw.lockWasher ).clone(), onSurface( p, n ) );
		bin.add( 'hw', ( small ? hw.smallHead : hw.head ).clone(), onSurface( p.clone().addScaledVector( n, small ? 0.06 * I : lw ), n, 0.3 ) );
		if ( far ) {

			const fn = n.clone().negate();
			bin.add( 'hw', hw.flatWasher.clone(), onSurface( far, fn ) );
			bin.add( 'hw', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.08 * I ), fn, 0.5 ) );
			bin.add( 'hw', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.08 * I + 0.33 * I - 0.02 * I ), fn ) );

		}

	}

	const button = ( bin, p, n ) => bin.add( 'hw', hw.button.clone(), onSurface( p, n ) );

	function weld( bin, origin, dir, side, w, d, plane, r = 0.0028 ) {

		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r } ) );

	}

	/** Weld bead round a round tube where it meets a plane. */
	function roundWeld( bin, centre, axis, radius, plane = null, r = 0.0025 ) {

		const a = axis.clone().normalize();
		const e1 = new THREE.Vector3().crossVectors( a, Math.abs( a.y ) > 0.9 ? X : Y ).normalize();
		const e2 = new THREE.Vector3().crossVectors( a, e1 );
		const loop = [];
		for ( let i = 0; i < 48; i ++ ) {

			const t = ( i / 48 ) * Math.PI * 2;
			const p = centre.clone().addScaledVector( e1, radius * Math.cos( t ) ).addScaledVector( e2, radius * Math.sin( t ) );
			if ( plane ) p.addScaledVector( a, plane.point.clone().sub( p ).dot( plane.normal ) / a.dot( plane.normal ) );
			loop.push( p );

		}

		bin.add( 'frame', createWeldBeadGeometry( loop, { radius: r } ) );

	}

	const rackOutline = gunRackOutline();
	const moving = { carriages: [], bars: null, stops: [], weights: [], rigs: [] };
	const staticMeshes = [];

	// ===================================================================================
	// BAR (one group, local frame: bar axis = local X, lever pointing local +Y)
	// ===================================================================================
	const barBin = new Bin();
	{

		const B = F.bar, R = B.r;
		const segs = [ [ - B.knurl[ 1 ], - B.knurl[ 0 ] ], [ B.knurl[ 0 ], B.knurl[ 1 ] ] ];
		const xIn = B.tube[ 0 ] + 0.004;
		const smooth = [ [ - xIn, - B.knurl[ 1 ] ], [ - B.knurl[ 0 ], B.knurl[ 0 ] ], [ B.knurl[ 1 ], xIn ] ];
		const tube = ( r, x0, x1, seg ) => lathe( [ [ r, x0 ], [ r, x1 ] ], { segments: seg } );
		barBin.add( 'knurl', G.mergeAll( segs.map( ( [ a, b ] ) => tube( R, a, b, 160 ) ), 'knurl' ) );
		barBin.add( 'smooth', G.mergeAll( smooth.map( ( [ a, b ] ) => tube( R, a, b, 96 ) ), 'smooth' ) );
		// collar + sleeve + recessed end face (right), mirrored left
		const c = 0.0012, x0 = B.collarIn, x1 = B.sleeveStart, xe = B.end, rB = 0.0205;
		const sleeve = lathe( [
			[ B.boreR - 0.0014, x0 ], [ B.collarR - c, x0 ], [ B.collarR, x0 + c ], [ B.collarR, x1 - c ], [ B.collarR - c, x1 ],
			[ B.sleeveR, x1 ], [ B.sleeveR, xe - 0.0015 ], [ B.sleeveR - 0.0015, xe ],
			[ rB + 0.0003, xe ], [ rB, xe - 0.0003 ], [ rB, xe - 0.003 ], [ 0.0012, xe - 0.003 ], [ 0, xe - 0.0032 ],
		], { segments: 96 } );
		barBin.add( 'sleeve', sleeve );
		barBin.add( 'sleeve', mirrorX( sleeve ) );
		// cam levers (plate in the local YZ plane, outline a = rearward (local -Z), b = up (local +Y))
		const Lv = F.lever, L = Lv.L;
		const hub = [];
		const hr = 0.028;
		const th0 = Math.atan2( Math.sqrt( hr * hr - 0.017 * 0.017 ), 0.017 );
		for ( let i = 0; i <= 20; i ++ ) {

			const t = th0 - ( i / 20 ) * ( Math.PI + 2 * th0 ); // clockwise under the hub, (+a, +b) -> (-a, +b)
			hub.push( [ hr * Math.cos( t ), hr * Math.sin( t ), 0 ] );

		}

		const tip = [];
		for ( let i = 0; i <= 10; i ++ ) {

			const t = Math.PI - ( i / 10 ) * Math.PI; // over the top, front (-a) to rear (+a)
			tip.push( [ 0.017 * Math.cos( t ), L + 0.017 * Math.sin( t ), 0 ] );

		}

		const leverPts = roundedPoly( [
			...hub,
			[ - 0.017, L * 0.55, 0 ], ...tip,
			[ 0.017, L - 0.004, 0 ], [ 0.042, L - 0.016, 0.006 ], [ 0.046, L - 0.034, 0.006 ], [ 0.017, L - 0.056, 0.01 ],
		], 4 );
		for ( const s of [ - 1, 1 ] ) {

			const xl = s * Lv.x;
			barBin.add( 'lever', plateGeo( leverPts, V( xl, 0, 0 ), V( 0, 0, - 1 ), Y, Lv.t, { bevel: 0.0012 } ) );
			// hub collar on the bar + set screw on top
			barBin.add( 'lever', ring( V( xl - 0.012, 0, 0 ), X, 0.024, R + 0.0002, 0.024, { chamfer: 0.0012, seg: 48 } ) );
			barBin.add( 'hw', hw.button.clone(), onSurface( V( xl - s * 0.0095, 0.024, 0 ), Y ) );
			// pin into the gun rack, pointing outboard, 7.5 mm past the plate's outer face
			const pinL = F.rack.x + F.rack.t / 2 + 0.0075 - ( Lv.x + Lv.t / 2 );
			barBin.add( 'pin', cyl( V( xl + s * Lv.t / 2, L, 0 ), V( s, 0, 0 ), Lv.pinR, pinL, { chamfer: 0.0012, seg: 28 } ) );

		}

	}

	const barGroup = new THREE.Group();
	barGroup.name = 'bar';
	for ( const m of barBin.meshes( 'bar', {
		knurl: [ 'shaft', { family: 'shaft', seed: 21, params: { radius: F.bar.r, pitch: 0.0012, depth: 0.33 * 0.0012, flat: 0.82, segments: [ [ - F.bar.knurl[ 1 ], - F.bar.knurl[ 0 ] ], [ F.bar.knurl[ 0 ], F.bar.knurl[ 1 ] ] ] } } ],
		smooth: [ 'shaft', { family: 'shaft', seed: 22, params: { knurl: false, radius: F.bar.r } } ],
		sleeve: [ 'metal', { family: 'turned', seed: 23, params: { axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ] } } ],
		lever: tags.accent,
		pin: [ 'metal', { family: 'turned', seed: 24, params: { axis: [ 1, 0, 0 ], origin: [ 0, F.lever.L, 0 ] } } ],
		hw: tags.hw,
	} ) ) barGroup.add( m );
	root.add( barGroup );
	moving.bar = barGroup;

	// ===================================================================================
	// per side
	// ===================================================================================
	const rigs = [];
	for ( const s of [ - 1, 1 ] ) {

		const sx = ( x ) => s * x;
		const SX = V( s, 0, 0 ); // outboard
		const up = F.up, ux = sx( up.x );

		// ---- foot tube ------------------------------------------------------------------
		{

			const fx = sx( F.foot.x ), L = F.foot.len - 0.008;
			frame.add( 'frame', G.createTubeGeometry( { width: F.foot.w, depth: F.foot.h, wall: T11, length: L } ), alongAxis( V( fx, F.foot.pad + F.foot.h / 2, - L / 2 ), Z, X ) );
			for ( const e of [ - 1, 1 ] ) {

				frame.add( 'cap', G.createEndCapGeometry( { width: F.foot.w, depth: F.foot.h, wall: T11, radius: 2 * T11 } ), alongAxis( V( fx, F.foot.pad + F.foot.h / 2, e * L / 2 ), V( 0, 0, e ), X ) );
				frame.add( 'rubber', G.createBevelBoxGeometry( { width: F.foot.w - 0.006, height: F.foot.pad, depth: 0.09, radius: 0.0015 } ), new THREE.Matrix4().makeTranslation( fx, F.foot.pad / 2, e * ( F.foot.len / 2 - 0.06 ) ) );
				bolt( frame, V( fx, F.yFt, e * 0.595 ), Y );

			}

		}

		// ---- front upright -----------------------------------------------------------------
		{

			const a = P( ux, - 0.05, 0 ), b = P( ux, 2.4, 0 );
			frame.add( 'frame', createSweptTubeGeometry( { points: [ a, b ], width: up.w, depth: up.d, side: X, cutStart: { point: V( 0, F.yFt, 0 ), normal: Y }, cutEnd: { point: V( 0, up.top, 0 ), normal: Y } } ) );
			const zt = up.z0 - ( up.top - F.yFt ) * Math.tan( F.lean );
			frame.add( 'frame', G.createBevelBoxGeometry( { width: up.w + 0.0016, height: 0.006, depth: up.d / F.c7 + 0.0016, radius: 0.0012 } ), new THREE.Matrix4().makeTranslation( ux, up.top + 0.003, zt ) );
			weld( frame, P( ux, 0.03, 0 ), UH, X, up.w, up.d, { point: V( 0, F.yFt, 0 ), normal: Y } );

		}

		// ---- side beam bent into the rear post ------------------------------------------
		const yB = F.beam.y;
		const zCorner = F.post.z0 + ( yB - F.yFt ) * Math.tan( F.rlean );
		{

			const zUp = up.z0 - ( yB - F.yFt ) * Math.tan( F.lean );
			const base = V( ux, F.yFt - 0.05, F.post.z0 - 0.05 * Math.tan( F.rlean ) );
			const path = bentPath( [ V( ux, yB, zUp ), V( ux, yB, zCorner ), base ], F.beam.bendR, 18 );
			frame.add( 'frame', createSweptTubeGeometry( { points: path, width: F.beam.s, depth: F.beam.s, side: X, cutStart: { point: P( ux, 0, up.d / 2 ), normal: WH }, cutEnd: { point: V( 0, F.yFt, 0 ), normal: Y } } ) );
			weld( frame, V( ux, yB, zUp ), V( 0, 0, - 1 ), X, F.beam.s, F.beam.s, { point: P( ux, 0, up.d / 2 ), normal: WH } );
			weld( frame, Q( ux, 0.03, 0 ), RH, X, F.post.s, F.post.s, { point: V( 0, F.yFt, 0 ), normal: Y } );

		}

		// ---- outer corner gusset at the upright / beam joint -------------------------
		{

			const xo = sx( up.x + up.w / 2 + 0.0024 );
			const pts = roundedPoly( [ [ 0.268, 2.135, 0.008 ], [ 0.256, 2.262, 0.008 ], [ 0.075, 2.262, 0.008 ], [ 0.075, 2.2, 0.01 ], [ 0.175, 2.135, 0.01 ] ] );
			// outline (z, y) on the plane x = xo: axes -Z? use (Z, Y) so the normal is +X
			frame.add( 'frame', plateGeo( pts.map( ( [ z, y ] ) => [ z, y ] ), V( xo, 0, 0 ), Z, Y, 0.0048 ) );
			for ( const [ z, y ] of [ [ 0.225, 2.235 ], [ 0.12, 2.232 ], [ 0.215, 2.165 ] ] ) {

				bolt( frame, V( sx( up.x + up.w / 2 + 0.0048 ), y, z ), SX, V( sx( up.x - up.w / 2 ), y, z ) );

			}

		}

		// ---- guide rod (bar) ------------------------------------------------------------------
		{

			const R = F.rod, rx = sx( R.x );
			const u0 = ( R.w * F.s7 ) / F.c7 - 0.01;
			frame.add( 'rod', cyl( P( rx, u0, R.w ), UH, R.r, F.uRodTop + 0.01 - u0, { seg: 40, chamfer: 0.0006 } ) );
			const uf = ( R.w * F.s7 ) / F.c7; // rod axis at the foot top
			frame.add( 'frame', cyl( P( rx, uf - 0.004, R.w ), UH, 0.029, 0.026, { chamfer: 0.002, seg: 40 } ) ); // base boss
			roundWeld( frame, P( rx, uf, R.w ), UH, 0.029, { point: V( 0, F.yFt, 0 ), normal: Y } );
			const T = F.rodTop;
			frame.add( 'frame', cyl( P( rx, T.boss[ 0 ], R.w ), UH, 0.029, T.boss[ 1 ] - T.boss[ 0 ], { chamfer: 0.002, seg: 40 } ) );
			frame.add( 'collar', ring( P( rx, T.collar[ 0 ], R.w ), UH, 0.032, R.r + 0.0002, T.collar[ 1 ] - T.collar[ 0 ], { chamfer: 0.0015, seg: 48 } ) );
			frame.add( 'hw', hw.smallHead.clone(), onSurface( P( rx, ( T.collar[ 0 ] + T.collar[ 1 ] ) / 2, R.w - 0.032 ), WH.clone().negate() ) );
			frame.add( 'rubber', ring( P( rx, T.bumper[ 0 ], R.w ), UH, 0.029, R.r + 0.0003, T.bumper[ 1 ] - T.bumper[ 0 ], { chamfer: 0.003, seg: 40 } ) );

		}

		// ---- gun rack -----------------------------------------------------------------------
		{

			const xr = sx( F.rack.x );
			frame.add( 'rack', plateGeo( rackOutline, P( xr, 0, 0 ), WH, UH, F.rack.t, { bevel: 0.0009, crease: 40 } ) );
			const R = F.rack;
			const us = [ R.u0 - 0.045, R.u0 + 3 * R.pitch + 0.07, R.u0 + 6 * R.pitch + 0.07, R.u0 + 9 * R.pitch + 0.07, R.u0 + 12 * R.pitch + 0.055 ];
			for ( const u of us ) bolt( frame, P( sx( R.x - R.t / 2 ), u, 0.0 ), SX.clone().negate(), P( sx( up.x + up.w / 2 ), u, 0 ) );

		}

		// ---- shroud, counterweight rod, horns ------------------------------------------------
		{

			const S = F.shroud, xc = sx( F.XC ), h = S.half, t = S.t;
			const vmid = ( S.vb + S.vt ) / 2, H = S.vt - S.vb;
			// front U cover (outline in (a, f), a = X - xc; inner side toward the machine centre)
			const ai = - s * h, ao = s * h, di = s * t;
			const prof = [
				[ ai + s * 0.05, 0.040, 0 ], [ ai, 0.040, 0.0035 ], [ ai, S.front, 0.006 ], [ ao, S.front, 0.006 ], [ ao, S.rear, 0 ],
				[ ao - di, S.rear, 0 ], [ ao - di, S.front - t, 0.0041 ], [ ai + di, S.front - t, 0.0041 ], [ ai + di, 0.040 + t, 0.0016 ], [ ai + s * 0.05, 0.040 + t, 0 ],
			];
			const g = G.createPlateGeometry( shapeOf( roundedPoly( prof, 4 ) ), { thickness: H, bevel: 0.0008, bevelSegments: 2, curveSegments: 8, creaseAngle: 40 } );
			// plate normal = X x F_HAT = -R_HAT: thickness runs along the post
			shroudBin.add( 'sheet', g.applyMatrix4( basis( Q( xc, vmid, 0 ), X, FH, new THREE.Vector3().crossVectors( X, FH ) ) ) );
			// rear cover: from the post's outer face to the outer side
			const aPost = sx( up.x + up.w / 2 ) - xc;
			shroudBin.add( 'sheet', boxGeo( Q( ( xc + aPost + xc + ao ) / 2, vmid, S.rear + t / 2 ), X, RH, Math.abs( ao - aPost ), H, t, 0.0006 ) );
			// top cap with a notch round the post and a slot for the cable
			const fc = F.cw.fC;
			const cap = roundedPoly( [ [ ai, 0.04, 0.004 ], [ ai, S.front, 0.006 ], [ ao, S.front, 0.006 ], [ ao, S.rear, 0.004 ], [ aPost + s * 0.0015, S.rear, 0 ], [ aPost + s * 0.0015, 0.04, 0.003 ] ] );
			const slot = roundedPoly( [ [ - 0.022, fc - 0.024, 0.008 ], [ 0.022, fc - 0.024, 0.008 ], [ 0.022, fc + 0.024, 0.008 ], [ - 0.022, fc + 0.024, 0.008 ] ] );
			shroudBin.add( 'sheet', plateGeo( cap, Q( xc, S.vt + t / 2, 0 ), X, FH, t, { holes: [ slot ] } ) );
			// bolts: outer side between the horns, inner side along its front edge
			for ( const v of [ 0.16, 0.585, 1.035, 1.485, 1.9 ] ) {

				button( shroudBin, Q( xc + ao, v, 0.17 ), SX );
				button( shroudBin, Q( xc + ai, v, 0.17 ), SX.clone().negate() );

			}

			for ( const v of [ 0.3, 1.0, 1.7 ] ) button( shroudBin, Q( xc + ao - s * 0.03, v, S.rear ), FH.clone().negate() );
			// horns: bracket plate + flange + chrome horn + end cap
			for ( const v of S.horns ) {

				const xs = xc + ao;
				shroudBin.add( 'frame', boxGeo( Q( xs + s * 0.003, v, S.hornF ), FH, RH, 0.062, 0.17, 0.006, 0.0025 ) );
				for ( const dv of [ - 0.058, 0.058 ] ) bolt( shroudBin, Q( xs + s * 0.006, v + dv, S.hornF ), SX, null, true );
				const hs = Q( xs + s * 0.006, v, S.hornF );
				shroudBin.add( 'chrome', cyl( hs, SX, 0.034, 0.01, { chamfer: 0.0015, seg: 40 } ) );
				shroudBin.add( 'chrome', cyl( hs.clone().addScaledVector( SX, 0.009 ), SX, 0.95 * I, 0.188, { chamfer: 0.001, seg: 40 } ) );
				shroudBin.add( 'cap', cyl( hs.clone().addScaledVector( SX, 0.195 ), SX, 0.0265, 0.013, { fillet: true, chamfer: 0.004, seg: 40 } ) );

			}

			// counterweight guide rod: base plate on the foot, bumper, rod, top bracket off the post
			const W = F.cw, wx = sx( W.x );
			frame.add( 'frame', boxGeo( V( wx, F.yFt + W.base / 2, Q( 0, W.rodFoot, W.fRod ).z ), X, Y, 0.05, W.base, 0.06, 0.001 ) );
			frame.add( 'rod', cyl( Q( wx, W.rodFoot, W.fRod ), RH, W.rodR, W.rodTop + 0.016 - W.rodFoot, { seg: 32 } ) );
			frame.add( 'rubber', ring( Q( wx, W.bumper[ 0 ], W.fRod ), RH, 0.023, W.rodR + 0.0003, W.bumper[ 1 ] - W.bumper[ 0 ], { chamfer: 0.003 } ) );
			const bx0 = sx( up.x + up.w / 2 ), bx1 = wx + s * 0.024;
			frame.add( 'frame', boxGeo( Q( ( bx0 + bx1 ) / 2, W.rodTop + 0.004, 0.0375 ), X, RH, Math.abs( bx1 - bx0 ), 0.008, 0.115, 0.001 ) );
			frame.add( 'hw', hw.nut.clone(), onSurface( Q( wx, W.rodTop + 0.008, W.fRod ), RH, 0.2 ) );

		}

		// ---- pulleys P1 (front corner, on top of the beam) and P2 (beam / post bend) -----------
		const sh = F.sheave;
		const R1 = sh.od / 2;
		const p1c = P( sx( F.XC ), F.p1.u, F.p1.w );
		const p2c = Q( sx( F.XC ), F.p2.v, F.p2.f );
		{

			const m = 0.012;
			const out1 = roundedPoly( [ [ - R1 - m, - ( p1c.y - 2.198 ), 0.01 ], [ R1 + m, - ( p1c.y - 2.198 ), 0.01 ], [ R1 + m, 0.0, 0.01 ], [ R1 + m * 0.4, R1 * 0.8, 0.012 ], [ 0, R1 + 0.0125, 0.02 ], [ - R1 - m * 0.4, R1 * 0.8, 0.012 ], [ - R1 - m, 0, 0.01 ] ], 5 );
			const p1 = createPulley( { name: `P1 ${s > 0 ? 'right' : 'left'}`, od: sh.od, width: sh.width, cableDiameter: F.cable.d, housing: 'plates', housingGap: sh.gap, plateThickness: sh.plate, plateOutline: out1, seed: 3, slots: { sheave: 'sheaves', housing: 'frame', seal: 'rubber', hardware: 'hardware' } } );
			placePulley( p1, p1c, X, Y );
			root.add( p1 );
			staticMeshes.push( p1 );
			const top2 = 2.262 - p2c.y;
			const out2 = roundedPoly( [ [ - R1 - m, - R1 - m, 0.012 ], [ R1 + m, - R1 - m, 0.012 ], [ R1 + m, top2, 0.008 ], [ - R1 - m, top2, 0.008 ] ], 4 );
			const p2 = createPulley( { name: `P2 ${s > 0 ? 'right' : 'left'}`, od: sh.od, width: sh.width, cableDiameter: F.cable.d, housing: 'plates', housingGap: sh.gap, plateThickness: sh.plate, plateOutline: out2, seed: 4, slots: { sheave: 'sheaves', housing: 'frame', seal: 'rubber', hardware: 'hardware' } } );
			placePulley( p2, p2c, X, Y );
			root.add( p2 );
			staticMeshes.push( p2 );
			// through-bolts holding the housing plates on the beam
			const xo = sx( F.XC + sh.width / 2 + sh.gap + sh.plate );
			for ( const dz of [ - 0.045, 0.045 ] ) bolt( frame, V( xo, 2.232, p1c.z + dz ), SX, V( sx( up.x - up.w / 2 ), 2.232, p1c.z + dz ) );
			for ( const dz of [ - 0.045, 0.045 ] ) bolt( frame, V( xo, 2.232, p2c.z + dz ), SX, V( sx( up.x - up.w / 2 ), 2.232, p2c.z + dz ) );

		}

		// ===================================================================================
		// CARRIAGE (built at bar axis u = 0, moved along U_HAT)
		// ===================================================================================
		{

			const cb = new Bin();
			const C = F.car, B = F.bar, rx = sx( F.rod.x );
			cb.add( 'accent', ring( P( rx, - C.hH, F.rod.w ), UH, C.hR, C.hRi, 2 * C.hH, { chamfer: 0.0015, seg: 48 } ) );
			// linear bearings (steel face + seal) and retainer rings at both ends
			// (ranges along u: bearing face recessed 4.5 mm, seal lip on it, circlip in its groove)
			for ( const [ b0, s0, c0 ] of [ [ C.hH - 0.0085, C.hH - 0.0045, C.hH - 0.0032 ], [ - C.hH + 0.0045, - C.hH + 0.0040, - C.hH + 0.0018 ] ] ) {

				cb.add( 'hw', ring( P( rx, b0, F.rod.w ), UH, C.hRi, F.rod.r + 0.0006, 0.004, { chamfer: 0.0004 } ) );
				cb.add( 'seal', ring( P( rx, s0, F.rod.w ), UH, C.hRi - 0.004, F.rod.r + 0.0007, 0.0005, { chamfer: 0.0001 } ) );
				cb.add( 'hw', ring( P( rx, c0, F.rod.w ), UH, C.hRi + 0.0004, C.hRi - 0.003, 0.0014, { chamfer: 0.0002 } ) );

			}

			// bearing tube for the bar, flange bearings at both ends
			const tx0 = sx( s > 0 ? B.tube[ 0 ] : B.tube[ 1 ] );
			cb.add( 'accent', ring( P( tx0, 0, B.w ), X, B.tubeR, B.boreR, B.tube[ 1 ] - B.tube[ 0 ], { chamfer: 0.0015, seg: 48 } ) );
			for ( const xe of [ B.tube[ 0 ] - 0.005, B.tube[ 1 ] ] ) {

				const xa = s > 0 ? xe : - xe - 0.005;
				cb.add( 'seal', ring( P( xa, 0, B.w ), X, 0.026, B.r + 0.0004, 0.005, { chamfer: 0.0008, seg: 48 } ) );

			}

			// pillow-block flange round the inboard end of the bearing tube, 4 bolts
			{

				const fl = 0.041, hole = [];
				for ( let i = 0; i < 40; i ++ ) hole.push( [ ( B.tubeR + 0.0004 ) * Math.cos( - i / 40 * Math.PI * 2 ), ( B.tubeR + 0.0004 ) * Math.sin( - i / 40 * Math.PI * 2 ) ] );
				const sq = roundedPoly( [ [ - fl, - fl, 0.008 ], [ fl, - fl, 0.008 ], [ fl, fl, 0.008 ], [ - fl, fl, 0.008 ] ], 4 );
				cb.add( 'accent', plateGeo( sq, P( sx( B.tube[ 0 ] + 0.009 ), 0, B.w ), WH, UH, 0.01, { holes: [ hole ] } ) );
				for ( const du of [ - 0.029, 0.029 ] ) for ( const dw of [ - 0.029, 0.029 ] ) bolt( cb, P( sx( B.tube[ 0 ] + 0.004 ), du, B.w + dw ), SX.clone().negate(), null, true );

			}

			// gusset plates tying the bearing tube to the housing
			for ( const e of [ - 1, 1 ] ) {

				const pts = roundedPoly( [ [ sx( 0.70 ), B.w - 0.004, 0.002 ], [ sx( 0.74 ), B.w - 0.004, 0.002 ], [ sx( 0.74 ), 0.19, 0 ], [ sx( 0.70 ), 0.19, 0 ] ] );
				// outline (x, w) at u = e * 0.027, normal U_HAT
				const g = G.createPlateGeometry( shapeOf( pts ), { thickness: 0.006, bevel: 0.001, bevelSegments: 2, curveSegments: 6 } );
				cb.add( 'accent', g.applyMatrix4( new THREE.Matrix4().makeBasis( X, WH, new THREE.Vector3().crossVectors( X, WH ) ).setPosition( P( 0, e * 0.027, 0 ) ) ) );

			}

			// cable lug + threaded stud + nut (cable termination: cableIgnore)
			const lx0 = sx( 0.748 ), lx1 = sx( F.XC + 0.011 );
			cb.add( 'accent', boxGeo( P( ( lx0 + lx1 ) / 2, C.hH - 0.017, F.rod.w ), X, UH, Math.abs( lx1 - lx0 ), 0.034, 0.03, 0.002 ) );
			cb.add( 'stud', cyl( P( sx( F.XC ), C.hH - 0.002, F.rod.w ), UH, 0.0048, F.anchorU - C.hH + 0.002, { chamfer: 0.0008, seg: 20 } ) );
			cb.add( 'stud', hw.nut.clone().applyMatrix4( onSurface( P( sx( F.XC ), C.hH, F.rod.w ), UH, 0.4 ) ) );
			const grp = new THREE.Group();
			grp.name = `carriage-${s > 0 ? 'right' : 'left'}`;
			for ( const m of cb.meshes( grp.name, { accent: tags.accent, hw: tags.hw, seal: tags.seal, stud: [ 'hardware', { seed: 13 }, { cableIgnore: true } ] } ) ) grp.add( m );
			root.add( grp );
			moving.carriages.push( grp );

		}

		// ===================================================================================
		// BAR STOP (built with its pin at u = 0, moved along U_HAT)
		// ===================================================================================
		{

			const sb = new Bin();
			const St = F.stop, R = F.rack, rx = sx( F.rod.x );
			// pin into the notch, from outboard
			sb.add( 'pin', cyl( P( sx( St.x0 + 0.006 ), 0, R.wp ), SX.clone().negate(), F.lever.pinR, 0.022, { chamfer: 0.0012, seg: 28 } ) );
			// arm plate (outline in (w, u))
			const arm = roundedPoly( [ [ R.wp - 0.022, - 0.035, 0.012 ], [ F.rod.w - 0.004, - 0.035, 0.004 ], [ F.rod.w - 0.004, 0.016, 0.004 ], [ R.wp + 0.02, 0.016, 0.012 ], [ R.wp - 0.022, 0.006, 0.012 ] ] );
			sb.add( 'accent', plateGeo( arm, P( sx( St.x0 + St.t / 2 ), 0, 0 ), WH, UH, St.t, { bevel: 0.0012 } ) );
			// block bridging the arm to the sleeve
			sb.add( 'accent', boxGeo( P( sx( 0.6875 ), - 0.0095, 0.198 ), X, UH, 0.023, 0.051, 0.036, 0.0015 ) );
			// sleeve on the rod + rubber bumper
			sb.add( 'accent', ring( P( rx, St.sleeve[ 0 ], F.rod.w ), UH, 0.035, F.rod.r + 0.0006, St.sleeve[ 1 ] - St.sleeve[ 0 ], { chamfer: 0.0015, seg: 48 } ) );
			sb.add( 'rubber', ring( P( rx, St.sleeve[ 1 ], F.rod.w ), UH, 0.031, F.rod.r + 0.0006, St.bumper, { chamfer: 0.004, seg: 40 } ) );
			// knurled handle pointing inboard + chrome end cap, pivot bolt
			const hx0 = sx( St.x0 );
			sb.add( 'grip', cyl( P( hx0, - 0.012, St.handleW ), SX.clone().negate(), 0.0125, 0.115, { chamfer: 0.001, seg: 32 } ) );
			sb.add( 'chrome', cyl( P( hx0 - s * 0.115, - 0.012, St.handleW ), SX.clone().negate(), 0.0128, 0.009, { fillet: true, chamfer: 0.003, seg: 32 } ) );
			bolt( sb, P( sx( St.x0 + St.t ), - 0.008, 0.112 ), SX );
			const grp = new THREE.Group();
			grp.name = `bar-stop-${s > 0 ? 'right' : 'left'}`;
			for ( const m of sb.meshes( grp.name, { accent: tags.accent, rubber: tags.rubber, grip: tags.knurled, chrome: tags.chrome, hw: tags.hw, pin: tags.chrome } ) ) grp.add( m );
			root.add( grp );
			moving.stops.push( grp );

		}

		// ===================================================================================
		// COUNTERWEIGHT (built at its rest position: eye at v = cw.v0, moved along -R_HAT)
		// ===================================================================================
		{

			const wb = new Bin();
			const W = F.cw, wx = sx( W.x ), v0 = W.v0;
			const vm = v0 + ( W.body[ 0 ] + W.body[ 1 ] ) / 2, hgt = W.body[ 1 ] - W.body[ 0 ];
			wb.add( 'weight', boxGeo( Q( wx, vm, ( W.f[ 0 ] + W.f[ 1 ] ) / 2 ), FH, RH, W.f[ 1 ] - W.f[ 0 ], hgt, 2 * W.half, 0.004 ) );
			wb.add( 'weight', ring( Q( wx, v0 + W.body[ 0 ], W.fRod ), RH, W.bushR, W.rodR + 0.001, hgt, { chamfer: 0.002 } ) );
			wb.add( 'seal', ring( Q( wx, v0 + W.body[ 1 ], W.fRod ), RH, W.bushR - 0.003, W.rodR + 0.0008, 0.004 ) );
			wb.add( 'seal', ring( Q( wx, v0 + W.body[ 0 ] - 0.004, W.fRod ), RH, W.bushR - 0.003, W.rodR + 0.0008, 0.004 ) );
			// eye bolt: nut, stud, eye (cable termination)
			wb.add( 'eye', hw.nut.clone().applyMatrix4( onSurface( Q( wx, v0 + W.body[ 1 ], W.fC ), RH, 0.3 ) ) );
			wb.add( 'eye', cyl( Q( wx, v0 + W.body[ 1 ], W.fC ), RH, 0.0048, - W.body[ 1 ] - 0.004, { seg: 20 } ) );
			const eye = new THREE.TorusGeometry( 0.0075, 0.0028, 10, 24 );
			eye.applyMatrix4( basis( Q( wx, v0 - 0.004, W.fC ), FH, RH, new THREE.Vector3().crossVectors( FH, RH ) ) );
			wb.add( 'eye', eye.toNonIndexed() );
			const grp = new THREE.Group();
			grp.name = `counterweight-${s > 0 ? 'right' : 'left'}`;
			for ( const m of wb.meshes( grp.name, { weight: tags.weight, seal: tags.seal, eye: [ 'hardware', { seed: 14 }, { cableIgnore: true } ] } ) ) grp.add( m );
			root.add( grp );
			moving.weights.push( grp );

		}

		// ===================================================================================
		// CABLE: carriage stud -> P1 -> P2 -> counterweight eye (1:1)
		// ===================================================================================
		{

			const r = sh.r;
			const anchorA = P( sx( F.XC ), F.uMin + F.anchorU, F.rod.w );
			const nP1 = { type: 'pulley', centre: p1c, axis: X, radius: r, name: 'P1' };
			nP1.sense = senseFor( p1c, X, P( sx( F.XC ), F.p1.u, F.rod.w ), UH );
			const nP2 = { type: 'pulley', centre: p2c, axis: X, radius: r, name: 'P2' };
			nP2.sense = senseFor( p2c, X, Q( sx( F.XC ), F.p2.v, F.cw.fC ), RH.clone().negate() );
			const anchorB = Q( sx( F.XC ), F.cw.v0, F.cw.fC );
			const rig = createPullRig( {
				nodes: [ { type: 'anchor', point: anchorA, moves: 'handle' }, nP1, nP2, { type: 'anchor', point: anchorB, moves: 'stack' } ],
				handleDir: UH, travel: F.travel, stackDir: RH.clone().negate(), ratio: 1,
				cable: { radius: F.cable.d / 2, radialSegments: 12, arcSegments: 28 },
			} );
			finishTag( rig.cable.mesh, 'cable', { seed: 1, params: { radius: F.cable.d / 2 } } );
			rig.cable.mesh.name = `counterbalance cable ${s > 0 ? 'right' : 'left'}`;
			rig.cable.mesh.castShadow = rig.cable.mesh.receiveShadow = true;
			rig.cable.mesh.userData.cableIgnore = true;
			rig.cable.mesh.frustumCulled = false;
			root.add( rig.cable.mesh );
			rigs.push( rig );

		}

	}

	// ===================================================================================
	// top frame: front crossbeam, rear crossbeam, knee braces, pull-up handles
	// ===================================================================================
	{

		const xi = F.up.x - F.up.w / 2;
		const yF = F.frontBeam.y, zF = F.up.z0 - ( yF - F.yFt ) * Math.tan( F.lean );
		frame.add( 'frame', G.createTubeGeometry( { width: 3 * I, depth: 3 * I, wall: T11, length: 2 * xi } ), alongAxis( V( - xi, yF, zF ), X, Y ) );
		const yR = F.rearBeam.y, zR = F.post.z0 + ( yR - F.yFt ) * Math.tan( F.rlean );
		frame.add( 'frame', G.createTubeGeometry( { width: 3 * I, depth: 3 * I, wall: T11, length: 2 * xi } ), alongAxis( V( - xi, yR, zR ), X, Y ) );
		for ( const s of [ - 1, 1 ] ) {

			weld( frame, V( s * xi, yF, zF ), V( - s, 0, 0 ), Y, 3 * I, 3 * I, { point: V( s * xi, 0, 0 ), normal: X } );
			weld( frame, V( s * xi, yR, zR ), V( - s, 0, 0 ), Y, 3 * I, 3 * I, { point: V( s * xi, 0, 0 ), normal: X } );
			// knee brace 2"x2" from the rear crossbeam to the rear post
			const yb = yR - 1.5 * I;
			const zAt = ( y ) => F.post.z0 + ( y - F.yFt ) * Math.tan( F.rlean );
			const A = V( s * 0.36, yb, zAt( yb ) ), Bp = V( s * xi, 1.62, zAt( 1.62 ) );
			const dir = Bp.clone().sub( A ).normalize();
			frame.add( 'frame', createSweptTubeGeometry( { points: [ A.clone().addScaledVector( dir, - 0.05 ), Bp.clone().addScaledVector( dir, 0.05 ) ], width: 2 * I, depth: 2 * I, side: Z, cutStart: { point: A, normal: Y }, cutEnd: { point: Bp, normal: X } } ) );
			weld( frame, A.clone().addScaledVector( dir, 0.02 ), dir.clone().negate(), Z, 2 * I, 2 * I, { point: A, normal: Y } );
			weld( frame, Bp.clone().addScaledVector( dir, - 0.02 ), dir, Z, 2 * I, 2 * I, { point: Bp, normal: X } );
			// pull-up handle: 1.315" round tube from the front crossbeam down to the rear crossbeam
			const S0 = V( s * 0.40, yF - 0.01, zF - 0.02 ), M = V( s * 0.47, 2.07, - 0.06 ), E0 = V( s * 0.52, yR + 0.02, zR );
			const pts = bentPath( [ S0, M, E0 ], 0.09, 14 );
			frame.add( 'frame', roundTube( pts, 0.6575 * I, 32 ) );
			// weld rings where the handle leaves the beams
			const d0 = pts[ 1 ].clone().sub( pts[ 0 ] ).normalize();
			const tF = ( zF - 1.5 * I - S0.z ) / d0.z;
			roundWeld( frame, S0.clone().addScaledVector( d0, tF ), d0, 0.6575 * I + 0.0008, { point: V( 0, 0, zF - 1.5 * I ), normal: Z } );
			const n = pts.length;
			const d1 = pts[ n - 1 ].clone().sub( pts[ n - 2 ] ).normalize();
			const tR = ( yR + 1.5 * I - E0.y ) / d1.y;
			roundWeld( frame, E0.clone().addScaledVector( d1, tR ), d1, 0.6575 * I + 0.0008, { point: V( 0, yR + 1.5 * I, 0 ), normal: Y } );

		}

	}

	// ---- static meshes -------------------------------------------------------------------
	for ( const m of frame.meshes( 'frame', {
		frame: tags.frame, rack: tags.rack, sheet: tags.sheet, collar: tags.accent, rod: tags.rod, chrome: tags.chrome,
		hw: tags.hw, rubber: tags.rubber, cap: tags.cap,
	} ) ) {

		root.add( m );
		staticMeshes.push( m );

	}

	for ( const m of shroudBin.meshes( 'shroud', { sheet: tags.sheet, frame: tags.frame, chrome: tags.chrome, hw: tags.hw, cap: tags.cap } ) ) {

		root.add( m );
		staticMeshes.push( m );

	}

	// ===================================================================================
	// live state
	// ===================================================================================
	const anchors = {
		plateSleeves: {
			left: { start: V(), end: V(), axis: V( - 1, 0, 0 ), diameter: 2 * F.bar.sleeveR, innerCollarFace: V(), length: F.bar.end - F.bar.sleeveStart },
			right: { start: V(), end: V(), axis: V( 1, 0, 0 ), diameter: 2 * F.bar.sleeveR, innerCollarFace: V(), length: F.bar.end - F.bar.sleeveStart },
		},
	};
	root.userData.anchors = anchors;
	const st = {
		t: THREE.MathUtils.clamp( Number( o.barHeight ) || 0, 0, 1 ),
		locked: o.barRotation !== 'free' && o.barRotation !== false,
		stop: THREE.MathUtils.clamp( Math.round( Number( o.stopPosition ) || 0 ), 0, F.rack.n - 1 ),
	};

	function apply() {

		const lim = stopLimitU( st.stop );
		const uReq = F.uMin + st.t * F.travel;
		let u, notch = null, contact = false;
		if ( st.locked ) {

			const ok = [];
			for ( let k = 0; k < F.rack.n; k ++ ) if ( seatU( k ) >= lim - 1e-9 && seatU( k ) <= F.uMax + 1e-9 ) ok.push( k );
			const below = ok.filter( ( k ) => seatU( k ) <= uReq + 1e-9 );
			notch = below.length ? below[ below.length - 1 ] : ok.length ? ok[ 0 ] : null;
			if ( notch !== null ) u = seatU( notch );
			else {

				// stops pinned above every notch the levers could seat in (notch 12): the bar rests on the stops
				u = Math.min( lim, F.uMax );
				contact = true;

			}

		} else {

			u = Math.min( Math.max( uReq, lim ), F.uMax );
			contact = uReq <= lim + 1e-9;

		}

		const theta = st.locked ? F.lever.lock : F.lever.free;
		for ( const c of moving.carriages ) c.position.copy( UH ).multiplyScalar( u );
		moving.bar.position.copy( P( 0, u, F.bar.w ) );
		moving.bar.rotation.set( theta - F.lean, 0, 0 );
		const us = F.rack.u0 + st.stop * F.rack.pitch - F.drop;
		for ( const g of moving.stops ) g.position.copy( UH ).multiplyScalar( us );
		let lift = 0;
		for ( const rig of rigs ) lift = rig.setPull( ( u - F.uMin ) / F.travel ).lift;
		for ( const g of moving.weights ) g.position.copy( R_HAT ).multiplyScalar( - lift );
		const c = moving.bar.position;
		for ( const [ side, sgn ] of [ [ 'left', - 1 ], [ 'right', 1 ] ] ) {

			const a = anchors.plateSleeves[ side ];
			a.start.set( sgn * F.bar.sleeveStart, c.y, c.z );
			a.innerCollarFace.copy( a.start );
			a.end.set( sgn * F.bar.end, c.y, c.z );

		}

		root.updateMatrixWorld( true );
		root.userData.state = {
			t: ( u - F.uMin ) / F.travel, requested: st.t, u, barY: c.y, barZ: c.z,
			locked: st.locked, rotationDeg: ( theta - F.lean ) / D2R, notch, stop: st.stop, stopLimitU: lim,
			stopContact: contact, weightDrop: lift,
		};
		return root.userData.state;

	}

	root.userData.setBarHeight = ( t ) => {

		st.t = THREE.MathUtils.clamp( Number( t ) || 0, 0, 1 );
		return apply();

	};

	root.userData.setBarRotation = ( r ) => {

		st.locked = ! ( r === 'free' || r === false || r === 0 || r === 'unlocked' );
		return apply();

	};

	root.userData.setStopPosition = ( i ) => {

		st.stop = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, F.rack.n - 1 );
		return apply();

	};

	const shroudMeshes = staticMeshes.filter( ( m ) => m.name.startsWith( 'shroud (' ) );
	root.userData.setShrouds = ( on ) => {

		const v = ! ( on === false || on === 0 || on === 'false' || on === 'off' );
		for ( const m of shroudMeshes ) m.visible = v;
		return v;

	};

	root.userData.setShrouds( o.shrouds );
	root.userData.cableRigs = rigs;
	root.userData.parts = moving;
	root.userData.staticMeshes = staticMeshes;
	root.userData.dims = F;
	root.userData.options = { ...o };
	apply();
	return initFinish( root, meta, options.finish );

}
