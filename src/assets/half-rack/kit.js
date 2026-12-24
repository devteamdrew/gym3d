// Steel-frame kit: the parts racks, rigs, benches and sleds are welded and bolted from. Everything is given in one
// working unit (inch by default) and collected per material key; flush( group ) adds one merged mesh per key plus
// one instanced mesh per bolt size.
//
//   const k = createKit( SLOTS, { unit: G.INCH } );      SLOTS: key -> [ finish slot, tag options ]
//   k.box / k.member / k.bent / k.rod / k.pipe / k.round / k.plate / k.fold / k.bolt / k.weld / k.weldRound / k.weldSection
//   k.flush( group, 'frame' );
//
// createCutTube( o ) is a rectangular tube with ANY outline cut through its wall, also round a corner (slots that wrap
// two faces, keyholes, round holes, stencil numbers): the wall is unrolled, triangulated with its cut-outs, and folded
// back round the section.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';
import { bentPath, createSweptTubeGeometry, createWeldBeadGeometry, sectionRing } from '../_shared/swept-tube.js';
import { roundTubeGeometry } from '../_shared/lever-arm.js';

export const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
export const T11 = G.GAUGE[ 11 ];
const UP = V( 0, 1, 0 );

/** Matrix from an origin (metres) and a basis (u -> X, v -> Y, n -> Z). */
export const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

/** Matrix that stands a +Y part on point p with outward normal n. */
export function onSurface( p, n, spin = 0 ) {

	const y = n.clone().normalize();
	const x = new THREE.Vector3().crossVectors( Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : UP, y ).normalize();
	const m = basis( p, x, y, new THREE.Vector3().crossVectors( x, y ) );
	return spin ? m.multiply( new THREE.Matrix4().makeRotationY( spin ) ) : m;

}

export function flipWinding( g ) {

	const a = g.index.array;
	for ( let i = 0; i < a.length; i += 3 ) { const t = a[ i + 1 ]; a[ i + 1 ] = a[ i + 2 ]; a[ i + 2 ] = t; }
	return g;

}

/** Small deterministic random (bolt head rotation, plate spin). */
export function rng( seed ) {

	let x = seed >>> 0 || 1;
	return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ( ( x >>> 0 ) % 100000 ) / 100000; };

}

/** Closed outline from points with a corner radius each: [ x, y, r? ] -> [ x, y ][]. */
export function roundCorners( pts, r = 0, seg = 5 ) {

	const out = [], n = pts.length;
	for ( let i = 0; i < n; i ++ ) {

		const p = new THREE.Vector2( pts[ i ][ 0 ], pts[ i ][ 1 ] ), rr = pts[ i ][ 2 ] ?? r;
		const a = new THREE.Vector2( ...pts[ ( i + n - 1 ) % n ] ).sub( p ), b = new THREE.Vector2( ...pts[ ( i + 1 ) % n ] ).sub( p );
		const la = a.length(), lb = b.length();
		a.normalize(); b.normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		if ( rr <= 0 || Math.PI - ang < 1e-3 ) { out.push( [ p.x, p.y ] ); continue; }
		const t = Math.min( rr / Math.tan( ang / 2 ), la * 0.499, lb * 0.499 ), R = t * Math.tan( ang / 2 );
		const c = a.clone().add( b ).normalize().multiplyScalar( R / Math.sin( ang / 2 ) ).add( p );
		const p0 = a.clone().multiplyScalar( t ).add( p ).sub( c ), p1 = b.clone().multiplyScalar( t ).add( p ).sub( c );
		const a0 = Math.atan2( p0.y, p0.x );
		let d = Math.atan2( p1.y, p1.x ) - a0;
		while ( d > Math.PI ) d -= 2 * Math.PI;
		while ( d < - Math.PI ) d += 2 * Math.PI;
		for ( let k = 0; k <= seg; k ++ ) out.push( [ c.x + R * Math.cos( a0 + d * k / seg ), c.y + R * Math.sin( a0 + d * k / seg ) ] );

	}

	return out;

}

// ---------------------------------------------------------------------------------------------------- cut tube
/** Unrolled section of a rectangular tube: s runs round the outside (viewer's right on every face), s = 0 = middle of +Z. */
export function tubeSection( o ) {

	const w = o.width, d = o.depth ?? w, r = o.radius ?? 2 * T11, seg = o.seg ?? 5;
	const fw = w - 2 * r, fd = d - 2 * r, q = Math.PI * r / 2, L = 2 * ( fw + fd ) + 4 * q;
	const mid = { front: 0, right: fw / 2 + q + fd / 2, back: fw + 2 * q + fd, left: - ( fw / 2 + q + fd / 2 ) };
	const lines = [];
	const parts = [ [ fw / 2, 0 ], [ q, 1 ], [ fd, 0 ], [ q, 1 ], [ fw, 0 ], [ q, 1 ], [ fd, 0 ], [ q, 1 ], [ fw / 2, 0 ] ];
	let s = 0;
	for ( const [ len, arc ] of parts ) { if ( arc ) for ( let i = 0; i <= seg; i ++ ) lines.push( s + len * i / seg ); s += len; }
	const at = ( s0 ) => {

		let t = ( ( s0 % L ) + L ) % L;
		if ( t <= fw / 2 ) return [ t, d / 2, 0, 1 ];
		t -= fw / 2;
		const arc = ( cx, cz, a ) => [ cx + r * Math.sin( a ), cz + r * Math.cos( a ), Math.sin( a ), Math.cos( a ) ];
		if ( t <= q ) return arc( fw / 2, fd / 2, t / r );
		t -= q;
		if ( t <= fd ) return [ w / 2, fd / 2 - t, 1, 0 ];
		t -= fd;
		if ( t <= q ) return arc( fw / 2, - fd / 2, Math.PI / 2 + t / r );
		t -= q;
		if ( t <= fw ) return [ fw / 2 - t, - d / 2, 0, - 1 ];
		t -= fw;
		if ( t <= q ) return arc( - fw / 2, - fd / 2, Math.PI + t / r );
		t -= q;
		if ( t <= fd ) return [ - w / 2, - fd / 2 + t, - 1, 0 ];
		t -= fd;
		if ( t <= q ) return arc( - fw / 2, fd / 2, 1.5 * Math.PI + t / r );
		return [ t - q - fw / 2, d / 2, 0, 1 ];

	};

	return { L, mid, lines, at, corner: fw / 2 + q / 2, fw, fd, q };

}

/**
 * Rectangular tube along +Y (base at y = 0) with outlines cut through the wall.
 * @param {object} o width, depth, length, wall, radius, seg (metres); holes: [ s, y ][][] (outlines in unrolled
 *   coordinates, see tubeSection); seam: s of the closing line, must not cross a hole; span: [ s0, s1 ] keeps only that
 *   part of the wall (an open channel)
 * @returns {{ skin: THREE.BufferGeometry, inner: THREE.BufferGeometry }} outside + cut edges, and the inside of the tube
 */
export function createCutTube( o ) {

	const S = tubeSection( o ), H = o.length, wall = o.wall ?? T11, s0 = o.span ? o.span[ 0 ] : o.seam ?? S.mid.left, L = o.span ? o.span[ 1 ] - s0 : S.L;
	const wrap = ( s ) => { while ( s < s0 ) s += S.L; while ( s > s0 + S.L ) s -= S.L; return s; };
	const lines = [ ...new Set( S.lines.map( ( s ) => + wrap( s ).toFixed( 9 ) ) ) ].filter( ( s ) => s > s0 + 1e-7 && s < s0 + L - 1e-7 ).sort( ( a, b ) => a - b );
	const holes = ( o.holes ?? [] ).map( ( h ) => {

		const c = h.reduce( ( a, p ) => a + p[ 0 ], 0 ) / h.length, k = wrap( c ) - c;
		const pts = h.map( ( p ) => new THREE.Vector2( p[ 0 ] + k, p[ 1 ] ) );
		return THREE.ShapeUtils.isClockWise( pts ) ? pts : pts.reverse();

	} );
	// one strip per flat face or corner facet, wider only where a hole runs across: no slivers right round the tube
	const extent = holes.map( ( h ) => [ Math.min( ...h.map( ( p ) => p.x ) ), Math.max( ...h.map( ( p ) => p.x ) ) ] );
	const cuts = [ s0, ...lines.filter( ( x ) => ! extent.some( ( [ a, b ] ) => a < x + 1e-7 && b > x - 1e-7 ) ), s0 + L ], tris = [];
	for ( let i = 0; i < cuts.length - 1; i ++ ) {

		const a = cuts[ i ], b = cuts[ i + 1 ], rect = [ [ a, 0 ], [ b, 0 ], [ b, H ], [ a, H ] ].map( ( p ) => new THREE.Vector2( ...p ) );
		const mine = holes.filter( ( _, j ) => extent[ j ][ 0 ] > a && extent[ j ][ 1 ] < b ), all = [ ...rect, ...mine.flat() ];
		for ( const t of THREE.ShapeUtils.triangulateShape( rect, mine ) ) tris.push( t.map( ( q ) => all[ q ] ) );

	}

	const vert = new Map(), sv = [], idx = [];
	const put = ( p ) => {

		const k = `${Math.round( p[ 0 ] * 1e7 )},${Math.round( p[ 1 ] * 1e7 )}`;
		if ( ! vert.has( k ) ) { vert.set( k, sv.length ); sv.push( p ); }
		return vert.get( k );

	};

	for ( const t of tris ) {

		let rest = t.map( ( p ) => [ p.x, p.y ] );
		const lo = Math.min( ...rest.map( ( p ) => p[ 0 ] ) ), hi = Math.max( ...rest.map( ( p ) => p[ 0 ] ) );
		const pieces = [];
		for ( const x of lines ) {

			if ( x <= lo + 1e-9 || x >= hi - 1e-9 || rest.length < 3 ) continue;
			const l = [], r = [];
			for ( let i = 0; i < rest.length; i ++ ) {

				const a = rest[ i ], b = rest[ ( i + 1 ) % rest.length ];
				if ( a[ 0 ] <= x + 1e-9 ) l.push( a );
				if ( a[ 0 ] >= x - 1e-9 ) r.push( a );
				if ( ( a[ 0 ] < x - 1e-9 && b[ 0 ] > x + 1e-9 ) || ( a[ 0 ] > x + 1e-9 && b[ 0 ] < x - 1e-9 ) ) {

					// always from the lower-s end, so both triangles on this edge get the same point
					const [ p, q ] = a[ 0 ] < b[ 0 ] ? [ a, b ] : [ b, a ], y = p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * ( x - p[ 0 ] ) / ( q[ 0 ] - p[ 0 ] );
					l.push( [ x, y ] ); r.push( [ x, y ] );

				}

			}

			pieces.push( l );
			rest = r;

		}

		pieces.push( rest );
		for ( const poly of pieces ) {

			const id = poly.map( put ).filter( ( v, i, a ) => v !== a[ ( i + 1 ) % a.length ] );
			for ( let i = 1; i < id.length - 1; i ++ ) idx.push( id[ 0 ], id[ i ], id[ i + 1 ] );

		}

	}

	const shell = ( off, sign ) => {

		const P = [], N = [], U = [];
		for ( const [ s, y ] of sv ) {

			const [ x, z, nx, nz ] = S.at( s );
			P.push( x - nx * off, y, z - nz * off ); N.push( sign * nx, 0, sign * nz ); U.push( s, y );

		}

		return { P, N, U, I: sign > 0 ? idx.slice() : idx.map( ( _, i ) => idx[ i - ( i % 3 ) + [ 0, 2, 1 ][ i % 3 ] ] ) };

	};

	const out = shell( 0, 1 ), inn = shell( wall, - 1 );
	// cut edges: from the outer to the inner outline of every hole, and the two end rims
	const strip = ( pts, closed, normals ) => {

		const n = pts.length, m = closed ? n : n - 1;
		for ( let i = 0; i < m; i ++ ) {

			const base = out.P.length / 3;
			for ( const j of [ i, ( i + 1 ) % n ] ) {

				const [ x, z, nx, nz ] = S.at( pts[ j ][ 0 ] ), nn = normals( i, j, nx, nz );
				out.P.push( x, pts[ j ][ 1 ], z, x - nx * wall, pts[ j ][ 1 ], z - nz * wall );
				out.N.push( ...nn, ...nn );
				out.U.push( 0, j === i ? 0 : 0.01, wall, j === i ? 0 : 0.01 );

			}

			out.I.push( base, base + 1, base + 2, base + 1, base + 3, base + 2 );

		}

	};

	for ( const h of holes ) {

		const p = [];
		for ( let i = 0; i < h.length; i ++ ) {

			const a = h[ i ], b = h[ ( i + 1 ) % h.length ];
			p.push( [ a.x, a.y ] );
			const c = lines.filter( ( x ) => ( x - a.x ) * ( x - b.x ) < - 1e-14 );
			if ( b.x < a.x ) c.reverse();
			for ( const x of c ) p.push( [ x, a.y + ( b.y - a.y ) * ( x - a.x ) / ( b.x - a.x ) ] );

		}

		const n = p.length, edge = p.map( ( a, i ) => { const b = p[ ( i + 1 ) % n ], d = [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ], l = Math.hypot( ...d ) || 1; return [ - d[ 1 ] / l, d[ 0 ] / l ]; } );
		// outline runs clockwise, so its left side is outside: turn the normal into the opening
		strip( p, true, ( i, j, nx, nz ) => {

			const e = edge[ i ], f = edge[ j === i ? ( i + n - 1 ) % n : j ], soft = e[ 0 ] * f[ 0 ] + e[ 1 ] * f[ 1 ] > 0.8;
			let a = soft ? e[ 0 ] + f[ 0 ] : e[ 0 ], b = soft ? e[ 1 ] + f[ 1 ] : e[ 1 ];
			const l = Math.hypot( a, b ); a /= - l; b /= - l;
			return [ a * nz, b, - a * nx ];

		} );

	}

	const ring = [ s0, ...lines, s0 + L ];
	strip( ring.map( ( s ) => [ s, H ] ), false, () => [ 0, 1, 0 ] );
	strip( ring.map( ( s ) => [ s, 0 ] ).reverse(), false, () => [ 0, - 1, 0 ] );
	if ( o.span ) for ( const e of [ 1, - 1 ] ) strip( [ [ e > 0 ? s0 + L : s0, 0 ], [ e > 0 ? s0 + L : s0, H ] ], false, ( i, j, nx, nz ) => [ e * nz, 0, - e * nx ] );
	const geo = ( g ) => {

		const b = new THREE.BufferGeometry();
		b.setAttribute( 'position', new THREE.Float32BufferAttribute( g.P, 3 ) );
		b.setAttribute( 'normal', new THREE.Float32BufferAttribute( g.N, 3 ) );
		b.setAttribute( 'uv', new THREE.Float32BufferAttribute( g.U, 2 ) );
		b.setIndex( g.I );
		// every triangle has to agree with its normals
		const a = b.index.array, A = V(), B = V(), C = V(), p = b.attributes.position, nn = b.attributes.normal;
		for ( let i = 0; i < a.length; i += 3 ) {

			A.fromBufferAttribute( p, a[ i ] ); B.fromBufferAttribute( p, a[ i + 1 ] ).sub( A ); C.fromBufferAttribute( p, a[ i + 2 ] ).sub( A );
			if ( B.cross( C ).dot( A.fromBufferAttribute( nn, a[ i ] ) ) < 0 ) { const t = a[ i + 1 ]; a[ i + 1 ] = a[ i + 2 ]; a[ i + 2 ] = t; }

		}

		return b;

	};

	return { skin: geo( out ), inner: geo( inn ) };

}

/** Round hole outline for createCutTube. */
export const holeAt = ( s, y, r, n = 16 ) => Array.from( { length: n }, ( _, i ) => [ s + r * Math.cos( i / n * 2 * Math.PI ), y + r * Math.sin( i / n * 2 * Math.PI ) ] );

// ---------------------------------------------------------------------------------------------------- bolts
const BOLTS = {}; // diameter (in) -> shared geometry { head, nut }
function boltGeometry( d ) {

	if ( BOLTS[ d ] ) return BOLTS[ d ];
	const I = G.INCH, af = 1.5 * d * I, wt = 0.1 * I * Math.sqrt( d / 0.5 );
	const washer = () => G.revolveProfile( [ [ 0, 0 ], [ 1.22 * d * I, 0 ], [ 1.25 * d * I, wt * 0.3 ], [ 1.25 * d * I, wt * 0.8 ], [ 1.21 * d * I, wt ], [ 0, wt ] ], { segments: 20, creaseAngle: 40 } );
	const head = mergeGeometries( [ washer(), G.createHexBoltHeadGeometry( { acrossFlats: af, height: 0.64 * d * I } ).translate( 0, wt, 0 ) ].map( bare ) );
	const nut = mergeGeometries( [ washer(), G.createHexBoltHeadGeometry( { acrossFlats: af, height: 0.87 * d * I } ).translate( 0, wt, 0 ), G.createChamferedCylinderGeometry( { radius: 0.49 * d * I, length: 0.55 * d * I, chamfer: 0.07 * d * I, center: false, segments: 14 } ).translate( 0, wt + 0.6 * d * I, 0 ) ].map( bare ) );
	return ( BOLTS[ d ] = { head, nut } );

}

function bare( g ) {

	for ( const k of Object.keys( g.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) g.deleteAttribute( k );
	if ( ! g.index ) g.setIndex( [ ...Array( g.attributes.position.count ).keys() ] );
	return g;

}

// ---------------------------------------------------------------------------------------------------- kit
const BEAD = { pitch: 0.0085, segments: 5 };

export function createKit( slots, opts = {} ) {

	const U = opts.unit ?? G.INCH, bin = new Map(), inst = new Map(), rand = rng( opts.seed ?? 7 );
	const m3 = ( p ) => p.clone().multiplyScalar( U );
	const k = { U, V, slots, rand };

	/** Geometry in metres; matrix translation in metres. A mirroring matrix keeps the faces outward. */
	k.add = ( key, g, matrix ) => {

		if ( ! slots[ key ] ) throw new Error( `kit: no slot for key "${key}"` );
		if ( matrix ) { g.applyMatrix4( matrix ); if ( matrix.determinant() < 0 ) flipWinding( bare( g ) ); }
		if ( ! bin.has( key ) ) bin.set( key, [] );
		bin.get( key ).push( bare( g ) );
		return g;

	};

	/** Bevelled box, centre and size in units; rot: Euler or Matrix4. */
	k.box = ( key, c, size, r = 0.04, rot = null ) => {

		const s = size.map( ( v ) => v * U ), M = rot?.isMatrix4 ? rot.clone() : rot ? new THREE.Matrix4().makeRotationFromEuler( rot ) : new THREE.Matrix4();
		return k.add( key, G.createBevelBoxGeometry( { width: s[ 0 ], height: s[ 1 ], depth: s[ 2 ], radius: Math.min( r * U, s[ 0 ] / 3, s[ 1 ] / 3, s[ 2 ] / 3 ) } ), M.setPosition( m3( c ) ) );

	};

	const cutPlane = ( c ) => ( c ? { point: m3( c.point ), normal: c.normal.clone().normalize() } : undefined );

	/** Straight rectangular tube a -> b. w along `side`, d across it. cutA / cutB: { point, normal } mitre planes. */
	k.member = ( key, a, b, w, d, side, o = {} ) => k.add( key, createSweptTubeGeometry( { points: [ m3( a ), m3( b ) ], width: w * U, depth: d * U, side, radius: ( o.radius ?? 2 * T11 / U ) * U, cornerSegments: o.seg ?? 5, cutStart: cutPlane( o.cutA ), cutEnd: cutPlane( o.cutB ), capStart: o.capA ?? false, capEnd: o.capB ?? false } ) );

	/** Bent rectangular tube through corner points with centre-line radius R. */
	k.bent = ( key, pts, R, w, d, side, o = {} ) => k.add( key, createSweptTubeGeometry( { points: bentPath( pts.map( m3 ), R * U, o.bendSeg ?? 16 ), width: w * U, depth: d * U, side, radius: ( o.radius ?? 2 * T11 / U ) * U, cornerSegments: o.seg ?? 5, cutStart: cutPlane( o.cutA ), cutEnd: cutPlane( o.cutB ), capStart: o.capA ?? false, capEnd: o.capB ?? false } ) );

	/** Solid round bar a -> b with chamfered (or filleted) ends. */
	k.rod = ( key, a, b, r, o = {} ) => k.add( key, G.createChamferedCylinderGeometry( { radius: r * U, length: a.distanceTo( b ) * U, chamfer: ( o.chamfer ?? Math.min( 0.04, r * 0.2 ) ) * U, fillet: o.fillet ?? false, center: false, segments: o.seg ?? 32 } ), onSurface( m3( a ), b.clone().sub( a ) ) );

	/** Hollow round bar a -> b. */
	k.pipe = ( key, a, b, r, ri, o = {} ) => k.add( key, G.createSleeveGeometry( { radius: r * U, innerRadius: ri * U, length: a.distanceTo( b ) * U, chamfer: ( o.chamfer ?? 0.03 ) * U, center: false, segments: o.seg ?? 40 } ), onSurface( m3( a ), b.clone().sub( a ) ) );

	/** Round tube through corner points, bend radius R. */
	k.round = ( key, pts, R, r, o = {} ) => k.add( key, roundTubeGeometry( R ? bentPath( pts.map( m3 ), R * U, o.bendSeg ?? 14 ) : pts.map( m3 ), r * U, o.radial ?? 24 ) );

	/** Turned part: profile [ r, y ][] in units standing on p along n. */
	k.turn = ( key, p, n, profile, o = {} ) => k.add( key, G.revolveProfile( profile.map( ( [ r, y ] ) => [ r * U, y * U ] ), { segments: o.seg ?? 40, closed: o.closed ?? false, creaseAngle: o.crease ?? 35 } ), onSurface( m3( p ), n, o.spin ?? 0 ) );

	/**
	 * Flat plate from an outline [ x, y ][] laid on a face: origin = outline (0,0) on the face, u / v = outline axes,
	 * n = direction the thickness grows in. Returns ( a, b, h = 0 ) -> point on the far surface (+ h).
	 */
	k.plate = ( key, pts, origin, u, v, n, t = 0.375, o = {} ) => {

		const shape = new THREE.Shape( pts.map( ( [ x, y ] ) => new THREE.Vector2( x * U, y * U ) ) );
		for ( const [ x, y, r ] of o.holes ?? [] ) shape.holes.push( G.circlePath( r * U, x * U, y * U ) );
		for ( const h of o.cutouts ?? [] ) shape.holes.push( new THREE.Path( h.map( ( [ x, y ] ) => new THREE.Vector2( x * U, y * U ) ) ) );
		k.add( key, G.createPlateGeometry( shape, { thickness: t * U, bevel: ( o.bevel ?? 0.04 ) * U, bevelSegments: 2, curveSegments: o.curve ?? 16 } ), basis( m3( origin.clone().addScaledVector( n, t / 2 ) ), u, v, n ) );
		return ( a, b, h = 0 ) => origin.clone().addScaledVector( u, a ).addScaledVector( v, b ).addScaledVector( n, t + h );

	};

	/**
	 * Folded sheet: a flat plate outline [ s, w ][] bent across lines s = fold.s (mid-plane radius fold.r, angle fold.a > 0
	 * turns towards n). s runs along u from the origin both ways, w along v.
	 */
	k.fold = ( key, pts, folds, origin, u, v, n, t = 0.25, o = {} ) => {

		const shape = new THREE.Shape( pts.map( ( [ x, y ] ) => new THREE.Vector2( x * U, y * U ) ) );
		for ( const [ x, y, r ] of o.holes ?? [] ) shape.holes.push( G.circlePath( r * U, x * U, y * U ) );
		for ( const h of o.cutouts ?? [] ) shape.holes.push( new THREE.Path( h.map( ( [ x, y ] ) => new THREE.Vector2( x * U, y * U ) ) ) );
		const g = bare( G.createPlateGeometry( shape, { thickness: t * U, bevel: ( o.bevel ?? 0.035 ) * U, bevelSegments: 2, curveSegments: 12 } ) );
		const seg = o.seg ?? 6, F = folds.map( ( f ) => ( { s0: ( Math.abs( f.s ) - f.r * Math.abs( f.a ) / 2 ) * U, r: f.r * U, a: f.a, sign: Math.sign( f.s ), len: f.r * Math.abs( f.a ) * U } ) );
		const cuts = F.flatMap( ( f ) => Array.from( { length: seg + 1 }, ( _, i ) => f.sign * ( f.s0 + f.len * i / seg ) ) ).sort( ( a, b ) => a - b );
		const place = ( s ) => { // -> [ x, y, angle ] of the mid-plane

			const side = Math.sign( s ) || 1, S = Math.abs( s );
			let x = 0, y = 0, a = 0, at = 0;
			for ( const f of F.filter( ( q ) => q.sign === side ).sort( ( p, q ) => p.s0 - q.s0 ) ) {

				if ( S <= f.s0 ) break;
				x += ( f.s0 - at ) * Math.cos( a ); y += ( f.s0 - at ) * Math.sin( a ); at = f.s0;
				const d = Math.min( S - f.s0, f.len ), e = Math.sign( f.a ), b = d / f.r;
				x += f.r * ( Math.sin( b ) * Math.cos( a ) - e * ( 1 - Math.cos( b ) ) * Math.sin( a ) );
				y += f.r * ( Math.sin( b ) * Math.sin( a ) + e * ( 1 - Math.cos( b ) ) * Math.cos( a ) );
				a += e * b; at += d;

			}

			x += ( S - at ) * Math.cos( a ); y += ( S - at ) * Math.sin( a );
			return [ side * x, y, side * a ];

		};

		const A = g.attributes, P = [], ix = g.index.array;
		const get = ( i ) => [ A.position.getX( i ), A.position.getY( i ), A.position.getZ( i ), A.normal.getX( i ), A.normal.getY( i ), A.normal.getZ( i ) ];
		for ( let i = 0; i < ix.length; i += 3 ) {

			let rest = [ get( ix[ i ] ), get( ix[ i + 1 ] ), get( ix[ i + 2 ] ) ];
			const polys = [];
			for ( const c of cuts ) {

				const lo = [], hi = [];
				for ( let j = 0; j < rest.length; j ++ ) {

					const p = rest[ j ], q = rest[ ( j + 1 ) % rest.length ];
					if ( p[ 0 ] <= c ) lo.push( p );
					if ( p[ 0 ] >= c ) hi.push( p );
					if ( ( p[ 0 ] - c ) * ( q[ 0 ] - c ) < 0 ) { const f = ( c - p[ 0 ] ) / ( q[ 0 ] - p[ 0 ] ), m = p.map( ( x, h ) => x + ( q[ h ] - x ) * f ); m[ 0 ] = c; lo.push( m ); hi.push( m ); }

				}

				if ( lo.length > 2 ) polys.push( lo );
				rest = hi;
				if ( rest.length < 3 ) break;

			}

			if ( rest.length > 2 ) polys.push( rest );
			for ( const q of polys ) for ( let j = 1; j < q.length - 1; j ++ ) P.push( q[ 0 ], q[ j ], q[ j + 1 ] );

		}

		const pos = [], nor = [], uv = [];
		for ( const [ s, w, z, ns, nw, nz ] of P ) {

			const [ x, y, a ] = place( s ), c = Math.cos( a ), d = Math.sin( a ), l = Math.hypot( ns, nw, nz ) || 1;
			pos.push( x - d * z, w, y + c * z );
			nor.push( ( ns * c - nz * d ) / l, nw / l, ( ns * d + nz * c ) / l );
			uv.push( s, w );

		}

		const b = new THREE.BufferGeometry();
		b.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
		b.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
		b.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
		return k.add( key, mergeVertices( b, 1e-7 ), basis( m3( origin ), u, v, n ) );

	};

	/** Repeated part: geometry shared by key, one matrix (metres) per copy. */
	k.instance = ( name, key, make, matrix ) => {

		if ( ! inst.has( name ) ) inst.set( name, { key, geo: make(), list: [] } );
		inst.get( name ).list.push( matrix );

	};

	/** Hex bolt head + washer on a surface; far: point where the nut sits. size = thread diameter in inches. */
	k.bolt = ( p, n, far = null, size = 0.5, key = 'zinc' ) => {

		const nn = n.clone().normalize();
		k.instance( `bolts-${key}-${size}`, key, () => boltGeometry( size ).head.clone(), onSurface( m3( p ), nn, rand() * Math.PI ) );
		if ( far ) k.instance( `nuts-${key}-${size}`, key, () => boltGeometry( size ).nut.clone(), onSurface( m3( far ), nn.clone().negate(), rand() * Math.PI ) );

	};

	/** Weld bead along points (units); r = bead radius in units. */
	k.weld = ( pts, r = 0.095, closed = false ) => {

		const P = pts.map( m3 );
		if ( closed ) return k.add( 'weld', createWeldBeadGeometry( P, { radius: r * U, ...BEAD } ) );
		const c = new THREE.CatmullRomCurve3( P, false, 'catmullrom', 0 );
		k.add( 'weld', new THREE.TubeGeometry( c, Math.max( 2, Math.ceil( c.getLength() / 0.012 ) ), r * U, 6, false ) );
		for ( const q of [ P[ 0 ], P[ P.length - 1 ] ] ) k.add( 'weld', new THREE.SphereGeometry( r * U, 6, 5 ), new THREE.Matrix4().makeTranslation( q.x, q.y, q.z ) );

	};

	/** Weld round a round part of radius r standing on p along n. */
	k.weldRound = ( p, n, r, bead = 0.1 ) => {

		const M = onSurface( p, n );
		k.weld( Array.from( { length: 28 }, ( _, i ) => V( r * Math.cos( i / 28 * 2 * Math.PI ), 0, r * Math.sin( i / 28 * 2 * Math.PI ) ).applyMatrix4( M ) ), bead, true );

	};

	/** Weld round a rectangular tube where it meets a plane. */
	k.weldSection = ( p, dir, w, d, side, plane = null, bead = 0.1 ) => k.add( 'weld', createWeldBeadGeometry( sectionRing( { origin: m3( p ), dir, side, width: w * U, depth: d * U, plane: { point: m3( plane?.point ?? p ), normal: ( plane?.normal ?? dir ).clone().normalize() } } ), { radius: bead * U, ...BEAD } ) );

	/** Plastic cap on a rectangular tube end at p, facing n; w along the horizontal, d along the other axis. */
	k.cap = ( key, p, n, w, d, t = 0.16 ) => k.add( key, G.createEndCapGeometry( { width: w * U, depth: d * U, radius: 2 * T11, wall: T11, thickness: t * U, plug: 0.012 } ), onSurface( m3( p ), n ) );

	/** Merge everything collected so far into one geometry per key (for repeating a whole part). alias: { weld: 'frame' }. */
	k.collect = ( alias = {} ) => {

		const all = new Map(), put = ( key, g ) => { const a = alias[ key ] ?? key; if ( ! all.has( a ) ) all.set( a, [] ); all.get( a ).push( g ); };
		for ( const [ key, list ] of bin ) for ( const g of list ) put( key, g );
		for ( const { key, geo, list } of inst.values() ) for ( const m of list ) put( key, geo.clone().applyMatrix4( m ) );
		bin.clear(); inst.clear();
		return new Map( [ ...all ].map( ( [ key, list ] ) => [ key, mergeGeometries( list, false ) ] ) );

	};

	/** One more copy of a collected part. */
	k.repeat = ( name, part, matrix ) => { for ( const [ key, g ] of part ) k.instance( `${name} (${key})`, key, () => g, matrix ); };

	/** One more copy of a collected part as plain geometry (the fit check reads meshes, not instances). */
	k.stamp = ( part, matrix ) => { for ( const [ key, g ] of part ) k.add( key, g.clone(), matrix ); };

	/** Merge everything collected so far into meshes on `group`. */
	k.flush = ( group, prefix ) => {

		const put = ( mesh, key, name ) => {

			finishTag( mesh, ...slots[ key ] );
			mesh.name = name;
			mesh.castShadow = mesh.receiveShadow = true;
			group.add( mesh );

		};

		for ( const [ key, list ] of bin ) {

			const g = mergeGeometries( list, false );
			list.forEach( ( x ) => x.dispose() );
			g.computeBoundingBox(); g.computeBoundingSphere();
			put( new THREE.Mesh( g ), key, `${prefix} (${key})` );

		}

		for ( const [ name, { key, geo, list } ] of inst ) {

			const mesh = new THREE.InstancedMesh( geo, undefined, list.length );
			list.forEach( ( m, i ) => mesh.setMatrixAt( i, m ) );
			mesh.instanceMatrix.needsUpdate = true;
			mesh.computeBoundingBox(); mesh.computeBoundingSphere();
			put( mesh, key, `${prefix} ${name}` );

		}

		bin.clear(); inst.clear();
		return group;

	};

	return k;

}
