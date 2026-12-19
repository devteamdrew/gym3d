// Wall-mounted bottle-filler fountain: chilled cooler cabinet, plastic apron with push bars, brushed stainless basin
// with a bubbler, and a bottle-filling alcove above. Dimensions and their sources: Metres, +Z = front.
// Wall piece: modelled with its lowest point (cabinet bottom) on y = 0; userData.mount gives the height above the floor.
//
// Internally every size is in mm with d = distance out from the wall (z = d - 241.5).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { PartBin, cylY } from '../_shared/linear-carriage.js';
import meta from './meta.json';

const mm = 0.001;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/** All sizes in mm; heights from the cabinet bottom (318 above the floor). */
export const DIM = {
	depth: 483, top: 992, floorGap: 318,
	cab: { hw: 190, y1: 372, d0: 149, d1: 300 },
	apron: { y0: 368, y1: 462, a: 229.5, b: 210, cz: 267, n: 3.2 },
	rim: 478, orifice: 517,
	house: { hw: 229, d: 100, alcove: 185, y1: 890, canopy: 112 },
	spout: { d: 92, y: 868 },
	bubbler: { x: 150, d: 392 },
};

const D = DIM, Z = ( d ) => ( d - D.depth / 2 ) * mm;

function box( x0, x1, y0, y1, d0, d1, r = 1.5 ) {

	const s = [ x1 - x0, y1 - y0, d1 - d0 ];
	return G.createBevelBoxGeometry( { width: s[ 0 ] * mm, height: s[ 1 ] * mm, depth: s[ 2 ] * mm, radius: Math.min( r, ...s.map( ( v ) => v / 3 ) ) * mm, segments: r >= 3 ? 2 : 1 } )
		.translate( ( x0 + x1 ) / 2 * mm, ( y0 + y1 ) / 2 * mm, Z( ( d0 + d1 ) / 2 ) );

}

/** Superellipse in plan: point at angle t (t = pi/2 points out from the wall). */
const sup = ( a, b, cz, n, t ) => {

	const c = Math.cos( t ), s = Math.sin( t ), e = 2 / n;
	return [ a * Math.sign( c ) * Math.abs( c ) ** e, cz + b * Math.sign( s ) * Math.abs( s ) ** e ];

};

/** Horizontal plate from a plan outline [ [ x, d ] ] (holes likewise), between heights y0 and y1. */
function flat( outline, y0, y1, holes = [], bevel = 1 ) {

	const s = new THREE.Shape( outline.map( ( [ x, d ] ) => new THREE.Vector2( x * mm, - Z( d ) ) ) );
	for ( const h of holes ) s.holes.push( new THREE.Path( h.map( ( [ x, d ] ) => new THREE.Vector2( x * mm, - Z( d ) ) ) ) );
	return G.createPlateGeometry( s, { thickness: ( y1 - y0 ) * mm, bevel: bevel * mm, bevelSegments: 2, curveSegments: 4, creaseAngle: 50 } ).rotateX( - Math.PI / 2 ).translate( 0, ( y0 + y1 ) / 2 * mm, 0 );

}

const ring = ( a, b, cz, n, N = 96 ) => Array.from( { length: N }, ( _, i ) => sup( a, b, cz, n, i / N * Math.PI * 2 ) );
const tube = ( pts, r, n = 24 ) => new THREE.TubeGeometry( new THREE.CatmullRomCurve3( pts.map( ( [ x, y, d ] ) => V( x * mm, y * mm, Z( d ) ) ), false, 'centripetal' ), n, r * mm, 10, false );
const revolveAt = ( prof, x, d, seg = 40, crease = 40 ) => G.revolveProfile( prof.map( ( p ) => p.map( ( v ) => v * mm ) ), { segments: seg, creaseAngle: crease } ).translate( x * mm, 0, Z( d ) );

/** One surface through rings { a, b, cz, n, y }, listed from the outside in; faces point up. */
function lofted( rings, N = 96 ) {

	const pos = [], idx = [];
	for ( const r of rings ) for ( let i = 0; i < N; i ++ ) {

		const [ x, d ] = sup( r.a, r.b, r.cz, r.n, i / N * Math.PI * 2 );
		pos.push( x * mm, r.y * mm, Z( d ) );

	}

	for ( let k = 0; k < rings.length - 1; k ++ ) for ( let i = 0; i < N; i ++ ) {

		const a = k * N + i, b = k * N + ( i + 1 ) % N, c = a + N, e = b + N;
		idx.push( a, c, b, b, c, e );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( pos.length / 3 * 2 ), 2 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	return g;

}

/** A row of stamped louvres on a side face (s = -1 / +1 at |x| = xf): dark slot and a small hood above it. */
function louvres( bin, hood, s, xf, d0, d1, ys ) {

	const xs = ( a, b ) => ( s > 0 ? [ xf + a, xf + b ] : [ - xf - b, - xf - a ] );
	for ( const y of ys ) {

		bin.add( 'dark', box( ...xs( - 0.6, 0.35 ), y - 2.2, y + 2.2, d0, d1, 0.3 ) );
		bin.add( hood, box( ...xs( - 0.6, 1.8 ), y + 2.2, y + 4, d0, d1, 0.5 ) );

	}

}

/** Flattened capsule pad (a push bar) on a face: centre, half length along `along`, facing `out`. */
function pad( x, y, d, len, h, t, out, along ) {

	const s = new THREE.Shape(), r = h / 2 * mm, l = ( len / 2 ) * mm - r;
	s.absarc( l, 0, r, - Math.PI / 2, Math.PI / 2, false );
	s.absarc( - l, 0, r, Math.PI / 2, Math.PI * 1.5, false );
	s.closePath();
	const g = G.createPlateGeometry( s, { thickness: t * mm, bevel: t * 0.45 * mm, bevelSegments: 3, curveSegments: 10 } ).translate( 0, 0, t / 2 * mm );
	g.applyMatrix4( new THREE.Matrix4().makeBasis( along, V().crossVectors( out, along ), out ) );
	return g.translate( x * mm, y * mm, Z( d ) );

}

function body() {

	const bin = new PartBin(), A = D.apron, H = D.house, C = D.cab;

	// cooler cabinet: folded sheet with a sloping front, on the wall
	const prof = [ [ 0, 0 ], [ C.d0, 0 ], [ C.d1, C.y1 ], [ 0, C.y1 ] ];
	const cs = new THREE.Shape( prof.map( ( [ d, y ] ) => new THREE.Vector2( - Z( d ), y * mm ) ) );
	bin.add( 'body', G.createPlateGeometry( cs, { thickness: 2 * C.hw * mm, bevel: 5 * mm, bevelSegments: 3, creaseAngle: 30 } ).rotateY( Math.PI / 2 ) );
	for ( const s of [ - 1, 1 ] ) louvres( bin, 'body', s, C.hw, 24, 118, [ 228, 244, 260, 276, 292, 308, 324, 340 ] );
	bin.add( 'dark', box( 189.6, C.hw + 0.4, 150, 160, 160, 170, 0.5 ) ); // filter access screw hole

	// apron: straight sides back to the wall, round front; open over the basin, closed underneath
	const front = Array.from( { length: 49 }, ( _, i ) => sup( A.a, A.b, A.cz, A.n, i / 48 * Math.PI ) );
	const out = [ [ A.a, 0 ], ...front.filter( ( p ) => p[ 1 ] >= A.cz - 1e-9 ), [ - A.a, 0 ] ];
	const hole = ring( A.a - 14, A.b - 14, A.cz, A.n ).reverse();
	bin.add( 'apron', flat( out, A.y0 + 4, A.y1, [ hole ], 5 ) );
	bin.add( 'apron', flat( out, A.y0, A.y0 + 4.5, [], 1.5 ) );
	for ( const s of [ - 1, 1 ] ) {

		louvres( bin, 'apron', s, A.a, 40, 150, [ 384, 398, 412, 426, 440 ] );
		bin.add( 'apron', pad( s * ( A.a - 0.6 ), 414, 215, 110, 38, 4.6, V( s, 0, 0 ), V( 0, 0, - s ) ) );

	}

	bin.add( 'apron', pad( 0, 414, A.cz + A.b - 0.6, 210, 42, 6.6, V( 0, 0, 1 ), V( 1, 0, 0 ) ) );

	// filler housing: wall plate, cheeks, canopy with a plain dark window, top cap; plastic alcove liner
	bin.add( 'body', box( - H.hw, H.hw, A.y1 - 0.5, D.top - 16, 0, 20, 2 ) );
	for ( const s of [ - 1, 1 ] ) {

		const xs = s > 0 ? [ H.alcove, H.hw ] : [ - H.hw, - H.alcove ];
		bin.add( 'body', box( ...xs, A.y1 - 0.5, H.y1, 0, H.d, 6 ) );
		bin.add( 'liner', box( ...( s > 0 ? [ H.alcove - 3, H.alcove + 0.5 ] : [ - H.alcove - 0.5, - H.alcove + 3 ] ), A.y1 + 6, H.y1 + 0.5, 19.5, H.d - 4, 1 ) );

	}

	bin.add( 'liner', box( - H.alcove - 0.5, H.alcove + 0.5, A.y1 + 6, H.y1 + 0.5, 19.5, 30, 1.5 ) );
	bin.add( 'body', box( - H.hw, H.hw, H.y1 - 12, D.top - 15, 0, H.canopy, 12 ) );
	bin.add( 'apron', box( - H.hw - 2, H.hw + 2, D.top - 17, D.top, 0, H.canopy + 3, 6 ) );
	bin.add( 'dark', box( - 62, 62, 918, 950, H.canopy - 0.8, H.canopy + 0.6, 3 ) );
	bin.add( 'dark', G.createChamferedCylinderGeometry( { radius: 7 * mm, length: 2 * mm, center: true, segments: 20, axis: 'z' } ).translate( 0, 700 * mm, Z( 30.5 ) ) ); // sensor

	return bin;

}

function basin( bin ) {

	const A = D.apron, sh = ( o ) => ( { a: A.a + o, b: A.b + o, cz: A.cz, n: A.n } );
	const rings = [ [ - 4, 450 ], [ 0.8, 462 ], [ 0.8, 472 ], [ - 1.5, 478 ], [ - 6, 479.6 ], [ - 11, 478.4 ], [ - 14.5, 474 ], [ - 17, 466 ] ].map( ( [ o, y ] ) => ( { ...sh( o ), y } ) );
	const r0 = sh( - 22 ), dr = 26, dz = 262;
	for ( const [ f, y ] of [ [ 0, 461 ], [ 0.12, 455 ], [ 0.32, 442 ], [ 0.56, 428 ], [ 0.8, 418 ], [ 0.94, 414 ], [ 1, 413 ] ] ) {

		const e = f * f * ( 3 - 2 * f );
		rings.push( { a: r0.a + ( dr - r0.a ) * e, b: r0.b + ( dr - r0.b ) * e, cz: A.cz + ( dz - A.cz ) * e, n: A.n + ( 2 - A.n ) * e, y } );

	}

	rings.push( { a: dr, b: dr, cz: dz, n: 2, y: 404 }, { a: 18, b: 18, cz: dz, n: 2, y: 404 }, { a: 18, b: 18, cz: dz, n: 2, y: 396 }, { a: 0.5, b: 0.5, cz: dz, n: 2, y: 396 } );
	bin.add( 'basin', lofted( rings ) );
	// domed strainer with radial slots
	bin.add( 'metal', revolveAt( [ [ 0, 407 ], [ 23.6, 407 ], [ 24.6, 406 ], [ 24.6, 403.6 ], [ 0, 403.6 ] ], 0, dz, 40 ) );
	for ( let i = 0; i < 8; i ++ ) bin.add( 'dark', box( 6, 19, 406.2, 407.3, - 1.4, 1.4, 0.2 ).translate( 0, 0, - Z( 0 ) ).rotateY( i / 8 * Math.PI * 2 + 0.2 ).translate( 0, 0, Z( dz ) ) );

	// raised drain grille under the bottle filler
	const gr = G.roundedRectShape( 0.17, 0.05, 0.012, 6 );
	for ( let i = 0; i < 7; i ++ ) for ( let j = 0; j < 2; j ++ ) gr.holes.push( new THREE.Path().absarc( ( - 0.06 + i * 0.02 ) * mm * 1000, ( - 0.0095 + j * 0.019 ), 0.0042, 0, Math.PI * 2, true ) );
	const gd = D.spout.d + 18;
	bin.add( 'basin', G.createPlateGeometry( gr, { thickness: 3 * mm, bevel: 1 * mm, bevelSegments: 2, curveSegments: 6 } ).rotateX( - Math.PI / 2 ).translate( 0, 468.5 * mm, Z( gd ) ) );
	for ( const x of [ - 70, 70 ] ) bin.add( 'basin', box( x - 6, x + 6, 444, 467.2, gd - 6, gd + 6, 2 ) );
	for ( let i = 0; i < 7; i ++ ) for ( let j = 0; j < 2; j ++ ) bin.add( 'dark', cylY( 4.1 * mm, 1 * mm, { seg: 12, chamfer: 0 } ).translate( ( - 60 + i * 20 ) * mm, 467.4 * mm, Z( gd - 9.5 + j * 19 ) ) );

}

function fittings( bin ) {

	// bubbler: boss, curved neck, nozzle, guard
	const { x, d } = D.bubbler, o = D.orifice;
	bin.add( 'metal', revolveAt( [ [ 0, 436 ], [ 21, 436 ], [ 21, 470 ], [ 20, 474 ], [ 15, 480 ], [ 12.5, 492 ], [ 0, 492 ] ], x, d, 40 ) );
	const tip = [ x - 30, o, d - 22 ];
	bin.add( 'metal', tube( [ [ x + 1, 488, d + 1 ], [ x, 500, d ], [ x - 6, 510, d - 5 ], [ x - 16, o - 1, d - 13 ], tip ], 8.5 ) );
	bin.add( 'metal', G.revolveProfile( [ [ 0, - 2 ], [ 9.4, - 2 ], [ 10, 0 ], [ 10, 4 ], [ 0, 4 ] ].map( ( p ) => p.map( ( v ) => v * mm ) ), { segments: 24, creaseAngle: 40 } ).rotateZ( 0.6 ).rotateX( - 0.4 ).translate( tip[ 0 ] * mm, tip[ 1 ] * mm, Z( tip[ 2 ] ) ) );
	bin.add( 'dark', G.createChamferedCylinderGeometry( { radius: 3.5 * mm, length: 3 * mm, center: true, segments: 14 } ).rotateZ( 0.6 ).rotateX( - 0.4 ).translate( ( tip[ 0 ] - 2.5 ) * mm, ( tip[ 1 ] + 3.6 ) * mm, Z( tip[ 2 ] - 1.5 ) ) );
	bin.add( 'metal', tube( [ [ x + 15, 482, d + 6 ], [ x + 14, 506, d + 8 ], [ x - 4, 532, d - 2 ], [ x - 38, 534, d - 28 ], [ x - 56, 518, d - 42 ], [ x - 58, 502, d - 44 ] ], 3.6, 32 ) );
	bin.add( 'metal', new THREE.SphereGeometry( 4.2 * mm, 12, 8 ).translate( ( x - 58 ) * mm, 501 * mm, Z( d - 44 ) ) );
	// guard foot down to the boss
	bin.add( 'metal', tube( [ [ x - 58, 502, d - 44 ], [ x - 52, 488, d - 38 ], [ x - 30, 482, d - 20 ], [ x - 12, 478, d - 8 ] ], 3.2, 16 ) );

	// bottle filler spout under the canopy
	const s = D.spout;
	bin.add( 'metal', revolveAt( [ [ 0, D.house.y1 - 11.6 ], [ 15, D.house.y1 - 11.6 ], [ 15, D.house.y1 - 14 ], [ 11, s.y + 6 ], [ 9.5, s.y ], [ 0, s.y ] ], 0, s.d, 32 ) );
	bin.add( 'dark', revolveAt( [ [ 0, s.y - 0.6 ], [ 7, s.y - 0.6 ], [ 7, s.y + 0.4 ], [ 0, s.y + 0.4 ] ], 0, s.d, 24 ) );

}

/**
 * @param {object} [options]
 * @param {string|object} [options.finish]
 */
export function build( options = {} ) {

	const root = new THREE.Group();
	root.name = 'water-fountain';
	const bin = body();
	basin( bin );
	fittings( bin );
	root.add( ...bin.meshes( 'fountain', {
		body: [ 'body', { seed: 1 } ], apron: [ 'apron', { seed: 2 } ], liner: [ 'liner', { seed: 3 } ], basin: [ 'basin', { seed: 4 } ], metal: [ 'metal', { seed: 5 } ], dark: [ 'dark', { seed: 6 } ],
	} ) );
	root.userData.mount = { kind: 'wall', height_m: D.floorGap * mm, backZ: Z( 0 ), rim_m: ( D.floorGap + D.rim ) * mm, orifice_m: ( D.floorGap + D.orifice ) * mm };
	root.userData.anchors = { spout: V( 0, D.spout.y * mm, Z( D.spout.d ) ), bubbler: V( ( D.bubbler.x - 30 ) * mm, D.orifice * mm, Z( D.bubbler.d - 22 ) ) };
	return initFinish( root, meta, options.finish );

}
