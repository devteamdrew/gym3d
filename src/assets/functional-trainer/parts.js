// Geometry helpers of the functional trainer: merge bin, oval tube with cut openings, plates laid on a
// frame, round tube, light sheave, bolts, welds. Nothing here knows the machine's layout.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';
import { sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { CableMesh } from '../_shared/cable-system.js';

export const I = G.INCH;
export const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
export const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
export const cross = ( a, b ) => new THREE.Vector3().crossVectors( a, b );
export const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );
export const at = ( x, y, z ) => new THREE.Matrix4().makeTranslation( x, y, z );

/** Stands a +Y-built part on p with +Y along n. */
export function onSurface( p, n, spin = 0 ) {

	const y = n.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? X : Y;
	const x = cross( ref, y ).normalize();
	const m = basis( p, x, y, cross( x, y ) );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

/** Collects geometries per key and merges them into one finish-tagged mesh per key. */
export class Bin {

	constructor() { this.map = new Map(); }

	add( name, geo, matrix ) {

		const key = name === 'plate' ? 'frame' : name; // cut plates wear the frame paint
		if ( matrix ) geo.applyMatrix4( matrix );
		for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
		if ( ! geo.attributes.uv ) geo.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
		if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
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

/** Rounded-rectangle outline with half sizes w, h and corner radius r: [ a, b ] counter-clockwise. */
export function ovalPts( w, h, r, n = 8 ) {

	const out = [];
	[ [ 1, 1, 0 ], [ - 1, 1, 1 ], [ - 1, - 1, 2 ], [ 1, - 1, 3 ] ].forEach( ( [ sa, sb, q ] ) => {

		for ( let k = 0; k <= n; k ++ ) {

			const t = ( q + k / n ) * Math.PI / 2;
			const p = [ sa * ( w - r ) + r * Math.cos( t ), sb * ( h - r ) + r * Math.sin( t ) ];
			const l = out[ out.length - 1 ];
			if ( ! l || Math.hypot( l[ 0 ] - p[ 0 ], l[ 1 ] - p[ 1 ] ) > 1e-7 ) out.push( p );

		}

	} );
	if ( Math.hypot( out[ 0 ][ 0 ] - out[ out.length - 1 ][ 0 ], out[ 0 ][ 1 ] - out[ out.length - 1 ][ 1 ] ) < 1e-7 ) out.pop();
	return out;

}

/**
 * Oval (rounded-rectangle) tube along a path, with rectangular openings really cut through the wall.
 * side = section axis a (half size w), the other section axis b (half size h) is perpendicular to it.
 * open: [ { d: [ d0, d1 ] (m along the path), dir: Vector3 (which b face), a: [ a0, a1 ] } ]
 */
export function ovalTube( { path, side, w, h, r, open = [], wall = 0.003, seg = 8, step = 0.3 } ) {

	const cuts = open.flatMap( ( o ) => o.d );
	// rings: path points, a ring at every opening edge, and long runs split
	const D = [ 0 ];
	for ( let i = 1; i < path.length; i ++ ) D.push( D[ i - 1 ] + path[ i ].distanceTo( path[ i - 1 ] ) );
	const L = D[ D.length - 1 ];
	const pointAt = ( d ) => {

		let i = 1;
		while ( i < D.length - 1 && D[ i ] < d ) i ++;
		return path[ i - 1 ].clone().lerp( path[ i ], THREE.MathUtils.clamp( ( d - D[ i - 1 ] ) / ( D[ i ] - D[ i - 1 ] ), 0, 1 ) );

	};

	let ds = [ ...D, ...cuts.filter( ( c ) => c > 0 && c < L ) ];
	for ( let i = 1; i < D.length; i ++ ) {

		const n = Math.ceil( ( D[ i ] - D[ i - 1 ] ) / step );
		for ( let k = 1; k < n; k ++ ) ds.push( D[ i - 1 ] + ( D[ i ] - D[ i - 1 ] ) * k / n );

	}

	ds = ds.sort( ( a, b ) => a - b ).filter( ( d, i, l ) => ! i || d - l[ i - 1 ] > 1e-6 );
	// section: top (b > 0) from +w to -w, then bottom from -w to +w, with vertices at the opening edges
	const aCuts = open.flatMap( ( o ) => o.a ).filter( ( a ) => Math.abs( a ) < w );
	const half = [];
	for ( let k = 0; k <= seg; k ++ ) {

		const c = Math.cos( k / seg * Math.PI / 2 );
		half.push( w - r + r * c, - ( w - r + r * c ) );

	}

	const as = [ ...half, ...aCuts ].sort( ( p, q ) => q - p ).filter( ( a, i, l ) => ! i || l[ i - 1 ] - a > 1e-6 );
	const pt = ( a, s ) => {

		const e = Math.max( 0, Math.abs( a ) - ( w - r ) ) / r, c = Math.sqrt( Math.max( 0, 1 - e * e ) );
		return { a, b: s * ( h - r + r * c ), na: Math.sign( a ) * e, nb: s * c, s };

	};

	const prof = [ ...as.map( ( a ) => pt( a, 1 ) ), ...as.slice().reverse().map( ( a ) => pt( a, - 1 ) ) ];
	prof.push( prof[ 0 ] );
	const M = prof.length;
	const u = [ 0 ];
	for ( let j = 1; j < M; j ++ ) u.push( u[ j - 1 ] + Math.hypot( prof[ j ].a - prof[ j - 1 ].a, prof[ j ].b - prof[ j - 1 ].b ) );
	const rings = ds.map( ( d ) => {

		const e = Math.min( 0.004, L * 0.01 );
		const t = pointAt( Math.min( L, d + e ) ).sub( pointAt( Math.max( 0, d - e ) ) ).normalize();
		const s = side.clone().addScaledVector( t, - side.dot( t ) ).normalize();
		return { d, p: pointAt( d ), s, q: cross( s, t ), t };

	} );
	const isOpen = ( i, j ) => {

		if ( i < 0 || i >= rings.length - 1 ) return false;
		const dm = ( rings[ i ].d + rings[ i + 1 ].d ) / 2, A = prof[ j ], B = prof[ j + 1 ], am = ( A.a + B.a ) / 2;
		if ( A.s !== B.s ) return open.some( ( o ) => dm > o.d[ 0 ] && dm < o.d[ 1 ] && am >= o.a[ 0 ] && am <= o.a[ 1 ] );
		return open.some( ( o ) => dm > o.d[ 0 ] && dm < o.d[ 1 ] && am > o.a[ 0 ] && am < o.a[ 1 ] && rings[ i ].q.dot( o.dir ) * A.s > 0 );

	};

	const pos = [], nor = [], uv = [], idx = [];
	const vert = ( i, j, inner ) => {

		const R = rings[ i ], P = prof[ j ], k = inner ? wall : 0;
		const n = R.s.clone().multiplyScalar( P.na ).addScaledVector( R.q, P.nb );
		const p = R.p.clone().addScaledVector( R.s, P.a - k * P.na ).addScaledVector( R.q, P.b - k * P.nb );
		return { p, n: inner ? n.negate() : n, uv: [ u[ j ], R.d ] };

	};

	const push = ( v, n = v.n ) => {

		pos.push( v.p.x, v.p.y, v.p.z );
		nor.push( n.x, n.y, n.z );
		uv.push( ...v.uv );
		return pos.length / 3 - 1;

	};

	const quad = ( a, b, c, d, flat ) => {

		// wound so that it faces its normal
		const fn = cross( b.p.clone().sub( a.p ), c.p.clone().sub( a.p ) );
		if ( fn.lengthSq() < 1e-18 ) fn.copy( cross( c.p.clone().sub( a.p ), d.p.clone().sub( a.p ) ) );
		const list = fn.dot( flat ?? a.n ) < 0 ? [ a, d, c, b ] : [ a, b, c, d ];
		const k = list.map( ( v ) => push( v, flat ) );
		idx.push( k[ 0 ], k[ 1 ], k[ 2 ], k[ 0 ], k[ 2 ], k[ 3 ] );

	};

	for ( let i = 0; i < rings.length - 1; i ++ ) for ( let j = 0; j < M - 1; j ++ ) {

		if ( u[ j + 1 ] - u[ j ] < 1e-7 || isOpen( i, j ) ) continue;
		quad( vert( i, j ), vert( i, j + 1 ), vert( i + 1, j + 1 ), vert( i + 1, j ) );
		if ( ! open.some( ( o ) => rings[ i + 1 ].d > o.d[ 0 ] - 0.15 && rings[ i ].d < o.d[ 1 ] + 0.15 ) ) continue; // inner skin only where an opening shows it
		quad( vert( i, j, 1 ), vert( i, j + 1, 1 ), vert( i + 1, j + 1, 1 ), vert( i + 1, j, 1 ) );
		// cut edges
		const t = rings[ i ].t;
		if ( isOpen( i - 1, j ) ) quad( vert( i, j ), vert( i, j + 1 ), vert( i, j + 1, 1 ), vert( i, j, 1 ), t.clone().negate() );
		if ( isOpen( i + 1, j ) ) quad( vert( i + 1, j ), vert( i + 1, j + 1 ), vert( i + 1, j + 1, 1 ), vert( i + 1, j, 1 ), t.clone() );
		for ( const [ jn, je, jo ] of [ [ j - 1, j, j + 1 ], [ j + 1, j + 1, j ] ] ) {

			const k = ( jn + M - 1 ) % ( M - 1 );
			if ( ! isOpen( i, k ) ) continue;
			const n = vert( i, je ).p.sub( vert( i, jo ).p ).normalize();
			quad( vert( i, je ), vert( i + 1, je ), vert( i + 1, je, 1 ), vert( i, je, 1 ), n );

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** Flat plate from a 2D outline: outline axes u, v; it grows from `origin` along n. holes [ a, b, r ]. */
export function plate( bin, key, pts, origin, u, v, n, thick, { holes = [], bevel = 0.0012, bevelSegments = 2 } = {} ) {

	let uu = u.clone(), P = pts, H = holes;
	if ( cross( u, v ).dot( n ) < 0 ) {

		uu.negate();
		P = pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse();
		H = holes.map( ( [ a, b, r ] ) => [ - a, b, r ] );

	}

	const s = new THREE.Shape();
	P.forEach( ( [ a, b ], i ) => ( i ? s.lineTo( a, b ) : s.moveTo( a, b ) ) );
	s.closePath();
	for ( const [ a, b, r ] of H ) s.holes.push( G.circlePath( r, a, b ) );
	return bin.add( key, G.createPlateGeometry( s, { thickness: thick, bevel, bevelSegments, curveSegments: 10 } ), basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v, n ) );

}

/** Rounded-corner polygon: corners [ x, y, r ]. */
export function roundedPoly( corners, seg = 6 ) {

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

/** Closed Catmull-Rom through hand-measured outline points. */
export const smoothLoop = ( pts, n = 72 ) => new THREE.CatmullRomCurve3( pts.map( ( [ a, b ] ) => V( a, b ) ), true, 'centripetal' ).getSpacedPoints( n ).slice( 0, - 1 ).map( ( p ) => [ p.x, p.y ] );

export const circle = ( R, n = 48, cx = 0, cy = 0 ) => Array.from( { length: n }, ( _, i ) => [ cx + R * Math.cos( i / n * 2 * Math.PI ), cy + R * Math.sin( i / n * 2 * Math.PI ) ] );

/** Convex hull (counter-clockwise) of 2D points. */
export function hull( pts ) {

	const p = pts.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] || a[ 1 ] - b[ 1 ] );
	const c = ( o, a, b ) => ( a[ 0 ] - o[ 0 ] ) * ( b[ 1 ] - o[ 1 ] ) - ( a[ 1 ] - o[ 1 ] ) * ( b[ 0 ] - o[ 0 ] );
	const run = ( l ) => {

		const s = [];
		for ( const q of l ) { while ( s.length > 1 && c( s[ s.length - 2 ], s[ s.length - 1 ], q ) <= 1e-9 ) s.pop(); s.push( q ); }
		s.pop();
		return s;

	};

	return [ ...run( p ), ...run( p.reverse() ) ];

}

export function dense( pts, step = 0.02 ) {

	const out = [ pts[ 0 ] ];
	for ( let k = 1; k < pts.length; k ++ ) {

		const n = Math.max( 1, Math.ceil( pts[ k ].distanceTo( pts[ k - 1 ] ) / step ) );
		for ( let j = 1; j <= n; j ++ ) out.push( pts[ k - 1 ].clone().lerp( pts[ k ], j / n ) );

	}

	return out;

}

/** Round tube along a polyline, through the cable mesh writer (correct winding, unlike lever-arm's). */
export function roundTube( points, radius, radial = 20 ) {

	const cm = new CableMesh( { radius, radialSegments: radial, rings: points.length } );
	cm.setPolyline( points );
	return cm.geometry;

}

/**
 * Plate numbers with a decimal point, right-aligned beside the selector holes, one mesh in the layout
 * weight-stack.js moves (stackRanges, baseY, restBox). x = plate face, local +X; text reads left of the hole.
 */
export function plateNumbers( texts, plateY, x, { height = 0.0125, right = 0.0135 } = {} ) {

	const geos = [], ranges = [], o = { weight: 1.5, spacing: 0.16 };
	let start = 0;
	texts.forEach( ( txt, k ) => {

		let z = right, n = 0; // local z of the text's right edge; text runs towards +z leftwards
		const put = ( outline, cz ) => {

			const g = new THREE.ShapeGeometry( new THREE.Shape( outline ), 1 ).toNonIndexed().applyMatrix4( basis( V( x, plateY( k + 1 ), cz ), V( 0, 0, - 1 ), Y, X ) );
			geos.push( g );
			n += g.attributes.position.count;

		};

		const number = ( t ) => {

			const w = G.stencilTextWidth( t, height, o.spacing );
			for ( const s of G.stencilTextShapes( t, height, o ) ) put( s.outer, z + w / 2 );
			z += w;

		};

		const [ whole, part ] = txt.split( '.' );
		if ( part ) {

			const d = height * 0.105;
			number( part );
			z += height * 0.14;
			put( [ [ - d, - height / 2 ], [ d, - height / 2 ], [ d, - height / 2 + 2 * d ], [ - d, - height / 2 + 2 * d ] ].map( ( p ) => new THREE.Vector2( ...p ) ), z + d );
			z += 2 * d + height * 0.14;

		}

		number( whole );
		ranges.push( { start, end: start + n, plate: k + 1 } );
		start += n;

	} );
	const g = mergeGeometries( geos, false );
	geos.forEach( ( q ) => q.dispose() );
	g.attributes.position.setUsage( THREE.DynamicDrawUsage );
	g.computeBoundingBox();
	g.computeBoundingSphere();
	const mesh = new THREE.Mesh( g ), p = g.attributes.position;
	mesh.name = 'stack plates (digit)';
	mesh.receiveShadow = true;
	Object.assign( mesh.userData, { cableIgnore: true, stackRanges: ranges, baseY: Float32Array.from( { length: p.count }, ( _, i ) => p.getY( i ) ), restBox: g.boundingBox.clone() } );
	return mesh;

}

/** Merges meshes that share a parent and move together into the first one (same finish slot): one draw call. */
export function fuse( list ) {

	const [ a, ...rest ] = list;
	if ( ! rest.length ) return a;
	const norm = list.map( ( m ) => {

		m.updateMatrix();
		const g = ( m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone() ).applyMatrix4( m.matrix );
		for ( const k of Object.keys( g.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) g.deleteAttribute( k );
		if ( ! g.attributes.uv ) g.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( g.attributes.position.count * 2 ), 2 ) );
		return g;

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

export const rev = ( pts, seg = 28, closed = false ) => G.revolveProfile( pts, { segments: seg, creaseAngle: 40, closed } );

/** Light grooved sheave, axle = +Y (faces are covered on this machine). Groove from cable-system's rule. */
export function sheaveGeo( od, width, pitchR, cable, seg = 30 ) {

	const R = od / 2, hw = width / 2, rg = cable * 0.54, f = Math.sin( 1.08 ) * rg, p = [];
	p.push( [ 0.0062, - hw ], [ 0.02, - hw ], [ 0.021, - hw * 0.4 ], [ R - 0.012, - hw * 0.4 ], [ R - 0.011, - hw ], [ R - 0.0008, - hw ], [ R, - hw + 0.0008 ], [ R, - hw + 0.002 ] );
	for ( let k = - 2; k <= 2; k ++ ) p.push( [ pitchR - rg * Math.cos( k / 2 * 1.08 ), f * Math.sin( k / 2 * 1.08 ) / Math.sin( 1.08 ) ] );
	p.push( [ R, hw - 0.002 ], [ R, hw - 0.0008 ], [ R - 0.0008, hw ], [ R - 0.011, hw ], [ R - 0.012, hw * 0.4 ], [ 0.021, hw * 0.4 ], [ 0.02, hw ], [ 0.0062, hw ] );
	return rev( p, seg, true );

}

const HW = {};
/** Button-head socket screw + washer on a face; `s` scales an M10. nut: also a nut on the far face. */
export function bolt( bin, p, n, { s = 1, far = null, hex = false } = {} ) {

	HW.washer ??= rev( [ [ 0.0098, 0 ], [ 0.0105, 0.0007 ], [ 0.0105, 0.0018 ], [ 0.007, 0.0018 ] ], 16 );
	HW.button ??= rev( [ [ 0.0001, 0.0026 ], [ 0.0031, 0.0032 ], [ 0.0033, 0.0068 ], [ 0.0048, 0.0068 ], [ 0.0072, 0.0052 ], [ 0.0086, 0.0022 ], [ 0.0086, 0.0 ] ].reverse(), 14 );
	HW.nut ??= G.createHexBoltHeadGeometry( { acrossFlats: 0.016, height: 0.008 } );
	const S = new THREE.Matrix4().makeScale( s, s, s ), d = n.clone().normalize();
	bin.add( 'zinc', HW.washer.clone().applyMatrix4( S ), onSurface( p, d ) );
	bin.add( 'zinc', ( hex ? HW.nut : HW.button ).clone().applyMatrix4( S ), onSurface( p.clone().addScaledVector( d, 0.0018 * s ), d, 0.3 ) );
	if ( far ) {

		const e = d.clone().negate();
		bin.add( 'zinc', HW.washer.clone().applyMatrix4( S ), onSurface( far, e ) );
		bin.add( 'zinc', HW.nut.clone().applyMatrix4( S ), onSurface( far.clone().addScaledVector( e, 0.0018 * s ), e, 0.5 ) );

	}

}

/** Weld bead where an oval member meets a plane. */
export const weld = ( bin, key, o, r = 0.003 ) => bin.add( key, createWeldBeadGeometry( sectionRing( { cornerSegments: 5, ...o } ), { radius: r, segments: 4, pitch: 0.011 } ) );
