// Cached Olympic grip plate geometry. One set of buffers per (size, units, material, detail):
// building the same plate twice, or loading it two hundred times, reuses the same
// BufferGeometry objects.
//
// Plate frame: axis +Z, centre on the axis at the origin, faces at z = +/- T/2, cut-outs at
// 0 / 90 / 180 / 270 deg (right, top, left, bottom seen from +Z), numbers left and right of the
// hub reading upright (+Y) from +Z and from -Z.
//
// Parts (one finish slot each):
//   plate   rim (handle ring with parting grooves), recessed web with the grip cut-outs, hub boss
//   numbers raised numerals on both faces (same rubber by default, white-filled on urethane)
//   insert  pressed stainless centre insert with flared lips
import * as THREE from 'three';
import { MeshBuilder, revolveProfile, orientAxis } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { plateSpec, NUMBER_ASPECT, NUMBER_GAP, NUMBER_DOT } from './sizes.js';
import { labelGlyphs } from './digits.js';

export const DETAIL = {
	high: { rimSeg: 128, arc: 5, hubSeg: 64, insertSeg: 48, outerSeg: 48, cutArc: 5, bevel: 3, glyphSeg: 4, numbers: true, grooves: true },
	low: { rimSeg: 64, arc: 3, hubSeg: 36, insertSeg: 28, outerSeg: 32, cutArc: 3, bevel: 2, glyphSeg: 2, numbers: true, grooves: true },
	far: { rimSeg: 32, arc: 2, hubSeg: 20, insertSeg: 16, outerSeg: 20, cutArc: 2, bevel: 1, glyphSeg: 1, numbers: false, grooves: false },
};
export const PARTS = [ 'plate', 'numbers', 'insert' ];

const CACHE = new Map();
const MM = 0.001;
const V2 = ( x, y ) => new THREE.Vector2( x, y );

const arc = ( cx, cy, r, a0, a1, n ) => Array.from( { length: n + 1 }, ( _, i ) => {

	const a = a0 + ( a1 - a0 ) * ( i / n );
	return [ cx + r * Math.cos( a ), cy + r * Math.sin( a ) ];

} );

const dedupe = ( pts, eps = 1e-9 ) => {

	const out = [];
	for ( const p of pts ) {

		const q = out[ out.length - 1 ];
		if ( ! q || Math.hypot( p[ 0 ] - q[ 0 ], p[ 1 ] - q[ 1 ] ) > eps ) out.push( p );

	}

	while ( out.length > 2 && Math.hypot( out[ 0 ][ 0 ] - out[ out.length - 1 ][ 0 ], out[ 0 ][ 1 ] - out[ out.length - 1 ][ 1 ] ) < eps ) out.pop();
	return out;

};

// ---------------------------------------------------------------------------------- rim
/** Closed CCW (r, z) outline of the rim's cross-section (rounded rectangle). */
export function rimProfile( s, n = 6 ) {

	const { rr, R, T, co, ci } = s;
	const h = T / 2;
	return dedupe( [
		...arc( R - co, - h + co, co, - Math.PI / 2, 0, n ),
		...arc( R - co, h - co, co, 0, Math.PI / 2, n ),
		...arc( rr + ci, h - ci, ci, Math.PI / 2, Math.PI, Math.max( 2, n - 2 ) ),
		...arc( rr + ci, - h + ci, ci, Math.PI, Math.PI * 1.5, Math.max( 2, n - 2 ) ),
	] );

}

/** Rim: revolved rounded section, pinched into V parting grooves; smooth normals. */
function rimGeometry( s, det ) {

	const prof = rimProfile( s, det.arc );
	const n = prof.length;
	// outward 2D normals of the closed CCW profile (right of travel)
	const nrm = prof.map( ( p, i ) => {

		const a = prof[ ( i - 1 + n ) % n ], b = prof[ ( i + 1 ) % n ];
		const e1 = [ p[ 0 ] - a[ 0 ], p[ 1 ] - a[ 1 ] ], e2 = [ b[ 0 ] - p[ 0 ], b[ 1 ] - p[ 1 ] ];
		const l1 = Math.hypot( ...e1 ) || 1, l2 = Math.hypot( ...e2 ) || 1;
		const x = e1[ 1 ] / l1 + e2[ 1 ] / l2, y = - e1[ 0 ] / l1 - e2[ 0 ] / l2;
		const l = Math.hypot( x, y ) || 1;
		return [ x / l, y / l ];

	} );

	const rm = ( s.rr + s.R ) / 2;
	const G = s.groove;
	const half = G.width / 2 / rm; // angular half width of a groove
	let phis = Array.from( { length: det.rimSeg }, ( _, i ) => ( i / det.rimSeg ) * Math.PI * 2 );
	const grooves = det.grooves ? G.angles.map( ( a ) => ( ( a % ( 2 * Math.PI ) ) + 2 * Math.PI ) % ( 2 * Math.PI ) ) : [];
	for ( const g of grooves ) phis.push( g - half, g - half * 0.45, g, g + half * 0.45, g + half );
	phis = phis.map( ( p ) => ( ( p % ( 2 * Math.PI ) ) + 2 * Math.PI ) % ( 2 * Math.PI ) ).sort( ( a, b ) => a - b );
	phis = phis.filter( ( p, i ) => i === 0 || p - phis[ i - 1 ] > 1e-5 );
	if ( 2 * Math.PI - phis[ phis.length - 1 ] + phis[ 0 ] < 1e-5 ) phis.pop();

	const pinch = ( phi ) => {

		let g = 0;
		for ( const c of grooves ) {

			let d = Math.abs( phi - c );
			d = Math.min( d, 2 * Math.PI - d );
			g = Math.max( g, 1 - d / half );

		}

		return g > 0 ? G.depth * g : 0;

	};

	// arc length along the profile (v of the UVs)
	const len = [ 0 ];
	for ( let i = 1; i < n; i ++ ) len.push( len[ i - 1 ] + Math.hypot( prof[ i ][ 0 ] - prof[ i - 1 ][ 0 ], prof[ i ][ 1 ] - prof[ i - 1 ][ 1 ] ) );

	const m = phis.length;
	const pos = new Float32Array( m * n * 3 ), uv = new Float32Array( m * n * 2 );
	for ( let i = 0; i < m; i ++ ) {

		const phi = phis[ i ], c = Math.cos( phi ), sn = Math.sin( phi ), d = pinch( phi );
		for ( let j = 0; j < n; j ++ ) {

			const r = prof[ j ][ 0 ] - nrm[ j ][ 0 ] * d, z = prof[ j ][ 1 ] - nrm[ j ][ 1 ] * d;
			const k = i * n + j;
			pos[ k * 3 ] = r * c; pos[ k * 3 + 1 ] = r * sn; pos[ k * 3 + 2 ] = z;
			uv[ k * 2 ] = phi * rm; uv[ k * 2 + 1 ] = len[ j ];

		}

	}

	const idx = [];
	for ( let i = 0; i < m; i ++ ) for ( let j = 0; j < n; j ++ ) {

		const a = i * n + j, b = ( ( i + 1 ) % m ) * n + j, cc = i * n + ( j + 1 ) % n, dd = ( ( i + 1 ) % m ) * n + ( j + 1 ) % n;
		idx.push( a, b, cc, b, dd, cc ); // (dphi x dt) = outward

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	return g;

}

// ---------------------------------------------------------------------------------- web
/** CCW (u, v) outline of one cut-out: u tangential, v radial; outer end runs inside the rim. */
function cutoutOutline( s, det ) {

	const { inner, u: uI, corner: rc, w } = s.cut;
	const c = w * Math.SQRT2;
	const rOut = s.rr + 2 * MM; // hidden inside the rim
	const vO = ( c + Math.sqrt( 2 * rOut * rOut - c * c ) ) / 2, uO = vO - c;
	const vc = inner + rc, uc = vc - c - rc * Math.SQRT2;
	const right = arc( uc, vc, rc, - Math.PI / 2, - Math.PI / 4, det.cutArc );
	const aR = Math.atan2( vO, uO ), aL = Math.atan2( vO, - uO );
	const top = arc( 0, 0, rOut, aR, aL, Math.max( 4, det.cutArc * 2 ) );
	const left = arc( - uc, vc, rc, - Math.PI * 0.75, - Math.PI / 2, det.cutArc );
	void uI;
	return dedupe( [ ...right, ...top, ...left ] );

}

/** Map cut-out (u, v) to plate XY for the cut-out centred at angle th (rotation, det +1). */
const toPlate = ( [ u, v ], th ) => [ v * Math.cos( th ) + u * Math.sin( th ), v * Math.sin( th ) - u * Math.cos( th ) ];

function circle( r, n, a0 = 0 ) {

	return Array.from( { length: n }, ( _, i ) => {

		const a = a0 + ( i / n ) * Math.PI * 2;
		return [ r * Math.cos( a ), r * Math.sin( a ) ];

	} );

}

/**
 * Recessed web (both faces at z = +/- Tw/2) with the cut-outs as real holes whose edges are
 * rounded (radius webE). The outer and hub boundaries run hidden inside the rim / hub solids.
 */
function webGeometry( s, det ) {

	const b = new MeshBuilder();
	const ht = s.Tw / 2;
	// outer boundary: inside the rim solid, beyond the cut-outs' hidden outer ends (rr + 2 mm + edge)
	const outer = circle( s.rr + 4.5 * MM + s.webE, det.outerSeg );
	const hub = circle( s.rHub - 3 * MM, Math.max( 16, det.hubSeg / 2 ) ).reverse();
	const holesFace = [];

	if ( s.cut ) {

		const e = s.webE, bs = det.bevel;
		const rings = [];
		for ( let i = 0; i <= bs; i ++ ) {

			const th = ( i / bs ) * Math.PI / 2;
			rings.push( { d: e * ( 1 - Math.sin( th ) ), z: ht - e + e * Math.cos( th ), nr: Math.sin( th ), nz: Math.cos( th ) } );

		}

		for ( let i = 0; i <= bs; i ++ ) {

			const th = Math.PI / 2 + ( i / bs ) * Math.PI / 2;
			rings.push( { d: e * ( 1 - Math.sin( th ) ), z: - ht + e + e * Math.cos( th ), nr: Math.sin( th ), nz: Math.cos( th ) } );

		}

		const local = cutoutOutline( s, det );
		for ( let k = 0; k < 4; k ++ ) {

			const th = k * Math.PI / 2;
			const pts = local.map( ( p ) => V2( ...toPlate( p, th ) ) ); // CCW around the hole
			const n = pts.length;
			// normal INTO the hole (left of travel for a CCW hole contour)
			const en = [];
			for ( let i = 0; i < n; i ++ ) {

				const d = new THREE.Vector2().subVectors( pts[ ( i + 1 ) % n ], pts[ i ] ).normalize();
				en.push( V2( - d.y, d.x ) );

			}

			const info = pts.map( ( p, i ) => {

				const np = en[ ( i - 1 + n ) % n ], nn = en[ i ];
				const mm = new THREE.Vector2().addVectors( np, nn );
				if ( mm.lengthSq() < 1e-12 ) mm.copy( nn );
				mm.normalize();
				const miter = 1 / Math.max( mm.dot( nn ), 0.3 );
				const split = np.dot( nn ) < Math.cos( THREE.MathUtils.degToRad( 40 ) );
				return { p, m: mm, miter, nPrev: split ? np : mm, nNext: split ? nn : mm, split };

			} );
			// face contour: inset into the solid by e
			holesFace.push( info.map( ( q ) => [ q.p.x - q.m.x * q.miter * e, q.p.y - q.m.y * q.miter * e ] ) );
			const ringIdx = rings.map( ( r ) => info.map( ( q ) => {

				const px = q.p.x - q.m.x * q.miter * r.d, py = q.p.y - q.m.y * q.miter * r.d;
				const mk = ( nv ) => b.vertex( [ px, py, r.z ], [ nv.x * r.nr, nv.y * r.nr, r.nz ], 0, r.z );
				const a = mk( q.nPrev );
				return [ a, q.split ? mk( q.nNext ) : a ];

			} ) );
			for ( let r = 0; r < rings.length - 1; r ++ ) {

				if ( rings[ r ].z === rings[ r + 1 ].z && rings[ r ].d === rings[ r + 1 ].d ) continue;
				for ( let i = 0; i < n; i ++ ) {

					const j = ( i + 1 ) % n;
					b.quad( ringIdx[ r ][ i ][ 1 ], ringIdx[ r ][ j ][ 0 ], ringIdx[ r + 1 ][ j ][ 0 ], ringIdx[ r + 1 ][ i ][ 1 ] );

				}

			}

		}

	}

	// faces (holes clockwise)
	const cw = ( pts ) => ( THREE.ShapeUtils.isClockWise( pts.map( ( p ) => V2( ...p ) ) ) ? pts : pts.slice().reverse() );
	const ccw = ( pts ) => ( THREE.ShapeUtils.isClockWise( pts.map( ( p ) => V2( ...p ) ) ) ? pts.slice().reverse() : pts );
	const o = ccw( outer ).map( ( p ) => V2( ...p ) );
	const holes = [ cw( hub ), ...holesFace.map( cw ) ].map( ( h ) => h.map( ( p ) => V2( ...p ) ) );
	const tris = THREE.ShapeUtils.triangulateShape( o, holes );
	const flat = [ o, ...holes ].flat();
	for ( const [ z, nz ] of [ [ ht, 1 ], [ - ht, - 1 ] ] ) {

		const ids = flat.map( ( v ) => b.vertex( [ v.x, v.y, z ], [ 0, 0, nz ], v.x, v.y ) );
		for ( const [ i, j, k ] of tris ) b.tri( ids[ i ], ids[ j ], ids[ k ] );

	}

	return b.build( 'plate-web' );

}

// ---------------------------------------------------------------------------------- hub + insert
function hubGeometry( s, det ) {

	const { T, rHub, rb } = s;
	const I = s.insert;
	const rIn = rb + I.wall, rL = I.rLip, zl = T / 2 - I.sink - I.lip;
	const fh = Math.min( 2.5 * MM, Math.max( 0.6 * MM, ( T - s.Tw ) / 2 - 0.4 * MM ) );
	const h = T / 2;
	const prof = dedupe( [
		[ rIn, - zl ], [ rL, - zl ], [ rL, - h ],
		...arc( rHub - fh, - h + fh, fh, - Math.PI / 2, 0, Math.max( 2, det.arc - 1 ) ),
		...arc( rHub - fh, h - fh, fh, 0, Math.PI / 2, Math.max( 2, det.arc - 1 ) ),
		[ rL, h ], [ rL, zl ], [ rIn, zl ],
	] );
	return orientAxis( revolveProfile( prof, { segments: det.hubSeg, closed: true, creaseAngle: 35 } ), 'z' );

}

function insertGeometry( s, det ) {

	const key = `insert|${s.T.toFixed( 5 )}|${det.insertSeg}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );
	const I = s.insert, rb = s.rb;
	const rL = I.rLip - 0.3 * MM, zf = s.T / 2 - I.sink, f = 1.0 * MM, ch = 0.3 * MM;
	const na = Math.max( 2, det.arc - 1 );
	const prof = dedupe( [
		[ rb + f, - zf ], [ rL - ch, - zf ], [ rL, - zf + ch ], [ rL, - zf + I.lip ], [ rb + I.wall, - zf + I.lip ],
		[ rb + I.wall, zf - I.lip ], [ rL, zf - I.lip ], [ rL, zf - ch ], [ rL - ch, zf ],
		...arc( rb + f, zf - f, f, Math.PI / 2, Math.PI, na ),
		...arc( rb + f, - zf + f, f, Math.PI, Math.PI * 1.5, na ),
	] );
	const g = orientAxis( revolveProfile( prof, { segments: det.insertSeg, closed: true, creaseAngle: 40 } ), 'z' );
	g.name = `plate-insert-${( s.T * 1000 ).toFixed( 1 )}`;
	CACHE.set( key, g );
	return g;

}

// ---------------------------------------------------------------------------------- numbers
/** Glyph outlines of a plate label centred on (cx, 0) (bold block digits, digits.js). */
export function labelOutlines( label, h, cx = 0, seg = 4 ) {

	return labelGlyphs( label, h, { cx, aspect: NUMBER_ASPECT, gap: NUMBER_GAP, dot: NUMBER_DOT, seg } );

}

/** Raised numerals on the +Z web face (walls + chamfered top, real counters), mirrored onto -Z. */
function numbersGeometry( s, det ) {

	const b = new MeshBuilder();
	const N = s.numbers;
	const z0 = s.Tw / 2 - 0.3 * MM, z1 = s.Tw / 2 + N.raise, ch = Math.min( 0.35 * MM, N.raise * 0.35 );
	for ( const side of [ - 1, 1 ] ) {

		for ( const glyph of labelOutlines( N.label, N.h, side * N.offset, det.glyphSeg ) ) {

			const prep = ( pts, wantCW ) => {

				let g = dedupe( pts, 1e-7 ).map( ( p ) => V2( ...p ) );
				if ( THREE.ShapeUtils.isClockWise( g ) !== wantCW ) g = g.reverse();
				return g;

			};

			const contours = [ prep( glyph.outer, false ), ...glyph.holes.map( ( hp ) => prep( hp, true ) ) ];
			const insets = contours.map( ( g ) => {

				const n = g.length;
				const en = [];
				for ( let i = 0; i < n; i ++ ) {

					const d = new THREE.Vector2().subVectors( g[ ( i + 1 ) % n ], g[ i ] ).normalize();
					en.push( V2( d.y, - d.x ) ); // away from the solid (outer CCW, holes CW)

				}

				const inset = g.map( ( p, i ) => {

					const mm = new THREE.Vector2().addVectors( en[ ( i - 1 + n ) % n ], en[ i ] );
					if ( mm.lengthSq() < 1e-12 ) mm.copy( en[ i ] );
					mm.normalize();
					return p.clone().addScaledVector( mm, - ch / Math.max( mm.dot( en[ i ] ), 0.4 ) );

				} );
				for ( let i = 0; i < n; i ++ ) {

					const j = ( i + 1 ) % n, nn = en[ i ];
					const wall = [ [ g[ i ], z0 ], [ g[ j ], z0 ], [ g[ j ], z1 - ch ], [ g[ i ], z1 - ch ] ].map( ( [ p, z ] ) => b.vertex( [ p.x, p.y, z ], [ nn.x, nn.y, 0 ], 0, z ) );
					b.quad( ...wall );
					const cn = [ nn.x * 0.7, nn.y * 0.7, 0.7 ];
					const cham = [ [ g[ i ], z1 - ch ], [ g[ j ], z1 - ch ] ].map( ( [ p, z ] ) => b.vertex( [ p.x, p.y, z ], cn, 0, 0 ) )
						.concat( [ inset[ j ], inset[ i ] ].map( ( p ) => b.vertex( [ p.x, p.y, z1 ], cn, 0, 0 ) ) );
					b.quad( ...cham );

				}

				return inset;

			} );

			const [ io, ...ih ] = insets;
			const t2 = THREE.ShapeUtils.triangulateShape( io, ih );
			const ids = [ io, ...ih ].flat().map( ( p ) => b.vertex( [ p.x, p.y, z1 ], [ 0, 0, 1 ], p.x, p.y ) );
			for ( const [ a, c, d ] of t2 ) b.tri( ids[ a ], ids[ c ], ids[ d ] );

		}

	}

	const front = b.build( 'plate-numbers' );
	const back = front.clone().rotateY( Math.PI );
	return mergeAll( [ front, back ], 'plate-numbers' );

}

// ---------------------------------------------------------------------------------- public
/**
 * Geometry set for one plate (cached per size + units + material + detail).
 * @returns {{ spec, plate, numbers, insert, tris, parts }}  numbers is null at detail 'far'
 */
export function getPlateGeometry( weight, units = 'lb', material = 'rubber', detail = 'high' ) {

	const s = plateSpec( weight, units, material );
	const dname = DETAIL[ detail ] ? detail : 'high';
	const det = DETAIL[ dname ];
	const key = `${s.key}|${dname}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );

	const plate = mergeAll( [ rimGeometry( s, det ), webGeometry( s, det ), hubGeometry( s, det ) ], `plate-${s.key}-${dname}` );
	const numbers = det.numbers ? numbersGeometry( s, det ) : null;
	if ( numbers ) numbers.name = `plate-numbers-${s.key}-${dname}`;
	const insert = insertGeometry( s, det );
	const count = ( g ) => ( g ? g.index.count / 3 : 0 );
	const set = { spec: s, detail: dname, plate, numbers, insert };
	set.parts = PARTS.filter( ( p ) => set[ p ] );
	set.tris = count( plate ) + count( numbers ) + count( insert );
	set.trisByPart = Object.fromEntries( PARTS.map( ( p ) => [ p, count( set[ p ] ) ] ) );
	CACHE.set( key, set );
	return set;

}

/** Number of cached buffers (for the cache test). */
export const geometryCacheSize = () => CACHE.size;
