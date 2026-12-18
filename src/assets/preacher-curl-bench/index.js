// Seated preacher curl bench, in the style of a commercial seated arm curl.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// FRONT (+Z) is the bar side; the lifter sits at the back (-Z) and faces it. Two side frames of 1.5"x3"
// tube: a raked upright, a straight raked front leg, a swept rear leg, a base rail, and a level bar rail
// with a catch strip, an end stop and a ribbed guard on the upright. Bolted cross tubes join them: two at
// the base, one under the arm pad. The seat rides on the centre post: two side plates carry a roller, a
// sleeve and a ball-lock pin that bite into a serrated strip.
//
// Finish slots: frame, metal (seat roller + pin), hardware, upholstery, rubber, plastic.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath } from '../_shared/swept-tube.js';
import { I, T11, D2R, V, X, Y, Z, basis, onSurface, alongAxis, Bin, createMakers, finishSpec } from './kit.js';
import { roundedOutline, insetOutline, armPadShell, seatPadShell } from './pads.js';
import meta from './meta.json';

/** Real-world dimensions in INCHES (the maker's unit), sources in Lines are z = z0 + k * y. */
export const DIM = {
	width: 34, depth: 38, height: 42, catchTop: 23.5, // SOURCE
	a: 1.5, b: 3,
	frameX: 14.15, // side frame centre
	upright: { front: 7.29, k: - 0.1873, top: 39.12, bolts: [ 35.04, 30.9 ] },
	frontLeg: { front: 18.65, k: - 0.1753 },
	rearLeg: { back: - 18.65, k: 0.2316, corner: [ 21.38, - 12.16 ], rise: 26.3, R: 14 }, // corner = [ y, z ] of the bend
	foot: { w: 5.5, d: 3.0, t: 0.375, hole: 0.28, holeX: 2.05 },
	railY: 1.95,
	barRail: { top: 23.25, end: 18.03, strip: 1.25 },
	stop: { w: 1.75, y0: 20.15, y1: 24.9, t: 0.375 },
	guard: { y0: 23.55, y1: 26.05, w: 1.3, t: 0.27 },
	barZ: 13.0, // where the bar lies
	cross: { y: 1.85, z: [ - 4.1, 9.6 ], bolt: [ - 1.75, 7.5 ], plate: [ [ - 6.0, - 1.0 ], [ 6.8, 11.6 ] ], ep: 0.375 },
	padCross: { y: 36.25, z: - 1.4, d: 2, h: 1, plate0: 30.05 },
	armPad: { angle: 40, half: 3.83, r: 1.28, z: - 0.22, w: 22.8, recess: 0.75 }, // SOURCE 40 deg
	post: { z0: - 3.83, k: 0.0509, w: 2, d: 1.5, plateT: 0.25 },
	strip: { s0: 14.8, s1: 29.55, t: 0.375, bolts: [ 15.38, 29.0 ], groove0: 16.15, pitch: 0.6, n: 19, R: 0.27, depth: 0.1 },
	carriage: { x: 1.06, t: 0.25, sleeve: 0.6, roller: 1.65, rollerR: 0.45, sleeveR: 0.25, pinR: 0.1875 },
	seat: { tilt: 8.2, y: 18.55, z: - 15.6, back: - 16.95, len: 10.5, rear: 5.35, nose: 2.5, t: 2.05, crown: 0.28, railBack: - 16.9 }, // SOURCE 8.2 deg
	brace: { z: - 15.72, y: 17.19, k: 0.464, bottom: 11.25 },
};

/** Field of small pyramids (nx x ny over w x h, facing +z): the pebbled face of the bar guards. */
function studs( w, h, nx, ny, r ) {

	const pos = [], uv = [], idx = [], a = w / nx / 2, b = h / ny / 2;
	for ( let j = 0; j < ny; j ++ ) for ( let i = 0; i < nx; i ++ ) {

		const x = ( 2 * i + 1 - nx ) * a, y = ( 2 * j + 1 - ny ) * b, c = [ [ x - a, y - b ], [ x + a, y - b ], [ x + a, y + b ], [ x - a, y + b ] ];
		for ( let k = 0; k < 4; k ++ ) {

			const p = c[ k ], q = c[ ( k + 1 ) % 4 ];
			idx.push( pos.length / 3, pos.length / 3 + 1, pos.length / 3 + 2 );
			pos.push( ...p, 0, ...q, 0, x, y, r );
			uv.push( ...p, ...q, x, y );

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	return g;

}

/** Seat positions, 1 = lowest (as shown). The sleeve sits in groove n + 1, the pin in groove n. */
export const SEAT_POSITIONS = DIM.strip.n - 1;

export const DEFAULTS = { seatPosition: 1, wear: 0.1, welds: true, seed: 0 };

/** Profile of the serrated strip's front as [ s, w ] (inches), bottom to top. */
export function groovedEdge() {

	const S = DIM.strip, face = DIM.post.d / 2 + S.t, c = face - S.depth + S.R, half = Math.acos( ( c - face ) / S.R ), out = [];
	for ( let k = 0; k < S.n; k ++ ) for ( let i = 0; i <= 8; i ++ ) {

		const f = - half + 2 * half * i / 8;
		out.push( [ S.groove0 + k * S.pitch + S.R * Math.sin( f ), c - S.R * Math.cos( f ) ] );

	}

	return out;

}

/**
 * @param {object} [options]
 * @param {string|object} [options.finish]  finish spec: preset name, per-slot patch or both
 * @param {THREE.ColorRepresentation} [options.frameColor] shorthand for finish.frame colour
 * @param {THREE.ColorRepresentation} [options.padColor]   shorthand for finish.upholstery colour
 * @param {number} [options.seatPosition=1]  seat height, 1 (lowest) .. SEAT_POSITIONS
 * @param {number} [options.wear=0.1]  powder-coat edge wear 0..1
 * @param {boolean} [options.welds=true] weld beads at welded joints
 * @param {number} [options.seed=0]    varies the procedural surface patterns
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const root = new THREE.Group();
	root.name = 'preacher-curl-bench';
	const sd = o.seed * 17;
	const tags = {
		frame: [ 'frame', { seed: 1 + sd, params: { roughness: 0.46, sheen: 0.45, wear: o.wear } } ],
		bright: [ 'metal', { seed: 2 + sd } ],
		zinc: [ 'hardware', { seed: 4 + sd } ],
		washer: [ 'rubber', { seed: 5 + sd, params: { roughness: 0.5 } } ],
		cap: [ 'plastic', { seed: 6 + sd, params: { roughness: 0.5 } } ],
		strip: [ 'plastic', { seed: 8 + sd } ],
	};
	const D = DIM, P = ( x, y, z ) => V( x * I, y * I, z * I ); // inches -> metres
	const a = D.a * I, b = D.b * I, FX = D.frameX, xo = FX + D.a / 2, xi = FX - D.a / 2;
	const hit = ( p, d, pl ) => p.clone().addScaledVector( d, pl.point.clone().sub( p ).dot( pl.normal ) / d.dot( pl.normal ) );
	const frame = new Bin(), F = createMakers( frame, o );
	const cylinder = ( r, len, chamfer = 0.02 ) => G.createChamferedCylinderGeometry( { radius: r * I, length: len * I, chamfer: chamfer * I, center: true, segments: 28 } );

	// ===================================================================================
	// Side frames
	// ===================================================================================
	const floor = { point: P( 0, D.foot.t, 0 ), normal: Y };
	const raked = ( edge, k, half ) => ( { // a straight raked tube: centre line, axis (up) and forward normal
		z: ( y ) => edge + half * Math.hypot( 1, k ) + k * y,
		axis: V( 0, 1, k ).normalize(),
		n: V( 0, - k, 1 ).normalize(),
	} );
	const UP = raked( D.upright.front, D.upright.k, - D.b / 2 );
	const FL = raked( D.frontLeg.front, D.frontLeg.k, - D.b / 2 );
	const RL = raked( D.rearLeg.back, D.rearLeg.k, D.b / 2 );
	const faceOf = ( L, x, y, side ) => ( { point: P( x, y, L.z( y ) ).addScaledVector( L.n, side * b / 2 ), normal: L.n.clone() } );
	const base = { top: D.railY + D.b / 2, under: D.railY - D.b / 2 };
	const bar = { top: D.barRail.top, y: D.barRail.top - D.b / 2, under: D.barRail.top - D.b };

	function footPlate( x, z ) {

		const shape = G.roundedRectShape( D.foot.w * I, D.foot.d * I, 0.0035, 4 );
		for ( const s of [ - 1, 1 ] ) shape.holes.push( G.circlePath( D.foot.hole * I, s * D.foot.holeX * I, 0 ) );
		const g = G.createPlateGeometry( shape, { thickness: D.foot.t * I, bevel: 0.0012, bevelSegments: 2, curveSegments: 14 } );
		frame.add( 'frame', g.rotateX( Math.PI / 2 ), new THREE.Matrix4().makeTranslation( x * I, D.foot.t * I / 2, z * I ) );

	}

	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * FX, side = V( sx, 0, 0 );
		const railTop = { point: P( x, base.top, 0 ), normal: Y }, barUnder = { point: P( x, bar.under, 0 ), normal: Y };
		const upFront = faceOf( UP, x, bar.y, 1 ), upBack = faceOf( UP, x, 27, - 1 );

		// upright: from the base rail to its square-cut, capped top
		const u0 = P( x, base.top, UP.z( base.top ) ), u1 = P( x, D.upright.top, UP.z( D.upright.top ) );
		F.member( 'frame', u0, u1, a, b, X, railTop, null );
		F.endCap( u1, UP.axis, X, a, b );
		F.weld( u0, UP.axis, X, a, b, railTop, 0.003 );

		// front leg: from its floor plate to the underside of the bar rail
		const f0 = P( x, D.foot.t, FL.z( D.foot.t ) ), f1 = P( x, bar.under, FL.z( bar.under ) );
		F.member( 'frame', f0, f1, a, b, X, floor, barUnder );
		F.weld( f0, FL.axis, X, a, b, floor, 0.0032 );
		F.weld( f1, FL.axis, X, a, b, barUnder, 0.0028 );

		// rear leg: leans forward, then one long bend up into the back of the upright
		const r0 = P( x, D.foot.t, RL.z( D.foot.t ) ), corner = P( x, ...D.rearLeg.corner );
		const rise = V( 0, Math.sin( D.rearLeg.rise * D2R ), Math.cos( D.rearLeg.rise * D2R ) ), r1 = hit( corner, rise, upBack );
		frame.add( 'frame', createSweptTubeGeometry( { points: bentPath( [ r0, corner, r1 ], D.rearLeg.R * I, 22 ), width: a, depth: b, side: X, cornerSegments: 5, cutStart: floor, cutEnd: upBack } ) );
		F.weld( r0, RL.axis, X, a, b, floor, 0.0032 );
		F.weld( r1, rise, X, a, b, upBack, 0.003 );

		for ( const s of [ - 1, 1 ] ) footPlate( sx * ( D.width - D.foot.w ) / 2, s * ( D.depth - D.foot.d ) / 2 );

		// base rail between the legs
		const cR = faceOf( RL, x, D.railY, 1 ), cF = faceOf( FL, x, D.railY, - 1 );
		F.member( 'frame', P( x, D.railY, RL.z( D.railY ) ), P( x, D.railY, FL.z( D.railY ) ), a, b, X, cR, cF );
		F.weld( P( x, D.railY, 0 ), Z, X, a, b, cR, 0.0028 );
		F.weld( P( x, D.railY, 0 ), Z, X, a, b, cF, 0.0028 );

		// bar rail, its end stop, catch strip and the guard on the upright
		const end = { point: P( x, bar.y, D.barRail.end ), normal: Z };
		F.member( 'frame', P( x, bar.y, UP.z( bar.y ) ), end.point, a, b, X, upFront, end );
		F.weld( P( x, bar.y, 0 ), Z, X, a, b, upFront, 0.0028 );
		F.weld( end.point, Z, X, a, b, end, 0.0026 );
		const ST = D.stop, stop = roundedOutline( [ [ ST.w / 2, ST.y1, 0.14 ], [ - ST.w / 2, ST.y1, 0.14 ], [ - ST.w / 2, ST.y0, 0.14 ], [ ST.w / 2, ST.y0, 0.14 ] ], { arc: 5, step: 9 } ).map( ( [ p, q ] ) => [ p * I, q * I ] );
		F.plate( 'frame', stop, P( x, 0, D.barRail.end ), X, Y, Z, ST.t * I, [], 0.0012 );
		const zs = hit( P( x, D.catchTop, 0 ), Z, upFront ).z + 0.0012, ze = ( D.barRail.end - 0.03 ) * I, st = ( D.catchTop - bar.top ) * I;
		frame.add( 'strip', G.createBevelBoxGeometry( { width: D.barRail.strip * I, height: st, depth: ze - zs, radius: 0.0012 } ), new THREE.Matrix4().makeTranslation( x * I, bar.top * I + st / 2, ( zs + ze ) / 2 ) );
		{

			// moulded block with chamfered ends and a fine pebbled face 
			const q = D.guard, len = ( q.y1 - q.y0 ) / UP.axis.y, foot = faceOf( UP, x, q.y0, 1 ).point, face = q.t - 0.04;
			F.plate( 'strip', [ [ 0, 0 ], [ 0, 0.08 ], [ 0.16, face ], [ len - 0.16, face ], [ len, 0.08 ], [ len, 0 ] ].map( ( [ s, w ] ) => [ s * I, w * I ] ), foot.clone().add( P( - q.w / 2, 0, 0 ) ), UP.axis, UP.n, X, q.w * I, [], 0.001 );
			frame.add( 'strip', studs( ( q.w - 0.1 ) * I, ( len - 0.36 ) * I, 12, 22, 0.04 * I ), basis( foot.clone().addScaledVector( UP.axis, len / 2 * I ).addScaledVector( UP.n, ( face - 0.002 ) * I ), X, UP.axis, UP.n ) );

		}

		// through-bolts: two at the arm-pad cross tube, one at each base cross tube
		for ( const y of D.upright.bolts ) F.bolt( P( sx * xo, y, UP.z( y ) ), side, P( sx * ( xi - D.cross.ep ), y, UP.z( y ) ), { bumper: true, spin: y + sx } );
		for ( const z of D.cross.bolt ) F.bolt( P( sx * xo, D.cross.y, z ), side, P( sx * ( xi - D.cross.ep ), D.cross.y, z ), { bumper: true, spin: z + sx } );

	}

	// ===================================================================================
	// Cross tubes (end plates on the frames' inner faces)
	// ===================================================================================
	const C = D.cross, xEnd = xi - C.ep;
	C.z.forEach( ( z, i ) => {

		F.member( 'frame', P( - xEnd, C.y, z ), P( xEnd, C.y, z ), b, a, Z );
		const [ z0, z1 ] = C.plate[ i ], y0 = base.under + 0.04, y1 = base.top - 0.04;
		for ( const sx of [ - 1, 1 ] ) {

			F.plate( 'frame', [ [ z0, y0 ], [ z1, y0 ], [ z1, y1 ], [ z0, y1 ] ].map( ( [ p, q ] ) => [ p * I, q * I ] ), P( sx * xi, 0, 0 ), Z, Y, V( - sx, 0, 0 ), C.ep * I, [], 0.001 );
			F.weld( P( 0, C.y, z ), X, Z, b, a, { point: P( sx * xEnd, 0, 0 ), normal: X }, 0.0028 );

		}

	} );
	const PC = D.padCross;
	F.member( 'frame', P( - xEnd, PC.y, PC.z ), P( xEnd, PC.y, PC.z ), PC.d * I, PC.h * I, Z );
	for ( const sx of [ - 1, 1 ] ) {

		const y0 = PC.plate0 / UP.axis.y, y1 = ( D.upright.top - 0.06 ) / UP.axis.y, w = 1.49, ch = 0.12;
		const pts = [ [ - w, y0 + ch ], [ - w + ch, y0 ], [ w - ch, y0 ], [ w, y0 + ch ], [ w, y1 ], [ - w, y1 ] ].map( ( [ p, q ] ) => [ p * I, q * I ] );
		F.plate( 'frame', pts, P( sx * xi, 0, UP.z( 0 ) ), UP.n, UP.axis, V( - sx, 0, 0 ), C.ep * I, [], 0.001 );
		F.weld( P( 0, PC.y, PC.z ), X, Z, PC.d * I, PC.h * I, { point: P( sx * xEnd, 0, 0 ), normal: X }, 0.0026 );

	}

	// ===================================================================================
	// Arm pad: 40 deg, rolled top and bottom edges, on two bracket plates
	// ===================================================================================
	const pads = { grain: 1.15, crease: 0.55, sheen: 0.45, wear: 0.3, stitch: { offsets: [ - 0.006 ] } };
	function addMesh( parent, geo, name, slot, opts, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		const m = finishTag( new THREE.Mesh( geo ), slot, opts );
		m.name = name;
		m.castShadow = m.receiveShadow = true;
		parent.add( m );
		return m;

	}

	const AP = D.armPad, s40 = Math.sin( AP.angle * D2R ), c40 = Math.cos( AP.angle * D2R );
	const tA = V( 0, - s40, c40 ), nA = V( 0, c40, s40 ); // down the slope, out of the cushion
	const mid = P( 0, D.height - AP.r - 0.055 - AP.half * s40, AP.z ); // the piping on the top roll peaks at the published 42 in
	const onPad = ( t, n, x = 0 ) => mid.clone().addScaledVector( tA, t * I ).addScaledVector( nA, n * I ).add( P( x, 0, 0 ) );
	{

		const T = AP.half + AP.r, r = AP.r, c = AP.recess;
		const outline = roundedOutline( [
			[ 3.55, - r, 0.6 ], [ T, - r, r - 0.002 ], [ T, r, r - 0.002 ], [ - T, r, r - 0.002 ], [ - T, - r, r - 0.002 ], [ - 3.55, - r, 0.6 ], [ - 3.05, - c, 0.55 ], [ 3.05, - c, 0.55 ],
		].map( ( p ) => p.map( ( v ) => v * I ) ), { arc: 11, step: 0.016 } );
		const shell = armPadShell( { outline, width: AP.w * I, spineHalf: AP.half * I } );
		addMesh( root, shell, 'arm-pad (vinyl)', 'upholstery', { seed: 3 + sd, params: pads }, basis( mid.clone().add( P( AP.w / 2, 0, 0 ) ), tA, nA, V( - 1, 0, 0 ) ) );
		const board = G.createPlateGeometry( G.roundedRectShape( ( AP.w - 1 ) * I, 5.7 * I, 0.006, 4 ), { thickness: 0.45 * I, bevel: 0.0015, bevelSegments: 2 } );
		addMesh( root, board, 'arm-pad (board)', 'rubber', { seed: 23 + sd, params: { roughness: 0.66 } }, basis( onPad( 0, - 0.725 ), V( - 1, 0, 0 ), tA, nA ) );
		const under = - 0.95, pt = 0.25, tubeTop = PC.y + PC.h / 2;
		for ( const x of [ - 5.5, 5.5 ] ) {

			F.plate( 'frame', roundedOutline( [ [ 1, 2.75, 0.2 ], [ - 1, 2.75, 0.2 ], [ - 1, - 2.75, 0.2 ], [ 1, - 2.75, 0.2 ] ], { arc: 4, step: 9 } ).map( ( [ p, q ] ) => [ p * I, q * I ] ), onPad( 0, under, x ), X, tA, nA.clone().negate(), pt * I, [], 0.001 );
			for ( const t of [ - 2.3, 2.3 ] ) F.bolt( onPad( t, under - pt, x ), nA.clone().negate(), null, { spin: t + x } );
			// upstand between the tube and the bracket plate
			const zA = PC.z - PC.d / 2 + 0.15, zB = PC.z + PC.d / 2 - 0.12, yOn = ( z ) => { const p = onPad( 0, under - pt ); return p.y / I - ( z - p.z / I ) * s40 / c40; };
			F.plate( 'frame', [ [ zA, tubeTop ], [ zB, tubeTop ], [ zB, yOn( zB ) ], [ zA, yOn( zA ) ] ].map( ( [ p, q ] ) => [ p * I, q * I ] ), P( x - 0.125, 0, 0 ), Z, Y, X, 0.25 * I, [], 0.0006 );

		}

	}

	// ===================================================================================
	// Centre post: 2.9 deg lean, base plate, serrated front strip, smooth rear strip
	// ===================================================================================
	const PO = D.post, lean = Math.atan( PO.k ), cl = Math.cos( lean ), sl = Math.sin( lean );
	const uP = V( 0, cl, sl ), wP = V( 0, - sl, cl ); // up the post, forward out of it
	const onPost = ( s, w, x = 0 ) => P( x, s * cl - w * sl, PO.z0 + s * sl + w * cl );
	{

		const yb = C.y + D.a / 2, plateTop = { point: P( 0, yb + PO.plateT, 0 ), normal: Y }, tubeUnder = { point: P( 0, PC.y - PC.h / 2, 0 ), normal: Y };
		F.member( 'frame', onPost( 2, 0 ), onPost( 35, 0 ), PO.w * I, PO.d * I, X, plateTop, tubeUnder );
		F.weld( onPost( 0, 0 ), uP, X, PO.w * I, PO.d * I, plateTop, 0.0032 );
		F.weld( onPost( 0, 0 ), uP, X, PO.w * I, PO.d * I, tubeUnder, 0.0026 );
		frame.add( 'frame', G.createBevelBoxGeometry( { width: 6 * I, height: PO.plateT * I, depth: 2.9 * I, radius: 0.0012 } ), new THREE.Matrix4().makeTranslation( 0, ( yb + PO.plateT / 2 ) * I, C.z[ 0 ] * I ) );
		for ( const x of [ - 2.1, 2.1 ] ) F.bolt( P( x, yb - D.a, C.z[ 0 ] ), V( 0, - 1, 0 ), P( x, yb + PO.plateT, C.z[ 0 ] ), { spin: x } );

		// front strip: grooved middle extruded across, flat ends with rounded corners
		const S = D.strip, w0 = PO.d / 2, w1 = w0 + S.t, edge = groovedEdge(), sa = S.groove0 - 0.3, sb = S.groove0 + ( S.n - 1 ) * S.pitch + 0.3;
		const scale = ( l ) => l.map( ( [ p, q ] ) => [ p * I, q * I ] );
		F.plate( 'strip', scale( [ [ sa, w0 ], [ sa, w1 ], ...edge, [ sb, w1 ], [ sb, w0 ] ] ), onPost( 0, 0, - 1 ), uP, wP, X, 2 * I, [], 0.0007 );
		const endPiece = ( s0, s1, up ) => roundedOutline( up ? [ [ 1, s0, 0.01 ], [ 1, s1, 0.4 ], [ - 1, s1, 0.4 ], [ - 1, s0, 0.01 ] ] : [ [ 1, s0, 0.4 ], [ 1, s1, 0.01 ], [ - 1, s1, 0.01 ], [ - 1, s0, 0.4 ] ], { arc: 6, step: 9 } );
		F.plate( 'strip', scale( endPiece( S.s0, sa, false ) ), onPost( 0, w0 ), X, uP, wP, S.t * I, [], 0.0007 );
		F.plate( 'strip', scale( endPiece( sb, S.s1, true ) ), onPost( 0, w0 ), X, uP, wP, S.t * I, [], 0.0007 );
		// rear strip with its long slot
		{

			const shape = G.roundedRectShape( 2 * I, ( S.s1 - S.s0 ) * I, 0.4 * I, 6 );
			const slot = roundedOutline( [ [ 0.17, - 5.4, 0.1 ], [ 0.17, 5.4, 0.1 ], [ - 0.17, 5.4, 0.1 ], [ - 0.17, - 5.4, 0.1 ] ], { arc: 3, step: 99 } );
			shape.holes.push( new THREE.Path( scale( slot ).map( ( p ) => new THREE.Vector2( ...p ) ) ) );
			const g = G.createPlateGeometry( shape, { thickness: S.t * I, bevel: 0.0007, bevelSegments: 2, curveSegments: 6 } );
			frame.add( 'strip', g, basis( onPost( ( S.s0 + S.s1 ) / 2, - w0 - S.t / 2 ), X, uP, wP ) );

		}

		for ( const s of S.bolts ) F.bolt( onPost( s, - w1 ), wP.clone().negate(), onPost( s, w1 ), { spin: s } );

	}

	root.add( ...frame.meshes( 'frame', tags ) );

	// ===================================================================================
	// Seat carriage, built in its lowest position; slides up the post
	// ===================================================================================
	const carriage = new THREE.Group();
	carriage.name = 'seat-carriage';
	const cb = new Bin(), K = createMakers( cb, o ), CA = D.carriage, S = D.strip;
	const faceW = PO.d / 2 + S.t, floorW = faceW - S.depth; // strip face, groove floor
	const at = { pin: [ S.groove0, floorW + CA.pinR ], sleeve: [ S.groove0 + CA.sleeve, floorW + CA.sleeveR ], roller: [ S.groove0 + CA.roller, faceW + CA.rollerR ] };
	const xp = CA.x + CA.t;
	const acrossX = ( key, g, s, w, x = 0 ) => cb.add( key, g, alongAxis( onPost( s, w, x ), X, wP ) );
	{

		const s0 = 15.45, s1 = 18.78;
		const pts = roundedOutline( [ [ 3.4, s0, 0.14 ], [ 3.4, s1, 0.14 ], [ - 2.1, s1, 0.2 ], [ - 4.7, s0, 0.14 ] ], { arc: 4, step: 9 } ).map( ( [ w, s ] ) => [ w * I, s * I ] );
		const park = [ 2.85, S.groove0 + 1.25 ];
		for ( const sx of [ - 1, 1 ] ) K.plate( 'frame', pts, onPost( 0, 0, sx * CA.x ), wP, uP, V( sx, 0, 0 ), CA.t * I, [ [ park[ 0 ] * I, park[ 1 ] * I, 0.2 * I ] ], 0.001 );

		// roller, spacer sleeve on its bolt, ball-lock pin
		acrossX( 'bright', cylinder( CA.rollerR, 2 * CA.x - 0.03, 0.04 ), ...at.roller );
		for ( const sx of [ - 1, 1 ] ) acrossX( 'bright', cylinder( 0.4, 0.14, 0.04 ), ...at.roller, sx * ( xp + 0.07 ) );
		acrossX( 'zinc', cylinder( CA.sleeveR, 2 * CA.x - 0.02, 0.02 ), ...at.sleeve );
		K.bolt( onPost( ...at.sleeve, - xp ), V( - 1, 0, 0 ), onPost( ...at.sleeve, xp ), { spin: 0.4 } );
		acrossX( 'bright', cylinder( CA.pinR, 2 * xp + 0.95, 0.07 ), ...at.pin, 0.4 );
		for ( const f of [ 0, 1 ] ) cb.add( 'zinc', new THREE.SphereGeometry( 0.07 * I, 10, 8 ), new THREE.Matrix4().setPosition( onPost( at.pin[ 0 ] + ( f ? 0.155 : - 0.155 ), at.pin[ 1 ], xp + 0.12 ) ) );
		// T-handle and ring on the -X side, as drawn
		const hx = - xp - 0.28;
		acrossX( 'cap', cylinder( 0.3, 0.42, 0.06 ), ...at.pin, hx + 0.06 );
		cb.add( 'cap', G.createBevelBoxGeometry( { width: 1.35 * I, height: 0.4 * I, depth: 0.34 * I, radius: 0.0032 } ), basis( onPost( at.pin[ 0 ], at.pin[ 1 ] + 0.2, hx - 0.28 ), wP, uP, V( 1, 0, 0 ) ) );
		const ring = onPost( at.pin[ 0 ] - 0.18, at.pin[ 1 ] + 1.12, hx - 0.28 );
		cb.add( 'zinc', new THREE.TorusGeometry( 0.3 * I, 0.035 * I, 8, 24 ), new THREE.Matrix4().makeRotationY( Math.PI / 2 ).setPosition( ring ) );
		// coated cable from the ring to an eyelet screwed over the plate's hole
		const eye = onPost( park[ 1 ], park[ 0 ], - xp - 0.06 ), low = ring.clone().lerp( eye, 0.5 ).add( P( - 0.1, - 4.4, 0.2 ) );
		const curve = new THREE.CatmullRomCurve3( [ ring.clone().add( P( 0, - 0.3, 0 ) ), ring.clone().add( P( 0.05, - 2.2, - 0.12 ) ), low, eye.clone().add( P( - 0.05, - 2.4, 0.42 ) ), eye.clone().add( P( 0, - 0.34, 0.06 ) ) ] );
		cb.add( 'washer', new THREE.TubeGeometry( curve, 56, 0.05 * I, 8, false ) );
		for ( const t of [ 0.012, 0.965 ] ) cb.add( 'zinc', cylinder( 0.085, 0.42, 0.02 ), alongAxis( curve.getPointAt( t ), curve.getTangentAt( t ), X ) );
		const eyelet = G.ringShape( 0.3 * I, 0.12 * I );
		cb.add( 'zinc', G.createPlateGeometry( eyelet, { thickness: 0.05 * I, bevel: 0.0003, bevelSegments: 1, curveSegments: 20 } ), basis( eye, wP, uP, V( 1, 0, 0 ) ) );
		cb.add( 'zinc', K.hw.screw.clone().scale( 1.25, 1.25, 1.25 ), onSurface( onPost( park[ 1 ], park[ 0 ], - xp - 0.085 ), V( - 1, 0, 0 ) ) );

	}

	const SE = D.seat, tn = Math.tan( SE.tilt * D2R );
	const fwd = V( 0, - Math.sin( SE.tilt * D2R ), Math.cos( SE.tilt * D2R ) ), up = V( 0, fwd.z, - fwd.y ); // down the seat toward the bar, seat normal
	const underSeat = ( z, x = 0 ) => P( x, SE.y - ( z - SE.z ) * tn, z );
	{

		// seat rail: 2" wide, welded between the side plates behind a bearing block on the rear strip
		const railC = ( z ) => underSeat( z ).addScaledVector( up, - a / 2 - 0.0015 );
		const front = { point: onPost( 16, - faceW - 0.72 ), normal: wP.clone() }, w2 = 2 * I;
		const r0 = railC( SE.railBack ), r1 = railC( - 4 );
		K.member( 'frame', r0, r1, w2, a, X, null, front );
		K.endCap( r0, fwd.clone().negate(), X, w2, a );
		cb.add( 'frame', G.createBevelBoxGeometry( { width: ( 2 * CA.x - 0.005 ) * I, height: 0.8 * I, depth: 0.71 * I, radius: 0.0015 } ), basis( onPost( 16.5, - faceW - 0.365 ), X, uP, wP ) );
		K.weld( r1, fwd, X, w2, a, front, 0.0024 );

		// short brace under the back of the rail, its lower end free and cut level 
		const B = D.brace, dir = V( 0, - 1, B.k ).normalize(), under = { point: underSeat( SE.z ).addScaledVector( up, - a - 0.0015 ), normal: up.clone() };
		const top = hit( P( 0, B.y, B.z ), dir, under );
		const end = { point: P( 0, B.bottom, 0 ), normal: V( 0, - 1, 0 ) };
		K.member( 'frame', top, hit( top, dir, end ), w2, a, X, under, end, { end: true } );
		K.weld( top, dir, X, w2, a, under, 0.0026 );
		for ( const z of [ - 8.6, - 12.9 ] ) K.bolt( railC( z ).addScaledVector( up, - a / 2 ), up.clone().negate(), null, { spin: z } );

		// pad: wide at the back, straight sides closing to a narrow nose between the thighs (edges traced from the real outline)
		const L = SE.len, plan = [ [ SE.nose, - L, 0.7 ], [ SE.rear, - 0.3, 0.85 ], [ 0, 0, 40 ] ];
		const outline = roundedOutline( [ ...plan, ...plan.slice( 0, 2 ).reverse().map( ( [ x, b_, r ] ) => [ - x, b_, r ] ) ].map( ( p ) => p.map( ( v ) => v * I ) ), { arc: 12, step: 0.012 } );
		const M = basis( underSeat( SE.back ), X, fwd.clone().negate(), up );
		const e = 0.7, dome = ( x, q ) => { // smooth crown, level with the edge roll all the way round

			const k = - q / I / L, u = x / I / ( SE.rear + ( SE.nose - SE.rear ) * k - e ), v_ = ( 2 * k - 1 ) / ( 1 - 2 * e / L );
			return SE.crown * I * Math.max( 0, 1 - u * u ) ** 1.4 * Math.max( 0, 1 - v_ ** 4 ) ** 1.4;

		};
		const shell = seatPadShell( { outline, thickness: SE.t * I, dome, spine: ( x, q ) => [ 0, THREE.MathUtils.clamp( q, - 8.6 * I, - 4.2 * I ) ] } );
		addMesh( carriage, shell, 'seat-pad (vinyl)', 'upholstery', { seed: 11 + sd, params: pads }, M );
		const shape = new THREE.Shape( insetOutline( outline, 0.02 ).map( ( p ) => new THREE.Vector2( ...p ) ) );
		addMesh( carriage, G.createPlateGeometry( shape, { thickness: 0.004, bevel: 0.0006, bevelSegments: 1 } ), 'seat-pad (board)', 'rubber', { seed: 29 + sd, params: { roughness: 0.66 } }, M.clone().multiply( new THREE.Matrix4().makeTranslation( 0, 0, 0.0005 ) ) );

	}

	carriage.add( ...cb.meshes( 'seat-carriage', tags ) );
	root.add( carriage );

	// --- anchors --------------------------------------------------------------------------------
	const cradle = ( name, label, z ) => ( {
		name, kind: 'rail', label,
		left: P( - FX, D.catchTop, z ), right: P( FX, D.catchTop, z ),
		faces: { left: [ - xi * I, - xo * I ], right: [ xi * I, xo * I ] },
		normal: Y.clone(), active: true,
		view: { contact: [ 0.75, 0.4, 1 ] },
	} );
	// against the guards / the end stops, with room for the thickest straight bar shaft (29 mm) plus 0.5 mm
	const gap = 0.015 / I, guardZ = UP.z( D.catchTop + 0.57 ) + ( D.b / 2 + D.guard.t ) * Math.hypot( 1, D.upright.k );
	const seatTop0 = underSeat( - 12.5 ).addScaledVector( up, ( SE.t + SE.crown ) * I );
	root.userData.options = { ...o };
	root.userData.anchors = {
		barRests: [
			cradle( 'rail', 'Bar rails (as shown)', D.barZ ),
			cradle( 'rail-front', 'Bar rails, against the end stops', D.barRail.end - gap ),
			cradle( 'rail-back', 'Bar rails, against the upright guards', guardZ + gap ),
		],
		defaultBarRest: 'rail',
		armPad: onPad( 0, AP.r ).toArray(),
		seatTop: seatTop0.toArray(),
	};
	root.userData.parts = { carriage };

	/** Seat height, 1 (lowest) .. SEAT_POSITIONS: one groove of the strip per step. */
	root.userData.setSeatPosition = ( n ) => {

		const k = THREE.MathUtils.clamp( Math.round( Number( n ) || 1 ), 1, SEAT_POSITIONS ), lift = ( k - 1 ) * S.pitch * I;
		carriage.position.copy( uP ).multiplyScalar( lift );
		carriage.updateMatrixWorld( true );
		root.userData.options.seatPosition = k;
		root.userData.state = { seatPosition: k, seatLift: lift };
		root.userData.anchors.seatTop = seatTop0.clone().add( carriage.position ).toArray();

	};

	root.userData.setSeatPosition( o.seatPosition );

	return initFinish( root, meta, finishSpec( o ) );

}
