// Single adjustable cable column, in the style of a commercial cable tower (one tower, one stack, one
// carriage, one handle). Values are tagged SOURCE (published) or ESTIMATED.
//
// Frame, inches: x across (0 = centre plane), y up, z forward (0 = centre of the front upright).
//
// Cable, handle end first, two strands on the stack = 2:1:
//   stop collar -> HL (lower swivel sheave; a rising line of pull lifts the cable off it) -> HU (upper swivel
//   sheave) -> T1 (top, front) -> T2 -> S (stack sheave) -> T3 -> down behind the stack -> B1 -> along the floor
//   -> B2 -> up through the base beam -> tail block on the back of the carriage.
// Raising the carriage shortens T1-HU by what B2-tail gains: the stack does not move. The swivel hinge stands
// 0.45 in behind the cable's line, as on the real head, so turning the head with the carriage near the top
// lifts the stack by about a millimetre.
//
// Live: setCarriageHeight( 1 bottom .. 15 top, the numbers cut in the rail ), setPull( 0..1 ),
// setPullDirection( deg, 0 = straight forward, + = towards +X ), setPullPitch( deg ), setSelectedPlate( 1..24 ).
// slideCarriage( n ) takes fractions (pin pulled, between two holes): animation only.
// root.userData.anchors.cableEnds[ 0 ]: the attachment anchor, same contract as functional-trainer.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { senseFor, createRouteRig, setNodeAxis } from '../_shared/cable-system.js';
import { createWeightStack } from '../_shared/weight-stack.js';
import { I, V, X, Y, Z, neg, cross, basis, at, inch, onSurface, Bin, plate, roundedPoly, arc, circle, spokeWindows, keyhole, roundHole, arcSweep, hexa, rev, sheaveGeo, bolt, fuse, ridingMesh, stackPlate, stackLabels, treadLugs } from './parts.js';
import meta from './meta.json';

const D2R = Math.PI / 180;

/** Real-world layout, INCHES unless a name ends in M (metres). Provenance per value on each value. */
export const DIM = ( () => {

	const r = 2.625, zs = - 11.75, cz = 10.6; // sheave pitch radius, stack centre, the cable's line at the head
	return {
		r, sheave: { R: 3, width: 1 }, cableM: 0.25 * I,
		zMid: 1.1,
		upright: { front: [ 8.08, 97.56 ], rear: [ 3.25, 100.56 ], zRear: - 23.64, holes: { front: [ 10.7, 96.7 ], rear: [ 5.08, 97.08 ] } },
		base: { y: 6.58, z: [ - 22.14, 13.35 ] }, top: { y: 99.06, z: [ - 22.14, 9 ] },
		T1: [ cz - r, 103.6 ], T2: [ zs + 2 * r, 103.6 ], T3: [ zs - 2 * r, 103.6 ],
		S: [ zs, 38.5 ], B1: [ zs - 2 * r, 4.15 ], B2: [ 5.45 - r, 4.15 ], tailZ: 5.45,
		rail: { z: 7.5, size: 2, y: [ 8.2, 97.5 ] },
		holes: { count: 15, first: 17.47, pitch: 5, r: 0.235, number: 0.97 },
		hinge: 10.15, up: [ cz + r - 10.15, 3.12 ], // hinge line; swivel sheaves: forward of it, above / below the pin
		rim: { R: 6.98, rest: 28 }, // head rim; where the stop collar rests, deg from straight down
		stack: { z: zs, bottom: 9.4, plates: 24, length: 9.75, rods: 7 },
		legs: { xj: 11, angle: 19.5, tip: 52.6, slope: 4.8, crossX: 17, crossTip: 22.4 },
		footplate: 16.6,
		travelM: 1.3, swivel: 90, pitchRange: [ - 75, 75 ], maxLiftM: 54 * I,
	};

} )();

export const DEFAULTS = { carriageHeight: 12, pull: 0, pullDirection: 0, pullPitch: - 15, selectedPlate: 4, wear: 0.08 };

const heightAt = ( n ) => ( DIM.holes.first + ( n - 1 ) * DIM.holes.pitch ) * I;
const clampHole = ( n ) => THREE.MathUtils.clamp( Math.round( Number( n ) || 1 ), 1, DIM.holes.count );
/** Height (m) of rail position n, 1 = bottom .. 15 = top. */
export const carriageY = ( n ) => heightAt( clampHole( n ) );
/** Weight on the pin in plate n, as printed on the stack; the hand feels half of it (2:1). */
export const plateLoad = ( n ) => 10 + 10 * n;

/** @param {object} [options] carriageHeight 1..15, pull 0..1, pullDirection -90..90, pullPitch -75..75, selectedPlate 1..24, wear, finish */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options }, D = DIM;
	const root = new THREE.Group();
	root.name = 'cable-column';
	root.userData.options = { ...o };
	const body = new THREE.Group();
	body.name = 'cable column body';
	body.position.z = - D.zMid * I; // footprint centred on the origin
	root.add( body );
	const P = ( x, y, z ) => V( x * I, y * I, z * I );
	const dn = neg( Y ), back = neg( Z );

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.36, wear: o.wear } } ],
		cover: [ 'accent', { seed: 8, params: { roughness: 0.42, wear: 0 } } ],
		shroud: [ 'shroud', { seed: 16, params: { roughness: 0.42, wear: 0 } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		metal: [ 'metal', { seed: 2, params: { roughness: 0.2 } } ],
		sheave: [ 'sheaves', { seed: 3, params: { roughness: 0.26 } }, { cableIgnore: true } ],
		poly: [ 'plastic', { seed: 6, params: { roughness: 0.46 } } ],
		rubber: [ 'rubber', { seed: 5 } ],
		grip: [ 'grips', { seed: 12, params: { roughness: 0.75 } } ],
	};
	const fixed = new Bin(); // everything that never moves

	const sheave = ( bin, c, axis = X ) => bin.add( 'sheave', sheaveGeo( { R: D.sheave.R, width: D.sheave.width, pitch: D.r, cable: 0.25 } ), onSurface( c, axis ) );
	const both = ( fn ) => [ - 1, 1 ].forEach( ( s ) => fn( s, X.clone().multiplyScalar( s ) ) );
	const weld = ( p, dir, side, w, d = w, extra = {} ) => fixed.add( 'frame', createWeldBeadGeometry( sectionRing( { origin: p, dir, side, width: w * I, depth: d * I, radius: 0.24 * I, cornerSegments: 3, ...extra } ), { radius: 0.0026, segments: 4, pitch: 0.016 } ) );
	const box = ( bin, key, w, h, d, p, r = 0.03 ) => plate( bin, key, [ [ - w / 2, - h / 2 ], [ w / 2, - h / 2 ], [ w / 2, h / 2 ], [ - w / 2, h / 2 ] ], p.clone().addScaledVector( Z, - d * I / 2 ), X, Y, Z, d, { bevel: r * I } );
	const cap = ( p, n, w = 3, t = 0.12 ) => { // welded end plate of a square tube
		const u = Math.abs( n.y ) > 0.9 ? X : cross( Y, n ).normalize();
		plate( fixed, 'frame', roundedPoly( [ [ - w / 2, - w / 2, 0.24 ], [ w / 2, - w / 2, 0.24 ], [ w / 2, w / 2, 0.24 ], [ - w / 2, w / 2, 0.24 ] ] ), p, u, cross( n, u ), n, t, { bevel: 0.0008 } );
	};

	// =======================================================================================
	// frame
	// =======================================================================================
	const tubeMat = { wall: 0.1196 * I, radius: 0.24 * I, cornerSegments: 4 };
	{

		// ---- uprights: keyholes on the sides, round holes front and back ------------------------
		const upright = ( z, [ y0, y1 ], [ h0, h1 ] ) => {

			const eng = [];
			for ( let y = h0; y <= h1 + 0.01; y += 2 ) {

				const ly = ( y - y0 ) * I;
				for ( const face of [ 'left', 'right' ] ) eng.push( { face, through: true, shapes: [ keyhole( 0, ly ) ] } );
				for ( const face of [ 'front', 'back' ] ) eng.push( { face, through: true, shapes: [ roundHole( 0, ly ) ] } );

			}

			const merged = [ 'left', 'right', 'front', 'back' ].map( ( face ) => ( { face, through: true, shapes: eng.filter( ( e ) => e.face === face ).flatMap( ( e ) => e.shapes ) } ) );
			fixed.add( 'frame', G.createSlottedTubeGeometry( { width: 3 * I, length: ( y1 - y0 ) * I, ...tubeMat, engravings: merged } ), at( 0, y0 * I, z * I ) );

		};

		upright( 0, D.upright.front, D.upright.holes.front );
		upright( D.upright.zRear, D.upright.rear, D.upright.holes.rear );
		cap( P( 0, D.upright.rear[ 1 ], D.upright.zRear ), Y );

		// ---- beams along z. Local frame: x = X, y = Z, z = -Y (front face = underside, back = top) ---
		const beam = ( { y, z }, holes, under, over ) => {

			const lz = ( v ) => ( v - z[ 0 ] ) * I, cut = ( face, [ a, b, w ] ) => ( { face, y0: lz( a ), y1: lz( b ), s0: - w * I, s1: w * I } );
			fixed.add( 'frame', G.createSlottedTubeGeometry( {
				width: 3 * I, length: ( z[ 1 ] - z[ 0 ] ) * I, ...tubeMat,
				cuts: [ ...under.map( ( c ) => cut( 'front', c ) ), ...over.map( ( c ) => cut( 'back', c ) ) ],
				engravings: [ 'left', 'right' ].map( ( face ) => ( { face, through: true, shapes: holes.map( ( h ) => roundHole( 0, lz( h ) ) ) } ) ),
			} ), basis( P( 0, y, z[ 0 ] ), X, Z, dn ) );
			cap( P( 0, y, z[ 1 ] ), Z );

		};

		const strand = ( z ) => [ z - 0.35, z + 0.35, 0.35 ];
		const run = ( [ z ] ) => [ z - 2.95, z + 2.95, 0.6 ]; // sheave crown inside the base beam
		beam( D.base, [ 2, 0, - 2, - 4, - 6, - 8, - 10, - 12, - 14, - 16, - 18 ], [ run( D.B1 ), run( D.B2 ) ], [ strand( D.B1[ 0 ] - D.r ), strand( D.tailZ ) ] );
		const tops = [ D.T2[ 0 ] - D.r, D.T3[ 0 ] + D.r, D.T3[ 0 ] - D.r ].map( strand );
		beam( D.top, [ 8, 6, 4, 2 ], tops, tops );
		weld( P( 0, D.base.y + 1.5, 0 ), Y, X, 3 );
		weld( P( 0, D.top.y - 1.5, 0 ), Y, X, 3 );
		weld( P( 0, D.base.y, - 22.14 ), Z, X, 3 );
		weld( P( 0, D.top.y, - 22.14 ), Z, X, 3 );
		weld( P( 0, D.upright.rear[ 0 ], D.upright.zRear ), Y, X, 3 );

		// ---- feet: rear cross tube, two splayed legs, sloped ends on bolt-down tabs --------------------
		const L = D.legs, h0 = 0.25, h1 = 3.25, yc = ( h0 + h1 ) / 2;
		const slopeEnd = ( o0, d, s, len ) => { // o0 = floor point under the tube end (metres); slope + tab beyond it

			const q = ( t, w, y ) => o0.clone().addScaledVector( d, t * I ).addScaledVector( s, w * I ).setY( y * I );
			const e = len - 1.7;
			fixed.add( 'frame', hexa( [ q( 0, - 1.5, h0 ), q( 0, 1.5, h0 ), q( 0, 1.5, h1 ), q( 0, - 1.5, h1 ) ], [ q( e, - 1.5, h0 ), q( e, 1.5, h0 ), q( e, 1.5, h0 + 0.15 ), q( e, - 1.5, h0 + 0.15 ) ] ) );
			plate( fixed, 'frame', roundedPoly( [ [ - 4, - 1.5, 0.1 ], [ len, - 1.5, 0.35 ], [ len, 1.5, 0.35 ], [ - 4, 1.5, 0.1 ] ] ), q( 0, 0, 0 ), d, s, Y, h0, { holes: [ [ len - 0.85, 0, 0.28 ] ] } );

		};

		const cr = L.crossX, zr = D.upright.zRear;
		fixed.add( 'frame', G.createTubeGeometry( { width: 3 * I, length: 2 * cr * I, ...tubeMat } ), basis( P( - cr, yc, zr ), Z, X, Y ) );
		both( ( s, n ) => slopeEnd( P( s * cr, 0, zr ), n, Z, L.crossTip - cr ) );
		const zf = zr + 1.5, a = L.angle * D2R;
		both( ( s ) => {

			const d = V( s * Math.sin( a ), 0, Math.cos( a ) ), w = cross( d, Y ), len = L.tip - L.slope;
			const g = G.createTubeGeometry( { width: 3 * I, length: len * I, ...tubeMat } ), p = g.attributes.position;
			// mitre the rear end onto the front face of the cross tube
			const org = P( s * L.xj, yc, zf ), m = basis( org, w, d, cross( w, d ) );
			for ( let i = 0; i < p.count; i ++ ) if ( p.getY( i ) < 1e-6 ) p.setY( i, - p.getX( i ) * w.z / d.z );
			fixed.add( 'frame', g, m );
			weld( org, d, w, 3, 3, { plane: { point: org, normal: Z } } );
			slopeEnd( P( s * L.xj, 0, zf ).addScaledVector( d, len * I ), d, w, L.slope );

		} );

		// ---- front post on its floor plate -----------------------------------------------------------
		fixed.add( 'frame', G.createTubeGeometry( { width: 3 * I, length: ( D.base.y - 1.5 - 0.25 ) * I, ...tubeMat } ), at( 0, 0.25 * I, 11.85 * I ) );
		plate( fixed, 'frame', roundedPoly( [ [ - 4, 9.7, 0.3 ], [ 4, 9.7, 0.3 ], [ 4, 14.9, 0.3 ], [ - 4, 14.9, 0.3 ] ] ), V(), X, Z, Y, 0.25, { holes: [ [ - 3, 12.3, 0.28 ], [ 3, 12.3, 0.28 ] ] } );
		weld( P( 0, 0.25, 11.85 ), Y, X, 3 );
		weld( P( 0, D.base.y - 1.5, 11.85 ), Y, X, 3 );

		// ---- rail: stainless 2 x 2 with numbered holes, in two bolted sleeves ---------------------------
		const R = D.rail, hs = Array.from( { length: D.holes.count }, ( _, i ) => i + 1 );
		const ry = ( n ) => heightAt( n ) - R.y[ 0 ] * I;
		const rail = G.createSlottedTubeGeometry( { width: R.size * I, length: ( R.y[ 1 ] - R.y[ 0 ] ) * I, wall: 0.1196 * I, radius: 0.2 * I, cornerSegments: 5, engravings: [
			{ face: 'right', through: true, shapes: hs.flatMap( ( n ) => [ roundHole( 0, ry( n ), D.holes.r ), ...G.stencilTextShapes( String( n ), 0.58 * I, { cx: 0, cy: ry( n ) + D.holes.number * I, weight: 1.25, spacing: 0.16 } ) ] ) },
			{ face: 'left', through: true, shapes: hs.map( ( n ) => roundHole( 0, ry( n ), D.holes.r ) ) },
		] } );
		// the tube is unlit inside: dark backing behind the cut numbers, or the far wall shines through them
		for ( const n of hs ) fixed.add( 'rubber', new THREE.PlaneGeometry( 1.1 * I, 0.8 * I ), basis( P( 0.86, 0, R.z ).setY( heightAt( n ) + D.holes.number * I ), back, Y, X ) );
		fixed.add( 'metal', rail, at( 0, R.y[ 0 ] * I, R.z * I ) );
		for ( const [ y0, y1, yb ] of [ [ 8.08, 12.5, 11.43 ], [ 93.2, 97.56, 94.0 ] ] ) {

			fixed.add( 'frame', G.createTubeGeometry( { width: 2.5 * I, length: ( y1 - y0 ) * I, wall: 0.23 * I, radius: 0.26 * I, cornerSegments: 5 } ), at( 0, y0 * I, R.z * I ) );
			bolt( fixed, P( 1.25, yb, R.z ), X, { s: 1.25, hex: true, far: P( - 1.25, yb, R.z ) } );

		}

		weld( P( 0, 8.08, R.z ), Y, X, 2.5 );
		weld( P( 0, 97.56, R.z ), Y, X, 2.5 );

		// rubber bumpers screwed into four of the holes
		for ( const [ y, z, n ] of [ [ 80.7, 1.5, Z ], [ 38.7, 1.5, Z ], [ 91.08, zr - 1.5, back ], [ 13.08, zr - 1.5, back ] ] ) {

			fixed.add( 'rubber', rev( [ [ 0.2, 0 ], [ 0.98, 0 ], [ 1, 0.04 ], [ 1, 0.42 ], [ 0.94, 0.6 ], [ 0.78, 0.7 ], [ 0.3, 0.7 ], [ 0.22, 0.6 ], [ 0.2, 0.45 ] ], 32, true ), onSurface( P( 0, y, z ), n ) );
			fixed.add( 'zinc', rev( [ [ 0.2, 0.45 ], [ 0.12, 0.47 ], [ 0.11, 0.3 ], [ 0.0001, 0.3 ] ], 12 ), onSurface( P( 0, y, z ), n ) );

		}

	}

	// =======================================================================================
	// fixed sheaves and their housings
	// =======================================================================================
	const cheek = [ 0.68, 0.19 ]; // inner face, thickness
	{

		for ( const c of [ D.T1, D.T2, D.T3, D.B1, D.B2 ] ) sheave( fixed, P( 0, c[ 1 ], c[ 0 ] ) );
		const [ z1, yT ] = D.T1;
		// top housing: round nose about T1, long body, sloped tail, one big window
		const top = [ ...roundedPoly( [ [ - 21.4, 101.45, 0.15 ], [ - 21.55, 102.1, 0.3 ], [ - 18.5, 107.3, 0.3 ], [ 9.85, 107.3, 0.35 ], [ 10.75, 106.05, 0.35 ], [ 10.05, 105.45, 0.15 ] ] ),
			...arc( z1, yT, 2.74, 38, - 90, 20 ), ...roundedPoly( [ [ 4.9, yT - 2.74, 0.12 ], [ 4.3, 101.45, 0.12 ], [ 0, 101.45, 0 ] ] ).slice( 0, - 1 ) ];
		const win = [ ...spokeWindows( z1, yT, { first: - 90 } ), ...[ D.T2, D.T3 ].flatMap( ( c ) => spokeWindows( c[ 0 ], yT, { first: - 90, pick: [ 1, 2, 3, 4 ] } ) ), roundedPoly( [ [ 4.9, 102.4, 0.15 ], [ 4.9, 104.9, 0.15 ], [ - 3.55, 104.9, 0.15 ], [ - 3.55, 102.4, 0.15 ] ] ) ];
		const hang = ( z ) => roundedPoly( [ [ z + 3.3, 5.0, 0 ], [ z - 3.3, 5.0, 0 ], [ z - 3.3, 2.5, 0.2 ], [ z - 1.9, 0.55, 0.2 ], [ z + 1.9, 0.55, 0.2 ], [ z + 3.3, 2.5, 0.2 ] ] );
		both( ( s, n ) => {

			const f = P( s * cheek[ 0 ], 0, 0 ), out = P( s * ( cheek[ 0 ] + cheek[ 1 ] ), 0, 0 );
			plate( fixed, 'cover', top.slice().reverse(), f, Z, Y, n, cheek[ 1 ], { cuts: win } );
			for ( const c of [ D.T1, D.T2, D.T3 ] ) bolt( fixed, out.clone().add( P( 0, c[ 1 ], c[ 0 ] ) ), n, { s: 1.05 } );
			for ( const [ z, y ] of [ [ 9.95, 106.1 ], [ 7.0, 106.85 ], [ - 6.5, 106.85 ], [ - 17, 106.85 ] ] ) bolt( fixed, out.clone().add( P( 0, y, z ) ), n, { s: 0.6, washer: false } );
			for ( const c of [ D.B1, D.B2 ] ) {

				plate( fixed, 'cover', hang( c[ 0 ] ), f, Z, Y, n, cheek[ 1 ], { cuts: spokeWindows( c[ 0 ], c[ 1 ], { first: - 90, pick: [ 0, 1, 4 ], R: 2.3 } ) } );
				bolt( fixed, out.clone().add( P( 0, c[ 1 ], c[ 0 ] ) ), n, { s: 1.05 } );
				for ( const q of [ - 2.75, 2.75 ] ) bolt( fixed, out.clone().add( P( 0, 2.75, c[ 0 ] + q ) ), n, { s: 0.6, washer: false } );

			}

			// saddle: side plates bolted through the top beam, flange folded up to the housing
			plate( fixed, 'cover', roundedPoly( [ [ - 21.8, 97.6, 0.3 ], [ 1.55, 97.6, 0.6 ], [ 1.55, 100.6, 0 ], [ - 21.8, 100.6, 0 ] ] ), P( s * 1.505, 0, 0 ), Z, Y, n, 0.18 );
			const q = ( x, y, z ) => P( s * x, y, z );
			fixed.add( 'cover', hexa( [ q( 1.505, 100.58, 1.55 ), q( 1.685, 100.6, 1.55 ), q( 0.87, 101.55, 4.1 ), q( 0.7, 101.4, 4.1 ) ], [ q( 1.505, 100.58, - 21.8 ), q( 1.685, 100.6, - 21.8 ), q( 0.87, 101.55, - 21.45 ), q( 0.7, 101.4, - 21.45 ) ] ) );
			if ( s > 0 ) for ( const z of [ - 0.36, - 18.3 ] ) bolt( fixed, P( 1.685, D.top.y, z ), X, { s: 2, hex: true, far: P( - 1.685, D.top.y, z ) } );

		} );
		// cable keeper between the cheeks at the nose; hung axle spacers are hidden behind the covers
		plate( fixed, 'poly', roundedPoly( [ [ 9.5, 106.4, 0.1 ], [ 9.95, 107.1, 0.15 ], [ 10.5, 106.25, 0.15 ], [ 10.15, 105.95, 0.1 ] ], 3 ), P( - cheek[ 0 ], 0, 0 ), Z, Y, X, 2 * cheek[ 0 ] );

	}

	// =======================================================================================
	// shroud, stack base, band pegs, footplate
	// =======================================================================================
	const peg = ( bin, p, n, len ) => { // steel peg in a plastic sleeve, zinc end collar

		bin.add( 'poly', rev( [ [ 0.0001, 0 ], [ 0.6, 0 ], [ 0.6, len - 0.5 ], [ 0.0001, len - 0.5 ] ], 28 ), onSurface( p, n ) );
		bin.add( 'zinc', rev( [ [ 0.6, len - 0.52 ], [ 0.9, len - 0.52 ], [ 0.94, len - 0.47 ], [ 0.94, len - 0.05 ], [ 0.89, len ], [ 0.62, len ], [ 0.6, len - 0.03 ] ], 32, true ), onSurface( p, n ) );
		bin.add( 'poly', rev( [ [ 0.0001, len - 0.07 ], [ 0.6, len - 0.07 ], [ 0.6, len - 0.5 ] ].reverse(), 28 ), onSurface( p, n ) );

	};

	{

		const y0 = 8.35, y1 = 97.3;
		both( ( s, n ) => {

			const xi = 2.72, t = 0.11, q = ( x, y, z ) => P( s * x, y, z );
			for ( const [ za, zb, zu ] of [ [ - 4.1, - 7.9, - 1.56 ], [ - 20.7, - 15.9, - 22.08 ] ] ) { // fold, free edge, upright

				const d = Math.sign( zb - za );
				plate( fixed, 'shroud', roundedPoly( [ [ za, y0, 0 ], [ zb - d * 1.5, y0, 0.1 ], [ zb, y0 + 2.6, 0.1 ], [ zb, y1 - 2.6, 0.1 ], [ zb - d * 1.5, y1, 0.1 ], [ za, y1, 0 ] ], 3 ), q( xi, 0, 0 ), Z, Y, n, t );
				const ring = ( y ) => [ q( xi, y, za ), q( xi + t, y, za ), q( 1.49 + t, y, zu ), q( 1.49, y, zu ) ];
				fixed.add( 'shroud', hexa( ring( y0 ), ring( y1 ) ) );
				for ( const y of [ 13.5, 34, 71, 92 ] ) bolt( fixed, q( xi + t, y, za + d * 0.9 ), n, { s: 0.6, washer: false } );

			}

			// lower band pegs stand in the base beam's holes
			for ( const z of [ - 10, - 14 ] ) peg( fixed, P( s * 1.5, D.base.y, z ), n, 4.5 );

		} );
		plate( fixed, 'frame', roundedPoly( [ [ - 2.2, - 17.2, 0.3 ], [ 2.2, - 17.2, 0.3 ], [ 2.2, - 6.3, 0.3 ], [ - 2.2, - 6.3, 0.3 ] ] ), P( 0, 8.08, 0 ), X, Z, Y, 0.3 );
		// rod plate under the top beam, drilled for the two strands
		const zs = D.stack.z;
		plate( fixed, 'zinc', roundedPoly( [ [ - 1.4, zs - 5, 0.25 ], [ 1.4, zs - 5, 0.25 ], [ 1.4, zs + 5, 0.25 ], [ - 1.4, zs + 5, 0.25 ] ] ), P( 0, 97.31, 0 ), X, Z, Y, 0.24, { holes: [ [ 0, zs - D.r, 0.35 ], [ 0, zs + D.r, 0.35 ] ] } );
		for ( const dz of [ - 4.5, 4.5 ] ) both( ( s ) => bolt( fixed, P( s * 0.9, 97.31, zs + dz ), dn, { s: 0.75, hex: true } ) );

		// ---- footplate: diamond tread, folded edges, on a bar in a sleeve with a side pin ---------------
		const F = D.footplate, t = 0.19, zb = F - t;
		plate( fixed, 'cover', roundedPoly( [ [ - 5.85, 2.2, 0.35 ], [ - 0.8, 2.2, 0 ], [ - 0.8, 2.75, 0.08 ], [ 0.8, 2.75, 0.08 ], [ 0.8, 2.2, 0 ], [ 5.85, 2.2, 0.35 ], [ 5.85, 10.2, 0.3 ], [ 2.15, 10.2, 0.15 ], [ 1.3, 7.64, 0.25 ], [ - 1.3, 7.64, 0.25 ], [ - 2.15, 10.2, 0.15 ], [ - 5.85, 10.2, 0.3 ] ] ), P( 0, 0, zb ), X, Y, Z, t );
		both( ( s ) => {

			box( fixed, 'cover', 3.5, t, 1.0, P( s * 4.0, 10.2 - t / 2, zb - 0.45 ), 0.06 );
			box( fixed, 'cover', t, 7.4, 1.0, P( s * ( 5.85 - t / 2 ), 6.25, zb - 0.45 ), 0.06 );

		} );
		const keep = ( a, b ) => Math.abs( a ) < 5.6 && b > 2.45 && b < 9.95 && ! ( Math.abs( a ) < 2.35 + ( b - 10.2 ) * 0.33 && b > 7.4 ) && ! ( Math.abs( a ) < 1 && b < 3 );
		treadLugs( fixed, 'cover', [ - 5.8, 2.2, 5.8, 10.2 ], keep, P( 0, 0, F ), X, Y, Z );
		const by = D.base.y;
		fixed.add( 'frame', G.createTubeGeometry( { width: 2.5 * I, length: 1.75 * I, wall: 0.23 * I, radius: 0.26 * I } ), basis( P( 0, by, 13.47 ), X, Z, dn ) );
		fixed.add( 'metal', G.createTubeGeometry( { width: 2 * I, length: ( zb - 13.5 ) * I, wall: 0.12 * I, radius: 0.2 * I, holes: { faces: [ 'back' ], diameter: 0.5 * I, positions: [ ( 15.75 - 13.5 ) * I ] } } ), basis( P( 0, by, 13.5 ), X, Z, dn ) );
		weld( P( 0, by, 13.47 ), Z, X, 2.5 );
		const pm = () => onSurface( P( - 1.25, by, 14.35 ), neg( X ) );
		fixed.add( 'frame', rev( [ [ 0.0001, 0 ], [ 0.42, 0 ], [ 0.42, 0.95 ], [ 0.38, 1 ], [ 0.0001, 1 ] ], 24 ), pm() );
		fixed.add( 'zinc', rev( [ [ 0.0001, 0.98 ], [ 0.3, 0.98 ], [ 0.3, 1.12 ], [ 0.17, 1.14 ], [ 0.17, 1.5 ], [ 0.0001, 1.5 ] ], 20 ), pm() );
		fixed.add( 'poly', G.createChamferedCylinderGeometry( { radius: 0.3 * I, length: 1.7 * I, chamfer: 0.08 * I, segments: 20, center: true } ), at( - 2.95 * I, by * I, 14.35 * I ) );

	}

	// =======================================================================================
	// weight stack and its sheave carrier
	// =======================================================================================
	const K = D.stack;
	const rows = Array.from( { length: K.plates }, ( _, i ) => ( { lb: plateLoad( i + 1 ), kg: ( plateLoad( i + 1 ) / 2.2 ).toFixed( 1 ) } ) );
	const stack = createWeightStack( {
		plates: rows.map( ( _, i ) => ( { lb: i ? 10 : 20, kg: i ? 4.5 : 9.1, length: K.length * I } ) ),
		depth: 4 * I, pitch: 1 * I, bottom: K.bottom * I, rodSpacing: K.rods * I, rodDiameter: 0.75 * I, rodSpan: [ 8.38 * I, 97.31 * I ], fitting: 0.045,
		lanyard: { z: - 1.05 * I }, slots: { red: 'plastic', knob: 'selector' }, seed: 0,
	} );
	stack.group.position.z = K.z * I;
	body.add( stack.group );
	for ( const k of [ 'label', 'digit', 'poly', 'stack' ] ) { // our own plates (domed pin slots) and printed numbers replace the shared ones

		const i = stack.plateMeshes.findIndex( ( m ) => m.name.endsWith( `(${k})` ) );
		const [ m ] = stack.plateMeshes.splice( i, 1 );
		m.removeFromParent();
		m.geometry.dispose();

	}

	{

		const pl = ridingMesh( rows.map( ( _, i ) => stackPlate( K.length, 0.98, 4 ).translate( 0, stack.plateY( i + 1 ), 0 ) ), 'stack plates (stack)' );
		const nums = ridingMesh( stackLabels( rows, ( n ) => stack.plateY( n ), 2 * I + 0.0004, - 2.95 * I ), 'stack plates (labels)' );
		stack.plateMeshes.push( pl, nums );
		stack.group.add( pl, nums );
		pl.castShadow = true;
		finishTag( pl, 'stack', { seed: 11, params: { roughness: 0.62, wear: 0, peel: 1.8, peelScale: 700 } } );
		finishTag( nums, 'labels', { seed: 15, params: { roughness: 0.5 } } );
		for ( const m of stack.group.children.filter( ( c ) => c.isMesh && /^guide rods/.test( c.name ) ) ) { // fixed: join the static bins

			fixed.add( /rod\)$/.test( m.name ) ? 'metal' : 'rubber', m.geometry.clone(), at( 0, 0, K.z * I ) );
			m.removeFromParent();
			m.geometry.dispose();

		}

		// carrier, in the lifted set's frame (origin = stack axis at the floor)
		const b = new Bin(), yA = D.S[ 1 ], Q = ( x, y, z ) => P( x, y, z ), top = K.bottom + K.plates;
		sheave( b, Q( 0, yA, 0 ) );
		const out = [ ...arc( 0, yA, 3.5, 50, 130, 14 ), ...roundedPoly( [ [ - 2.62, yA + 2.3, 0 ], [ - 2.62, yA - 2.37, 0.2 ], [ - 1.45, yA - 3.6, 0.2 ], [ 1.45, yA - 3.6, 0.2 ], [ 2.62, yA - 2.37, 0.2 ], [ 2.62, yA + 2.3, 0 ] ] ) ];
		both( ( s, n ) => {

			plate( b, 'cover', out, Q( s * cheek[ 0 ], 0, 0 ), Z, Y, n, cheek[ 1 ], { cuts: spokeWindows( 0, yA, { first: - 90, R: 2.4, spoke: 0.33 } ) } );
			bolt( b, Q( s * 0.87, yA, 0 ), n, { s: 1.05 } );
			plate( b, 'cover', roundedPoly( [ [ - 2.55, top, 0 ], [ 2.55, top, 0 ], [ 2.62, 34.4, 0.2 ], [ 2.62, 35.6, 0.3 ], [ 1.9, 36.2, 0.3 ], [ 1.35, 35.1, 0.25 ], [ - 1.35, 35.1, 0.25 ], [ - 1.9, 36.2, 0.3 ], [ - 2.62, 35.6, 0.3 ], [ - 2.62, 34.4, 0.2 ] ] ), Q( s * 0.88, 0, 0 ), Z, Y, n, 0.2, { holes: [ [ 0, 34.3, 0.2 ] ] } );
			for ( const z of [ - 1.9, 1.9 ] ) {

				bolt( b, Q( s * 1.08, 35.85, z ), n, { s: 0.6, washer: false } );
				peg( b, Q( s * 1.06, 34.75, z ), n, 4.94 );

			}

		} );
		box( b, 'cover', 2.16, 0.2, 5.1, Q( 0, top + 0.1, 0 ), 0.04 );
		// guide collars on the top plate
		for ( const z of [ - 3.5, 3.5 ] ) b.add( 'poly', rev( [ [ 0.4, 0 ], [ 0.78, 0 ], [ 0.78, 2.52 ], [ 0.72, 2.6 ], [ 0.4, 2.6 ] ], 32, true ), at( 0, top * I, z * I ) );
		const ms = b.meshes( 'stack sheave carrier', tags );
		stack.lifted.add( ...ms );
		for ( const [ k, j ] of [ [ 'poly', 'poly' ], [ 'zinc', 'zinc' ] ] ) {

			const a = stack.lifted.children.find( ( m ) => m.name === `stack stem (${k})` ), c = ms.find( ( m ) => m.name.endsWith( `(${j})` ) );
			if ( a && c ) fuse( [ c, a ] );

		}

	}

	// =======================================================================================
	// carriage: origin = swivel hinge at the pin height
	// =======================================================================================
	const carriage = new THREE.Group(), head = new THREE.Group();
	carriage.name = 'carriage';
	head.name = 'swivel head';
	carriage.add( head );
	body.add( carriage );
	const knurled = ( radius, length, axis, key ) => {

		const m = new THREE.Mesh( G.createChamferedCylinderGeometry( { radius: radius * I, length: length * I, chamfer: 0.04 * I, segments: 48, center: true, axis } ) );
		finishTag( m, 'metal', { family: 'knurl', seed: 21, params: { radius: radius * I, axis: axis === 'x' ? [ 1, 0, 0 ] : [ 0, 1, 0 ], bands: [ [ - ( length / 2 - 0.15 ) * I, ( length / 2 - 0.15 ) * I ] ] } } );
		m.name = key;
		m.castShadow = m.receiveShadow = true;
		return m;

	};

	{

		const b = new Bin(), C = ( x, y, z ) => P( x, y, z - D.hinge ), zc = D.rail.z, half = 4.37;
		const sq = roundedPoly( [ [ - 0.48, 0.58, 0.14 ], [ 0.48, 0.58, 0.14 ], [ 0.48, 1.36, 0.14 ], [ - 0.48, 1.36, 0.14 ] ], 4 );
		b.add( 'frame', G.createSlottedTubeGeometry( { width: 2.5 * I, length: 2 * half * I, ...tubeMat, wall: 0.23 * I, radius: 0.26 * I, engravings: [ { face: 'right', through: true, shapes: [ { outer: sq.map( ( [ a, y ] ) => new THREE.Vector2( a * I, ( y + half ) * I ) ) } ] } ] } ), at( 0, - half * I, ( zc - D.hinge ) * I ) );
		// UHMW wear pads: a button on each face, top and bottom
		for ( const y of [ - 3.4, 3.4 ] ) for ( const n of [ X, neg( X ), Z, back ] ) {

			const h = n.x ? 0.2 : 0.14, m = () => onSurface( C( 0, y, zc ).addScaledVector( n, 1.25 * I ), n );
			b.add( 'poly', rev( [ [ 0.0001, 0 ], [ 0.75, 0 ], [ 0.75, h - 0.04 ], [ 0.71, h ], [ 0.0001, h ] ], 32 ), m() );
			b.add( 'zinc', rev( [ [ 0.19, h ], [ 0.18, h + 0.05 ], [ 0.09, h + 0.07 ], [ 0.08, h + 0.02 ], [ 0.0001, h + 0.02 ] ], 12 ), m() );

		}

		// spring pin: plunger in the rail hole, barrel welded to the side, knurled ferrule, ball knob
		const pin = () => onSurface( C( 1.25, 0, zc ), X );
		b.add( 'zinc', rev( [ [ 0.0001, - 0.8 ], [ 0.18, - 0.8 ], [ 0.22, - 0.73 ], [ 0.22, 0.1 ], [ 0.0001, 0.1 ] ], 20 ), pin() );
		b.add( 'frame', rev( [ [ 0.0001, 0 ], [ 0.56, 0 ], [ 0.56, 0.08 ], [ 0.5, 0.16 ], [ 0.47, 1.28 ], [ 0.43, 1.34 ], [ 0.0001, 1.34 ] ], 28 ), pin() );
		const fer = [ [ 0.0001, 1.32 ], [ 0.38, 1.32 ], [ 0.4, 1.35 ], [ 0.4, 1.56 ], [ 0.37, 1.6 ], [ 0.0001, 1.6 ] ];
		b.add( 'zinc', rev( fer, 28 ), pin() );
		for ( let k = 0; k < 28; k ++ ) b.add( 'zinc', G.createBevelBoxGeometry( { width: 0.045 * I, height: 0.19 * I, depth: 0.05 * I, radius: 0 } ), pin().multiply( new THREE.Matrix4().makeRotationY( k / 28 * 2 * Math.PI ) ).multiply( at( 0, 1.455 * I, 0.4 * I ) ) );
		b.add( 'poly', rev( [ [ 0.0001, 1.58 ], ...arc( 0, 2.2, 0.68, - 64, 90, 14 ).map( ( [ r, y ] ) => [ Math.max( r, 0.0001 ), y ] ) ], 36 ), pin() );

		// grip: two arms welded to the side, knurled sleeve behind the pin
		const gx = 2.35, gz = 4.25;
		for ( const s of [ - 1, 1 ] ) {

			const arm = [ [ 1.24, 8.4 ], [ 1.24, 6.3 ], [ 1.72, 4.25 ], ...arc( gx, gz, 0.63, 180, 360, 10 ), [ 2.75, 6.0 ], [ 2.0, 8.2 ] ];
			plate( b, 'frame', arm, C( 0, s * 2.36 - 0.125, 0 ), X, Z, Y, 0.25 );
			bolt( b, C( gx, s * 2.485, gz ), V( 0, s, 0 ), { s: 0.95 } );

		}

		const grip = knurled( 0.55, 4.44, 'y', 'carriage grip (knurl)' );
		grip.position.copy( C( gx, 0, gz ) );
		carriage.add( grip );

		// hinge lugs (outer pair), with the swivel bolts
		for ( const s of [ - 1, 1 ] ) {

			const lug = [ [ - 0.75, 8.74 ], [ 0.75, 8.74 ], [ 0.75, 9.3 ], ...arc( 0, D.hinge, 0.36, 10, 170, 10 ), [ - 0.75, 9.3 ] ];
			plate( b, 'frame', lug, C( 0, s * 2.275 - 0.125, 0 ), X, Z, Y, 0.25, { bevel: 0.001 } );
			const m = ( y ) => onSurface( V( 0, s * y * I, 0 ), V( 0, s, 0 ) );
			b.add( 'zinc', rev( [ [ 0.0001, 0 ], [ 0.19, 0 ], [ 0.19, 1.0 ], [ 0.0001, 1.0 ] ], 18 ), m( 1.62 ) );
			b.add( 'zinc', G.createHexBoltHeadGeometry( { acrossFlats: 0.54 * I, height: 0.22 * I } ), m( 2.4 ) );
			b.add( 'zinc', G.createHexBoltHeadGeometry( { acrossFlats: 0.54 * I, height: 0.2 * I } ), m( 1.65 ) );

		}

		carriage.add( ...b.meshes( 'carriage', tags ) );
		// tail block: clamps the far end of the cable, so it stays out of the clearance check
		const t = new Bin();
		plate( t, 'frame', roundedPoly( [ [ 4.75, - 1.8, 0.12 ], [ 6.26, - 1.8, 0 ], [ 6.26, 1.8, 0 ], [ 4.75, 1.8, 0.12 ] ] ), C( - 0.55, 0, 0 ), Z, Y, X, 1.1, { bevel: 0.001 } );
		for ( const y of [ - 0.9, 0.9 ] ) t.add( 'zinc', rev( [ [ 0.17, 0 ], [ 0.17, 0.02 ], [ 0.08, 0.02 ], [ 0.08, - 0.02 ], [ 0.0001, - 0.02 ] ], 14 ), onSurface( C( 0.55, y, D.tailZ ), X ) );
		carriage.add( ...t.meshes( 'cable tail block', tags, { cableIgnore: true } ) );

		// ---- swivel head. Local frame: x = facing, y up, z = axle; disc centre at x = up[ 0 ] -------------
		const h = new Bin(), H = D.up[ 0 ], hy = D.up[ 1 ], rearX = H - 3.19;
		const fm = 180 - Math.acos( 2.2 / 6.46 ) / D2R; // where the disc is cut by the rear chamfer
		const disc = [ ...arc( H, 0, 6.46, - fm, fm, 52 ), [ rearX, 4.5 ], [ rearX, - 4.5 ] ];
		const cres = ( s ) => { // big crescent opening in front of each sheave

			const a = arc( H, 0, 5.55, 7.5, 61, 14 ), c = arc( H, hy, 2.78, 38, - 56, 14 );
			const pts = roundedPoly( [ [ ...a[ 0 ], 0.2 ], ...a.slice( 1, - 1 ), [ ...a[ 14 ], 0.12 ], [ ...c[ 0 ], 0.06 ], ...c.slice( 1, - 1 ), [ ...c[ 14 ], 0.12 ] ], 3 );
			return s > 0 ? pts : pts.map( ( [ x, y ] ) => [ x, - y ] ).reverse();

		};

		const windows = [ ...spokeWindows( H, hy, { first: 90, R: 2.28 } ), ...spokeWindows( H, - hy, { first: - 90, R: 2.28 } ), cres( 1 ), cres( - 1 ), roundedPoly( [ [ H - 2.75, - 1.35, 0.18 ], [ H - 2.75, 1.35, 0.18 ], [ H - 2.1, 1.2, 0.3 ], [ H - 1.0, 0, 0.45 ], [ H - 2.1, - 1.2, 0.3 ] ].reverse() ) ];
		for ( const s of [ - 1, 1 ] ) {

			const n = Z.clone().multiplyScalar( s );
			plate( h, 'cover', disc, V( 0, 0, s * cheek[ 0 ] * I ), X, Y, n, cheek[ 1 ], { cuts: windows, bevelSegments: 2 } );
			for ( const y of [ - hy, hy ] ) bolt( h, V( H * I, y * I, s * 0.87 * I ), n, { s: 1.05 } );
			for ( const d of [ - 104, - 72, - 36, 0, 36, 72, 104 ] ) bolt( h, V( ( H + 6.05 * Math.cos( d * D2R ) ) * I, 6.05 * Math.sin( d * D2R ) * I, s * 0.87 * I ), n, { s: 0.6, washer: false } );
			// UHMW guard rim: one half per cheek, the cable leaves through the slot between them
			const prof = [ [ 5.95, 0.24 ], [ 6.6, 0.24 ], [ 6.86, 0.4 ], [ 6.98, 0.62 ], [ 6.98, 0.98 ], [ 6.93, 1.03 ], [ 6.49, 1.03 ], [ 6.49, 0.66 ], [ 5.95, 0.66 ] ];
			h.add( 'poly', arcSweep( prof.map( ( [ r, z ] ) => [ r, s * z ] ), - fm + 2.5, fm - 2.5, 56 ), at( H * I, 0, 0 ) );
			// head lugs (inner pair) between the cheeks
			plate( h, 'cover', [ [ 0.3, - 0.69 ], [ 0.3, 0.69 ], [ - 0.06, 0.69 ], ...arc( 0, 0, 0.36, 110, 250, 8 ), [ - 0.06, - 0.69 ] ], V( 0, ( s * 1.995 - 0.125 ) * I, 0 ), X, Z, Y, 0.25, { bevel: 0.0008 } );

		}

		for ( const y of [ - hy, hy ] ) sheave( h, V( H * I, y * I, 0 ), Z );
		head.add( ...h.meshes( 'swivel head', tags ) );

	}

	// =======================================================================================
	// cable end: stop collar, shank with eye, carabiner, D-handle
	// =======================================================================================
	const stop = new THREE.Group(), hang = new THREE.Group(), attachment = new THREE.Group();
	stop.name = 'cable stop';
	hang.name = 'carabiner';
	attachment.name = 'attachment (D-handle)';
	hang.add( attachment );
	body.add( stop, hang );
	const eyeDrop = 3.95 * I, clipDrop = 3.75 * I, gripDrop = 8.2; // cable end -> eye, eye -> inside of the carabiner's lower bow
	const shank = [ [ 0.7, 0.74 ], [ 1.9, 0.52 ], [ 2.9, 0.52 ], [ 3.9, 0.34 ] ].map( ( v ) => v.map( ( n ) => n * I ) ); // down from the cable end, radius
	const skeleton = []; // handle centre line + radius, attachment-local
	{

		const ig = { cableIgnore: true }, b = new Bin();
		b.add( 'poly', rev( [ [ 0.13, 0 ], [ 0.66, 0 ], [ 0.72, - 0.06 ], [ 0.72, - 1.26 ], [ 0.66, - 1.32 ], [ 0.0001, - 1.32 ] ].reverse(), 36 ) );
		b.add( 'metal', rev( [ [ 0.15, 0 ], [ 0.15, 0.02 ], [ 0.07, 0.02 ], [ 0.07, - 0.03 ], [ 0.0001, - 0.03 ] ], 14 ), onSurface( P( 0, - 0.5, 0.715 ), Z ) );
		b.add( 'metal', G.createHexBoltHeadGeometry( { acrossFlats: 0.88 * I, height: 2.2 * I } ), onSurface( P( 0, - 1.28, 0 ), dn, Math.PI / 6 ) );
		for ( const y of [ - 1.9, - 2.8 ] ) b.add( 'poly', rev( [ [ 0.11, 0 ], [ 0.11, 0.012 ], [ 0.0001, 0.012 ] ], 12 ), onSurface( P( 0, y, 0.424 ), Z ) );
		plate( b, 'metal', roundedPoly( [ [ - 0.3, - 3.4, 0 ], [ - 0.3, - 4.3, 0.28 ], [ 0.3, - 4.3, 0.28 ], [ 0.3, - 3.4, 0 ] ], 6 ), P( - 0.11, 0, 0 ), Z, Y, X, 0.22, { holes: [ [ 0, - 3.95, 0.17 ] ] } );
		stop.add( ...b.meshes( 'cable stop', tags, ig ) );

		// D-shaped carabiner in the local XY plane, hung through the eye
		const h = new Bin(), w = 0.17, hp = { cableIgnore: true, handlePart: true };
		const loop = [ [ - 0.25, 0.1 ], [ 0.2, 0.12 ], [ 0.62, - 0.3 ], [ 0.82, - 1.2 ], [ 1.05, - 2.8 ], [ 1.0, - 3.55 ], [ 0.5, - 3.9 ], [ - 0.15, - 3.85 ], [ - 0.62, - 3.45 ], [ - 0.64, - 2.8 ], [ - 0.6, - 1.4 ], [ - 0.56, - 0.35 ] ];
		h.add( 'cover', new THREE.TubeGeometry( new THREE.CatmullRomCurve3( loop.map( ( [ x, y ] ) => P( x - 0.1, y, 0 ) ), true, 'centripetal' ), 72, w * I, 10, true ) );
		box( h, 'cover', 0.42, 2.3, 0.46, P( - 0.71, - 1.75, 0 ), 0.07 );
		h.add( 'zinc', G.createChamferedCylinderGeometry( { radius: 0.07 * I, length: 0.5 * I, chamfer: 0.0004, segments: 12, axis: 'z', center: true } ), at( - 0.71 * I, - 0.72 * I, 0 ) );
		hang.add( ...h.meshes( 'carabiner', tags, hp ) );

		// D-handle: zinc ring, sewn webbing, knurled steel grip along local X. Origin = clip eye.
		const a = new Bin(), yG = - gripDrop, half = 2.85;
		a.add( 'zinc', new THREE.TorusGeometry( 0.62 * I, 0.11 * I, 10, 36 ), new THREE.Matrix4().makeRotationY( Math.PI / 2 ).setPosition( 0, - 0.55 * I, 0 ) );
		for ( const n of [ - 1, 1 ] ) {

			const pts = [ P( n * 0.02, - 1.12, 0 ), P( n * 0.42, - 1.2, 0 ), P( n * half, yG + 1.2, 0 ), P( n * half, yG - 0.75, 0 ) ];
			a.add( 'grip', createSweptTubeGeometry( { points: bentPath( pts, 0.3 * I, 6 ), width: 1.2 * I, depth: 0.13 * I, radius: 0.0012, cornerSegments: 2, side: Z, capStart: true, capEnd: true } ) );
			// doubled, stitched end of the strap
			a.add( 'grip', createSweptTubeGeometry( { points: [ P( n * 0.64, - 1.58, 0 ), P( n * 1.36, - 3.1, 0 ) ], width: 1.1 * I, depth: 0.22 * I, radius: 0.0012, cornerSegments: 2, side: Z, capStart: true, capEnd: true } ) );
			const e = V( n, 0, 0 );
			a.add( 'zinc', rev( [ [ 0.0001, 0 ], [ 0.52, 0 ], [ 0.54, 0.03 ], [ 0.54, 0.09 ], [ 0.3, 0.1 ], [ 0.3, 0.34 ], [ 0.26, 0.4 ], [ 0.14, 0.4 ], [ 0.13, 0.22 ], [ 0.0001, 0.22 ] ], 26 ), onSurface( P( n * ( half + 0.06 ), yG, 0 ), e ) );

		}

		const bar = knurled( 0.62, 5.5, 'x', 'D-handle grip (knurl)' );
		bar.position.y = yG * I;
		Object.assign( bar.userData, hp );
		attachment.position.y = - clipDrop;
		attachment.add( ...a.meshes( 'D-handle', tags, hp ), bar );
		attachment.userData.attach = { gripCentre: P( 0, yG, 0 ), gripAxis: X.clone(), gripRadius: 0.62 * I, span: 2 * half * I };
		for ( let k = 0; k <= 8; k ++ ) skeleton.push( { p: P( ( k / 4 - 1 ) * half, yG, 0 ), r: 0.66 * I } );
		for ( const n of [ - 1, 1 ] ) for ( let k = 0; k <= 8; k ++ ) skeleton.push( { p: P( n * ( 0.4 + k / 8 * ( half - 0.4 ) ), - 1.2 + k / 8 * ( yG + 1.2 ), 0 ), r: 0.34 * I } );
		for ( const y of [ 2.7, 1 ] ) skeleton.push( { p: P( 0, y, 0 ), r: 0.95 * I } ); // carabiner

	}

	// =======================================================================================
	// route and rig
	// =======================================================================================
	const r = D.r * I, y0 = carriageY( 1 ), A0 = P( 0, 0, D.hinge );
	const pulley = ( name, [ z, y ], dir, travel, extra = {} ) => {

		const n = { type: 'pulley', name, centre: P( 0, y, z ), axis: X.clone(), radius: r, ...extra };
		n.sense = senseFor( n.centre, n.axis, n.centre.clone().add( dir ), travel );
		return n;

	};

	const nH = { type: 'anchor', name: 'handle end', point: V(), moves: 'handle' };
	const nL = { type: 'pulley', name: 'HL', centre: V(), axis: Z.clone(), radius: r, moves: 'carriage' };
	const nU = { type: 'pulley', name: 'HU', centre: V(), axis: Z.clone(), radius: r, moves: 'carriage' };
	const nE = { type: 'anchor', name: 'carriage tail', point: P( 0, 0, D.tailZ ).setY( y0 - 1.7 * I ), moves: 'carriage' };
	const tail = [ nU, pulley( 'T1', D.T1, Z, Y ), pulley( 'T2', D.T2, Y, back ), pulley( 'S', D.S, dn, back, { moves: 'stack' } ), pulley( 'T3', D.T3, Y, back ), pulley( 'B1', D.B1, dn, Z ), pulley( 'B2', D.B2, dn, Z ), nE ];
	const facing = ( deg ) => V( Math.sin( deg * D2R ), 0, Math.cos( deg * D2R ) );
	const restDir = [ Math.sin( D.rim.rest * D2R ), - Math.cos( D.rim.rest * D2R ) ];
	const axis0 = A0.clone().setY( y0 );
	const place = ( f ) => {

		const a = cross( f, Y );
		for ( const [ n, s ] of [ [ nL, - 1 ], [ nU, 1 ] ] ) {

			n.centre.copy( axis0 ).addScaledVector( f, D.up[ 0 ] * I ).addScaledVector( Y, s * D.up[ 1 ] * I );
			setNodeAxis( n, a );

		}

		nU.sense = senseFor( nU.centre, nU.axis, nU.centre.clone().addScaledVector( f, - 1 ), Y );
		nL.sense = - nU.sense;
		nH.point.copy( axis0 ).addScaledVector( f, ( D.up[ 0 ] + D.rim.R * restDir[ 0 ] ) * I ).addScaledVector( Y, D.rim.R * restDir[ 1 ] * I );
		return a;

	};

	place( facing( 0 ) );
	const rigOpt = { ratio: 2, maxLift: D.maxLiftM };
	const rig = createRouteRig( { nodes: [ nH, nL, ...tail ], ...rigOpt, cable: { radius: D.cableM / 2, radialSegments: 8, arcSegments: 18, reference: X, bounds: new THREE.Sphere( P( 0, 50, 10 ), 2.8 ) } } );
	// a rising line of pull clears the lower sheave. Same cable: the second rig gets the first one's length by
	// sliding its rest handle forward until the two agree.
	const free = ( () => {

		const f = facing( 0 ), nodes = [ nH, ...tail ], probe = createRouteRig( { nodes, ...rigOpt, cable: false } );
		let lo = 0, hi = 1;
		for ( let k = 0; k < 60; k ++ ) {

			const m = ( lo + hi ) / 2;
			if ( probe.lengthAt( { handle: f.clone().multiplyScalar( m ) }, 0 ).length < rig.restLength ) lo = m;
			else hi = m;

		}

		return createRouteRig( { nodes, ...rigOpt, cable: false, restOffsets: { handle: f.clone().multiplyScalar( hi ) } } );

	} )();
	finishTag( rig.cable.mesh, 'cable', { seed: 1, params: { radius: D.cableM / 2 } } );
	rig.cable.mesh.name = 'cable';
	body.add( rig.cable.mesh );

	/** Solve the route for these offsets, dropping the lower swivel sheave when the cable lifts off it. */
	const solve = ( off ) => {

		const a = rig.solve( off );
		if ( a.path.contacts[ 0 ].wrapDeg < 250 ) return a;
		const s = free.solve( off ), first = s.path.pieces[ 0 ];
		// a zero-length arc at the point nearest the sheave keeps the cable mesh's ring count
		const c = nL.centre.clone().add( off.carriage ?? V() ), t = THREE.MathUtils.clamp( c.clone().sub( first.a ).dot( first.dir ), 0.001, first.length - 0.001 );
		const m = first.a.clone().addScaledVector( first.dir, t ), u0 = m.clone().sub( c ), rad = u0.length();
		const pieces = [ { ...first, b: m, length: t }, { type: 'arc', name: nL.name, centre: c, axis: nL.axis.clone(), radius: rad, u0: u0.divideScalar( rad ), angle: 0, sense: nL.sense, length: 0 }, { ...first, a: m, length: first.length - t }, ...s.path.pieces.slice( 1 ) ];
		return { ...s, path: { ...s.path, pieces }, lowerFree: true };

	};

	// =======================================================================================
	// state
	// =======================================================================================
	const st = { hole: 12, pull: 0, yaw: 0, pitch: - 15, plate: 4, lift: 0, travel: 0 };
	const cableEnd = {
		name: 'handle', kind: 'cable', host: root, follow: hang, slot: attachment, node: nH, rig,
		point: V(), dir: V( 0, - 1, 0 ), pull: V(), eyeDrop, clipDrop, restHang: 'gravity', floorY: 0, swivelAxis: V(),
	};
	const off = { handle: V(), carriage: V() }, hd = V(), q = new THREE.Matrix4();
	const reachM = eyeDrop + clipDrop + ( gripDrop + 1 ) * I, hangM = clipDrop + gripDrop * I;

	/** Hanging direction from the eye: gravity, or draped forward over the floor and the footplate. */
	const drape = ( eye, f ) => {

		const floor = 0.68 * I, c = THREE.MathUtils.clamp( ( eye.y - floor ) / hangM, - 1, 1 );
		return dn.clone().multiplyScalar( c ).addScaledVector( f, Math.sqrt( 1 - c * c ) );

	};

	// what a hanging handle can touch: base beam with its front post, footplate (notched in the middle), the two splayed legs (boxes, body frame)
	const boxes = [ [ 0, - 4, 1.5, 18.5, 0, 8.1, 0 ], [ 0, 15, 1.4, 1.68, 2.2, 7.72, 0 ], ...[ - 1, 1 ].map( ( s ) => [ s * 3.58, 15, 2.28, 1.68, 2.2, 10.22, 0 ] ), ...[ - 1, 1 ].map( ( s ) => {

		const { xj, angle, tip } = D.legs, a = s * angle * D2R, m = tip / 2;
		return [ s * xj + Math.sin( a ) * m, D.upright.zRear + 1.5 + Math.cos( a ) * m, 1.5, m, 0, 3.26, a ];

	} ) ].map( ( [ x, z, hx, hz, y0, y1, a ] ) => ( { x: x * I, z: z * I, hx: hx * I, hz: hz * I, y: ( y0 + y1 ) / 2 * I, hy: ( y1 - y0 ) / 2 * I, c: Math.cos( a ), s: Math.sin( a ) } ) );
	const boxGap = ( px, py, pz, r ) => {

		let min = Infinity;
		for ( const b of boxes ) {

			const rx = px - b.x, rz = pz - b.z;
			const ex = Math.abs( rx * b.c - rz * b.s ) - b.hx, ey = Math.abs( py - b.y ) - b.hy, ez = Math.abs( rx * b.s + rz * b.c ) - b.hz;
			min = Math.min( min, Math.hypot( Math.max( ex, 0 ), Math.max( ey, 0 ), Math.max( ez, 0 ) ) + Math.min( Math.max( ex, ey, ez ), 0 ) - r );

		}

		return min;

	};
	/** Smallest gap (m) between these boxes and the handle hanging from `eye` along `d`, grip along `x`. */
	const gapAt = ( eye, d, x ) => {

		let min = Infinity;
		for ( const k of skeleton ) {

			const u = k.p.x, w = clipDrop - k.p.y;
			min = Math.min( min, boxGap( eye.x + x.x * u + d.x * w, eye.y + x.y * u + d.y * w, eye.z + x.z * u + d.z * w, k.r ) );

		}

		return min;

	};
	/** The same for the stop collar and shank, from the cable end `p` along the cable. */
	const shankGap = ( p, d ) => Math.min( ...shank.map( ( [ t, r ] ) => boxGap( p.x + d.x * t, p.y + d.y * t, p.z + d.z * t, r ) ) );

	const boxTop = 10.3 * I + 0.02, probe = V();

	function apply() {

		const f = facing( st.yaw ), a = place( f ), y = heightAt( st.hole ), dy = y - y0, p = st.pitch * D2R;
		const d = f.clone().multiplyScalar( Math.cos( p ) ).addScaledVector( Y, Math.sin( p ) );
		const h = nH.point.clone().setY( nH.point.y + dy );
		let t = st.pull * D.travelM;
		const limit = ( gap, v ) => { if ( v > 1e-6 ) t = Math.min( t, Math.max( 0, gap / v - reachM ) ); };
		limit( h.y - 0.06, - d.y ); // the hand stops at the floor and at arm's reach overhead
		limit( 2.75 - h.y, d.y );
		if ( Math.min( h.y, h.y + d.y * t ) - reachM < boxTop ) {

			// and where the handle first meets a leg or the footplate
			const free = ( v ) => gapAt( probe.copy( h ).addScaledVector( d, v + eyeDrop ), d, a ) > 0.004;
			for ( let v = 0.06; v < t; v += 0.01 ) if ( ! free( v ) ) {

				let lo = Math.max( 0, v - 0.01 ), hi = v;
				for ( let k = 0; k < 10; k ++ ) { const m = ( lo + hi ) / 2; if ( free( m ) ) lo = m; else hi = m; }
				t = lo;
				break;

			}

		}

		st.travel = t;
		off.carriage.set( 0, dy, 0 );
		off.handle.set( 0, dy, 0 ).addScaledVector( d, t );
		let s = solve( off );
		if ( s.lift < - 1e-7 ) {

			// a rising pull first slackens the cable (the end hangs below the head) and the stack cannot sink below
			// rest: the hand swings forward round the head until the cable is taut
			const h0 = off.handle.clone();
			let lo = 0, hi = 0.25;
			const tryAt = ( m ) => { off.handle.copy( h0 ).addScaledVector( f, m ); s = solve( off ); return s.lift; };
			for ( let k = 0; k < 24; k ++ ) { const m = ( lo + hi ) / 2; if ( tryAt( m ) < 0 ) lo = m; else hi = m; }
			tryAt( hi );

		}

		// lay the handle: shank along the cable, the rest hanging (or draped) from its eye. False = no clear pose from here
		const dir = V(), eye = V();
		const settle = () => {

			const first = s.path.pieces[ 0 ];
			dir.copy( first.a ).sub( first.b ).normalize();
			eye.copy( first.a ).addScaledVector( dir, eyeDrop );
			hd.copy( dn ).lerp( dir, THREE.MathUtils.smoothstep( t, 0, 0.06 ) ).normalize();
			if ( eye.y + hd.y * hangM < 0.68 * I ) hd.copy( drape( eye, f ) );
			if ( eye.y - hangM > boxTop ) return true;
			if ( shankGap( first.a, dir ) < 0.0015 ) return false;
			if ( gapAt( eye, hd, a ) >= 0.0015 ) return true;
			// a slack handle lies against whatever is under it: swing it forward until it only touches
			const tilt = ( v ) => hd.copy( f ).multiplyScalar( Math.sin( v ) ).addScaledVector( Y, - Math.cos( v ) );
			let lo = Math.atan2( hd.dot( f ), - hd.y ), hi = lo;
			while ( hi < 1.75 && gapAt( eye, tilt( hi ), a ) < 0.0015 ) { lo = hi; hi += 0.035; }
			if ( hi >= 1.75 ) return false;
			for ( let k = 0; k < 12; k ++ ) { const m = ( lo + hi ) / 2; if ( gapAt( eye, tilt( m ), a ) < 0.0015 ) lo = m; else hi = m; }
			tilt( hi );
			return true;

		};
		st.held = ! settle();
		if ( st.held ) {

			// position 1, head turned over the footplate's corner: the corner holds the cable end off, a little further out
			const h0 = off.handle.clone();
			const tryAt = ( m ) => { off.handle.copy( h0 ).addScaledVector( f, m ); s = solve( off ); return settle(); };
			let lo = 0, hi = 0.01;
			while ( hi < 0.15 && ! tryAt( hi ) ) { lo = hi; hi += 0.01; }
			for ( let k = 0; k < 6; k ++ ) { const m = ( lo + hi ) / 2; if ( tryAt( m ) ) hi = m; else lo = m; }
			tryAt( hi );

		}

		rig.cable.setPath( s.path );
		rig.state = s;
		st.lift = Math.max( 0, s.lift );
		st.lowerFree = !! s.lowerFree;
		stack.setLift( st.lift );
		carriage.position.copy( A0 ).setY( y );
		head.rotation.y = Math.atan2( - f.z, f.x );
		const first = s.path.pieces[ 0 ];
		stop.position.copy( first.a );
		q.makeBasis( a, neg( dir ), cross( a, neg( dir ) ) );
		stop.quaternion.setFromRotationMatrix( q );
		const yA = neg( hd ), xA = a.clone().addScaledVector( yA, - a.dot( yA ) ).normalize();
		hang.position.copy( eye );
		hang.quaternion.setFromRotationMatrix( q.makeBasis( xA, yA, cross( xA, yA ) ) );
		cableEnd.point.copy( first.a ).add( body.position );
		cableEnd.dir.copy( hd );
		cableEnd.pull.copy( d );
		cableEnd.swivelAxis.copy( a );
		return s;

	}

	const set = ( v = {} ) => {

		const num = ( x, d ) => ( Number.isFinite( Number( x ) ) ? Number( x ) : d ), clamp = THREE.MathUtils.clamp;
		if ( v.carriageHeight !== undefined ) st.hole = clampHole( v.carriageHeight );
		if ( v.slide !== undefined ) st.hole = clamp( num( v.slide, 1 ), 1, D.holes.count );
		if ( v.pull !== undefined ) st.pull = clamp( num( v.pull, 0 ), 0, 1 );
		if ( v.pullDirection !== undefined ) st.yaw = clamp( num( v.pullDirection, 0 ), - D.swivel, D.swivel );
		if ( v.pullPitch !== undefined ) st.pitch = clamp( num( v.pullPitch, 0 ), ...D.pitchRange );
		if ( v.selectedPlate !== undefined ) st.plate = stack.setSelected( v.selectedPlate );
		const s = apply();
		return { ...st, length: s.length, load: plateLoad( st.plate ), handleLoad: plateLoad( st.plate ) / 2 };

	};

	const frameMeshes = fixed.meshes( 'frame', tags );
	body.add( ...frameMeshes );
	root.userData.anchors = { cableEnds: [ cableEnd ] };
	const api = root.userData;
	for ( const [ name, key ] of Object.entries( { CarriageHeight: 'carriageHeight', Pull: 'pull', PullDirection: 'pullDirection', PullPitch: 'pullPitch', SelectedPlate: 'selectedPlate' } ) ) api[ `set${name}` ] = ( v ) => set( { [ key ]: v } );
	api.slideCarriage = ( n ) => set( { slide: n } );
	api.setState = set;
	Object.assign( api, {
		state: st, rig, rigFree: free, solve, stack, dims: D, zShift: body.position.z, frameMeshes,
		groups: { carriage, head, stop, hang, attachment, lifted: stack.lifted, pinGroup: stack.pin },
		cableRoute: { ratio: '2:1', nodes: rig.nodes.map( ( n ) => n.name ), restLength: rig.restLength },
		/** Plunger axis on the rail face, and the hole it should sit in (world). */
		pinWorld: () => ( { pin: P( 1, 0, D.rail.z - D.hinge ).applyMatrix4( carriage.matrixWorld ), hole: body.localToWorld( P( 1, 0, D.rail.z ).setY( carriageY( st.hole ) ) ) } ),
		handleWorld: () => [ ...skeleton.map( ( k ) => ( { p: k.p.clone().applyMatrix4( attachment.matrixWorld ), r: k.r } ) ), ...shank.slice( 1 ).map( ( [ d, r ] ) => ( { p: V( 0, - d, 0 ).applyMatrix4( stop.matrixWorld ), r } ) ) ],
	} );
	set( { carriageHeight: o.carriageHeight, pull: o.pull, pullDirection: o.pullDirection, pullPitch: o.pullPitch, selectedPlate: o.selectedPlate } );

	return initFinish( root, meta, o.finish );

}
