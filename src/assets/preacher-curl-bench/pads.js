// Pads of the preacher curl bench. Both are one closed vinyl shell built from a closed 2D outline and a list
// of rings: the arm pad is its side profile swept across the bench, the seat its plan swept upward.
// (The shared upholstered pad only does rectangles; the finish is the same: `gymSeam` drives the stitch row.)
import * as THREE from 'three';

/** Closed polygon with rounded corners. corners: [[x, y, radius]], counter-clockwise. step = max spacing. */
export function roundedOutline( corners, { arc = 9, step = 0.02 } = {} ) {

	const out = [], n = corners.length;
	for ( let i = 0; i < n; i ++ ) {

		const P = corners[ i ], A = corners[ ( i + n - 1 ) % n ], B = corners[ ( i + 1 ) % n ];
		const la = Math.hypot( A[ 0 ] - P[ 0 ], A[ 1 ] - P[ 1 ] ), lb = Math.hypot( B[ 0 ] - P[ 0 ], B[ 1 ] - P[ 1 ] );
		const ua = [ ( A[ 0 ] - P[ 0 ] ) / la, ( A[ 1 ] - P[ 1 ] ) / la ], ub = [ ( B[ 0 ] - P[ 0 ] ) / lb, ( B[ 1 ] - P[ 1 ] ) / lb ];
		const half = Math.acos( THREE.MathUtils.clamp( ua[ 0 ] * ub[ 0 ] + ua[ 1 ] * ub[ 1 ], - 1, 1 ) ) / 2;
		const t = P[ 2 ] / Math.tan( half ), bis = [ ua[ 0 ] + ub[ 0 ], ua[ 1 ] + ub[ 1 ] ], lm = Math.hypot( ...bis ) || 1;
		const c = [ P[ 0 ] + bis[ 0 ] / lm * P[ 2 ] / Math.sin( half ), P[ 1 ] + bis[ 1 ] / lm * P[ 2 ] / Math.sin( half ) ];
		const a0 = Math.atan2( P[ 1 ] + ua[ 1 ] * t - c[ 1 ], P[ 0 ] + ua[ 0 ] * t - c[ 0 ] );
		let da = Math.atan2( P[ 1 ] + ub[ 1 ] * t - c[ 1 ], P[ 0 ] + ub[ 0 ] * t - c[ 0 ] ) - a0;
		da = Math.atan2( Math.sin( da ), Math.cos( da ) );
		const k = Math.max( 2, Math.ceil( arc * Math.abs( da ) / ( Math.PI / 2 ) ) );
		for ( let j = 0; j <= k; j ++ ) out.push( [ c[ 0 ] + P[ 2 ] * Math.cos( a0 + da * j / k ), c[ 1 ] + P[ 2 ] * Math.sin( a0 + da * j / k ) ] );

	}

	const dense = [];
	out.forEach( ( p, i ) => {

		const q = out[ ( i + 1 ) % out.length ], l = Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] );
		if ( l < 1e-6 ) return;
		const k = Math.max( 1, Math.ceil( l / step ) );
		for ( let j = 0; j < k; j ++ ) dense.push( [ p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * j / k, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * j / k ] );

	} );
	return dense;

}

/** Outline moved inward by d along its normals (d below the smallest convex radius). */
export function insetOutline( pts, d ) {

	const n = pts.length;
	return pts.map( ( p, i ) => {

		const a = pts[ ( i + n - 1 ) % n ], b = pts[ ( i + 1 ) % n ], l = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] );
		return [ p[ 0 ] - d * ( b[ 1 ] - a[ 1 ] ) / l, p[ 1 ] + d * ( b[ 0 ] - a[ 0 ] ) / l ];

	} );

}

/**
 * @param {object} o
 * @param {number[][]} o.outline  counter-clockwise [a, b]
 * @param {object[]} o.rings      first to last: { d: inset, h: height, t?: 0..1 pull toward the spine, s: signed distance from the seam }
 * @param {Function} o.spine      ( a, b ) -> [a, b], the line each face closes on
 * @param {Function} [o.dome]   ( a, b ) -> extra height of the last face
 * @param {object[]} [o.cords]    piping: { d, h, r }
 * @returns {THREE.BufferGeometry} in the frame ( a, b, h )
 */
export function createShellPad( { outline, rings, spine, dome, cords = [] } ) {

	const n = outline.length, row = n + 1, pos = [], uv = [], seam = [], idx = [], along = [ 0 ];
	for ( let i = 1; i <= n; i ++ ) along.push( along[ i - 1 ] + Math.hypot( outline[ i % n ][ 0 ] - outline[ i - 1 ][ 0 ], outline[ i % n ][ 1 ] - outline[ i - 1 ][ 1 ] ) );
	let v = 0, last = null;
	const mid = rings.length / 2;
	rings.forEach( ( r, j ) => {

		const pts = r.d ? insetOutline( outline, r.d ) : outline;
		if ( last ) v += Math.hypot( r.d - last.d, r.h - last.h ) + 0.05 * Math.abs( ( r.t ?? 0 ) - ( last.t ?? 0 ) );
		last = r;
		for ( let i = 0; i <= n; i ++ ) {

			const p = pts[ i % n ], c = r.t ? spine( p[ 0 ], p[ 1 ] ) : p, t = r.t ?? 0;
			const A = p[ 0 ] + ( c[ 0 ] - p[ 0 ] ) * t, B = p[ 1 ] + ( c[ 1 ] - p[ 1 ] ) * t;
			pos.push( A, B, r.h + ( dome && t && j > mid ? dome( A, B ) : 0 ) );
			uv.push( along[ i ], v );
			seam.push( r.s ?? 1, along[ i ], r.t ? 0 : 1 );

		}

	} );

	for ( let j = 0; j < rings.length - 1; j ++ ) for ( let i = 0; i < n; i ++ ) {

		const p = j * row + i;
		idx.push( p, p + 1, p + row + 1, p, p + row + 1, p + row );

	}

	const bases = [];
	for ( const c of cords ) {

		const pts = insetOutline( outline, c.d ), out = insetOutline( outline, c.d - 0.001 ), base = pos.length / 3, K = 6;
		bases.push( [ base, K ] );
		for ( let i = 0; i <= n; i ++ ) {

			const p = pts[ i % n ], q = out[ i % n ], l = Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] );
			for ( let k = 0; k <= K; k ++ ) {

				const f = k / K * Math.PI * 2, m = c.r * Math.cos( f ) / l;
				pos.push( p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * m, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * m, c.h + c.r * Math.sin( f ) );
				uv.push( along[ i ], f * c.r );
				seam.push( 0, along[ i ], 0 );

			}

		}

		for ( let i = 0; i < n; i ++ ) for ( let k = 0; k < K; k ++ ) {

			const p = base + i * ( K + 1 ) + k;
			idx.push( p, p + K + 1, p + 1, p + 1, p + K + 1, p + K + 2 );

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setAttribute( 'gymSeam', new THREE.Float32BufferAttribute( seam, 3 ) );
	g.setIndex( idx );
	g.computeVertexNormals();

	// the first and last column (and the first and last cord strand) are the same points: share their normals
	const N = g.attributes.normal, q = new THREE.Vector3(), w = new THREE.Vector3();
	const weld = ( a, b ) => {

		q.fromBufferAttribute( N, a ).add( w.fromBufferAttribute( N, b ) ).normalize();
		N.setXYZ( a, q.x, q.y, q.z );
		N.setXYZ( b, q.x, q.y, q.z );

	};

	for ( let j = 0; j < rings.length; j ++ ) weld( j * row, j * row + n );
	for ( const [ base, K ] of bases ) {

		for ( let k = 0; k <= K; k ++ ) weld( base + k, base + n * ( K + 1 ) + k );
		for ( let i = 0; i <= n; i ++ ) weld( base + i * ( K + 1 ), base + i * ( K + 1 ) + K );

	}

	// the rings on the spine are degenerate: point them straight out of their face
	for ( const j of [ 0, rings.length - 1 ] ) for ( let i = 0; i <= n; i ++ ) N.setXYZ( j * row + i, 0, 0, j ? 1 : - 1 );
	g.computeBoundingBox();
	g.computeBoundingSphere();
	return g;

}

/** Rings of one face closing on the spine, from the edge (t = 0) to the middle, domed by `crown`. */
const face = ( d, h, crown, s, ts ) => ts.map( ( t ) => ( { d, h: h + crown * ( 1 - ( 1 - t ) ** 2.2 ), t, s } ) );

/** Arm pad: side profile (t along the slope, n out of the cushion) swept over `width`; piped seam at both ends. */
export function armPadShell( { outline, width, edge = 0.007, dome = 0.004, spineHalf } ) {

	const ts = [ 0.12, 0.3, 0.55, 0.8, 1 ], rings = [], arc = 5;
	rings.push( ...face( edge, 0, - dome, 0.02, ts ).reverse() );
	for ( let i = 0; i <= arc; i ++ ) {

		const f = i / arc * Math.PI / 2;
		rings.push( { d: edge * ( 1 - Math.sin( f ) ), h: edge * ( 1 - Math.cos( f ) ), s: edge * ( Math.PI / 2 - f ) } );

	}

	const pinch = ( x ) => 0.0011 * Math.exp( - ( ( x / 0.0035 ) ** 2 ) ); // the vinyl is pulled in at the seam
	const L = width - 2 * edge;
	for ( const x of [ 0.002, 0.005, 0.010, 0.02, 0.05, 0.12, 0.2 ] ) rings.push( { d: pinch( x ), h: edge + x, s: - x } );
	rings.push( { d: 0, h: width / 2, s: - L / 2 } );
	const half = rings.slice( 0, - 1 ).map( ( r ) => ( { ...r, h: width - r.h } ) ).reverse();
	return createShellPad( {
		outline, rings: [ ...rings, ...half ],
		spine: ( a ) => [ THREE.MathUtils.clamp( a, - spineHalf, spineHalf ), 0.004 ],
		cords: [ { d: 0.0002, h: edge, r: 0.0016 }, { d: 0.0002, h: width - edge, r: 0.0016 } ],
	} );

}

/** Seat pad: plan outline swept up by `thickness`, soft top roll, crown, one seam near the top edge. */
export function seatPadShell( { outline, thickness, dome, edge = 0.018, bottom = 0.008, bulge = 0.002, spine } ) {

	const rings = face( bottom + 0.004, 0, 0, 1, [ 0.15, 0.5, 1 ] ).reverse(), arc = 7, yS = thickness - edge;
	for ( let i = 0; i <= 4; i ++ ) {

		const f = i / 4 * Math.PI / 2;
		rings.push( { d: bottom * ( 1 - Math.sin( f ) ), h: bottom * ( 1 - Math.cos( f ) ), s: bottom * ( 1 - Math.cos( f ) ) - yS } );

	}

	for ( const t of [ 0.2, 0.4, 0.6, 0.8, 0.93 ] ) rings.push( { d: - bulge * Math.sin( Math.PI * t ), h: bottom + ( yS - bottom ) * t, s: ( yS - bottom ) * ( t - 1 ) } );
	for ( let i = 0; i <= arc; i ++ ) {

		const f = i / arc * Math.PI / 2;
		rings.push( { d: edge * ( 1 - Math.cos( f ) ) + ( i ? 0 : 0.0010 ), h: yS + edge * Math.sin( f ), s: edge * f } );

	}

	rings.push( ...face( edge, thickness, 0, 0.04, [ 0.06, 0.15, 0.28, 0.45, 0.65, 0.85, 1 ] ) );
	return createShellPad( { outline, rings, spine, dome, cords: [ { d: 0.0006, h: yS, r: 0.0013 } ] } );

}
