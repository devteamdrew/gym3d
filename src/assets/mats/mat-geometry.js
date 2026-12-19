// One stretch mat as a bent soft slab: rounded corners, round foam edge, two holes with plastic eyelet rings.
//
// matGeometry( surface, det ) -> { foam, eyes: [ left, right ] }
//   surface( x, h ) -> Vector3   the mat's middle surface; x across, h = distance from the eyelet edge (m)
//   det { rows, cols, corner, edge, eye }   eye = segments round an eyelet, a multiple of 4
import * as THREE from 'three';
import { revolveProfile, INCH } from '../../geometry/index.js';

const MM = 0.001;

export const MAT = Object.freeze( {
	width: 23 * INCH, length: 71 * INCH, t: 15 * MM, corner: 50 * MM, edge: 5 * MM,
	eyeX: 247.5 * MM, eyeY: 44 * MM, eyeHole: 10.5 * MM, eyeR: 19 * MM, flange: 1 * MM,
	first: 37 * MM, pitch: 17.3 * MM, perSide: 6,
} );

export function matGeometry( surface, det ) {

	const { width: W, length: L, t, corner: C, edge: E, eyeX: ex, eyeY: ey } = MAT, hw = W / 2, q = 21 * MM, hole = 14 * MM;
	const point = ( x, h, w ) => {

		const d = 1e-3, p = surface( x, h ), a = surface( x + d, h ).sub( surface( x - d, h ) ), b = surface( x, h - d ).sub( surface( x, h + d ) );
		return p.addScaledVector( a.cross( b ).normalize(), w );

	};

	// rows: corner arcs at both ends, the eyelet cell ( ey - q .. ey + q ), an even run between
	const arc = Array.from( { length: det.corner + 1 }, ( _, i ) => C * ( 1 - Math.cos( ( i / det.corner ) * Math.PI / 2 ) ) );
	const lo = ey - q, hi = ey + q, extra = arc.filter( ( h ) => h > lo + 4 * MM && h < hi - 4 * MM );
	const rows = [ ...arc.filter( ( h ) => h < lo - 4 * MM ), lo, hi ];
	for ( let i = 1; i < det.rows; i ++ ) rows.push( hi + ( L - C - hi ) * i / det.rows );
	for ( const h of [ ...arc ].reverse() ) rows.push( L - h );
	const eyeRow = rows.indexOf( lo );

	// half width of the outline at h, inset by d
	const half = ( h, d ) => { const y = Math.max( d, Math.min( h, L - h ) ); return y >= C ? hw - d : hw - C + Math.sqrt( Math.max( 0, ( C - d ) ** 2 - ( C - y ) ** 2 ) ); };
	const inner = [ - ex - q, - ex + q ];
	for ( let i = 1; i < det.cols; i ++ ) inner.push( - ex + q + ( 2 * ( ex - q ) * i ) / det.cols );
	inner.push( ex - q, ex + q );
	const nC = inner.length + 2, nR = rows.length;
	const colX = ( i, j, d ) => { const w = half( rows[ i ], d ); return j === 0 ? - w : j === nC - 1 ? w : inner[ j - 1 ] * Math.min( 1, ( w - 6 * MM ) / ( ex + q ) ); };

	const pos = [], uv = [], idx = [];
	const vert = ( x, h, w ) => { const p = point( x, h, w ); pos.push( p.x, p.y, p.z ); uv.push( x, - h ); return pos.length / 3 - 1; };
	const inset = ( h, d ) => Math.min( L - d, Math.max( d, h ) );

	// outline, counter-clockwise seen from +w (x right, h down): { x( d ), h, id( face ) }
	const loop = [], at = ( i, j ) => loop.push( { x: ( d ) => colX( i, j, d ), h: rows[ i ], id: ( f ) => f.g[ i ][ j ] } );
	const side = ( s, k ) => loop.push( { x: ( d ) => s * half( extra[ k ], d ), h: extra[ k ], id: ( f ) => ( s > 0 ? f.right : f.left )[ k ] } );
	for ( let j = 0; j < nC; j ++ ) at( nR - 1, j );
	for ( let i = nR - 2; i >= 0; i -- ) { at( i, nC - 1 ); if ( i === eyeRow + 1 ) for ( let k = extra.length - 1; k >= 0; k -- ) side( 1, k ); }
	for ( let j = nC - 2; j >= 0; j -- ) at( 0, j );
	for ( let i = 1; i < nR - 1; i ++ ) { at( i, 0 ); if ( i === eyeRow ) extra.forEach( ( _, k ) => side( - 1, k ) ); }

	const faces = [ 1, - 1 ].map( ( s ) => {

		const w = s * t / 2;
		const f = { g: rows.map( ( h, i ) => Array.from( { length: nC }, ( _, j ) => vert( colX( i, j, E ), inset( h, E ), w ) ) ), right: extra.map( ( h ) => vert( half( h, E ), h, w ) ), left: extra.map( ( h ) => vert( - half( h, E ), h, w ) ) };
		const tri = ( a, b, c ) => ( s > 0 ? idx.push( a, b, c ) : idx.push( a, c, b ) );
		const fan = ( list ) => { for ( let k = 1; k < list.length - 1; k ++ ) tri( list[ 0 ], list[ k ], list[ k + 1 ] ); };
		for ( let i = 0; i < nR - 1; i ++ ) for ( let j = 0; j < nC - 1; j ++ ) {

			const a = f.g[ i + 1 ][ j ], b = f.g[ i + 1 ][ j + 1 ], c = f.g[ i ][ j + 1 ], d = f.g[ i ][ j ];
			if ( i === eyeRow && j === 0 ) fan( [ b, c, d, ...f.left, a ] );
			else if ( i === eyeRow && j === nC - 2 ) fan( [ a, b, ...[ ...f.right ].reverse(), c, d ] );
			else if ( i === eyeRow && ( j === 1 || j === nC - 3 ) ) {

				// eyelet cell: a square with a round hole
				const cx = j === 1 ? - ex : ex, n = det.eye, quarter = n / 4, mid = quarter >> 1, cor = [ a, b, c, d ];
				const ring = Array.from( { length: n }, ( _, k ) => { const u = ( k / n ) * Math.PI * 2 - Math.PI * 3 / 4; return vert( cx + hole * Math.cos( u ), ey - hole * Math.sin( u ), w ); } );
				for ( let v = 0; v < 4; v ++ ) {

					for ( let k = 0; k < quarter; k ++ ) tri( ring[ v * quarter + k ], cor[ ( k < mid ? v : v + 1 ) % 4 ], ring[ ( v * quarter + k + 1 ) % n ] );
					tri( ring[ v * quarter + mid ], cor[ v ], cor[ ( v + 1 ) % 4 ] );

				}

			} else fan( [ a, b, c, d ] );

		}

		return f;

	} );

	// the soft edge: two quarter rounds with a flat between them
	const rings = [ loop.map( ( p ) => p.id( faces[ 0 ] ) ) ];
	const ringAt = ( k, s ) => { const a = ( k / det.edge ) * Math.PI / 2, d = E * ( 1 - Math.sin( a ) ); rings.push( loop.map( ( p ) => vert( p.x( d ), inset( p.h, d ), s * ( t / 2 - E * ( 1 - Math.cos( a ) ) ) ) ) ); };
	for ( let k = 1; k <= det.edge; k ++ ) ringAt( k, 1 );
	for ( let k = det.edge; k >= 1; k -- ) ringAt( k, - 1 );
	rings.push( loop.map( ( p ) => p.id( faces[ 1 ] ) ) );
	for ( let r = 0; r < rings.length - 1; r ++ ) for ( let k = 0; k < loop.length; k ++ ) {

		const m = ( k + 1 ) % loop.length, a = rings[ r ][ k ], b = rings[ r ][ m ], c = rings[ r + 1 ][ k ], d = rings[ r + 1 ][ m ];
		idx.push( a, c, b, b, c, d );

	}

	const foam = new THREE.BufferGeometry();
	foam.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	foam.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	foam.setIndex( idx );
	foam.computeVertexNormals();

	// eyelet rings, square to the surface
	const eyes = [ - 1, 1 ].map( ( s ) => {

		const { eyeHole: a, eyeR: b, flange: f } = MAT, w = 13.5 * MM, z = t / 2, m = 0.5 * MM;
		const e = revolveProfile( [ [ a, - z ], [ a + m, - z - f ], [ b - m, - z - f ], [ b, - z ], [ w, - z ], [ w, z ], [ b, z ], [ b - m, z + f ], [ a + m, z + f ], [ a, z ] ], { segments: det.eye, closed: true } );
		const c = surface( s * ex, ey ), n = point( s * ex, ey, 1 ).sub( c ).normalize();
		return e.applyQuaternion( new THREE.Quaternion().setFromUnitVectors( new THREE.Vector3( 0, 1, 0 ), n ) ).translate( c.x, c.y, c.z );

	} );
	return { foam, eyes };

}
