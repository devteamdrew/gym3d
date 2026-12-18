// Geometry helpers of the cable column: merge bin, cut plates with shaped windows, keyhole tubes,
// swept rim, sheave, bolts, welds, plate labels. Nothing here knows the machine's layout.
// Bin, plate, roundedPoly, bolt and fuse follow functional-trainer/parts.js (copied: that asset is still moving).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';

export const I = G.INCH;
export const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
export const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
export const neg = ( v ) => v.clone().negate();
export const cross = ( a, b ) => new THREE.Vector3().crossVectors( a, b );
export const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );
export const at = ( x, y, z ) => new THREE.Matrix4().makeTranslation( x, y, z );
export const inch = ( pts ) => pts.map( ( p ) => p.map( ( v ) => v * I ) );
const D2R = Math.PI / 180;

/** Stands a +Y-built part on p with +Y along n. */
export function onSurface( p, n, spin = 0 ) {

	const y = n.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? X : Y;
	const x = cross( ref, y ).normalize();
	const m = basis( p, x, y, cross( x, y ) );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

const KEEP = [ 'position', 'normal', 'uv' ];
function clean( geo ) {

	for ( const k of Object.keys( geo.attributes ) ) if ( ! KEEP.includes( k ) ) geo.deleteAttribute( k );
	if ( ! geo.attributes.uv ) geo.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
	if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
	return geo;

}

/** Collects geometries per key and merges them into one finish-tagged mesh per key. */
export class Bin {

	constructor() { this.map = new Map(); }

	add( key, geo, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		clean( geo );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( geo );
		return geo;

	}

	meshes( prefix, tags, extra ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			const [ slot, tag, ud ] = tags[ key ];
			finishTag( mesh, slot, tag );
			Object.assign( mesh.userData, ud ?? {}, extra ?? {} );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

const pathOf = ( pts, C = THREE.Path ) => {

	const s = new C();
	pts.forEach( ( [ a, b ], i ) => ( i ? s.lineTo( a, b ) : s.moveTo( a, b ) ) );
	s.closePath();
	return s;

};

/** Flat plate: outline in axes u, v (inches); grows `thick` inches from `origin` along n. cuts = [ outline, ... ], holes = [ [ a, b, r ] ]. */
export function plate( bin, key, pts, origin, u, v, n, thick, { cuts = [], holes = [], bevel = 0.0012, bevelSegments = 2, crease } = {} ) {

	const flip = cross( u, v ).dot( n ) < 0 ? - 1 : 1;
	const f = ( list ) => list.map( ( [ a, b ] ) => [ a * flip * I, b * I ] );
	const s = pathOf( f( pts ), THREE.Shape );
	for ( const c of cuts ) s.holes.push( pathOf( f( c ) ) );
	for ( const [ a, b, r ] of holes ) s.holes.push( G.circlePath( r * I, a * flip * I, b * I ) );
	return bin.add( key, G.createPlateGeometry( s, { thickness: thick * I, bevel, bevelSegments, curveSegments: 10, ...( crease ? { creaseAngle: crease } : {} ) } ), basis( origin.clone().addScaledVector( n, thick * I / 2 ), u.clone().multiplyScalar( flip ), v, n ) );

}

/** Rounded-corner polygon: corners [ x, y, r ]. */
export function roundedPoly( corners, seg = 5 ) {

	const out = [], n = corners.length;
	for ( let i = 0; i < n; i ++ ) {

		const [ x, y, r ] = corners[ i ];
		if ( ! r ) { out.push( [ x, y ] ); continue; }
		const p = V( x, y ), a = V( ...corners[ ( i - 1 + n ) % n ].slice( 0, 2 ) ).sub( p ).normalize(), b = V( ...corners[ ( i + 1 ) % n ].slice( 0, 2 ) ).sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		const c = p.clone().addScaledVector( a.clone().add( b ).normalize(), r / Math.sin( ang / 2 ) ), tl = r / Math.tan( ang / 2 );
		const v0 = p.clone().addScaledVector( a, tl ).sub( c ), v1 = p.clone().addScaledVector( b, tl ).sub( c );
		const a0 = Math.atan2( v0.y, v0.x );
		let d = Math.atan2( v1.y, v1.x ) - a0;
		if ( d > Math.PI ) d -= 2 * Math.PI;
		if ( d < - Math.PI ) d += 2 * Math.PI;
		for ( let k = 0; k <= seg; k ++ ) out.push( [ c.x + r * Math.cos( a0 + d * k / seg ), c.y + r * Math.sin( a0 + d * k / seg ) ] );

	}

	return out;

}

/** Arc points about ( cx, cy ), degrees. */
export const arc = ( cx, cy, r, a0, a1, n = 12 ) => Array.from( { length: n + 1 }, ( _, k ) => { const a = ( a0 + ( a1 - a0 ) * k / n ) * D2R; return [ cx + r * Math.cos( a ), cy + r * Math.sin( a ) ]; } );
export const circle = ( r, n = 48, cx = 0, cy = 0 ) => arc( cx, cy, r, 0, 360, n ).slice( 0, - 1 );

/** Spoke windows of a five-spoke pulley cover: n openings about ( cx, cy ), `first` = centre angle of one (deg). */
export function spokeWindows( cx, cy, { R = 2.35, spoke = 0.36, first = 90, pick = [ 0, 1, 2, 3, 4 ], r = 0.16 } = {} ) {

	return pick.map( ( k ) => {

		const c = first + k * 72, half = 36 - Math.asin( spoke / R ) / D2R, q = spoke / Math.sin( 36 * D2R ) + 0.1;
		const tip = [ cx + q * Math.cos( c * D2R ), cy + q * Math.sin( c * D2R ) ];
		const a = arc( cx, cy, R, c - half, c + half, 5 );
		return roundedPoly( [ [ ...tip, r ], [ ...a[ 0 ], r ], ...a.slice( 1, - 1 ), [ ...a[ 5 ], r ] ], 4 );

	} );

}

/** Keyhole outline (round hole, narrower slot below) for tube engravings: centre ( s, y ), metres. */
export function keyhole( s, y, { R = 0.5, r = 0.31, drop = 0.7, seg = 11 } = {} ) {

	const t = Math.asin( r / R ) / D2R;
	const pts = [ ...arc( 0, 0, R, - 90 + t, 270 - t, seg ), ...arc( 0, - drop, r, 180, 360, 6 ) ];
	return { outer: pts.map( ( [ a, b ] ) => new THREE.Vector2( s + a * I, y + b * I ) ) };

}

export const roundHole = ( s, y, r = 0.5, seg = 14 ) => ( { outer: circle( r, seg ).map( ( [ a, b ] ) => new THREE.Vector2( s + a * I, y + b * I ) ) } );

/** Closed profile [ r, axial ] (inches, counter-clockwise) swept about +Z from a0 to a1 degrees, end caps included. Local frame: X, Y in the plane of the arc. */
export function arcSweep( profile, a0, a1, seg = 64 ) {

	const pos = [], nor = [], idx = [], n = profile.length;
	const push = ( p, q ) => { pos.push( ...p ); nor.push( ...q ); return pos.length / 3 - 1; };
	for ( let j = 0; j < n; j ++ ) {

		const [ r0, z0 ] = profile[ j ], [ r1, z1 ] = profile[ ( j + 1 ) % n ];
		const L = Math.hypot( r1 - r0, z1 - z0 ), nr = ( z1 - z0 ) / L, nz = - ( r1 - r0 ) / L;
		let prev = null;
		for ( let k = 0; k <= seg; k ++ ) {

			const a = ( a0 + ( a1 - a0 ) * k / seg ) * D2R, c = Math.cos( a ), s = Math.sin( a );
			const cur = [ push( [ r0 * c * I, r0 * s * I, z0 * I ], [ nr * c, nr * s, nz ] ), push( [ r1 * c * I, r1 * s * I, z1 * I ], [ nr * c, nr * s, nz ] ) ];
			if ( prev ) idx.push( prev[ 0 ], cur[ 0 ], cur[ 1 ], prev[ 0 ], cur[ 1 ], prev[ 1 ] );
			prev = cur;

		}

	}

	const tris = THREE.ShapeUtils.triangulateShape( profile.map( ( p ) => new THREE.Vector2( ...p ) ), [] );
	for ( const [ deg, sg ] of [ [ a0, - 1 ], [ a1, 1 ] ] ) {

		const a = deg * D2R, c = Math.cos( a ), s = Math.sin( a );
		const base = profile.map( ( [ r, z ] ) => push( [ r * c * I, r * s * I, z * I ], [ - s * sg, c * sg, 0 ] ) );
		for ( const [ p, q, t ] of tris ) idx.push( ...( sg > 0 ? [ base[ p ], base[ t ], base[ q ] ] : [ base[ p ], base[ q ], base[ t ] ] ) );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setIndex( idx );
	return orient( g );

}

/** Make every triangle face its own vertex normals (hand-built sweeps). */
function orient( g ) {

	const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, a = V(), b = V(), c = V(), m = V();
	for ( let i = 0; i < ix.length; i += 3 ) {

		a.fromBufferAttribute( p, ix[ i ] ); b.fromBufferAttribute( p, ix[ i + 1 ] ); c.fromBufferAttribute( p, ix[ i + 2 ] );
		m.fromBufferAttribute( n, ix[ i ] );
		if ( cross( b.sub( a ), c.sub( a ) ).dot( m ) < 0 ) [ ix[ i + 1 ], ix[ i + 2 ] ] = [ ix[ i + 2 ], ix[ i + 1 ] ];

	}

	return g;

}

/** Hexahedron from two quads a, b (same winding, metres): flat faces, e.g. a tube end cut on a slope or a bent flange. */
export function hexa( a, b ) {

	const mid = V();
	[ ...a, ...b ].forEach( ( p ) => mid.addScaledVector( p, 1 / 8 ) );
	const pos = [], nor = [], idx = [];
	for ( const f of [ a, b, ...a.map( ( _, i ) => [ a[ i ], a[ ( i + 1 ) % 4 ], b[ ( i + 1 ) % 4 ], b[ i ] ] ) ] ) {

		const m = cross( f[ 2 ].clone().sub( f[ 0 ] ), f[ 3 ].clone().sub( f[ 1 ] ) ).normalize();
		if ( m.dot( f[ 0 ].clone().sub( mid ) ) < 0 ) m.negate();
		const k = pos.length / 3;
		for ( const p of f ) { pos.push( p.x, p.y, p.z ); nor.push( m.x, m.y, m.z ); }
		idx.push( k, k + 1, k + 2, k, k + 2, k + 3 );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setIndex( idx );
	return orient( g );

}

export const rev = ( pts, seg = 28, closed = false ) => G.revolveProfile( inch( pts ), { segments: seg, creaseAngle: 40, closed } );

/** Machined aluminium sheave, axle +Y (inches): flat faces, chamfered rim, U groove seated for the cable. */
export function sheaveGeo( { R, width, pitch, cable, seg = 56 } ) {

	const h = width / 2, rg = cable * 0.54, p = [ [ 0.3, - h ], [ R - 0.06, - h ], [ R, - h + 0.06 ], [ R, - h * 0.62 ] ];
	for ( let k = - 2; k <= 2; k ++ ) p.push( [ pitch - rg * Math.cos( k / 2 * 1.2 ), rg * Math.sin( k / 2 * 1.2 ) ] );
	p.push( [ R, h * 0.62 ], [ R, h - 0.06 ], [ R - 0.06, h ], [ 0.3, h ] );
	return rev( p, seg, true );

}

const HW = {};
/** Button-head socket screw (with washer) or hex bolt on a face. s scales a 3/8 in screw; far = also a nut there. */
export function bolt( bin, p, n, { s = 1, hex = false, far = null, key = 'zinc', washer = true } = {} ) {

	HW.washer ??= rev( [ [ 0.0001, 0 ], [ 0.4, 0 ], [ 0.42, 0.02 ], [ 0.42, 0.075 ], [ 0.0001, 0.075 ] ], 14 );
	HW.button ??= rev( [ [ 0.33, 0 ], [ 0.33, 0.05 ], [ 0.285, 0.15 ], [ 0.18, 0.215 ], [ 0.125, 0.215 ], [ 0.115, 0.1 ], [ 0.0001, 0.09 ] ], 12 );
	HW.hex ??= G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.25 * I } );
	const S = new THREE.Matrix4().makeScale( s, s, s ), d = n.clone().normalize(), w = washer ? 0.075 * s * I : 0;
	const put = ( g, q, e, spin ) => bin.add( key, g.clone().applyMatrix4( S ), onSurface( q, e, spin ) );
	if ( washer ) put( HW.washer, p, d, 0 );
	put( hex ? HW.hex : HW.button, p.clone().addScaledVector( d, w ), d, 0.3 );
	if ( far ) {

		const e = neg( d );
		put( HW.washer, far, e, 0 );
		put( HW.hex, far.clone().addScaledVector( e, 0.075 * s * I ), e, 0.5 );

	}

}

/** Merges meshes that share a parent and move together into the first one (same finish slot): one draw call. */
export function fuse( list ) {

	const [ a, ...rest ] = list;
	if ( ! rest.length ) return a;
	const norm = list.map( ( m ) => {

		m.updateMatrix();
		return clean( m.geometry.clone().applyMatrix4( m.matrix ) );

	} );
	const g = mergeGeometries( norm, false );
	norm.forEach( ( n ) => n.dispose() );
	list.forEach( ( m ) => m.geometry.dispose() );
	rest.forEach( ( m ) => m.removeFromParent() );
	g.computeBoundingBox();
	g.computeBoundingSphere();
	a.geometry = g;
	a.position.set( 0, 0, 0 );
	a.quaternion.identity();
	a.scale.set( 1, 1, 1 );
	a.updateMatrix();
	return a;

}

// ---- printed plate labels -------------------------------------------------------------------------
// strokes in a 0.62 x 1 box: [ x0, y0, x1, y1 ]
const GLYPH = {
	L: [ [ 0, 0, 0, 1 ], [ 0, 0, 0.5, 0 ] ],
	B: [ [ 0, 0, 0, 1 ], [ 0, 1, 0.42, 1 ], [ 0, 0.52, 0.45, 0.52 ], [ 0, 0, 0.45, 0 ], [ 0.42, 1, 0.42, 0.52 ], [ 0.5, 0.52, 0.5, 0 ] ],
	k: [ [ 0, 0, 0, 1 ], [ 0, 0.3, 0.4, 0.65 ], [ 0.12, 0.4, 0.42, 0 ] ],
	g: [ [ 0, 0.05, 0, 0.6 ], [ 0, 0.6, 0.4, 0.6 ], [ 0, 0.05, 0.4, 0.05 ], [ 0.4, 0.62, 0.4, - 0.3 ], [ 0.4, - 0.3, 0.02, - 0.3 ] ],
	'.': [ [ 0.1, 0, 0.1, 0.06 ] ],
	0: [ [ 0, 0, 0, 1 ], [ 0.46, 0, 0.46, 1 ], [ 0, 0, 0.46, 0 ], [ 0, 1, 0.46, 1 ] ],
	1: [ [ 0.26, 0, 0.26, 1 ], [ 0.06, 0.8, 0.26, 1 ] ],
	2: [ [ 0, 1, 0.46, 1 ], [ 0.46, 1, 0.46, 0.54 ], [ 0, 0.5, 0.46, 0.5 ], [ 0, 0.5, 0, 0 ], [ 0, 0, 0.46, 0 ] ],
	3: [ [ 0, 1, 0.46, 1 ], [ 0.46, 0, 0.46, 1 ], [ 0.08, 0.5, 0.46, 0.5 ], [ 0, 0, 0.46, 0 ] ],
	4: [ [ 0, 1, 0, 0.45 ], [ 0, 0.45, 0.46, 0.45 ], [ 0.4, 0, 0.4, 1 ] ],
	5: [ [ 0, 1, 0.46, 1 ], [ 0, 1, 0, 0.54 ], [ 0, 0.54, 0.46, 0.54 ], [ 0.46, 0.54, 0.46, 0 ], [ 0, 0, 0.46, 0 ] ],
	6: [ [ 0, 0, 0, 1 ], [ 0, 1, 0.46, 1 ], [ 0, 0.5, 0.46, 0.5 ], [ 0.46, 0.5, 0.46, 0 ], [ 0, 0, 0.46, 0 ] ],
	7: [ [ 0, 1, 0.46, 1 ], [ 0.46, 1, 0.18, 0 ] ],
	8: [ [ 0, 0, 0, 1 ], [ 0.46, 0, 0.46, 1 ], [ 0, 0, 0.46, 0 ], [ 0, 1, 0.46, 1 ], [ 0, 0.5, 0.46, 0.5 ] ],
	9: [ [ 0, 0.5, 0, 1 ], [ 0.46, 0, 0.46, 1 ], [ 0, 1, 0.46, 1 ], [ 0, 0.5, 0.46, 0.5 ], [ 0, 0, 0.46, 0 ] ],
};

/** Line of text as flat quads: returns [ quads ( 4 x [ a, b ] ), width ], cap height h, stroke w (fraction of h). */
function textQuads( txt, h, w ) {

	const out = [];
	let x = 0;
	for ( const ch of txt ) {

		for ( const [ x0, y0, x1, y1 ] of GLYPH[ ch ] ) {

			const L = Math.hypot( x1 - x0, y1 - y0 ) || 1, dx = ( x1 - x0 ) / L * w / 2, dy = ( y1 - y0 ) / L * w / 2;
			const iy = ( y ) => w / 2 + y * ( 1 - w );
			out.push( [ [ x0 - dx - dy, iy( y0 ) - dy + dx ], [ x0 - dx + dy, iy( y0 ) - dy - dx ], [ x1 + dx + dy, iy( y1 ) + dy - dx ], [ x1 + dx - dy, iy( y1 ) + dy + dx ] ].map( ( [ a, b ] ) => [ ( x + w / 2 + a ) * h, b * h ] ) );

		}

		x += ( ch === '.' ? 0.2 : ch === '1' ? 0.36 : 0.46 ) + w + 0.16;

	}

	return [ out, ( x - 0.16 ) * h ];

}

/** One mesh of per-plate geometry in the layout weight-stack.js moves (stackRanges, baseY, restBox). list[ k ] = plate k + 1. */
export function ridingMesh( list, name ) {

	const ranges = [];
	let o = 0;
	list.forEach( ( g, k ) => { const n = clean( g ).attributes.position.count; ranges.push( { start: o, end: o + n, plate: k + 1 } ); o += n; } );
	const g = mergeGeometries( list, false ), p = g.attributes.position;
	list.forEach( ( q ) => q.dispose() );
	p.setUsage( THREE.DynamicDrawUsage );
	g.computeBoundingBox();
	g.computeBoundingSphere();
	const mesh = new THREE.Mesh( g );
	mesh.name = name;
	mesh.receiveShadow = true;
	Object.assign( mesh.userData, { cableIgnore: true, stackRanges: ranges, baseY: Float32Array.from( { length: o }, ( _, i ) => p.getY( i ) ), restBox: g.boundingBox.clone() } );
	return mesh;

}

/** Stack plate: block L (z) x h (y) x depth (x), with the domed pin slot open at its lower edge. Origin = its centre. Inches. */
export function stackPlate( L, h, depth ) {

	const a = L / 2, b = h / 2, w = 0.25;
	const pts = [ [ - a, - b ], [ - w, - b ], ...arc( 0, 0, w, 180, 0, 8 ), [ w, - b ], [ a, - b ], [ a, b ], [ - a, b ] ];
	return G.createPlateGeometry( pathOf( inch( pts ), THREE.Shape ), { thickness: depth * I, bevel: 0.0012, bevelSegments: 1 } ).applyMatrix4( basis( V(), neg( Z ), Y, X ) );

}

/** Printed stack labels, e.g. "120 LB / 54.5kg", one geometry per plate. x = plate face, z = label centre (m); text runs towards -Z (read from +X). */
export function stackLabels( rows, plateY, x, z ) {

	return rows.map( ( { lb, kg }, k ) => {

		const pos = [], nor = [], y = plateY( k + 1 );
		const [ big, wb ] = textQuads( String( lb ), 0.5, 0.2 ), [ unit, wu ] = textQuads( 'LB', 0.22, 0.18 ), [ small, ws ] = textQuads( `${kg}kg`, 0.2, 0.15 );
		const W = wb + 0.1 + Math.max( wu, ws );
		const put = ( quads, dx, dy ) => quads.forEach( ( q ) => [ 0, 1, 2, 0, 2, 3 ].forEach( ( i ) => { pos.push( x, y + ( q[ i ][ 1 ] + dy ) * I, z - ( q[ i ][ 0 ] + dx - W / 2 ) * I ); nor.push( 1, 0, 0 ); } ) );
		put( big, 0, - 0.25 );
		put( unit, wb + 0.1, 0.04 );
		put( small, wb + 0.1, - 0.23 );
		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
		g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
		g.setIndex( [ ...Array( pos.length / 3 ).keys() ] );
		return orient( g );

	} );

}

/** Diamond-tread lugs on a plate face: alternating +-45 deg lens-shaped bumps. test( a, b ) keeps a lug; face axes u, v, normal n. Inches. */
export function treadLugs( bin, key, box, test, origin, u, v, n, { pitch = 0.7, len = 0.66, w = 0.17, h = 0.065 } = {} ) {

	const pos = [], nor = [], idx = [], N = 4;
	const P = ( a, b, c ) => origin.clone().addScaledVector( u, a * I ).addScaledVector( v, b * I ).addScaledVector( n, c * I );
	for ( let i = Math.floor( box[ 0 ] / pitch ) - 1, i1 = Math.ceil( box[ 2 ] / pitch ) + 1; i <= i1; i ++ ) for ( let j = Math.floor( box[ 1 ] / pitch ) - 1, j1 = Math.ceil( box[ 3 ] / pitch ) + 1; j <= j1; j ++ ) {

		const cx = i * pitch, cy = j * pitch, d = ( ( i + j ) % 2 + 2 ) % 2 ? [ 0.7071, 0.7071 ] : [ 0.7071, - 0.7071 ], e = [ - d[ 1 ], d[ 0 ] ];
		if ( ! [ - 0.5, 0, 0.5 ].every( ( t ) => test( cx + d[ 0 ] * t * len, cy + d[ 1 ] * t * len ) ) ) continue;
		for ( const s of [ - 1, 1 ] ) {

			const base = pos.length / 3;
			for ( let k = 0; k <= N; k ++ ) {

				const t = k / N * 2 - 1, q = 1 - t * t, a = t * len / 2, ww = s * w / 2 * q;
				const ridge = P( cx + d[ 0 ] * a, cy + d[ 1 ] * a, h * Math.sqrt( q ) ), foot = P( cx + d[ 0 ] * a + e[ 0 ] * ww, cy + d[ 1 ] * a + e[ 1 ] * ww, - 0.004 );
				const side = n.clone().addScaledVector( u, e[ 0 ] * s * 0.55 ).addScaledVector( v, e[ 1 ] * s * 0.55 ).normalize();
				pos.push( ridge.x, ridge.y, ridge.z, foot.x, foot.y, foot.z );
				nor.push( side.x, side.y, side.z, side.x, side.y, side.z );
				if ( k ) { const m = base + 2 * k; idx.push( m - 2, m - 1, m + 1, m - 2, m + 1, m ); }

			}

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setIndex( idx );
	return bin.add( key, orient( g ) );

}
