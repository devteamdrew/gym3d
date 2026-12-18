// Square / rectangular structural tube with radiused corners, real wall
// thickness and (optionally) real through-holes on any of its four faces.
//
// Local frame: tube runs along +Y from y = 0 to y = length (or centred with
// center:true). Cross-section: width along X, depth along Z.
// Face names: 'front' (+Z), 'back' (-Z), 'right' (+X), 'left' (-X).
// On each face the across-face coordinate s runs to the viewer's right when
// looking at that face from outside; hole `offset` is measured in s.
import * as THREE from 'three';
import { MeshBuilder } from './MeshBuilder.js';

export const INCH = 0.0254;

const FACES = {
	right: { n: [ 1, 0, 0 ], u: [ 0, 0, - 1 ], half: 'w', span: 'd' },
	front: { n: [ 0, 0, 1 ], u: [ 1, 0, 0 ], half: 'd', span: 'w' },
	left: { n: [ - 1, 0, 0 ], u: [ 0, 0, 1 ], half: 'w', span: 'd' },
	back: { n: [ 0, 0, - 1 ], u: [ - 1, 0, 0 ], half: 'd', span: 'w' },
};

/**
 * Expand hole pattern specs into per-face lists of { s, y, r }.
 * A pattern: { faces:['front','back'], diameter, spacing, start, end?, count?, offset?, rows?:[offsets], positions?:[y] }
 * start/end/positions are measured along the tube from its base (y = 0) in metres.
 */
export function expandHoles( patterns, length ) {

	const out = { right: [], front: [], left: [], back: [] };
	if ( ! patterns ) return out;
	for ( const p of Array.isArray( patterns ) ? patterns : [ patterns ] ) {

		const r = ( p.diameter ?? INCH ) / 2;
		let ys = p.positions;
		if ( ! ys ) {

			const spacing = p.spacing ?? 2 * INCH;
			const start = p.start ?? spacing;
			const end = p.end ?? length - spacing;
			const count = p.count ?? Math.floor( ( end - start ) / spacing + 1e-6 ) + 1;
			ys = Array.from( { length: Math.max( 0, count ) }, ( _, i ) => start + i * spacing );

		}

		const rows = p.rows ?? [ p.offset ?? 0 ];
		for ( const face of p.faces ?? [ 'front', 'back' ] ) {

			if ( ! out[ face ] ) throw new Error( `tube holes: unknown face "${face}"` );
			for ( const y of ys ) for ( const s of rows ) out[ face ].push( { s, y, r, segments: p.segments } );

		}

	}

	return out;

}

/**
 * @param {object} o
 * @param {number} [o.width=3in]     outer size along X (m)
 * @param {number} [o.depth=width]   outer size along Z (m)
 * @param {number} [o.length=1]      along Y (m)
 * @param {number} [o.wall=11ga]     wall thickness (m), 11 gauge = 3.05 mm
 * @param {number} [o.radius=2*wall] outer corner radius (m)
 * @param {number} [o.cornerSegments=8]
 * @param {number} [o.holeSegments=32]
 * @param {object|object[]} [o.holes] hole pattern(s), see expandHoles
 * @param {boolean} [o.center=false] centre along Y instead of base at y = 0
 * @param {boolean} [o.capped=false] closed ends (solid end plates) instead of open
 * @returns {THREE.BufferGeometry}
 */
export function createTubeGeometry( o = {} ) {

	const W = o.width ?? 3 * INCH;
	const D = o.depth ?? W;
	const L = o.length ?? 1;
	const t = o.wall ?? 0.1196 * INCH;
	const hw = W / 2, hd = D / 2;
	const R = Math.min( o.radius ?? 2 * t, Math.min( hw, hd ) * 0.95 );
	const Ri = Math.max( R - t, Math.min( t * 0.35, R * 0.5 ) );
	const seg = Math.max( 1, o.cornerSegments ?? 8 );
	const hseg = o.holeSegments ?? 32;
	const y0 = o.center ? - L / 2 : 0;
	const y1 = y0 + L;
	const capT = o.capped ? Math.min( t, L / 4 ) : 0; // end-plate thickness when capped
	const yi0 = y0 + capT, yi1 = y1 - capT; // inner (cavity) surfaces span
	const holes = expandHoles( o.holes, L );
	const b = new MeshBuilder();

	// --- corner arcs + end-cap loops -----------------------------------------
	const loop = ( h_w, h_d, r ) => {

		const pts = [];
		const signs = [ [ 1, 1 ], [ - 1, 1 ], [ - 1, - 1 ], [ 1, - 1 ] ];
		for ( let k = 0; k < 4; k ++ ) {

			const cx = signs[ k ][ 0 ] * ( h_w - r ), cz = signs[ k ][ 1 ] * ( h_d - r );
			for ( let i = 0; i <= seg; i ++ ) {

				const a = ( k + i / seg ) * Math.PI / 2;
				pts.push( { x: cx + r * Math.cos( a ), z: cz + r * Math.sin( a ), nx: Math.cos( a ), nz: Math.sin( a ), k, i } );

			}

		}

		return pts;

	};

	const outer = loop( hw, hd, R );
	const inner = loop( hw - t, hd - t, Ri );

	// perimeter coordinate for UVs
	const perim = ( pts ) => {

		const u = [ 0 ];
		for ( let i = 1; i < pts.length; i ++ ) u.push( u[ i - 1 ] + Math.hypot( pts[ i ].x - pts[ i - 1 ].x, pts[ i ].z - pts[ i - 1 ].z ) );
		return u;

	};

	const uo = perim( outer ), ui = perim( inner );

	for ( const [ pts, us, sgn ] of [ [ outer, uo, 1 ], [ inner, ui, - 1 ] ] ) {

		for ( let k = 0; k < 4; k ++ ) {

			const rowA = [], rowB = [];
			for ( let i = 0; i <= seg; i ++ ) {

				const j = k * ( seg + 1 ) + i;
				const p = pts[ j ];
				const n = [ sgn * p.nx, 0, sgn * p.nz ];
				const ya = sgn > 0 ? y0 : yi0, yb = sgn > 0 ? y1 : yi1;
				rowA.push( b.vertex( [ p.x, ya, p.z ], n, us[ j ], ya ) );
				rowB.push( b.vertex( [ p.x, yb, p.z ], n, us[ j ], yb ) );

			}

			b.strip( rowA, rowB );

		}

	}

	// --- end caps (annulus between the loops, or solid plates) ---------------
	for ( const [ y, ny ] of [ [ y0, - 1 ], [ y1, 1 ] ] ) {

		const ro = outer.map( ( p ) => b.vertex( [ p.x, y, p.z ], [ 0, ny, 0 ], p.x, p.z ) );
		if ( o.capped ) {

			// welded end plate: outer disc + inner disc facing into the cavity
			const c = b.vertex( [ 0, y, 0 ], [ 0, ny, 0 ], 0, 0 );
			for ( let i = 0; i < ro.length; i ++ ) b.tri( c, ro[ i ], ro[ ( i + 1 ) % ro.length ] );
			const yi = y - ny * capT;
			const ri = inner.map( ( p ) => b.vertex( [ p.x, yi, p.z ], [ 0, - ny, 0 ], p.x, p.z ) );
			const ci = b.vertex( [ 0, yi, 0 ], [ 0, - ny, 0 ], 0, 0 );
			for ( let i = 0; i < ri.length; i ++ ) b.tri( ci, ri[ i ], ri[ ( i + 1 ) % ri.length ] );

		} else {

			const ri = inner.map( ( p ) => b.vertex( [ p.x, y, p.z ], [ 0, ny, 0 ], p.x, p.z ) );
			b.strip( ro, ri, true );

		}

	}

	// --- flat faces (with holes) ---------------------------------------------
	for ( const [ name, f ] of Object.entries( FACES ) ) {

		const N = new THREE.Vector3( ...f.n ), U = new THREE.Vector3( ...f.u );
		const hOut = f.half === 'w' ? hw : hd;
		const aOut = ( f.span === 'w' ? hw : hd ) - R;
		const aIn = ( f.span === 'w' ? hw : hd ) - t - Ri;
		const list = holes[ name ].filter( ( h ) => {

			const ok = Math.abs( h.s ) + h.r < aIn - 1e-5 && h.y - h.r > 1e-5 && h.y + h.r < L - 1e-5;
			if ( ! ok ) console.warn( `createTubeGeometry: hole on ${name} at y=${h.y.toFixed( 4 )} s=${h.s} r=${h.r} does not fit the flat; skipped` );
			return ok;

		} );

		const P = ( s, y, h ) => new THREE.Vector3().addScaledVector( N, h ).addScaledVector( U, s ).setY( y );
		const circles = list.map( ( h ) => {

			const n = h.segments ?? hseg;
			return Array.from( { length: n }, ( _, j ) => {

				const a = ( j / n ) * Math.PI * 2;
				return { s: h.s + h.r * Math.cos( a ), y: y0 + h.y + h.r * Math.sin( a ), c: Math.cos( a ), d: Math.sin( a ) };

			} );

		} );

		// outer (sign +1) and inner (sign -1) flat panels
		for ( const [ h, a, sgn ] of [ [ hOut, aOut, 1 ], [ hOut - t, aIn, - 1 ] ] ) {

			const n = N.clone().multiplyScalar( sgn );
			if ( a <= 1e-6 ) continue;
			const ya = sgn > 0 ? y0 : yi0, yb = sgn > 0 ? y1 : yi1;
			const rect = [ [ - a, ya ], [ a, ya ], [ a, yb ], [ - a, yb ] ];
			const contour = rect.map( ( [ s, y ] ) => new THREE.Vector2( s, y ) );
			const hole2 = circles.map( ( c ) => c.map( ( q ) => new THREE.Vector2( q.s, q.y ) ) );
			const all = [ ...contour, ...hole2.flat() ];
			const ids = all.map( ( v ) => b.vertex( P( v.x, v.y, h ), n, v.x, v.y ) );
			const faces = THREE.ShapeUtils.triangulateShape( contour, hole2 );
			for ( const [ i, j, k ] of faces ) b.tri( ids[ i ], ids[ j ], ids[ k ] );

		}

		// bores: normals point at the hole axis (out of the material)
		for ( const c of circles ) {

			const ro = [], ri = [];
			c.forEach( ( q, j ) => {

				const nrm = U.clone().multiplyScalar( - q.c ).add( new THREE.Vector3( 0, - q.d, 0 ) );
				const u = j / c.length;
				ro.push( b.vertex( P( q.s, q.y, hOut ), nrm, u, 0 ) );
				ri.push( b.vertex( P( q.s, q.y, hOut - t ), nrm, u, t ) );

			} );
			b.strip( ro, ri, true );

		}

	}

	const g = b.build( 'tube' );
	g.userData.tube = { width: W, depth: D, length: L, wall: t, radius: R, holes: Object.fromEntries( Object.entries( holes ).map( ( [ k, v ] ) => [ k, v.length ] ) ) };
	return g;

}
