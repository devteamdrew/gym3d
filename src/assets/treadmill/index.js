// Commercial motorised treadmill in the style of a commercial treadmill.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the console / motor-hood end; the runner faces +Z and
// steps on at the rear, -Z; Y up, metres):
//   DECK (tilts)  side skirts, rails (tread pads, belt lip), rear end caps + roller guard, deck board,
//                 bottom pan, the running belt over two hidden crowned rollers, the motor hood (sloped
//                 rear lip, raised side cheeks, vented front apron, side aprons), drive motor, the lift
//                 cross tube, and the threaded stems + swivel balls of the rear levelling feet. The
//                 whole group pivots about the rear feet balls (axis X through DIM.pivot).
//   BASE (fixed)  two upright pods at the front corners (transport wheels, levelling feet), a floor
//                 crossmember between them carrying the lift's clevis, the rear foot pads (sockets).
//   UPRIGHTS      two leaning oval-rectangular uprights with collars, the U-shaped moulded arch
//   (fixed)       (crossbar + side handrail arms), console pod with the red e-stop pad + lanyard and
//                 raised quick keys, cup holder with a metal ring, speed / incline handles with blank
//                 rocker keys, two angled front grab bars, accent discs on the arch ends.
//   CONSOLE       tilted housing with a blank glossy screen, two raised buttons, back cover, stalk.
//   LIFT          screw-jack tube (pivots on the crossmember clevis) + rod (pivots on the deck tube).
//
// Live (no rebuild): userData.setSpeed( mph ), setBeltPhase( p ), setIncline( percent ).
//   beltPhase p in [0, 1) = ONE full belt revolution (exactly periodic: the belt is N identical
//   segments on the loop path; segment i sits at s = (i / N + p) * L). Rollers turn ROLLER_REVS times
//   per revolution (integer, so p = 1 == p = 0). meta rate = 0.44704 / L, so rate x speed (mph) gives
//   the real belt surface speed.
//   incline: the deck group turns by atan( incline / 100 ) about the rear pivot (front up).
// userData.state = { speed, beltPhase, incline, angle, beltSpeed, frontRise }.
// Belt surface (belt-texture.js): procedural woven grain, sheen drift and wear scuffs fixed on the
// loop; once the belt is set running (a live speed / phase change) the grain is motion-filtered by
// the 60 fps smear so it never strobes. setMotionBlur( 'auto' | 'on' | 'off' ).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { PartBin, boxAt } from '../_shared/linear-carriage.js';
import { roundTubeGeometry, addRoundBar } from '../_shared/lever-arm.js';
import meta from './meta.json';
import { setupBeltTexture } from './belt-texture.js';

const I = G.INCH;
const D2R = Math.PI / 180;
const MPH = 0.44704; // m/s per mph
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
export const ROLLER_REVS = 13; // roller turns per belt revolution (L / r = 13.2; integer keeps the loop periodic)

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const overall = { length: 82 * I, width: 36 * I, height: 56 * I };
	const zR = - overall.length / 2, zF = overall.length / 2, xW = overall.width / 2;
	const belt = { width: 22 * I, t: 0.0025, top: 8 * I, segment: 0.015 };
	const roller = { r: 1.75 * I, zRear: - 0.955, zFront: 0.74, half: 0.282, shaftR: 0.008 };
	roller.y = belt.top - belt.t - roller.r;
	belt.rm = roller.r + belt.t / 2; // mid-surface radius on the rollers
	belt.yMid = roller.y + belt.rm;
	belt.loop = 2 * ( roller.zFront - roller.zRear ) + 2 * Math.PI * belt.rm;
	belt.count = Math.round( belt.loop / belt.segment );
	belt.pitch = belt.loop / belt.count;
	const pivot = { y: 0.03, z: - 0.94 }; // rear feet swivel balls
	const deck = { xOut: 0.368, skirtIn: 0.330, skirtBot: 0.07, z0: - 0.93, zSkirt: 0.835, railZ1: 0.60 };
	const rail = { xLip: 0.276, xIn: 0.300, top: belt.top + 0.0103, bot: 0.188, lipBot: belt.top + 0.0018 };
	const board = { half: 0.296, bot: 0.180, top: belt.top - belt.t - 0.0004, z0: - 0.905, z1: 0.690 };
	const cap = { xIn: 0.284, z1: - 0.925, bot: 0.06 };
	const hood = { half: 0.366, lip: 0.60, top: 0.298, front: zF - 0.0054, apronBot: 0.04, blockBot: 0.15, inner: 0.83 };
	const pod = { xIn: 0.372, xOut: xW, z0: 0.62, top: 0.30, bot: 0.014, notchZ: 0.93, notchY: 0.07 };
	const cross = { z0: 0.90, z1: 0.95, bot: 0.014, top: 0.040 };
	const lift = { B: [ 0.075, 0.925 ], A: [ 0.085, 0.62 ], tubeLen: 0.20, tubeR: 0.022, rodLen: 0.25, rodR: 0.012 };
	const upright = { x: 0.414, w: 0.078, d: 0.12, r: 0.03, lean: 10, z0: 0.80, y0: 0.28, y1: 1.0 };
	const arch = { half: xW - 0.003, zFront: 0.74, zBack: 0.50, armEnd: 0.0, armIn: 0.35, bot: 0.975, top: 1.095, lowBot: 0.93, lowZ0: 0.52 };
	const pod2 = { half: 0.13, z0: 0.56, z1: 0.745, top: 1.115 }; // console pod on the arch
	const consoleD = { w: 0.50, h: 0.31, d: 0.042, tilt: 30, z: 0.755 };
	return { overall, zR, zF, xW, belt, roller, pivot, deck, rail, board, cap, hood, pod, cross, lift, upright, arch, pod2, console: consoleD };

} )();

export const DEFAULTS = { speed: 6, beltPhase: 0, incline: 0, motionBlur: 'auto' };

// ---------------------------------------------------------------------------------- geometry helpers
/** Polygon with rounded corners (quadratic fillets); rad = number or per-corner list. */
function rPath( pts, rad, P = THREE.Shape ) {

	const n = pts.length, s = new P();
	const R = Array.isArray( rad ) ? rad : pts.map( () => rad );
	const Q = pts.map( ( [ a, b ] ) => new THREE.Vector2( a, b ) );
	const tan = Q.map( ( p, i ) => {

		const q = Q[ ( i + n - 1 ) % n ], r = Q[ ( i + 1 ) % n ];
		const lq = p.distanceTo( q ), lr = p.distanceTo( r );
		const t = Math.min( R[ i ] ?? 0, lq * 0.49, lr * 0.49 );
		return [ p.clone().lerp( q, t / lq ), p.clone().lerp( r, t / lr ), t ];

	} );
	s.moveTo( tan[ 0 ][ 1 ].x, tan[ 0 ][ 1 ].y );
	for ( let k = 1; k <= n; k ++ ) {

		const i = k % n, [ a, b, t ] = tan[ i ];
		s.lineTo( a.x, a.y );
		if ( t > 1e-6 ) s.quadraticCurveTo( Q[ i ].x, Q[ i ].y, b.x, b.y );

	}

	return s;

}

const rect = ( a0, b0, a1, b1 ) => [ [ a0, b0 ], [ a1, b0 ], [ a1, b1 ], [ a0, b1 ] ];

/** Extrude a shape (coords on u, v) along n = u x v, centred on c. */
function slab( shape, u, v, c, th, bevel = 0.003, seg = 6 ) {

	const g = G.createPlateGeometry( shape, { thickness: th, bevel, bevelSegments: bevel > 0 ? 3 : 0, curveSegments: seg } );
	const n = new THREE.Vector3().crossVectors( u, v );
	return g.applyMatrix4( new THREE.Matrix4().makeBasis( u, v, n ).setPosition( c ) );

}

/** Side profile (z, y) extruded along X from x0 to x1. */
const slabX = ( pts, rad, x0, x1, bevel, seg ) => slab( rPath( pts, rad ), Z, Y, V( ( x0 + x1 ) / 2, 0, 0 ), Math.abs( x1 - x0 ), bevel, seg );
/** Top-view outline (x, z) extruded along Y from y0 to y1; holes = [[x, z, r]]. */
function slabY( pts, rad, y0, y1, bevel, holes = [], seg ) {

	const s = rPath( pts.map( ( [ x, z ] ) => [ x, - z ] ), rad );
	for ( const [ x, z, r ] of holes ) s.holes.push( G.circlePath( r, x, - z ) );
	return slab( s, X, V( 0, 0, - 1 ), V( 0, ( y0 + y1 ) / 2, 0 ), Math.abs( y1 - y0 ), bevel, seg );

}

/** Front-view outline (x, y) extruded along Z from z0 to z1; holes = outlines [[x, y]...] with radius. */
function slabZ( pts, rad, z0, z1, bevel, holes = [], seg ) {

	const s = rPath( pts, rad );
	for ( const [ h, hr ] of holes ) s.holes.push( rPath( h, hr, THREE.Path ) );
	return slab( s, X, Y, V( 0, 0, ( z0 + z1 ) / 2 ), Math.abs( z1 - z0 ), bevel, seg );

}

/** Prism of a shape (u = ref projected, v = n x u) from p0 to p1. */
function prism( shape, p0, p1, ref = X, bevel = 0.002, seg = 6 ) {

	const n = p1.clone().sub( p0 );
	const len = n.length();
	n.normalize();
	const u = ref.clone().addScaledVector( n, - ref.dot( n ) ).normalize();
	const v = new THREE.Vector3().crossVectors( n, u );
	return slab( shape, u, v, p0.clone().add( p1 ).multiplyScalar( 0.5 ), len, bevel, seg );

}

/** Matrix that stands a +Y-built part on p with +Y along axis. */
function stand( p, axis ) {

	const q = new THREE.Quaternion().setFromUnitVectors( Y, axis.clone().normalize() );
	return new THREE.Matrix4().compose( p, q, V( 1, 1, 1 ) );

}

const cyl = ( r, len, o = {} ) => G.createChamferedCylinderGeometry( { radius: r, length: len, chamfer: o.chamfer ?? Math.min( 0.001, r * 0.2 ), fillet: o.fillet, center: false, segments: o.seg ?? 32 } );
function lathe( prof, seg = 40 ) {

	// closed (r, y) profile, counter-clockwise (axis-bottom -> out -> up -> axis-top) for outward normals
	let a = 0;
	for ( let i = 0; i < prof.length; i ++ ) {

		const [ x0, y0 ] = prof[ i ], [ x1, y1 ] = prof[ ( i + 1 ) % prof.length ];
		a += x0 * y1 - x1 * y0;

	}

	return G.revolveProfile( a < 0 ? prof.slice().reverse() : prof, { segments: seg, closed: true, creaseAngle: 40 } );

}
const bbox = ( g, sx, sy, sz, r ) => G.createBevelBoxGeometry( { width: sx, height: sy, depth: sz, radius: Math.min( r, sx / 3, sy / 3, sz / 3 ) } );

// ---------------------------------------------------------------------------------- belt path
/** Point, tangent (direction of travel) and outward normal on the belt mid-surface at arc length s. */
export function beltFrame( s, D = DIM ) {

	const { rm, yMid, loop } = D.belt, { zRear: zr, zFront: zf, y: yc } = D.roller;
	const Lt = zf - zr, La = Math.PI * rm;
	s = ( ( s % loop ) + loop ) % loop;
	if ( s < Lt ) return { p: V( 0, yMid, zf - s ), t: V( 0, 0, - 1 ), n: V( 0, 1, 0 ) };
	s -= Lt;
	if ( s < La ) {

		const f = Math.PI / 2 + s / rm;
		return { p: V( 0, yc + rm * Math.sin( f ), zr + rm * Math.cos( f ) ), t: V( 0, Math.cos( f ), - Math.sin( f ) ), n: V( 0, Math.sin( f ), Math.cos( f ) ) };

	}

	s -= La;
	if ( s < Lt ) return { p: V( 0, yc - rm, zr + s ), t: V( 0, 0, 1 ), n: V( 0, - 1, 0 ) };
	s -= Lt;
	const f = 1.5 * Math.PI + s / rm;
	return { p: V( 0, yc + rm * Math.sin( f ), zf + rm * Math.cos( f ) ), t: V( 0, Math.cos( f ), - Math.sin( f ) ), n: V( 0, Math.sin( f ), Math.cos( f ) ) };

}

/** Belt segment bent to radius rm about local (0, -rm, 0): local y = outward normal, z = along the belt. */
function bentSegment( w, t, len, rm, n = 6 ) {

	const g = new THREE.BoxGeometry( w, t, len, 1, 1, n );
	const P = g.attributes.position, N = g.attributes.normal;
	for ( let i = 0; i < P.count; i ++ ) {

		const x = P.getX( i ), y = P.getY( i ), z = P.getZ( i ), f = z / rm, r = rm + y;
		P.setXYZ( i, x, r * Math.cos( f ) - rm, r * Math.sin( f ) );
		const ny = N.getY( i ), nz = N.getZ( i );
		N.setXYZ( i, N.getX( i ), ny * Math.cos( f ) - nz * Math.sin( f ), ny * Math.sin( f ) + nz * Math.cos( f ) );

	}

	return g;

}

const _bx = V();
function beltMatrix( s, m ) {

	const f = beltFrame( s );
	_bx.crossVectors( f.n, f.t );
	return m.makeBasis( _bx, f.n, f.t ).setPosition( f.p );

}

// ---------------------------------------------------------------------------------- build
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'treadmill';

	const P = V( 0, D.pivot.y, D.pivot.z );
	const base = new THREE.Group(); base.name = 'base';
	const deck = new THREE.Group(); deck.name = 'deck';
	deck.position.copy( P );
	const deckBody = new THREE.Group(); deckBody.name = 'deck-body';
	deckBody.position.copy( P ).negate();
	deck.add( deckBody );
	const uprights = new THREE.Group(); uprights.name = 'uprights';
	const consoleG = new THREE.Group(); consoleG.name = 'console';
	const liftTube = new THREE.Group(); liftTube.name = 'lift-tube';
	const liftRod = new THREE.Group(); liftRod.name = 'lift-rod';
	root.add( base, deck, uprights, consoleG, liftTube, liftRod );

	const TAGS = {
		shroud: [ 'shroud', { seed: 3 } ], shroud2: [ 'shroud', { seed: 7 } ], skirt: [ 'skirt', { seed: 5 } ], accent: [ 'accent', { seed: 2 } ],
		frame: [ 'frame', { seed: 11 } ], metal: [ 'metal', { seed: 4 } ], hw: [ 'hardware', { seed: 6 } ], rubber: [ 'rubber', { seed: 8 } ],
		plastic: [ 'plastic', { seed: 9 } ], belt: [ 'belt', { seed: 1 } ], screen: [ 'screen', { seed: 12 } ], signal: [ 'signal', { seed: 13 } ],
		vent: [ 'rubber', { seed: 14, params: { roughness: 0.95 } } ],
	};
	const put = ( group, bin, prefix ) => {

		for ( const m of bin.meshes( prefix, TAGS ) ) group.add( m );

	};

	const SIDES = [ - 1, 1 ];
	const { belt: B, roller: R } = D;

	// =============================================================================== DECK
	const db = new PartBin();
	{

		const K = D.deck, RL = D.rail;
		for ( const s of SIDES ) {

			const sx = ( pts ) => pts.map( ( [ x, y ] ) => [ s * x, y ] );
			// skirt: outer face with a recessed lower band
			db.add( 'skirt', slabZ( sx( [ [ K.skirtIn, K.skirtBot ], [ 0.360, K.skirtBot ], [ 0.364, 0.075 ], [ 0.364, 0.100 ], [ K.xOut, 0.105 ], [ K.xOut, RL.bot + 0.001 ], [ K.skirtIn, RL.bot + 0.001 ] ] ), [ 0.002, 0.003, 0.002, 0.002, 0.002, 0.004, 0.002 ], K.z0, K.zSkirt, 0.003 ) );
			// accent trim line along the skirt
			db.add( 'accent', slabZ( sx( rect( K.xOut - 0.001, 0.168, K.xOut + 0.0012, 0.173 ) ), 0.0008, K.z0 + 0.03, K.railZ1 - 0.02, 0.0006 ) );
			// rail: top surface with an inner lip over the belt edge
			db.add( 'shroud', slabZ( sx( [ [ RL.xIn, RL.bot ], [ K.xOut, RL.bot ], [ K.xOut, RL.top ], [ 0.294, RL.top ], [ RL.xLip, RL.top - 0.004 ], [ RL.xLip, RL.lipBot ], [ RL.xIn, RL.lipBot ] ] ), [ 0.001, 0.002, 0.005, 0.004, 0.0015, 0.0008, 0.001 ], K.z0 - 0.004, K.railZ1, 0.002 ) );
			// tread pads on the rail top (segment marks between them)
			const n = 10, z0 = - 0.89, z1 = 0.52, gap = 0.006, len = ( z1 - z0 - gap * ( n - 1 ) ) / n;
			for ( let i = 0; i < n; i ++ ) {

				const zc = z0 + len / 2 + i * ( len + gap );
				db.add( 'plastic', boxAt( s * 0.331, RL.top + 0.0007, zc, 0.052, 0.0016, len, 0.0007 ) );

			}

			// rear end cap
			db.add( 'shroud', slabX( [ [ D.cap.z1, D.cap.bot ], [ D.cap.z1, RL.top + 0.0004 ], [ - 1.004, RL.top + 0.0004 ], [ D.zR, 0.182 ], [ D.zR, 0.088 ], [ - 1.022, D.cap.bot ] ], [ 0.003, 0.005, 0.032, 0.03, 0.022, 0.012 ], s * D.cap.xIn, s * K.xOut, 0.004, 8 ) );
			// rear foot: threaded stem, jam nut, swivel ball (pad + socket in BASE)
			const fx = s * 0.30;
			db.add( 'hw', cyl( 0.0062, D.cap.bot + 0.012 - D.pivot.y, { chamfer: 0.0008 } ), stand( V( fx, D.pivot.y, D.pivot.z ), Y ) );
			db.add( 'hw', G.createHexNutGeometry( { acrossFlats: 0.019, height: 0.008, boreRadius: 0.0063 } ), stand( V( fx, D.cap.bot - 0.0085, D.pivot.z ), Y ) );
			db.add( 'hw', new THREE.SphereGeometry( 0.0085, 20, 14 ).translate( fx, D.pivot.y, D.pivot.z ) );
			// raised side cheeks at the hood's rear corners (the curved foot plates)
			db.add( 'shroud2', slabX( [ [ 0.52, 0.185 ], [ 0.52, RL.top ], [ 0.60, 0.238 ], [ 0.69, 0.304 ], [ 0.80, 0.306 ], [ D.hood.inner, 0.30 ], [ D.hood.inner, 0.185 ] ], [ 0.002, 0.012, 0.05, 0.04, 0.012, 0.006, 0.002 ], s * 0.288, s * D.hood.half, 0.007, 8 ) );
			// side apron under the hood (between the cheek and the front apron)
			db.add( 'shroud', slabX( rect( D.hood.inner - 0.01, D.hood.apronBot, D.hood.front - 0.002, D.hood.blockBot + 0.01 ), 0.004, s * ( D.hood.half - 0.006 ), s * D.hood.half, 0.0015 ) );
			// roller end bearing blocks (inside the caps / under the hood)
			for ( const zr of [ R.zRear, R.zFront ] ) db.add( 'hw', boxAt( s * 0.322, R.y, zr, 0.07, 0.05, 0.05, 0.004 ) );

		}

		// rear roller guard (the belt wraps the roller above it)
		db.add( 'shroud', slabX( [ [ - 1.034, D.cap.bot ], [ - 0.962, D.cap.bot ], [ - 0.962, 0.096 ], [ - 1.034, 0.096 ] ], [ 0.01, 0.004, 0.006, 0.012 ], - D.cap.xIn - 0.001, D.cap.xIn + 0.001, 0.003 ) );
		// deck board (phenolic) under the top run
		db.add( 'shroud', boxAt( 0, ( D.board.bot + D.board.top ) / 2, ( D.board.z0 + D.board.z1 ) / 2, 2 * D.board.half, D.board.top - D.board.bot, D.board.z1 - D.board.z0, 0.002 ) );
		// bottom pan
		db.add( 'shroud', boxAt( 0, 0.071, ( - 0.92 + 0.50 ) / 2, 2 * D.deck.skirtIn + 0.004, 0.006, 1.42, 0.002 ) );
		// lift cross tube + clevis (the lift rod's upper pivot)
		const A = D.lift.A;
		db.add( 'hw', cyl( 0.015, 2 * D.deck.skirtIn, { seg: 24 } ), stand( V( - D.deck.skirtIn, A[ 0 ], A[ 1 ] ), X ) );
		for ( const s of SIDES ) db.add( 'hw', boxAt( s * 0.022, A[ 0 ] - 0.004, A[ 1 ], 0.006, 0.05, 0.04, 0.002 ) );

		// ---- motor hood: upper block, front apron (vent slots), backing, top panel, inlet
		const H = D.hood;
		db.add( 'shroud', slabX( [ [ H.lip, B.top + 0.0058 ], [ H.lip, 0.219 ], [ 0.69, H.top ], [ 0.99, H.top ], [ H.front, 0.252 ], [ H.front, H.blockBot ], [ H.inner, H.blockBot ], [ H.inner, B.top + 0.0058 ] ], [ 0.002, 0.012, 0.06, 0.05, 0.04, 0.004, 0.004, 0.003 ], - H.half, H.half, 0.006, 10 ) );
		const slots = [ [ rect( - 0.30, 0.114, 0.30, 0.134 ), 0.007 ], [ rect( - 0.30, 0.076, 0.17, 0.096 ), 0.007 ] ];
		db.add( 'shroud', slabZ( rect( - H.half, H.apronBot, H.half, H.blockBot + 0.012 ), [ 0.02, 0.02, 0.004, 0.004 ], H.front - 0.01, H.front, 0.0025, slots, 8 ) );
		db.add( 'vent', boxAt( 0, 0.105, H.front - 0.016, 0.62, 0.075, 0.004, 0.001 ) );
		db.add( 'shroud2', slabY( rect( - 0.29, 0.71, 0.29, 0.965 ), 0.035, H.top - 0.0005, H.top + 0.0016, 0.0008 ) );
		db.add( 'plastic', boxAt( 0.25, 0.062, H.front + 0.0015, 0.044, 0.03, 0.006, 0.002 ) ); // power inlet

		// ---- drive motor (under the hood, visible at incline from the front) + pulleys + drive belt
		const mz = 0.865, my = 0.095;
		db.add( 'shroud2', cyl( 0.05, 0.22, { chamfer: 0.006 } ), stand( V( 0.07, my, mz ), X ) );
		for ( let k = 0; k < 8; k ++ ) db.add( 'shroud2', boxAt( 0.10 + k * 0.022, my, mz, 0.004, 0.108, 0.108, 0.0015 ) );
		db.add( 'hw', cyl( 0.03, 0.022 ), stand( V( 0.296, my, mz ), X ) );
		db.add( 'hw', cyl( 0.05, 0.022 ), stand( V( 0.284, R.y, R.zFront ), X ) );
		const t1 = V( 0.296 + 0.011, R.y + 0.05, R.zFront ), t2 = V( 0.307, my + 0.03, mz );
		const b1 = V( 0.307, R.y - 0.05, R.zFront ), b2 = V( 0.307, my - 0.03, mz );
		for ( const [ a, b ] of [ [ t1, t2 ], [ b1, b2 ] ] ) db.add( 'rubber', prism( G.roundedRectShape( 0.016, 0.004, 0.0015 ), a, b, X, 0.0008 ) );

	}

	// ---- rollers (crowned, hidden) as their own groups so they can turn
	const rollers = [];
	for ( const [ name, zr ] of [ [ 'roller-rear', R.zRear ], [ 'roller-front', R.zFront ] ] ) {

		const g = new THREE.Group();
		g.name = name;
		g.position.set( 0, R.y, zr );
		const rb = new PartBin();
		const h = R.half, r = R.r, c = 0.0006;
		rb.add( 'hw', lathe( [ [ 0.0001, - h ], [ r - 0.004, - h ], [ r - c, - h + 0.004 ], [ r - c, - h * 0.5 ], [ r, 0 ], [ r - c, h * 0.5 ], [ r - c, h - 0.004 ], [ r - 0.004, h ], [ 0.0001, h ] ].reverse(), 48 ), new THREE.Matrix4().makeRotationZ( - Math.PI / 2 ) );
		rb.add( 'hw', cyl( R.shaftR, 2 * ( 0.335 ), { seg: 16 } ), stand( V( - 0.335, 0, 0 ), X ) );
		// end hub bolts (6 per end): turn with the roller
		for ( const s of SIDES ) for ( let k = 0; k < 6; k ++ ) {

			const a = k * Math.PI / 3;
			rb.add( 'hw', cyl( 0.0035, 0.003, { seg: 10 } ), stand( V( s * h, Math.cos( a ) * 0.026, Math.sin( a ) * 0.026 ), V( s, 0, 0 ) ) );

		}

		put( g, rb, name );
		deckBody.add( g );
		rollers.push( g );

	}

	// ---- running belt: N - 1 instanced segments + the splice segment (one per loop)
	const beltG = new THREE.Group();
	beltG.name = 'belt';
	deckBody.add( beltG );
	// two instanced meshes over the same N - 1 segments: flat ones on the runs, ones bent to the roller
	// radius on the arcs (smooth normals: no facets where the belt wraps); the unused copy of each
	// segment is scaled to zero
	const belts = [ [ 'belt (flat segments)', new THREE.BoxGeometry( B.width, B.t, B.pitch, 1, 1, 1 ) ], [ 'belt (wrap segments)', bentSegment( B.width, B.t, B.pitch, B.rm ) ] ].map( ( [ name, geo ] ) => {

		const im = new THREE.InstancedMesh( geo, undefined, B.count - 1 );
		im.name = name;
		im.frustumCulled = false;
		finishTag( im, 'belt', { seed: 1 } );
		im.castShadow = im.receiveShadow = true;
		beltG.add( im );
		return im;

	} );
	const [ belt, beltWrap ] = belts;
	let splice;
	{

		const sb = new PartBin();
		sb.add( 'belt', new THREE.BoxGeometry( B.width, B.t, B.pitch ) );
		// finger splice: raised zig-zag across the belt
		const teeth = 11, amp = 0.0045, w = B.width - 0.01;
		for ( let k = 0; k < teeth * 2; k ++ ) {

			const xa = - w / 2 + ( k / ( teeth * 2 ) ) * w, xb = - w / 2 + ( ( k + 1 ) / ( teeth * 2 ) ) * w;
			const za = k % 2 ? amp : - amp, zb = k % 2 ? - amp : amp;
			sb.add( 'belt', prism( G.roundedRectShape( 0.0022, 0.0009, 0.0003 ), V( xa, B.t / 2 + 0.0002, za ), V( xb, B.t / 2 + 0.0002, zb ), Y, 0.0002, 2 ) );

		}

		splice = sb.meshes( 'belt splice', TAGS )[ 0 ];
		splice.name = 'belt (splice)';
		beltG.add( splice );

	}

	// procedural woven belt surface that scrolls with the belt (belt-texture.js)
	const beltFx = setupBeltTexture( { meshes: { flat: belt, wrap: beltWrap, splice }, pitch: B.pitch, rm: B.rm, loop: B.loop } );

	put( deckBody, db, 'deck' );

	// =============================================================================== BASE
	const bb = new PartBin();
	{

		const PD = D.pod;
		for ( const s of SIDES ) {

			bb.add( 'shroud', slabX( [ [ PD.z0, PD.bot ], [ PD.z0, PD.top - 0.02 ], [ PD.z0 + 0.04, PD.top ], [ 0.985, PD.top ], [ D.zF, PD.top - 0.05 ], [ D.zF, PD.notchY ], [ PD.notchZ, PD.notchY ], [ PD.notchZ, PD.bot ] ], [ 0.008, 0.02, 0.03, 0.05, 0.03, 0.006, 0.006, 0.004 ], s * PD.xIn, s * PD.xOut, 0.006, 10 ) );
			// pod top recess ring around the upright collar seat + side screw covers
			for ( const zz of [ 0.68, 0.94 ] ) bb.add( 'plastic', cyl( 0.007, 0.0015, { seg: 16 } ), stand( V( s * ( PD.xOut - 0.0016 ), 0.20, zz ), V( s, 0, 0 ) ) );
			// transport wheel under the pod nose + axle
			const wx = s * 0.415, wz = 0.99, wy = 0.034, wr = 0.028;
			bb.add( 'rubber', lathe( [ [ 0.018, - 0.011 ], [ wr - 0.004, - 0.011 ], [ wr, - 0.006 ], [ wr, 0.006 ], [ wr - 0.004, 0.011 ], [ 0.018, 0.011 ] ].reverse(), 32 ), stand( V( wx, wy, wz ), X ) );
			bb.add( 'plastic', lathe( [ [ 0.005, - 0.012 ], [ 0.018, - 0.012 ], [ 0.018, 0.012 ], [ 0.005, 0.012 ] ].reverse(), 24 ), stand( V( wx, wy, wz ), X ) );
			bb.add( 'hw', cyl( 0.005, 0.07, { seg: 12 } ), stand( V( wx - 0.035, wy, wz ), X ) );
			for ( const dx of [ - 0.03, 0.03 ] ) bb.add( 'shroud', boxAt( wx + dx, ( wy + PD.notchY ) / 2 + 0.004, wz, 0.004, PD.notchY - wy + 0.004, 0.03, 0.0015 ) );
			// levelling foot under the pod
			const fz = 0.70;
			bb.add( 'rubber', lathe( [ [ 0.0001, 0 ], [ 0.022, 0 ], [ 0.024, 0.003 ], [ 0.022, 0.009 ], [ 0.0001, 0.009 ] ].reverse(), 32 ), stand( V( wx, 0, fz ), Y ) );
			bb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 0.019, height: 0.006, boreRadius: 0.0063 } ), stand( V( wx, 0.009, fz ), Y ) );
			bb.add( 'hw', cyl( 0.006, PD.bot + 0.01 - 0.009, { seg: 14 } ), stand( V( wx, 0.009, fz ), Y ) );
			// rear foot pad + socket cup (the deck's swivel ball sits in it)
			const rx = s * 0.30;
			bb.add( 'rubber', lathe( [ [ 0.0001, 0 ], [ 0.026, 0 ], [ 0.028, 0.004 ], [ 0.025, 0.011 ], [ 0.0001, 0.011 ] ].reverse(), 32 ), stand( V( rx, 0, D.pivot.z ), Y ) );
			bb.add( 'hw', lathe( [ [ 0.006, 0.011 ], [ 0.016, 0.011 ], [ 0.016, 0.019 ], [ 0.0105, 0.0245 ], [ 0.006, 0.0245 ] ].reverse(), 28 ), stand( V( rx, 0, D.pivot.z ), Y ) );

		}

		// floor crossmember between the pods + lift clevis
		const C = D.cross;
		bb.add( 'shroud', boxAt( 0, ( C.bot + C.top ) / 2, ( C.z0 + C.z1 ) / 2, 2 * D.pod.xIn + 0.02, C.top - C.bot, C.z1 - C.z0, 0.003 ) );
		const Bp = D.lift.B;
		for ( const s of SIDES ) bb.add( 'hw', boxAt( s * 0.051, ( C.top + Bp[ 0 ] + 0.012 ) / 2, Bp[ 1 ], 0.006, Bp[ 0 ] + 0.012 - C.top, 0.04, 0.002 ) );
		bb.add( 'hw', cyl( 0.006, 0.112, { seg: 14 } ), stand( V( - 0.056, Bp[ 0 ], Bp[ 1 ] ), X ) );

	}

	put( base, bb, 'base' );

	// =============================================================================== LIFT (screw jack)
	{

		const L = D.lift;
		const tb = new PartBin();
		tb.add( 'hw', G.createSleeveGeometry( { radius: L.tubeR, innerRadius: L.rodR + 0.002, length: L.tubeLen - 0.03, chamfer: 0.001, center: false, segments: 28 } ), new THREE.Matrix4().makeTranslation( 0, 0.03, 0 ) );
		tb.add( 'shroud', cyl( 0.03, 0.09, { chamfer: 0.004 } ), stand( V( - 0.045, 0, 0 ), X ) ); // gear motor across the pivot
		tb.add( 'shroud', boxAt( 0, 0.03, 0, 0.05, 0.03, 0.05, 0.004 ) );
		put( liftTube, tb, 'lift tube' );
		const rb2 = new PartBin();
		rb2.add( 'metal', cyl( L.rodR, L.rodLen - 0.025, { seg: 20 } ), new THREE.Matrix4().makeTranslation( 0, 0.025, 0 ) );
		rb2.add( 'hw', boxAt( 0, 0.012, 0, 0.034, 0.03, 0.03, 0.003 ) ); // rod-end clevis block
		put( liftRod, rb2, 'lift rod' );

	}

	// =============================================================================== UPRIGHTS + ARCH
	const ub = new PartBin();
	const U = D.upright, AR = D.arch;
	const uDir = V( 0, Math.cos( U.lean * D2R ), - Math.sin( U.lean * D2R ) );
	const uAt = ( x, y ) => V( x, y, U.z0 - ( y - U.y0 ) * Math.tan( U.lean * D2R ) );
	{

		for ( const s of SIDES ) {

			const x = s * U.x;
			ub.add( 'frame', prism( G.roundedRectShape( U.w, U.d, U.r, 8 ), uAt( x, U.y0 ), uAt( x, U.y1 ), X, 0.0, 8 ) );
			// base collar and top collar (moulded)
			const xc = s * ( U.x + 0.0005 ); // collars: wider in Z, only 2 mm in X (they must clear the tilting hood)
			ub.add( 'shroud', prism( G.roundedRectShape( U.w + 0.004, U.d + 0.018, U.r + 0.004, 8 ), uAt( xc, D.pod.top - 0.004 ), uAt( xc, D.pod.top + 0.034 ), X, 0.004, 8 ) );
			ub.add( 'shroud', prism( G.roundedRectShape( U.w + 0.004, U.d + 0.016, U.r + 0.004, 8 ), uAt( xc, AR.lowBot - 0.026 ), uAt( xc, AR.lowBot + 0.01 ), X, 0.004, 8 ) );
			// cable channel strip on the upright's rear face
			ub.add( 'shroud2', prism( G.roundedRectShape( 0.022, 0.004, 0.0015 ), uAt( x, D.pod.top + 0.05 ).addScaledVector( V( 0, Math.sin( U.lean * D2R ), Math.cos( U.lean * D2R ) ), - U.d / 2 - 0.0012 ), uAt( x, AR.lowBot - 0.04 ).addScaledVector( V( 0, Math.sin( U.lean * D2R ), Math.cos( U.lean * D2R ) ), - U.d / 2 - 0.0012 ), X, 0.0008 ) );
			// arch end accent disc
			ub.add( 'accent', lathe( [ [ 0.0001, 0 ], [ 0.025, 0 ], [ 0.026, 0.0012 ], [ 0.025, 0.003 ], [ 0.0001, 0.003 ] ].reverse(), 40 ), stand( V( s * ( AR.half - 0.0005 ), 1.035, 0.635 ), V( s, 0, 0 ) ) );

		}

		// arch: top layer (crossbar + handrail arms, cup-holder hole) and the deeper crossbar under it
		const h = AR.half, ai = AR.armIn;
		const cup = [ 0.27, 0.635, 0.0402 ];
		ub.add( 'shroud', slabY( [ [ - h, AR.zFront ], [ h, AR.zFront ], [ h, AR.armEnd ], [ ai, AR.armEnd ], [ ai, AR.zBack ], [ - ai, AR.zBack ], [ - ai, AR.armEnd ], [ - h, AR.armEnd ] ], [ 0.07, 0.07, 0.045, 0.045, 0.05, 0.05, 0.045, 0.045 ], AR.bot, AR.top, 0.016, [ cup ], 10 ) );
		ub.add( 'shroud', slabX( [ [ AR.lowZ0, AR.bot + 0.004 ], [ AR.lowZ0 + 0.02, AR.lowBot ], [ AR.zFront - 0.05, AR.lowBot ], [ AR.zFront - 0.004, AR.bot + 0.004 ] ], [ 0.003, 0.03, 0.04, 0.003 ], - h + 0.03, h - 0.03, 0.012, 10 ) );
		// handrail arm undersides: sloped lower shells
		for ( const s of SIDES ) ub.add( 'shroud2', slabX( [ [ AR.armEnd + 0.03, AR.bot + 0.003 ], [ AR.armEnd + 0.10, AR.bot - 0.022 ], [ AR.lowZ0 + 0.02, AR.lowBot + 0.012 ], [ AR.lowZ0 + 0.06, AR.bot + 0.003 ] ], [ 0.003, 0.03, 0.03, 0.003 ], s * ( ai + 0.01 ), s * ( h - 0.008 ), 0.008, 8 ) );
		// console pod on the arch (e-stop, quick keys, stalk socket)
		const Q = D.pod2;
		ub.add( 'shroud2', slabY( rect( - Q.half, Q.z0, Q.half, Q.z1 ), [ 0.035, 0.035, 0.03, 0.03 ], AR.top - 0.004, Q.top, 0.006 ) );
		// e-stop: black boss + red pad, lanyard cord with a clip
		ub.add( 'shroud', boxAt( 0, Q.top + 0.003, 0.588, 0.088, 0.008, 0.052, 0.003 ) );
		ub.add( 'signal', boxAt( 0, Q.top + 0.0105, 0.588, 0.076, 0.009, 0.044, 0.0035 ) );
		const cord = [ [ 0.012, Q.top + 0.012, 0.566 ], [ 0.013, Q.top + 0.004, 0.556 ], [ 0.014, AR.top + 0.003, 0.53 ], [ 0.015, AR.top + 0.002, 0.508 ], [ 0.017, AR.top - 0.008, 0.4955 ], [ 0.019, 1.06, 0.4935 ], [ 0.024, 1.0, 0.4945 ], [ 0.033, 0.975, 0.4955 ], [ 0.045, 0.99, 0.495 ], [ 0.05, 1.04, 0.494 ], [ 0.048, 1.08, 0.4955 ], [ 0.045, AR.top - 0.005, 0.4975 ] ].map( ( a ) => V( ...a ) );
		ub.add( 'rubber', roundTubeGeometry( new THREE.CatmullRomCurve3( cord ).getPoints( 90 ), 0.002, 10 ) );
		ub.add( 'plastic', boxAt( 0.035, 0.972, 0.4935, 0.016, 0.03, 0.008, 0.002 ) );
		// quick keys (raised, blank) either side of the e-stop
		for ( const s of SIDES ) for ( const kx of [ 0.062, 0.087, 0.112 ] ) ub.add( 'plastic', boxAt( s * kx, Q.top + 0.0025, 0.6, 0.019, 0.005, 0.019, 0.002 ) );
		// cup holder: chrome ring, cup liner + bottom
		ub.add( 'metal', lathe( [ [ cup[ 2 ] - 0.002, AR.top - 0.002 ], [ 0.047, AR.top - 0.001 ], [ 0.048, AR.top + 0.002 ], [ 0.046, AR.top + 0.0045 ], [ cup[ 2 ] - 0.001, AR.top + 0.004 ] ].reverse(), 48 ), stand( V( cup[ 0 ], 0, cup[ 1 ] ), Y ) );
		ub.add( 'shroud', G.createSleeveGeometry( { radius: cup[ 2 ] + 0.0005, innerRadius: cup[ 2 ] - 0.0025, length: 0.095, chamfer: 0.0003, center: false, segments: 40 } ), new THREE.Matrix4().makeTranslation( cup[ 0 ], AR.top - 0.094, cup[ 1 ] ) );
		ub.add( 'shroud', cyl( cup[ 2 ], 0.004, { seg: 40 } ), new THREE.Matrix4().makeTranslation( cup[ 0 ], AR.top - 0.094, cup[ 1 ] ) );
		// speed handle (between the e-stop and the cup holder, as on the reference): chrome stalk, rubber
		// grip, head with two blank rocker keys
		for ( const s of [ 1 ] ) {

			const p0 = V( s * 0.155, AR.top - 0.01, 0.575 ), p1 = V( s * 0.155, 1.185, 0.505 );
			const dir = p1.clone().sub( p0 ).normalize();
			ub.add( 'shroud', cyl( 0.02, 0.014, { chamfer: 0.003 } ), stand( V( s * 0.155, AR.top - 0.002, 0.575 ), Y ) );
			ub.add( 'metal', roundTubeGeometry( [ p0, p1 ], 0.0105, 20 ) );
			const p2 = p1.clone().addScaledVector( dir, 0.068 );
			ub.add( 'rubber', roundTubeGeometry( [ p1.clone().addScaledVector( dir, - 0.004 ), p2 ], 0.0155, 24 ) );
			const p3 = p2.clone().addScaledVector( dir, 0.058 );
			ub.add( 'shroud', prism( G.roundedRectShape( 0.036, 0.03, 0.011, 6 ), p2.clone().addScaledVector( dir, - 0.006 ), p3, X, 0.006 ) );
			const v = new THREE.Vector3().crossVectors( dir, X );
			const mid = p2.clone().add( p3 ).multiplyScalar( 0.5 ).addScaledVector( dir, 0.003 );
			for ( const k of [ - 1, 1 ] ) {

				const g = bbox( null, 0.024, 0.02, 0.005, 0.0022 );
				g.applyMatrix4( new THREE.Matrix4().makeBasis( X, dir, v.clone().negate() ).setPosition( mid.clone().addScaledVector( dir, k * 0.0125 ).addScaledVector( v, 0.015 ) ) );
				ub.add( 'plastic', g );

			}

		}

		// front grab bars: angled up toward the runner, rubber covered, end caps, bosses
		for ( const s of SIDES ) {

			const g0 = V( s * 0.30, AR.top - 0.012, 0.555 ), g1 = V( s * 0.235, 1.19, 0.27 );
			const dir = g1.clone().sub( g0 ).normalize();
			ub.add( 'shroud', cyl( 0.026, 0.04, { chamfer: 0.004 } ), stand( g0.clone().addScaledVector( dir, - 0.005 ), dir ) );
			addRoundBar( ub, 'rubber', [ g0, g1 ], { radius: 0.0165, caps: { end: true }, capKey: 'plastic', bend: 0 } );
			// contact heart-rate sensor: a stainless sleeve on the grip, with a thin rubber ring each side
			const L0 = g1.distanceTo( g0 );
			const at = ( f ) => g0.clone().addScaledVector( dir, f * L0 );
			ub.add( 'hw', G.createSleeveGeometry( { radius: 0.0177, innerRadius: 0.0158, length: 0.28 * L0, chamfer: 0.0007, center: false, segments: 32 } ), stand( at( 0.52 ), dir ) );
			for ( const f of [ 0.515, 0.805 ] ) ub.add( 'rubber', cyl( 0.0183, 0.0045, { chamfer: 0.0012, seg: 28 } ), stand( at( f ).addScaledVector( dir, - 0.00225 ), dir ) );

		}

	}

	put( uprights, ub, 'uprights' );

	// =============================================================================== CONSOLE
	{

		const C = D.console, t = C.tilt * D2R;
		const vU = V( 0, Math.cos( t ), Math.sin( t ) ); // screen up
		const nB = new THREE.Vector3().crossVectors( X, vU ); // toward the back of the screen (+Z, down)
		const housing = ( c ) => slab( rPath( rect( - C.w / 2, - C.h / 2, C.w / 2, C.h / 2 ), 0.024 ), X, vU, c, C.d, 0.011, 8 );
		const probe = housing( V( 0, 0, C.z ) );
		probe.computeBoundingBox();
		const cy = D.overall.height - probe.boundingBox.max.y;
		probe.dispose();
		const c = V( 0, cy, C.z );
		const cb = new PartBin();
		cb.add( 'shroud', housing( c ) );
		cb.add( 'screen', slab( rPath( rect( - 0.226, - 0.128, 0.226, 0.132 ), 0.008 ), X, vU, c.clone().addScaledVector( nB, - C.d / 2 - 0.0004 ), 0.002, 0.0006 ) );
		for ( const bx of [ - 0.03, 0.03 ] ) cb.add( 'plastic', cyl( 0.0048, 0.002, { chamfer: 0.0006, seg: 20 } ), stand( c.clone().addScaledVector( vU, - 0.1425 ).addScaledVector( X, bx ).addScaledVector( nB, - C.d / 2 + 0.0004 ), nB.clone().negate() ) );
		// back cover, mount block, stalk to the arch pod
		cb.add( 'shroud2', slab( rPath( rect( - 0.18, - 0.11, 0.18, 0.10 ), 0.04 ), X, vU, c.clone().addScaledVector( nB, C.d / 2 + 0.012 ), 0.03, 0.011, 8 ) );
		const mount = c.clone().addScaledVector( nB, C.d / 2 + 0.03 ).addScaledVector( vU, - 0.04 );
		cb.add( 'shroud', slab( rPath( rect( - 0.05, - 0.045, 0.05, 0.045 ), 0.012 ), X, vU, mount, 0.03, 0.006 ) );
		const s0 = V( 0, D.pod2.top - 0.006, 0.72 ), s1 = mount.clone().addScaledVector( nB, 0.006 );
		cb.add( 'shroud', prism( G.roundedRectShape( 0.075, 0.05, 0.02, 6 ), s0, s1, X, 0.004 ) );
		cb.add( 'shroud2', prism( G.roundedRectShape( 0.095, 0.07, 0.028, 6 ), s0.clone().addScaledVector( Y, - 0.002 ), s0.clone().addScaledVector( s1.clone().sub( s0 ).normalize(), 0.03 ), X, 0.005 ) );
		put( consoleG, cb, 'console' );

	}

	root.traverse( ( m ) => {

		if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

	} );

	// =============================================================================== live state
	const st = { speed: 6, beltPhase: 0, incline: 0, motionBlur: 'auto', moving: false };
	// belt motion blur (smear along the belt = speed x 0.5 shutter / 60 fps): 'auto' engages once the
	// speed or belt phase is changed live (the belt is running); stills keep the crisp grain
	const beltBlur = () => beltFx.update( st.motionBlur === 'on' || ( st.motionBlur === 'auto' && st.moving ) ? st.speed * MPH * 0.5 / 60 : 0 );
	const M = new THREE.Matrix4(), sP = V(), sQ = new THREE.Quaternion(), sS = V(), ZERO = new THREE.Matrix4().makeScale( 0, 0, 0 );
	const Lt = R.zFront - R.zRear, La = Math.PI * B.rm;
	const onArc = ( sc ) => {

		const q = ( ( sc % B.loop ) + B.loop ) % B.loop;
		return ( q >= Lt && q < Lt + La ) || q >= 2 * Lt + La;

	};
	const A0 = V( 0, D.lift.A[ 0 ], D.lift.A[ 1 ] ), Bw = V( 0, D.lift.B[ 0 ], D.lift.B[ 1 ] );
	liftTube.position.copy( Bw );
	const frontRef = V( 0, D.hood.top, D.hood.front ); // hood front-top edge, for the rise report
	const report = () => {

		const ang = Math.atan( st.incline / 100 );
		const rise = frontRef.clone().sub( P ).applyAxisAngle( X, - ang ).add( P ).y - frontRef.y;
		root.userData.state = { speed: st.speed, beltPhase: st.beltPhase, incline: st.incline, angle: ang / D2R, beltSpeed: st.speed * MPH, frontRise: rise };
		return root.userData.state;

	};

	const setBeltPhase = ( p ) => {

		p = Number( p );
		if ( ! Number.isFinite( p ) ) p = 0;
		if ( p !== st.beltPhase ) st.moving = true;
		st.beltPhase = p;
		beltBlur();
		const off = p * B.loop;
		for ( let i = 0; i < B.count; i ++ ) {

			const sc = i * B.pitch + off;
			beltMatrix( sc, M );
			if ( i === 0 ) {

				M.decompose( sP, sQ, sS );
				splice.position.copy( sP );
				splice.quaternion.copy( sQ );

			} else {

				const arc = onArc( sc );
				belt.setMatrixAt( i - 1, arc ? ZERO : M );
				beltWrap.setMatrixAt( i - 1, arc ? M : ZERO );

			}

		}

		belt.instanceMatrix.needsUpdate = true;
		beltWrap.instanceMatrix.needsUpdate = true;
		// rollers: the belt top runs toward -Z, so they turn negatively about +X
		const a = - 2 * Math.PI * ROLLER_REVS * p;
		for ( const r of rollers ) r.rotation.x = a;
		return report();

	};

	const setIncline = ( pct ) => {

		pct = THREE.MathUtils.clamp( Number( pct ) || 0, 0, 15 );
		st.incline = pct;
		const ang = Math.atan( pct / 100 );
		deck.rotation.x = - ang;
		// lift: tube points from its clevis (B, fixed) at the rod clevis (A, on the deck); rod back at B
		const A = A0.clone().sub( P ).applyAxisAngle( X, - ang ).add( P );
		const d = A.clone().sub( Bw ).normalize();
		liftTube.quaternion.setFromUnitVectors( Y, d );
		liftRod.position.copy( A );
		liftRod.quaternion.setFromUnitVectors( Y, d.clone().negate() );
		root.userData.lift = { A, B: Bw.clone(), length: A.distanceTo( Bw ), overlap: D.lift.tubeLen + D.lift.rodLen - A.distanceTo( Bw ) };
		return report();

	};

	const setSpeed = ( v ) => {

		v = Number( v );
		const sp = THREE.MathUtils.clamp( Number.isFinite( v ) ? v : 6, 0.5, 14 );
		if ( sp !== st.speed ) st.moving = true;
		st.speed = sp;
		beltBlur();
		return report();

	};

	root.userData.setBeltPhase = setBeltPhase;
	root.userData.setIncline = setIncline;
	root.userData.setSpeed = setSpeed;
	st.motionBlur = o.motionBlur === true || o.motionBlur === 'on' ? 'on' : o.motionBlur === false || o.motionBlur === 'off' ? 'off' : 'auto';
	setSpeed( o.speed );
	setBeltPhase( o.beltPhase );
	setIncline( o.incline );
	st.moving = false; // the build itself is not motion
	beltBlur();
	root.userData.setMotionBlur = ( mode ) => {

		st.motionBlur = mode === true || mode === 'on' ? 'on' : mode === false || mode === 'off' ? 'off' : 'auto';
		beltBlur();
		return report();

	};

	root.userData.beltTexture = beltFx;

	root.userData.dims = D;
	root.userData.belt = {
		length: B.loop, count: B.count, pitch: B.pitch, rollerRevs: ROLLER_REVS, instanced: belts, splice, frame: beltFrame,
		/** current matrix (deck-body space) of segment i: 0 = the splice */
		segmentMatrix: ( i, target = new THREE.Matrix4() ) => {

			if ( i === 0 ) return target.compose( splice.position, splice.quaternion, splice.scale );
			belt.getMatrixAt( i - 1, target );
			if ( Math.abs( target.determinant() ) < 1e-12 ) beltWrap.getMatrixAt( i - 1, target );
			return target;

		},
	};
	root.userData.parts = { base, deck, deckBody, uprights, console: consoleG, liftTube, liftRod, rollers, belt: beltG };
	root.userData.pivot = P.clone();
	root.userData.options = { ...o };
	return initFinish( root, meta, options.finish );

}
