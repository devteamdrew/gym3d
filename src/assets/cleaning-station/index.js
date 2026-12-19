// Wipes and spray cleaning station (`cleaning-station`). Brushed steel cylinder with a lift-off lid, a wipe pulled
// through the rubber nozzle, a waste opening in front, a curved rear door over the bin, and a spray bottle in a
// wire holder on the side.
//
// build( { door = 0, contents = true, bottle = true, detail = 'high', finish } )
//   door      live, 0 = shut, 1 = open 115 degrees on its hinge
//   contents  wipe, roll and bucket; false = empty station
//   bottle    false = without spray bottle and holder
// userData.setDoor( v ); userData.parts.door (group on the hinge axis); userData.state.angle (degrees)
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { revolveProfile, createPlateGeometry, createBevelBoxGeometry, MeshBuilder, INCH } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { createSweptTubeGeometry } from '../_shared/swept-tube.js';

const MM = 0.001, rad = THREE.MathUtils.degToRad, V = ( x, y, z ) => new THREE.Vector3( x, y, z );

export const STATION = Object.freeze( {
	height: 36 * INCH, base: 7 * INCH, baseH: 24 * MM, floor: 22 * MM,
	R: 165 * MM, t: 1.2 * MM, lidR: 170.5 * MM, skirt: 32 * MM,
	window: { half: 41, low: 463 * MM, high: 606 * MM, r: 18 * MM },
	door: { half: 75, low: 27 * MM, high: 602 * MM, open: 115, gap: 1.6 * MM }, shelf: 618 * MM, pin: 2.4 * MM,
	bin: { top: 5.5 * INCH, bottom: 120 * MM, height: 16.5 * INCH }, bucket: { r: 5.5 * INCH, height: 10 * INCH },
	bottle: { r: 42 * MM, height: 311 * MM, y: 619 * MM }, wire: 2.2 * MM,
} );
const S = STATION, DETAIL = { high: { round: 108, small: 24, wire: 4, sheet: [ 36, 14 ] }, low: { round: 36, small: 12, wire: 2, sheet: [ 16, 7 ] } };

const lathe = ( p, seg, closed = false, crease = 35 ) => revolveProfile( p, { segments: seg, closed, creaseAngle: crease } );

/**
 * Curved sheet on the cylinder. Angles in degrees from the back (-z) towards +x. `rows( a )` lists the solid
 * height ranges [ y0, y1 ] at an angle (default one range y0..y1); `breaks` = angles where they change.
 */
function wrap( a0, a1, y0, y1, det, o = {} ) {

	const t = o.t ?? S.t, R = o.R ?? S.R, rows = o.rows ?? ( () => [ [ y0, y1 ] ] ), b = new MeshBuilder(), E = 1e-4;
	const n = Math.max( 2, Math.round( det.round * ( a1 - a0 ) / 360 ) ), cols = [ ...Array.from( { length: n + 1 }, ( _, i ) => a0 + ( a1 - a0 ) * i / n ), ...( o.breaks ?? [] ) ].sort( ( p, q ) => p - q ).filter( ( a, i, l ) => i === 0 || a - l[ i - 1 ] > 1e-3 );
	const P = ( a, r, y ) => [ r * Math.sin( rad( a ) ), y, - r * Math.cos( rad( a ) ) ], N = ( a, s ) => P( a, s, 0 ), T = ( a, s ) => [ s * Math.cos( rad( a ) ), 0, s * Math.sin( rad( a ) ) ], cache = new Map();
	const v = ( a, r, y, nor ) => { const k = [ a, r, y, ...nor ].map( ( x ) => x.toFixed( 6 ) ).join(); if ( ! cache.has( k ) ) cache.set( k, b.vertex( P( a, r, y ), nor, rad( a ) * R, y ) ); return cache.get( k ); };
	const ri = R - t;
	for ( let i = 0; i < cols.length - 1; i ++ ) {

		const l = cols[ i ], r = cols[ i + 1 ], A = rows( l + E ), B = rows( r - E );
		A.forEach( ( [ p0, p1 ], k ) => {

			const [ q0, q1 ] = B[ k ];
			b.quad( v( l, R, p0, N( l, 1 ) ), v( l, R, p1, N( l, 1 ) ), v( r, R, q1, N( r, 1 ) ), v( r, R, q0, N( r, 1 ) ) );
			b.quad( v( r, ri, q0, N( r, - 1 ) ), v( r, ri, q1, N( r, - 1 ) ), v( l, ri, p1, N( l, - 1 ) ), v( l, ri, p0, N( l, - 1 ) ) );
			b.quad( v( l, R, p1, [ 0, 1, 0 ] ), v( l, ri, p1, [ 0, 1, 0 ] ), v( r, ri, q1, [ 0, 1, 0 ] ), v( r, R, q1, [ 0, 1, 0 ] ) );
			b.quad( v( l, ri, p0, [ 0, - 1, 0 ] ), v( l, R, p0, [ 0, - 1, 0 ] ), v( r, R, q0, [ 0, - 1, 0 ] ), v( r, ri, q0, [ 0, - 1, 0 ] ) );

		} );

	}

	// end walls: wherever a range has nothing beside it
	const full = Math.abs( a1 - a0 - 360 ) < 1e-6;
	for ( const a of cols ) {

		const L = a === a0 ? ( full ? rows( a1 - E ) : [] ) : rows( a - E ), Q = a === a1 ? ( full ? rows( a0 + E ) : [] ) : rows( a + E );
		for ( const [ X, Y, s ] of [ [ L, Q, 1 ], [ Q, L, - 1 ] ] ) for ( const [ p0, p1 ] of X ) {

			if ( full && a === a1 ) continue;
			let at = p0;
			for ( const [ c0, c1 ] of [ ...Y, [ p1, p1 ] ] ) {

				const top = Math.min( p1, c0 );
				if ( top - at > 1e-5 ) { const q = [ v( a, R, at, T( a, s ) ), v( a, R, top, T( a, s ) ), v( a, ri, top, T( a, s ) ), v( a, ri, at, T( a, s ) ) ]; b.quad( ...( s > 0 ? q : q.reverse() ) ); }
				at = Math.max( at, c1 );

			}

		}

	}

	return b.build( 'sheet' );

}

const polar = ( a, r, y = 0 ) => V( r * Math.sin( rad( a ) ), y, - r * Math.cos( rad( a ) ) );

// the hinge pin sits on the outside of the seam between body and door
const HINGE = S.door.half, pinAt = polar( - HINGE, S.R - S.t / 2 + 1.4 * MM ), seam = THREE.MathUtils.radToDeg( ( S.pin * 0.83 ) / S.R );

// ------------------------------------------------------------------ parts
function bodyParts( det ) {

	const W = S.window, D = S.door, top = S.height - 4 * MM, f = S.floor, steel = [];
	const inner = S.R - S.t;
	const free = D.half, hung = 360 - D.half - seam, over = D.high + D.gap, c = THREE.MathUtils.radToDeg( W.r / S.R ), w0 = 180 - W.half, w1 = 180 + W.half;
	const turn = Array.from( { length: 5 }, ( _, i ) => c * ( 1 - Math.cos( ( i / 4 ) * Math.PI / 2 ) ) );
	const holes = ( a, lo, hi ) => {

		if ( a <= w0 || a >= w1 ) return [ [ lo, hi ] ];
		const d = Math.min( a - w0, w1 - a ) / c, k = d >= 1 ? 0 : W.r * ( 1 - Math.sqrt( Math.max( 0, 1 - ( 1 - d ) ** 2 ) ) );
		return [ [ lo, W.low + k ], [ W.high - k, hi ] ];

	};

	steel.push( wrap( 0, 360, 0, 0, det, { breaks: [ free, hung, ...turn.flatMap( ( d ) => [ w0 + d, w1 - d ] ) ], rows: ( a ) => holes( a, a > free && a < hung ? S.floor - 0.2 * MM : over, top ) } ) );

	// door stop on the free side, hinge leaf inside, and the shelf for the bucket
	// the inside is dull and dark: a thin skin of its own
	const dark = wrap( free + 6, hung - 9, 0, 0, det, { R: inner + 0.1 * MM, t: 0.3 * MM, breaks: turn.flatMap( ( d ) => [ w0 + d, w1 - d ] ), rows: ( a ) => holes( a, f, S.shelf - 1 * MM ) } );
	const w = { R: inner + 0.15 * MM, t: 1.6 * MM };
	steel.push( wrap( D.half + 0.3, D.half + 5, S.floor, D.high + 8 * MM, det, w ), wrap( D.half - 6, D.half + 5, S.floor, D.high + 8 * MM, det, { R: inner - 1.2 * MM, t: 1.2 * MM } ) );
	steel.push( wrap( 360 - D.half - 8, 360 - D.half - seam - 0.4, S.floor, D.high + 8 * MM, det, w ) );
	steel.push( lathe( [ [ 0, S.shelf - 1.5 * MM ], [ inner - 1 * MM, S.shelf - 1.5 * MM ], [ inner + 0.2 * MM, S.shelf - 1 * MM ], [ inner + 0.2 * MM, S.shelf ], [ 0, S.shelf ] ], det.round ) );
	// base: rolled foot ring with the floor plate in it
	const B = S.base;
	steel.push( lathe( [ [ B - 14 * MM, 0 ], [ B - 3 * MM, 0 ], [ B - 0.6 * MM, 1.5 * MM ], [ B, 3.5 * MM ], [ B, 18.5 * MM ], [ B - 0.8 * MM, 20.6 * MM ], [ B - 2.6 * MM, 21.6 * MM ], [ S.R + 2 * MM, f - 0.2 * MM ], [ S.R + 1 * MM, f ], [ 0, f ], [ 0, f - 2 * MM ], [ B - 14 * MM, f - 2 * MM ], [ B - 14 * MM, 0 ] ], det.round ) );
	return { steel: mergeAll( steel, 'body' ), dark };

}

function hinge( det ) {

	const p = [], y0 = S.door.low + 2 * MM, y1 = S.door.high - 2 * MM, n = det.round > 40 ? 22 : 6, h = ( y1 - y0 ) / n, r = S.pin;
	p.push( [ 0, y0 ] );
	for ( let i = 0; i < n; i ++ ) p.push( [ r - 0.3 * MM, y0 + i * h ], [ r, y0 + i * h + 0.4 * MM ], [ r, y0 + ( i + 1 ) * h - 0.4 * MM ], [ r - 0.3 * MM, y0 + ( i + 1 ) * h ] );
	p.push( [ 0, y1 ] );
	return lathe( p, 12, false, 60 ).translate( pinAt.x, 0, pinAt.z );

}

function doorParts( det ) {

	const D = S.door, gap = THREE.MathUtils.radToDeg( D.gap / S.R ), a0 = - D.half + seam, a1 = D.half - gap, inner = S.R - S.t;
	const steel = [ wrap( a0, a1, D.low, D.high, det ) ];
	// hems that stiffen the edges
	for ( const [ y0, y1 ] of [ [ D.low + 1 * MM, D.low + 13 * MM ], [ D.high - 13 * MM, D.high - 1 * MM ] ] ) steel.push( wrap( a0 + 5, a1 - 7.5, y0, y1, det, { R: inner + 0.15 * MM, t: 1.1 * MM } ) );
	steel.push( wrap( a1 - 10, a1 - 7.5, D.low + 1 * MM, D.high - 1 * MM, det, { R: inner + 0.15 * MM, t: 1.1 * MM } ) );
	const pull = lathe( [ [ 0, - 6 * MM ], [ 8 * MM, - 6 * MM ], [ 8 * MM, 0 ], [ 15 * MM, 0 ], [ 15.6 * MM, 2 * MM ], [ 14.4 * MM, 5 * MM ], [ 11.8 * MM, 6 * MM ], [ 9.6 * MM, 4.8 * MM ], [ 9 * MM, 2.4 * MM ], [ 0, 2 * MM ] ], det.small );
	const a = a1 - 12, p = polar( a, S.R - 0.2 * MM, 315 * MM );
	pull.applyQuaternion( new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), polar( a, 1 ) ) ).translate( p.x, p.y, p.z );
	return { steel: mergeAll( steel, 'door' ), pull, dark: wrap( a0 + 5, a1 - 10, D.low + 13 * MM, D.high - 13 * MM, det, { R: inner + 0.1 * MM, t: 0.3 * MM } ) };

}

function lidGeometry( det ) {

	const H = S.height, R = S.lidR, t = 1.2 * MM, i = S.R + 0.2 * MM, hole = 17 * MM;
	return lathe( [ [ hole, H - t - 1 * MM ], [ i - 2 * MM, H - 4 * MM ], [ i, H - 4 * MM ], [ i, H - S.skirt ], [ i + 0.6 * MM, H - S.skirt - 0.8 * MM ], [ R - 0.6 * MM, H - S.skirt - 0.8 * MM ], [ R, H - S.skirt ], [ R, H - 6 * MM ], [ R - 0.8 * MM, H - 4 * MM ], [ R - 3 * MM, H - 2.6 * MM ], [ hole, H - 1 * MM ] ], det.round + 24, true );

}

const nozzle = ( det ) => { const H = S.height; return lathe( [ [ 11 * MM, H - 12 * MM ], [ 16.8 * MM, H - 12 * MM ], [ 17 * MM, H - 1 * MM ], [ 22 * MM, H - 1 * MM ], [ 22 * MM, H + 0.4 * MM ], [ 20 * MM, H + 2.6 * MM ], [ 14 * MM, H + 3 * MM ], [ 9.5 * MM, H ], [ 9 * MM, H - 4 * MM ] ], det.small + 8, true ); };

/** Open vessel with a rolled rim. */
function vessel( r0, r1, y, h, t, rim, det ) {

	return lathe( [ [ 0, y ], [ r0 - 4 * MM, y ], [ r0, y + 4 * MM ], [ r1 - t * 0.5, y + h - rim * 2.4 ], [ r1 + rim * 0.5, y + h - rim * 2.2 ], [ r1 + rim, y + h - rim * 1.4 ], [ r1 + rim, y + h - rim * 0.5 ], [ r1 + rim * 0.5, y + h ], [ r1 - t, y + h ], [ r1 - t * 1.5, y + h - rim ], [ r0 - t, y + 5 * MM ], [ r0 - 5 * MM, y + t ], [ 0, y + t ] ], det.round );

}

/** Wipe gathered in the nozzle and fanning out above the lid; a twisted strand runs down into the roll. */
function wipe( det ) {

	const [ nu, nv ] = det.sheet, b = new MeshBuilder(), H = S.height, low = S.shelf + 160 * MM;
	const P = ( u, v ) => {

		if ( v < 0 ) { const k = - v, a = u * 5 + k * 5, r = ( 2.2 + 3.2 * ( 1 - u * u ) ) * MM; return V( r * Math.cos( a ) + 19 * MM * k ** 3, H - 2 * MM + ( low - H ) * k, r * Math.sin( a ) ); }
		const w = ( 5.5 + 62 * v ** 0.85 ) * MM, h = ( 100 - 22 * u * u + 5 * Math.sin( u * 7 + 1 ) ) * MM * v;
		const pleat = ( 4.5 + 13 * v ) * MM * Math.sin( u * 8.2 + 0.7 ) + 9 * MM * v * v * Math.sin( u * 3.1 - 0.8 ) + 2.5 * MM * v * Math.sin( u * 17 + v * 4 );
		const n = Math.min( 1, v * 6 ), a = u * 5, r = ( 2.2 + 3.2 * ( 1 - u * u ) ) * MM; // out of the twist
		return V( ( w * u * ( 1 - 0.12 * v * u * u ) + 10 * MM * v * v ) * n + r * Math.cos( a ) * ( 1 - n ), H - 2 * MM + h - 13 * MM * v * v * v * u * u, pleat * n + r * Math.sin( a ) * ( 1 - n ) );

	};
	const vs = [ - 1, - 0.85, - 0.65, - 0.4, - 0.15, ...Array.from( { length: nv + 1 }, ( _, i ) => ( i / nv ) ** 1.3 ) ], t = 0.18 * MM;
	const sides = [ 1, - 1 ].map( ( s ) => vs.map( ( v ) => Array.from( { length: nu + 1 }, ( _, i ) => {

		const u = - 1 + ( 2 * i ) / nu, e = 1e-3, p = P( u, v ), n = P( Math.min( 1, u + e ), v ).sub( P( Math.max( - 1, u - e ), v ) ).cross( P( u, Math.min( 1, v + e ) ).sub( P( u, v - e ) ) ).normalize().multiplyScalar( s );
		return b.vertex( p.addScaledVector( n, t ).toArray(), n.toArray(), u * 0.07, v * 0.1 );

	} ) ) );
	const [ A, B ] = sides, last = vs.length - 1;
	for ( let i = 0; i < last; i ++ ) { b.strip( A[ i ], A[ i + 1 ] ); b.strip( B[ i ], B[ i + 1 ] ); }
	b.strip( A[ last ], B[ last ] );
	b.strip( A[ 0 ], B[ 0 ] );
	for ( const c of [ 0, nu ] ) b.strip( A.map( ( r ) => r[ c ] ), B.map( ( r ) => r[ c ] ) );
	return b.build( 'wipe' );

}

const roll = ( det ) => { const y = S.shelf + 2 * MM, h = 212 * MM, r = 112 * MM, i = 22 * MM; return lathe( [ [ i, y ], [ r - 2 * MM, y ], [ r, y + 2 * MM ], [ r, y + h - 2 * MM ], [ r - 2 * MM, y + h ], [ i, y + h ] ], det.round / 2, true ); };

/** Spray bottle on y = 0, nozzle towards +z. */
function bottleParts( det ) {

	const r = S.bottle.r, n = det.small + 12;
	const body = lathe( [ [ 0, 2 * MM ], [ r - 12 * MM, 2 * MM ], [ r - 9 * MM, 0 ], [ r - 4 * MM, 0 ], [ r - 1 * MM, 1.4 * MM ], [ r, 5 * MM ], [ r, 14 * MM ], [ r - 1 * MM, 16 * MM ], [ r - 1 * MM, 138 * MM ], [ r, 140 * MM ], [ r, 150 * MM ], ...new THREE.SplineCurve( [ [ 0, 150 ], [ 1.6, 160 ], [ 6, 172 ], [ 14, 187 ], [ 21, 201 ], [ 25.5, 214 ], [ 27.5, 226 ], [ 28, 236 ] ].map( ( q ) => new THREE.Vector2( r - q[ 0 ] * MM, q[ 1 ] * MM ) ) ).getPoints( det.small ).slice( 1 ).map( ( q ) => [ q.x, q.y ] ), [ 0, 236 * MM ] ], n, false, 24 );
	// collar with grip ribs
	const ribs = new THREE.Shape( Array.from( { length: 60 }, ( _, i ) => { const a = ( i / 60 ) * Math.PI * 2, q = ( i % 2 ? 16.2 : 17 ) * MM; return new THREE.Vector2( q * Math.cos( a ), q * Math.sin( a ) ); } ) );
	const collar = createPlateGeometry( ribs, { thickness: 18 * MM, bevel: 0.8 * MM, bevelSegments: 1, creaseAngle: 20 } ).rotateX( - Math.PI / 2 ).translate( 0, 240 * MM, 0 );
	// head, seen from the side: z forward, y up
	const pl = ( pts, t, b ) => { const s = new THREE.Shape(); s.moveTo( pts[ 0 ][ 0 ] * MM, pts[ 0 ][ 1 ] * MM ); for ( const p of pts.slice( 1 ) ) p.length === 2 ? s.lineTo( p[ 0 ] * MM, p[ 1 ] * MM ) : s.quadraticCurveTo( ...p.map( ( x ) => x * MM ) ); s.closePath(); return createPlateGeometry( s, { thickness: t * MM, bevel: b * MM, bevelSegments: det.wire > 2 ? 3 : 1, curveSegments: det.wire + 2, creaseAngle: 40 } ).rotateY( - Math.PI / 2 ); };
	const head = [ collar, pl( [ [ - 13, 248 ], [ 13, 248 ], [ 14, 270 ], [ 16, 284, 24, 285 ], [ 46, 287 ], [ 48, 306 ], [ 20, 310 ], [ - 14, 311, - 30, 300 ], [ - 40, 292, - 37, 284 ], [ - 18, 284, - 14, 268 ] ], 23, 4 ) ];
	const tip = lathe( [ [ 0, 0 ], [ 8.4 * MM, 0 ], [ 8.4 * MM, 11 * MM ], [ 7.2 * MM, 13 * MM ], [ 3 * MM, 13 * MM ], [ 2 * MM, 10.5 * MM ], [ 0, 10.5 * MM ] ], det.small ).rotateX( Math.PI / 2 ).translate( 0, 296 * MM, 47 * MM );
	const lever = pl( [ [ 24, 287 ], [ 31, 287 ], [ 36, 272, 47, 258 ], [ 54, 247, 52, 236 ], [ 47, 233 ], [ 47, 246, 40, 256 ], [ 28, 270, 24, 287 ] ], 15, 1.6 );
	return { body, head: mergeAll( head, 'spray-head' ), trigger: mergeAll( [ tip, lever ], 'trigger' ) };

}

/** Wire basket on a screwed back strap; the bottle's axis is x = z = 0, its bottom y = 0, the body at -x. */
function holder( det, back ) {

	const w = S.wire, r = S.bottle.r + 1 * MM + w, parts = [], seg = det.round > 40 ? 36 : 18;
	const tube = ( points ) => createSweptTubeGeometry( { points, width: 2 * w, depth: 2 * w, radius: w * 0.95, cornerSegments: det.wire > 2 ? 2 : 1, side: V( 0.123, 0.97, 0.21 ), capStart: true, capEnd: true } );
	const ring = ( y ) => { const p = Array.from( { length: 9 }, ( _, i ) => { const a = ( i / 8 ) * Math.PI * 2; return [ r + w * Math.cos( a ), y + w * Math.sin( a ) ]; } ).slice( 0, 8 ); return lathe( p, seg, true, 80 ); };
	const yr = [ 34 * MM, 112 * MM ];
	for ( const y of yr ) parts.push( ring( y ) );
	// two U wires cross under the bottle and run up outside the rings
	for ( const a of [ Math.PI / 4, - Math.PI / 4 ] ) {

		const q = r + 2 * w - 0.3 * MM, c = 12 * MM, y = - w, pts = [ V( - q, yr[ 1 ] + 5 * MM, 0 ), V( - q, y + c, 0 ) ];
		for ( let i = 1; i <= 4; i ++ ) { const u = ( i / 4 ) * Math.PI / 2; pts.push( V( - q + c * ( 1 - Math.cos( u ) ), y + c * ( 1 - Math.sin( u ) ), 0 ) ); }
		const m = pts.slice().reverse().map( ( p ) => V( - p.x, p.y, 0 ) );
		parts.push( tube( [ ...pts, ...m ].map( ( p ) => p.setY( p.y - ( a < 0 ? 2 * w : 0 ) ).applyAxisAngle( V( 0, 1, 0 ), a ) ) ) );

	}

	// strap on the body with two screws
	const x = - back + 1 * MM;
	parts.push( createBevelBoxGeometry( { width: 2 * MM, height: 118 * MM, depth: 20 * MM, radius: 0.7 * MM, segments: 1 } ).translate( x, 68 * MM, 0 ) );
	for ( const y of yr ) parts.push( createBevelBoxGeometry( { width: back - r - w * 0.4 - 1.5 * MM, height: 5 * MM, depth: 8 * MM, radius: 0.8 * MM, segments: 1 } ).translate( - ( back + r + w * 0.4 - 1.5 * MM ) / 2, y, 0 ) );
	const screws = [ 18 * MM, 72 * MM ].map( ( y ) => lathe( [ [ 0, 0 ], [ 4 * MM, 0 ], [ 3.4 * MM, 1.5 * MM ], [ 1.2 * MM, 2.2 * MM ], [ 0, 2.2 * MM ] ], 14 ).rotateZ( - Math.PI / 2 ).translate( x + 1 * MM, y, 0 ) );
	return { wire: mergeAll( parts, 'holder' ), screws: mergeAll( screws, 'holder-screws' ) };

}

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high, on = ( k ) => options[ k ] !== false && options[ k ] !== 'false';
	const contents = on( 'contents' ), bottle = on( 'bottle' );
	const root = new THREE.Group(), body = new THREE.Group(), door = new THREE.Group();
	root.name = 'cleaning-station';
	body.name = 'station';
	door.name = 'door';
	root.add( body );
	body.add( door );
	const add = ( geo, slot, name, o = {}, parent = body ) => { const m = new THREE.Mesh( geo, undefined ); m.name = name; finishTag( m, slot, o ); parent.add( m ); return m; };
	const brushed = ( x = 0, z = 0 ) => ( { family: 'turned', params: { axis: [ 0, 1, 0 ], origin: [ x, 0, z ] } } );

	const shell = bodyParts( det );
	add( shell.steel, 'frame', 'body', brushed() );
	add( shell.dark, 'inside', 'body-inside' );
	add( lidGeometry( det ), 'frame', 'lid', brushed() );
	add( nozzle( det ), 'rubber', 'nozzle' );
	add( hinge( det ), 'hardware', 'hinge' );
	add( vessel( S.bin.bottom, S.bin.top - 5 * MM, S.floor, S.bin.height, 2.5 * MM, 5 * MM, det ), 'bin', 'bin' );

	door.position.copy( pinAt );
	const D = doorParts( det );
	add( D.steel.translate( - pinAt.x, 0, - pinAt.z ), 'frame', 'door-sheet', brushed( - pinAt.x, - pinAt.z ), door );
	add( D.dark.translate( - pinAt.x, 0, - pinAt.z ), 'inside', 'door-inside', {}, door );
	add( D.pull.translate( - pinAt.x, 0, - pinAt.z ), 'rubber', 'door-pull', {}, door );

	if ( contents ) {

		add( vessel( S.bucket.r - 14 * MM, S.bucket.r - 4 * MM, S.shelf, S.bucket.height, 2 * MM, 4 * MM, det ), 'bottle', 'bucket' );
		add( roll( det ), 'wipe', 'roll' );
		add( wipe( det ), 'wipe', 'wipe' );

	}

	if ( bottle ) {

		// on the +x side, above the door
		const back = S.bottle.r + 1 * MM + 4.6 * S.wire + 2 * MM, at = V( S.R + back, S.bottle.y, 0 ), B = bottleParts( det ), H = holder( det, back );
		for ( const [ g, slot, name ] of [ [ B.body, 'bottle', 'bottle' ], [ B.head, 'bottle', 'spray-head' ], [ B.trigger, 'trigger', 'trigger' ], [ H.wire, 'metal', 'bottle-holder' ], [ H.screws, 'hardware', 'holder-screws' ] ] ) add( g.translate( at.x, at.y, at.z ), slot, name );

	}

	// centre the footprint of the shut station
	const box = new THREE.Box3().setFromObject( body );
	body.position.set( - ( box.min.x + box.max.x ) / 2, 0, - ( box.min.z + box.max.z ) / 2 );
	// the door hangs straight off the root, so that it moves as a part of its own
	door.position.add( body.position );
	root.add( door );

	const state = { door: 0, angle: 0 };
	root.userData.parts = { door };
	root.userData.state = state;
	root.userData.setDoor = ( v ) => {

		state.door = Math.min( 1, Math.max( 0, Number( v ) || 0 ) );
		state.angle = state.door * S.door.open;
		door.rotation.y = rad( state.angle );

	};

	root.userData.setDoor( options.door ?? 0 );
	root.userData.anchors = { axis: V( 0, 0, 0 ).add( body.position ) };
	root.userData.dims = { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y, body: S.height };
	return initFinish( root, meta, options.finish );

}
