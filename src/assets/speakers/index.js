// Truss-hung speaker (`speakers`). Moulded two-way cabinet lying on its long side behind a curved perforated
// grille, tilting in a pressed-steel U bracket, hung from a half coupler, with a safety cable over the tube.
//
// build( { tilt = 20, truss = false, detail = 'high', finish } )
//   tilt    live, degrees the front is aimed down (-15..45, the reach of the cable); the cable keeps its length and follows
//   truss   true = with a short section of 48 mm truss tube, hung clear of the floor
// userData.setTilt( deg ); userData.parts.speaker (group on the bracket's bolt axis); userData.mount: ceiling piece.
import * as THREE from 'three';
import { toCreasedNormals, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { revolveProfile, createPlateGeometry, createBevelBoxGeometry, polygonShape, circlePath, MeshBuilder } from '../../geometry/index.js';
import { createHexBoltHeadGeometry, mergeAll } from '../../geometry/hardware.js';
import { createSweptTubeGeometry } from '../_shared/swept-tube.js';
import { bentSheet, sheetPath } from '../foam-rollers/bent-sheet.js';

const MM = 0.001, rad = THREE.MathUtils.degToRad, V = ( x, y, z ) => new THREE.Vector3( x, y, z ), mm = ( a ) => a.map( ( v ) => v * MM );

export const SPEAKER = Object.freeze( {
	width: 386 * MM, height: 282 * MM, depth: 219 * MM, tilt: [ - 15, 45 ], tiltDefault: 20,
	bezelZ: 100 * MM, grille: [ 183.2 * MM, 131.2 * MM, 20 * MM ], bulge: 9 * MM, perforation: 4 * MM,
	woofer: { x: - 76 * MM, r: 100 * MM }, tweeter: { x: 106 * MM, r: 54 * MM },
	bracket: { t: 3 * MM, width: 56 * MM, inner: 196 * MM, arm: 172 * MM, facet: 45 * MM, below: 28 * MM },
	tube: { r: 24.15 * MM, length: 0.8, wall: 3 * MM }, clamp: { width: 30 * MM, axis: 55 * MM },
	cable: { r: 1.6 * MM, x: 100 * MM }, hang: 0.25,
} );
const S = SPEAKER, B = S.bracket, DETAIL = { high: { corner: 7, round: 48, small: 18, pitch: 1, seg: 14 * MM, rope: 6 }, low: { corner: 3, round: 24, small: 10, pitch: 2.2, seg: 26 * MM, rope: 4 } };

const lathe = ( p, seg, closed = false, crease = 35 ) => revolveProfile( mm2( p ), { segments: seg, closed, creaseAngle: crease } );
const mm2 = ( p ) => p.map( ( q ) => mm( q ) );
const alongX = ( g, s = 1 ) => g.rotateZ( - s * Math.PI / 2 ); // +y -> +x * s
const box = ( w, h, d, x, y, z, r = 0.8 ) => createBevelBoxGeometry( { width: w * MM, height: h * MM, depth: d * MM, radius: r * MM, segments: 1 } ).translate( x * MM, y * MM, z * MM );

// ------------------------------------------------------------------ cabinet
/** Closed skin through rounded rectangles [ z, half width, half height, corner radius ], first and last capped. */
function loft( rings, det, crease ) {

	const pos = [], idx = [], n = 4 * ( det.corner + 1 );
	for ( const [ z, hx, hy, r ] of rings ) for ( let k = 0; k < 4; k ++ ) for ( let i = 0; i <= det.corner; i ++ ) {

		const a = ( k + i / det.corner ) * Math.PI / 2, sx = k === 0 || k === 3 ? 1 : - 1, sy = k < 2 ? 1 : - 1;
		pos.push( ...mm( [ sx * ( hx - r ) + r * Math.cos( a ), sy * ( hy - r ) + r * Math.sin( a ), z ] ) );

	}

	for ( let j = 0; j < rings.length - 1; j ++ ) for ( let i = 0; i < n; i ++ ) { const a = j * n + i, b = j * n + ( i + 1 ) % n; idx.push( a, b, b + n, a, b + n, a + n ); }
	for ( const [ j, flip ] of [ [ 0, true ], [ rings.length - 1, false ] ] ) { const c = pos.length / 3; pos.push( 0, 0, rings[ j ][ 0 ] * MM ); for ( let i = 0; i < n; i ++ ) { const a = j * n + i, b = j * n + ( i + 1 ) % n; idx.push( c, ...( flip ? [ b, a ] : [ a, b ] ) ); } }
	let g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( pos.filter( ( _, i ) => i % 3 < 2 ), 2 ) );
	g.setIndex( idx );
	g = mergeVertices( toCreasedNormals( g, rad( crease ) ) );
	return g;

}

const cabinet = ( det ) => loft( [
	[ - 109.5, 176, 74, 12 ], [ - 108.6, 179, 77, 14 ], [ - 106, 180.5, 78.8, 15 ], [ - 60, 184.5, 108, 20 ], [ - 14, 188.5, 137, 25 ], [ - 6, 189.6, 139.6, 26 ], [ 4, 190, 140.2, 26 ],
	[ 88, 193, 141, 26 ], [ 95, 192.6, 140.6, 26 ], [ 99, 191, 139, 25 ], [ 100, 189, 137, 24 ], [ 100, 184.6, 132.6, 21 ], [ 99.2, 183.6, 131.6, 20.4 ], [ 84, 183, 131, 20 ],
], det, 28 );

/** Front surface of the grille: a shallow dome with a hollow facet along each long edge. */
function grilleZ( x, y ) {

	const [ hx, hy ] = S.grille, u = Math.min( 1, Math.abs( x ) / hx ), yb = hy * ( 0.95 - 0.16 * ( 1 - u * u ) ), v = Math.abs( y );
	const dome = ( q ) => S.bulge * ( 1 - u ** 4 ) * ( 1 - 0.25 * ( q / hy ) ** 2 );
	if ( v <= yb ) return S.bezelZ - 0.6 * MM + dome( v );
	const k = Math.min( 1, ( v - yb ) / ( hy - yb ) );
	return S.bezelZ - 0.6 * MM + dome( yb ) * ( 1 - k ) ** 1.5;

}

const grilleN = ( x, y ) => { const e = 0.8 * MM; return V( grilleZ( x - e, y ) - grilleZ( x + e, y ), grilleZ( x, y - e ) - grilleZ( x, y + e ), 2 * e ).normalize(); };
/** Is ( x, y ) inside the grille outline inset by d? */
function inGrille( x, y, d ) {

	const [ hx, hy, r ] = S.grille, qx = Math.abs( x ) - ( hx - r ), qy = Math.abs( y ) - ( hy - r );
	return qx > 0 && qy > 0 ? Math.hypot( qx, qy ) <= r - d : Math.abs( x ) <= hx - d && Math.abs( y ) <= hy - d;

}

/**
 * Perforated sheet as three families of strips at 60 degrees, offset so that they cross two at a time: what is left
 * open is a hexagonal hole on every point of a triangular grid, as in punched grille steel.
 */
function grille( det ) {

	const b = new MeshBuilder(), s = ( S.perforation * det.pitch ) / 2, w = s * 0.6, step = s * Math.sqrt( 3 ), reach = 0.24, edge = 3 * MM;
	for ( let f = 0; f < 3; f ++ ) {

		const a = ( f * Math.PI ) / 3, dx = Math.cos( a ), dy = Math.sin( a ), nx = - dy, ny = dx, off = step / 2, lift = f * 0.02 * MM;
		for ( let k = - Math.ceil( reach / step ); k <= Math.ceil( reach / step ); k ++ ) {

			const c = k * step + off, at = ( t ) => [ c * nx + t * dx, c * ny + t * dy ], ok = ( t ) => inGrille( ...at( t ), edge * 0.6 );
			let t0 = null, t1 = null;
			for ( let t = - reach; t <= reach; t += 3 * MM ) if ( ok( t ) ) { t0 ??= t; t1 = t; }
			if ( t0 === null || t1 - t0 < 2 * MM ) continue;
			const fine = ( inn, out ) => { for ( let i = 0; i < 10; i ++ ) { const m = ( inn + out ) / 2; if ( ok( m ) ) inn = m; else out = m; } return inn; };
			t0 = fine( t0, t0 - 3 * MM ); t1 = fine( t1, t1 + 3 * MM );
			const n = Math.max( 1, Math.ceil( ( t1 - t0 ) / det.seg ) ), L = [], Q = [];
			for ( let i = 0; i <= n; i ++ ) {

				const [ x, y ] = at( t0 + ( ( t1 - t0 ) * i ) / n ), N = grilleN( x, y ).toArray();
				for ( const [ row, e ] of [ [ L, - w / 2 ], [ Q, w / 2 ] ] ) { const px = x + nx * e, py = y + ny * e; row.push( b.vertex( [ px, py, grilleZ( px, py ) + lift ], N, px, py ) ); }

			}

			b.strip( Q, L );

		}

	}

	// solid border, tucked under the cabinet's bezel
	const loop = [], [ hx, hy, r ] = S.grille;
	for ( let k = 0; k < 4; k ++ ) { const sx = k === 0 || k === 3 ? 1 : - 1, sy = k < 2 ? 1 : - 1; for ( let i = 0; i <= det.corner; i ++ ) { const a = ( k + i / det.corner ) * Math.PI / 2; loop.push( [ sx * ( hx - r ), sy * ( hy - r ), Math.cos( a ), Math.sin( a ) ] ); } const next = k % 2 ? 10 : 14, p = loop[ loop.length - 1 ], m = ( k + 1 ) % 4, q = [ ( m === 0 || m === 3 ? 1 : - 1 ) * ( hx - r ), ( m < 2 ? 1 : - 1 ) * ( hy - r ) ]; for ( let i = 1; i < next; i ++ ) loop.push( [ p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * i / next, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * i / next, p[ 2 ], p[ 3 ] ] ); }
	const rows = [ 0.2 * MM, edge ].map( ( d ) => loop.map( ( [ cx, cy, c, q ] ) => { const x = cx + c * ( r - d ), y = cy + q * ( r - d ); return b.vertex( [ x, y, grilleZ( x, y ) + 0.08 * MM ], grilleN( x, y ).toArray(), x, y ); } ) );
	b.strip( rows[ 0 ], rows[ 1 ], true );
	return b.build( 'grille' );

}

function drivers( det ) {

	const z = 84, W = S.woofer, T = S.tweeter, n = det.round, face = ( g, x ) => g.rotateX( Math.PI / 2 ).translate( x, 0, z * MM );
	const frame = [ face( lathe( [ [ 100, - 0.5 ], [ 100, 3 ], [ 98.6, 4 ], [ 94, 4 ], [ 92, 2.5 ], [ 92, - 0.5 ] ], n ), W.x ), face( lathe( [ [ 54, - 0.5 ], [ 54, 3 ], [ 52.6, 4 ], [ 47, 4 ], [ 40, 2.8 ], [ 30, 1.6 ], [ 20, 0.9 ], [ 14, 0.6 ], [ 14, - 0.5 ] ], n ), T.x ) ];
	for ( let i = 0; i < 8; i ++ ) { const a = ( ( i + 0.5 ) / 8 ) * Math.PI * 2; frame.push( lathe( [ [ 0, 4 ], [ 2.8, 4 ], [ 2.2, 5.4 ], [ 0, 5.6 ] ], 10 ).translate( 96.4 * MM * Math.cos( a ), 0, 96.4 * MM * Math.sin( a ) ).rotateX( Math.PI / 2 ).translate( W.x, 0, z * MM ) ); }
	const cone = [ face( lathe( [ [ 92.2, 0.5 ], [ 91, 4.5 ], [ 87, 7.6 ], [ 82, 7.6 ], [ 78, 4.5 ], [ 76.5, 1.6 ], [ 60, 1.2 ], [ 30.5, 0.7 ], [ 30, 1 ], [ 28, 4.4 ], [ 22, 7.6 ], [ 12, 9.8 ], [ 0, 10.6 ], [ 0, - 0.5 ], [ 92.2, - 0.5 ] ], n, false, 50 ), W.x ), face( lathe( [ [ 14.2, 0.2 ], [ 13, 1 ], [ 11.4, 4 ], [ 7, 6.6 ], [ 0, 7.8 ], [ 0, - 0.5 ], [ 14.2, - 0.5 ] ], det.small + 8, false, 50 ), T.x ) ];
	return { frame: mergeAll( frame, 'driver-frames' ), cone: mergeAll( cone, 'cones' ) };

}

/** Rear face: terminal cup, ball-mount cover in a raised panel and the bar for the safety cable. */
const BAR = { x: S.cable.x, y: 0, z: - 119 * MM, r: 2.6 * MM };
function rear( det ) {

	const z = - 109.5, p = [], m = [];
	const oct = new THREE.Shape( [ [ - 60, - 34 ], [ 34, - 34 ], [ 46, - 22 ], [ 46, 22 ], [ 34, 34 ], [ - 60, 34 ] ].map( ( q ) => new THREE.Vector2( ...mm( q ) ) ) );
	const back = ( g, x ) => g.rotateX( - Math.PI / 2 ).translate( x * MM, 0, z * MM );
	p.push( createPlateGeometry( oct, { thickness: 3.4 * MM, bevel: 1 * MM, bevelSegments: 2 } ).translate( 0, 0, ( z - 1.5 ) * MM ) );
	p.push( back( lathe( [ [ 0, 3 ], [ 22, 3 ], [ 22, 4.6 ], [ 21, 5.4 ], [ 0, 5.4 ] ], det.small + 10 ), 14 ), box( 14, 3.4, 1.4, 14, 0, z - 5.6, 0.4 ) );
	// terminal cup: frame with a dark well, barrier strip and two screws
	p.push( box( 62, 5, 5, - 108, 29, z - 2, 1 ), box( 62, 5, 5, - 108, - 29, z - 2, 1 ), box( 5, 53.4, 5, - 136.5, 0, z - 2, 1 ), box( 5, 53.4, 5, - 79.5, 0, z - 2, 1 ), box( 40, 24, 4, - 108, 0, z - 1.8, 0.8 ) );
	for ( const y of [ - 26, 0, 26 ].slice( 1, 2 ) ) for ( const x of [ - 118, - 98 ] ) m.push( back( lathe( [ [ 0, 3 ], [ 5, 3 ], [ 5, 5.4 ], [ 4.4, 6 ], [ 0, 6 ] ], det.small ), x ), box( 7.6, 1.2, 0.8, x, y, z - 6.2, 0.2 ) );
	// cable bar between two posts
	for ( const s of [ - 1, 1 ] ) p.push( box( 7, 12, 14, 100 + s * 17, 0, z - 6.5, 1.4 ) );
	m.push( alongX( lathe( [ [ 0, - 17 ], [ 2.6, - 17 ], [ 2.6, 17 ], [ 0, 17 ] ], 14 ) ).translate( BAR.x, BAR.y, BAR.z ) );
	// feet on the long side that is now the underside
	for ( const s of [ - 1, 1 ] ) for ( const q of [ 20, 78 ] ) p.push( lathe( [ [ 0, - 2.6 ], [ 7, - 2.6 ], [ 8.4, - 1.2 ], [ 8.4, 1.5 ], [ 0, 1.5 ] ], det.small ).translate( s * 150 * MM, - ( q < 50 ? 140.4 : 140.8 ) * MM, q * MM ) );
	return { plastic: mergeAll( p, 'rear-fittings' ), metal: mergeAll( m, 'rear-metal' ) };

}

// ------------------------------------------------------------------ bracket, clamp, cable
const BRACKET = ( () => {

	const t = B.t, r = 6 * MM, u1 = B.below + B.arm, u2 = u1 + B.facet, make = ( c ) => [ { at: u1, angle: 45, r }, { at: u2, angle: 45, r }, { at: u2 + c, angle: 45, r }, { at: u2 + c + B.facet, angle: 45, r } ];
	let lo = 0.1, hi = 0.5;
	const total = ( c ) => u2 + c + B.facet + u1, span = 2 * B.inner + t;
	for ( let i = 0; i < 40; i ++ ) { const m = ( lo + hi ) / 2; if ( sheetPath( make( m ), t )( total( m ) ).z < span ) lo = m; else hi = m; }
	const bends = make( lo ), path = sheetPath( bends, t ), mid = path( total( lo ) / 2 );
	return { bends, path, length: total( lo ), y: mid.x - B.below, top: mid.x - B.below + t / 2 };

} )();
const TUBE_Y = BRACKET.top + S.clamp.axis;

function bracketGeometry( det ) {

	const { bends, length: L } = BRACKET, hw = B.width / 2, s = new THREE.Shape(), P = ( fn ) => new THREE.Path( fn );
	s.moveTo( hw, - hw ); s.lineTo( L - hw, - hw ); s.absarc( L - hw, 0, hw, - Math.PI / 2, Math.PI / 2, false ); s.lineTo( hw, hw ); s.absarc( hw, 0, hw, Math.PI / 2, Math.PI * 1.5, false );
	const slot = ( u, v, w, h ) => { const r = Math.min( w, h ) / 2 * 0.98, q = [], n = 4; for ( const [ cx, cy, a ] of [ [ u + w / 2 - r, v - h / 2 + r, - 90 ], [ u + w / 2 - r, v + h / 2 - r, 0 ], [ u - w / 2 + r, v + h / 2 - r, 90 ], [ u - w / 2 + r, v - h / 2 + r, 180 ] ] ) for ( let i = 0; i <= n; i ++ ) { const b = rad( a + ( 90 * i ) / n ); q.push( new THREE.Vector2( cx + r * Math.cos( b ), cy + r * Math.sin( b ) ) ); } s.holes.push( P( q.reverse() ) ); };
	const M = ( v ) => v * MM;
	for ( const k of [ 0, 1 ] ) {

		const at = ( u ) => ( k ? L - u : u );
		// drop-in T slot: from the pivot across to the front edge of the arm, with a short cross slot
		slot( at( B.below + M( 10 ) ), 0, M( 34 ), M( 7 ) );
		for ( const v of [ - 18, 18 ] ) s.holes.push( circlePath( M( 2.4 ), at( B.below + M( 120 ) ), M( v ) ) );
		for ( const [ d, v ] of [ [ 88, 0 ], [ 120, 14 ], [ 120, - 14 ] ] ) s.holes.push( circlePath( M( v ? 2.6 : 3.4 ), L / 2 + ( k ? 1 : - 1 ) * M( d ), M( v ) ) );
		slot( L / 2 + ( k ? 1 : - 1 ) * M( 52 ), 0, M( 6 ), M( 30 ) );

	}

	s.holes.push( circlePath( M( 6.6 ), L / 2, 0 ) );
	const g = bentSheet( s, { t: B.t, bends, bevel: 0.5 * MM, steps: 2, curveSegments: det.corner > 4 ? 8 : 5 } ), p = g.attributes.position, n = g.attributes.normal;
	const x0 = - B.inner - B.t / 2;
	for ( let i = 0; i < p.count; i ++ ) { p.setXYZ( i, p.getZ( i ) + x0, p.getX( i ) - B.below, p.getY( i ) ); n.setXYZ( i, n.getZ( i ), n.getX( i ), n.getY( i ) ); }
	// pressed ribs on the arms and the cross piece
	const parts = [ g ], rib = ( len ) => { const r = 3 * MM, a = [], k = 4; for ( let i = 0; i <= k; i ++ ) { const q = ( i / k ) * Math.PI / 2; a.push( [ r * Math.sin( q ), - len / 2 + r - r * Math.cos( q ) ] ); } for ( let i = 0; i <= k; i ++ ) { const q = ( i / k ) * Math.PI / 2; a.push( [ r * Math.cos( q ), len / 2 - r + r * Math.sin( q ) ] ); } return revolveProfile( a, { segments: 10, creaseAngle: 60 } ); };
	for ( const q of [ - 1, 1 ] ) {

		parts.push( rib( 0.09 ).translate( q * ( B.inner + B.t - 1 * MM ), 0.1, 0 ) );
		for ( const v of [ - 16, 16 ] ) parts.push( rib( 0.07 ).rotateZ( Math.PI / 2 ).translate( q * 0.105, BRACKET.top - 1.8 * MM, v * MM * 1.35 ) );

	}

	return mergeAll( parts, 'bracket' );

}

/** Half coupler: hinged upper jaw, eye bolt with nut and wing nut. Tube axis along x at the origin. */
function clamp( det ) {

	const A = S.clamp.axis / MM, w = S.clamp.width, r = 24.3, body = [], metal = [], n = det.round / 3, arc = ( R, a0, a1, k = n ) => Array.from( { length: k + 1 }, ( _, i ) => { const a = rad( a0 + ( ( a1 - a0 ) * i ) / k ); return [ R * Math.cos( a ), R * Math.sin( a ) ]; } );
	const shape = ( pts ) => new THREE.Shape( pts.map( ( p ) => new THREE.Vector2( ...mm( p ) ) ) ), ext = ( s, t, b = 0.9 ) => createPlateGeometry( s, { thickness: t, bevel: b * MM, bevelSegments: 1, creaseAngle: 35, curveSegments: 8 } ).rotateY( - Math.PI / 2 ); // (x, y) -> (z, y)
	const lower = shape( [ [ - 18, - A ], [ 18, - A ], [ 21, - A + 3 ], [ 23, - 36 ], [ 40, - 26 ], [ 50, - 24 ], [ 54, - 20 ], [ 54, - 8 ], [ 50, - 5 ], [ 33, - 1.2 ], ...arc( r, - 2.8, - 177.2 ), [ - 33, - 1.2 ], [ - 42, - 1.2 ], [ - 44, - 8 ], [ - 38, - 22 ], [ - 23, - 36 ], [ - 21, - A + 3 ] ] );
	const win = new THREE.Path( [ [ - 12, - A + 9 ], [ - 12, - A + 22 ], [ 12, - A + 22 ], [ 12, - A + 9 ] ].map( ( p ) => new THREE.Vector2( ...mm( p ) ) ) );
	lower.holes.push( win );
	body.push( ext( lower, w ) );
	body.push( ext( shape( [ ...arc( r, 177.2, 2.8 ), [ 33, 1.2 ], [ 50, 2 ], [ 53, 4 ], [ 53, 10 ], [ 50, 12 ], [ 33.5, 12 ], ...arc( 33.5, 24, 158 ), [ - 36, 9 ], [ - 42, 6 ], [ - 42, 1.2 ], [ - 33, 1.2 ] ] ), w ) );
	body.push( alongX( lathe( [ [ 0, - 14.8 ], [ 6.4, - 14.8 ], [ 7, - 14.2 ], [ 7, 14.2 ], [ 6.4, 14.8 ], [ 0, 14.8 ] ], det.small ) ).translate( 0, 0, - 37.5 * MM ) );
	const cyl = ( R, h0, h1, c = 0.5, seg = det.small ) => lathe( [ [ 0, h0 ], [ R - c, h0 ], [ R, h0 + c ], [ R, h1 - c ], [ R - c, h1 ], [ 0, h1 ] ], seg );
	metal.push( alongX( cyl( 4, - 17.5, 17.5 ) ).translate( 0, 0, - 37.5 * MM ), alongX( cyl( 4, - 17.5, 17.5 ) ).translate( 0, - 14 * MM, 46 * MM ) );
	const z = 46 * MM, hex = ( af, h ) => createHexBoltHeadGeometry( { acrossFlats: af * MM, height: h * MM } );
	const thread = [ [ 0, - 14 ], [ 4, - 14 ], [ 4, 30 ] ], pitch = det.round > 30 ? 1.5 : 5;
	for ( let h = 30; h < 50.4; h += pitch ) thread.push( [ 4, h + pitch * 0.3 ], [ 3.35, h + pitch * 0.8 ] );
	metal.push( lathe( [ ...thread, [ 4, 51.2 ], [ 3.2, 52 ], [ 0, 52 ] ], det.small, false, 20 ).translate( 0, 0, z ), cyl( 9.5, 12, 13.8, 0.4 ).translate( 0, 0, z ), hex( 13, 7 ).translate( 0, 13.8 * MM, z ) );
	metal.push( lathe( [ [ 0, 20.8 ], [ 8, 20.8 ], [ 6.6, 31 ], [ 0, 31 ] ], det.small ).translate( 0, 0, z ) );
	const wing = new THREE.Shape(); wing.moveTo( 4 * MM, 21.6 * MM ); wing.lineTo( 9 * MM, 21.6 * MM ); wing.quadraticCurveTo( 18 * MM, 28 * MM, 22 * MM, 38 * MM ); wing.quadraticCurveTo( 18 * MM, 44 * MM, 13 * MM, 38 * MM ); wing.lineTo( 4 * MM, 30 * MM ); wing.closePath();
	for ( const q of [ 0, Math.PI ] ) metal.push( createPlateGeometry( wing, { thickness: 2.6 * MM, bevel: 0.7 * MM, bevelSegments: 1, curveSegments: 6 } ).rotateY( q + 0.7 ).translate( 0, 0, z ) );
	// M12 bolt up through the bracket, its nut in the clamp's window
	const lo = - A - B.t / MM;
	metal.push( hex( 19, 7.5 ).rotateX( Math.PI ).translate( 0, ( lo - 2 ) * MM, 0 ), cyl( 12, lo - 2, lo, 0.4 ), cyl( 6, lo - 1, - A + 21, 0.6 ), hex( 19, 9 ).translate( 0, ( - A + 9 ) * MM, 0 ) );
	return { body: mergeAll( body, 'clamp' ), metal: mergeAll( metal, 'clamp-bolts' ) };

}

/** Round rope through points in the plane x = const; `into` updates an existing geometry of the same size. */
function rope( pts, r, sides, into = null ) {

	const n = pts.length, pos = new Float32Array( n * ( sides + 1 ) * 3 ), nor = new Float32Array( pos.length ), uv = new Float32Array( n * ( sides + 1 ) * 2 ), T = V(), N = V(), X = V( 1, 0, 0 );
	let along = 0;
	for ( let i = 0, q = 0; i < n; i ++ ) {

		if ( i ) along += pts[ i ].distanceTo( pts[ i - 1 ] );
		T.subVectors( pts[ Math.min( n - 1, i + 1 ) ], pts[ Math.max( 0, i - 1 ) ] ).normalize();
		N.crossVectors( T, X ).normalize();
		for ( let k = 0; k <= sides; k ++, q ++ ) {

			const a = ( k / sides ) * Math.PI * 2, c = Math.cos( a ), s = Math.sin( a );
			for ( const [ j, e ] of [ [ 0, 'x' ], [ 1, 'y' ], [ 2, 'z' ] ] ) { nor[ q * 3 + j ] = N[ e ] * c + X[ e ] * s; pos[ q * 3 + j ] = pts[ i ][ e ] + nor[ q * 3 + j ] * r; }
			uv[ q * 2 ] = a * r; uv[ q * 2 + 1 ] = along;

		}

	}

	if ( into ) { into.attributes.position.array.set( pos ); into.attributes.normal.array.set( nor ); into.attributes.position.needsUpdate = into.attributes.normal.needsUpdate = true; into.computeBoundingSphere(); into.computeBoundingBox(); return into; }
	const g = new THREE.BufferGeometry(), idx = [];
	for ( let i = 0; i < n - 1; i ++ ) for ( let k = 0; k < sides; k ++ ) { const a = i * ( sides + 1 ) + k, b = a + 1, c = a + sides + 1; idx.push( a, c, b, b, c, c + 1 ); }
	g.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** Loop from a crimp at f round a bar at c (radius r to the rope's middle) and back; points in (y, z). */
function eye( f, c, r, n ) {

	const d = [ f[ 0 ] - c[ 0 ], f[ 1 ] - c[ 1 ] ], L = Math.hypot( ...d ), a = Math.atan2( d[ 1 ], d[ 0 ] ), h = Math.acos( r / L ), out = [ f ];
	for ( let i = 0; i <= n; i ++ ) { const q = a + h + ( ( Math.PI * 2 - 2 * h ) * i ) / n; out.push( [ c[ 0 ] + r * Math.cos( q ), c[ 1 ] + r * Math.sin( q ) ] ); }
	out.push( f );
	return out;

}

const CR = S.cable.r, TOP_EYE = [ TUBE_Y - 46 * MM, - 46 * MM ], BAR_EYE = [ BAR.y, BAR.z - 30 * MM ];
const crimp = ( det ) => lathe( [ [ 0, - 9 ], [ 2.8, - 9 ], [ 3.6, - 8 ], [ 3.6, 8 ], [ 2.8, 9 ], [ 0, 9 ] ], det.small );

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high, truss = options.truss === true || options.truss === 'true';
	const root = new THREE.Group(), hang = new THREE.Group(), speaker = new THREE.Group();
	root.name = 'speakers';
	hang.name = 'hanging';
	speaker.name = 'speaker';
	root.add( hang );
	hang.add( speaker );
	const add = ( geo, slot, name, parent = hang, o = {} ) => { const m = new THREE.Mesh( geo, undefined ); m.name = name; finishTag( m, slot, o ); parent.add( m ); return m; };

	// the speaker, centred on the bolt axis
	add( cabinet( det ), 'cabinet', 'cabinet', speaker, { params: { grainScale: 420, grain: 1.5, crease: 0.5, sheen: 0.12, roughness: 0.6 } } );
	add( grille( det ), 'grille', 'grille', speaker );
	const D = drivers( det ), K = rear( det );
	add( D.frame, 'plastic', 'driver-frames', speaker, { family: 'rubber' } );
	add( D.cone, 'cone', 'cones', speaker );
	add( K.plastic, 'plastic', 'rear-fittings', speaker, { family: 'rubber' } );
	add( K.metal, 'hardware', 'rear-metal', speaker );
	const boss = [], bolts = [];
	for ( const s of [ - 1, 1 ] ) {

		boss.push( alongX( lathe( [ [ 0, 186 ], [ 17, 186 ], [ 17, 192.8 ], [ 16, 193.6 ], [ 15, 193.6 ], [ 15, 195.4 ], [ 14.4, 196 ], [ 0, 196 ] ], det.small + 8 ), s ) );
		bolts.push( alongX( lathe( [ [ 0, 195.5 ], [ 3, 195.5 ], [ 3, 199 ], [ 9, 199 ], [ 9, 200 ], [ 8.5, 200.6 ], [ 0, 200.6 ] ], det.small + 4 ), s ), alongX( createHexBoltHeadGeometry( { acrossFlats: 10 * MM, height: 4.2 * MM } ).translate( 0, 200.6 * MM, 0 ), s ) );

	}

	add( mergeAll( boss, 'bosses' ), 'rubber', 'bosses', speaker );
	add( mergeAll( bolts, 'pivot-bolts' ), 'hardware', 'pivot-bolts', speaker );

	// bracket, clamp and the cable's fixed end
	add( bracketGeometry( det ), 'frame', 'bracket' );
	const C = clamp( det );
	add( C.body.translate( 0, TUBE_Y, 0 ), 'clamp', 'clamp' );
	add( C.metal.translate( 0, TUBE_Y, 0 ), 'hardware', 'clamp-bolts' );
	const X = S.cable.x, at3 = ( p ) => p.map( ( [ y, z ] ) => V( X, y, z ) ), place = ( g, p, dir ) => g.applyQuaternion( new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), dir ) ).translate( X, p[ 0 ], p[ 1 ] );
	const dirTop = V( 0, TOP_EYE[ 0 ] - TUBE_Y, TOP_EYE[ 1 ] ).normalize(), n = det.round > 30 ? 20 : 10;
	add( rope( at3( eye( TOP_EYE, [ TUBE_Y, 0 ], S.tube.r + CR + 0.1 * MM, n ) ), CR, det.rope ), 'cable', 'cable-loop' );
	add( rope( at3( eye( BAR_EYE, [ BAR.y, BAR.z ], BAR.r + CR + 0.1 * MM, n / 2 ) ), CR, det.rope ), 'cable', 'cable-eye', speaker );
	add( place( crimp( det ), [ TOP_EYE[ 0 ] + dirTop.y * 5 * MM, TOP_EYE[ 1 ] + dirTop.z * 5 * MM ], dirTop ), 'hardware', 'crimp-top' );
	add( place( crimp( det ), [ BAR_EYE[ 0 ], BAR_EYE[ 1 ] - 5 * MM ], V( 0, 0, - 1 ) ), 'hardware', 'crimp-bar', speaker );
	if ( truss ) add( alongX( revolveProfile( [ [ S.tube.r - S.tube.wall, - S.tube.length / 2 ], [ S.tube.r, - S.tube.length / 2 ], [ S.tube.r, S.tube.length / 2 ], [ S.tube.r - S.tube.wall, S.tube.length / 2 ] ], { segments: 64, closed: true } ) ).translate( 0, TUBE_Y, 0 ), 'truss', 'truss-tube' );

	// slack cable: fixed length, recomputed for every tilt
	const N = det.round > 30 ? 34 : 16, start = V( X, ...TOP_EYE ).addScaledVector( dirTop, 10 * MM );
	const curve = ( k, tilt ) => {

		const end = V( X, BAR_EYE[ 0 ], BAR_EYE[ 1 ] - 10 * MM ).applyAxisAngle( V( 1, 0, 0 ), rad( tilt ) ), out = V( 0, 0, - 1 ).applyAxisAngle( V( 1, 0, 0 ), rad( tilt ) );
		return new THREE.CubicBezierCurve3( start, start.clone().addScaledVector( dirTop, 0.02 + 0.75 * k ), end.clone().addScaledVector( out, 0.02 + k ), end );

	};

	const LENGTH = curve( 0.045, S.tilt[ 0 ] ).getLength();
	const slack = ( tilt ) => { let a = 0, b = 0.6; for ( let i = 0; i < 26; i ++ ) { const m = ( a + b ) / 2; if ( curve( m, tilt ).getLength() < LENGTH ) a = m; else b = m; } return curve( a, tilt ).getPoints( N ); };
	const line = add( rope( slack( 0 ), CR, det.rope ), 'cable', 'cable' );
	const state = { tilt: null };
	root.userData.parts = { speaker, cable: line };
	root.userData.state = state;
	root.userData.setTilt = ( v ) => {

		const t = Math.min( S.tilt[ 1 ], Math.max( S.tilt[ 0 ], Number.isFinite( Number( v ) ) ? Number( v ) : S.tiltDefault ) );
		if ( t === state.tilt ) return;
		state.tilt = t;
		speaker.rotation.x = rad( t );
		rope( slack( t ), CR, det.rope, line.geometry );

	};

	// stand the piece on y = 0 at its usual tilt, whatever tilt it is built with
	root.userData.setTilt( S.tiltDefault );
	root.updateMatrixWorld( true );
	const bounds = new THREE.Box3();
	for ( const m of hang.children ) if ( m.name !== 'truss-tube' ) bounds.expandByObject( m, true );
	hang.position.set( - ( bounds.min.x + bounds.max.x ) / 2, - bounds.min.y + ( truss ? S.hang : 0 ), - ( bounds.min.z + bounds.max.z ) / 2 );
	// no wrapper group: every part hangs straight off the root
	for ( const c of [ ...hang.children ] ) { c.position.add( hang.position ); root.add( c ); }
	root.remove( hang );
	root.userData.setTilt( options.tilt ?? S.tiltDefault );

	root.userData.anchors = { tube: { point: V( 0, TUBE_Y, 0 ).add( hang.position ), axis: V( 1, 0, 0 ), radius: S.tube.r }, pivot: hang.position.clone() };
	root.userData.mount = { kind: 'ceiling', height_m: 2.4, tube: 'clamps on a 48 to 51 mm tube along x', tubeY: TUBE_Y + hang.position.y };
	const size = bounds.getSize( V() );
	root.userData.dims = { width: size.x, height: size.y, depth: size.z, cable: LENGTH };
	return initFinish( root, meta, options.finish );

}
