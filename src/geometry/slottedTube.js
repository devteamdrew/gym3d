// Square / rectangular structural tube with rectangular CUTS that may wrap a
// corner (edge notches, J-hook slots, windows) and recessed ENGRAVINGS on the
// flat faces (e.g. cut slot numbers). Same local frame and face names as
// createTubeGeometry: tube along +Y from y = 0, width along X, depth along Z,
// faces 'front' (+Z), 'left' (-X), 'back' (-Z), 'right' (+X), and on each
// face s runs to the viewer's right when looking at that face from outside.
//
// How it works: the wall is a closed ribbon around the perimeter. Every cut
// removes a perimeter interval [from -> to] (walking the perimeter, s
// decreasing on every face) over a height range [y0, y1]. The tube is built
// slice by slice between all cut heights, so a notch that bites through a
// corner, and the vertical drop of a J-hook slot, are exact: crisp end walls,
// top/bottom faces and shared vertices along every crease.
// Cut ends must sit on flats (not inside a corner radius).
import * as THREE from 'three';
import { MeshBuilder } from './MeshBuilder.js';

export const TUBE_FACES = {
	front: { n: [ 0, 0, 1 ], u: [ 1, 0, 0 ] },
	left: { n: [ - 1, 0, 0 ], u: [ 0, 0, 1 ] },
	back: { n: [ 0, 0, - 1 ], u: [ - 1, 0, 0 ] },
	right: { n: [ 1, 0, 0 ], u: [ 0, 0, - 1 ] },
};

// perimeter order: corner0 (+x+z), front, corner1, left, corner2, back, corner3, right
const ORDER = [ 'front', 'left', 'back', 'right' ];

/**
 * @param {object} o
 * @param {number} [o.width=3in]  outer X
 * @param {number} [o.depth=width] outer Z
 * @param {number} o.length       along Y
 * @param {number} [o.wall=11ga]
 * @param {number} [o.radius=2*wall] outer corner radius (inner = radius - wall)
 * @param {number} [o.cornerSegments=6]
 * @param {object[]} [o.cuts]  { y0, y1, from:{face,s}, to:{face,s} } or single-face { y0, y1, face, s0, s1 }
 * @param {object[]} [o.engravings] { face, depth, through?, shapes:[{ outer:Vector2[], holes?:Vector2[][] }] } in (s, y);
 *   each shape must sit inside one flat segment that is uncut over the shape's height. Floors go to geometry.userData.engraveFloor;
 *   through: true cuts the shapes right through the wall (no floor).
 * @param {boolean} [o.separateInner=false] put the inner (cavity) surface in geometry.userData.inner
 *   instead of the main geometry, so it can take a darker "inside of the tube" material.
 * @returns {THREE.BufferGeometry}
 */
export function createSlottedTubeGeometry( o = {} ) {

	const INCH = 0.0254;
	const W = o.width ?? 3 * INCH, D = o.depth ?? W, L = o.length ?? 1;
	const t = o.wall ?? 0.1196 * INCH;
	const hw = W / 2, hd = D / 2;
	const R = Math.min( Math.max( o.radius ?? 2 * t, t * 1.2 ), Math.min( hw, hd ) * 0.9 );
	const seg = Math.max( 1, o.cornerSegments ?? 6 );
	const A = R * Math.PI / 2;
	const Lx = 2 * ( hw - R ), Lz = 2 * ( hd - R );
	const half = { front: hw - R, back: hw - R, left: hd - R, right: hd - R };
	const hOut = { front: hd, back: hd, left: hw, right: hw };
	const faceStart = {};
	{

		let u = A;
		for ( const f of ORDER ) {

			faceStart[ f ] = u;
			u += 2 * half[ f ] + A;

		}

	}

	const P = 4 * A + 2 * Lx + 2 * Lz;
	const faceU = ( face, s ) => {

		if ( ! TUBE_FACES[ face ] ) throw new Error( `slotted tube: unknown face "${face}"` );
		if ( Math.abs( s ) > half[ face ] + 1e-7 ) throw new Error( `slotted tube: cut end s=${s} on ${face} is not on the flat (|s| <= ${half[ face ].toFixed( 5 )})` );
		return faceStart[ face ] + ( half[ face ] - s );

	};

	// --- cuts -> perimeter intervals ----------------------------------------------
	const cuts = ( o.cuts ?? [] ).map( ( c ) => {

		const from = c.from ?? { face: c.face, s: Math.max( c.s0, c.s1 ) };
		const to = c.to ?? { face: c.face, s: Math.min( c.s0, c.s1 ) };
		const u0 = faceU( from.face, from.s );
		let u1 = faceU( to.face, to.s );
		if ( u1 <= u0 ) u1 += P;
		return { u0, u1, y0: Math.max( 0, Math.min( c.y0, c.y1 ) ), y1: Math.min( L, Math.max( c.y0, c.y1 ) ) };

	} ).filter( ( c ) => c.y1 - c.y0 > 1e-7 && c.u1 - c.u0 > 1e-7 );

	// --- perimeter stations ---------------------------------------------------------
	const breaks = new Set();
	for ( const c of cuts ) {

		breaks.add( + ( c.u0 % P ).toFixed( 9 ) );
		breaks.add( + ( c.u1 % P ).toFixed( 9 ) );

	}

	const st = []; // { u, x, z, nx, nz, face }
	const corners = [ [ 1, 1 ], [ - 1, 1 ], [ - 1, - 1 ], [ 1, - 1 ] ];
	for ( let k = 0; k < 4; k ++ ) {

		const cx = corners[ k ][ 0 ] * ( hw - R ), cz = corners[ k ][ 1 ] * ( hd - R );
		const u0 = k === 0 ? 0 : faceStart[ ORDER[ k - 1 ] ] + 2 * half[ ORDER[ k - 1 ] ];
		for ( let i = 0; i < seg; i ++ ) {

			const a = ( k + i / seg ) * Math.PI / 2;
			st.push( { u: u0 + R * ( a - k * Math.PI / 2 ), x: cx + R * Math.cos( a ), z: cz + R * Math.sin( a ), nx: Math.cos( a ), nz: Math.sin( a ), face: i === 0 ? ORDER[ ( k + 3 ) % 4 ] : null } );

		}

		// flat after corner k: start, interior breaks, (end = next corner's first station)
		const f = ORDER[ k ];
		const fs = faceStart[ f ], fe = fs + 2 * half[ f ];
		const N = TUBE_FACES[ f ].n, U = TUBE_FACES[ f ].u;
		const at = ( u ) => {

			const s = half[ f ] - ( u - fs );
			return { u, x: N[ 0 ] * hOut[ f ] + U[ 0 ] * s, z: N[ 2 ] * hOut[ f ] + U[ 2 ] * s, nx: N[ 0 ], nz: N[ 2 ], face: f, s };

		};

		st.push( at( fs ) );
		[ ...breaks ].filter( ( u ) => u > fs + 1e-9 && u < fe - 1e-9 ).sort( ( a, b ) => a - b ).forEach( ( u ) => st.push( at( u ) ) );

	}

	const n = st.length;
	// segment j runs st[j] -> st[j+1]; the last one wraps to u = P
	const segMid = st.map( ( a, j ) => {

		const b = st[ ( j + 1 ) % n ];
		const ub = j === n - 1 ? P : b.u;
		return ( a.u + ub ) / 2;

	} );

	const inCut = ( c, u ) => ( u >= c.u0 && u <= c.u1 ) || ( u + P >= c.u0 && u + P <= c.u1 );

	// --- height slices ----------------------------------------------------------------
	const ys = new Set( [ 0, L ] );
	for ( const c of cuts ) {

		ys.add( + c.y0.toFixed( 9 ) );
		ys.add( + c.y1.toFixed( 9 ) );

	}

	const Y = [ ...ys ].sort( ( a, b ) => a - b );
	const slices = [];
	for ( let k = 0; k < Y.length - 1; k ++ ) {

		const ym = ( Y[ k ] + Y[ k + 1 ] ) / 2;
		const active = cuts.filter( ( c ) => ym > c.y0 && ym < c.y1 );
		slices.push( { y0: Y[ k ], y1: Y[ k + 1 ], kept: segMid.map( ( u ) => ! active.some( ( c ) => inCut( c, u ) ) ) } );

	}

	// face station s for stations at a flat start that belong to the previous corner: give them s too
	for ( const a of st ) if ( a.face && a.s === undefined ) {

		const U = TUBE_FACES[ a.face ].u;
		a.s = a.x * U[ 0 ] + a.z * U[ 2 ];

	}

	// --- engravings: assign shapes to (segment, run of uncut slices) panels ---------------
	// A panel is one flat segment over a run of consecutive slices where it is never cut,
	// so a number can be taller than the slots beside it.
	const runOf = ( j, k ) => {

		if ( ! slices[ k ].kept[ j ] ) return null;
		let a0 = k, a1 = k;
		while ( a0 > 0 && slices[ a0 - 1 ].kept[ j ] ) a0 --;
		while ( a1 < slices.length - 1 && slices[ a1 + 1 ].kept[ j ] ) a1 ++;
		return [ a0, a1 ];

	};

	const panels = new Map(); // `${j}:${startSlice}` -> { j, k0, k1, face, depth, shapes[] }
	const panelOfSlice = new Map(); // `${j}:${k}` -> panel
	for ( const e of o.engravings ?? [] ) {

		const f = e.face;
		const through = !! e.through;
		const depth = through ? t : Math.min( e.depth ?? t * 0.6, t * 0.95 );
		for ( const sh of e.shapes ) {

			const box = new THREE.Box2().setFromPoints( sh.outer );
			let placed = false;
			for ( let j = 0; j < n && ! placed; j ++ ) {

				const a = st[ j ], c = st[ ( j + 1 ) % n ];
				if ( a.face !== f || c.face !== f || a.s === undefined || c.s === undefined ) continue;
				const sLo = Math.min( a.s, c.s ), sHi = Math.max( a.s, c.s );
				if ( box.min.x < sLo + 1e-5 || box.max.x > sHi - 1e-5 ) continue;
				const yc = ( box.min.y + box.max.y ) / 2;
				const k = slices.findIndex( ( sl ) => yc >= sl.y0 && yc <= sl.y1 );
				if ( k < 0 ) break;
				const run = runOf( j, k );
				if ( ! run || box.min.y < Y[ run[ 0 ] ] + 1e-5 || box.max.y > Y[ run[ 1 ] + 1 ] - 1e-5 ) break;
				const key = `${j}:${run[ 0 ]}:${through ? 't' : 'e'}`;
				if ( panelOfSlice.has( `${j}:${k}` ) && ! panels.has( key ) ) break; // one panel kind per cell
				if ( ! panels.has( key ) ) {

					const pnl = { j, k0: run[ 0 ], k1: run[ 1 ], face: f, depth, through, shapes: [] };
					panels.set( key, pnl );
					for ( let q = run[ 0 ]; q <= run[ 1 ]; q ++ ) panelOfSlice.set( `${j}:${q}`, pnl );

				}

				panels.get( key ).shapes.push( sh );
				placed = true;

			}

			if ( ! placed ) console.warn( `createSlottedTubeGeometry: engraving on ${f} at s=${box.min.x.toFixed( 4 )}, y=${box.min.y.toFixed( 4 )} does not fit one uncut panel; skipped` );

		}

	}

	const b = new MeshBuilder();
	const fb = new MeshBuilder(); // engraving floors
	const ib = o.separateInner ? new MeshBuilder() : b; // cavity surface
	const out = ( a, y ) => [ a.x, y, a.z ];
	const inn = ( a, y ) => [ a.x - a.nx * t, y, a.z - a.nz * t ];
	const uOf = ( j, end ) => ( end && j === n - 1 ? P : st[ end ? ( j + 1 ) % n : j ].u );

	for ( let k = 0; k < slices.length; k ++ ) {

		const { y0, y1, kept } = slices[ k ];
		for ( let j = 0; j < n; j ++ ) {

			if ( ! kept[ j ] ) continue;
			const a = st[ j ], c = st[ ( j + 1 ) % n ];
			const ua = uOf( j, false ), uc = uOf( j, true );
			const pnl = panelOfSlice.get( `${j}:${k}` );
			if ( pnl ) {

				if ( k === pnl.k0 ) engraveCell( b, fb, a, c, Y.slice( pnl.k0, pnl.k1 + 2 ), pnl, t, ib );

			} else {

				// outer surface
				b.quad(
					b.vertex( out( a, y0 ), [ a.nx, 0, a.nz ], ua, y0 ), b.vertex( out( c, y0 ), [ c.nx, 0, c.nz ], uc, y0 ),
					b.vertex( out( c, y1 ), [ c.nx, 0, c.nz ], uc, y1 ), b.vertex( out( a, y1 ), [ a.nx, 0, a.nz ], ua, y1 ),
				);

			}

			// inner surface (normals into the cavity); a through-cut panel builds its own
			if ( ! pnl?.through ) ib.quad(
				ib.vertex( inn( a, y0 ), [ - a.nx, 0, - a.nz ], ua, y0 ), ib.vertex( inn( c, y0 ), [ - c.nx, 0, - c.nz ], uc, y0 ),
				ib.vertex( inn( c, y1 ), [ - c.nx, 0, - c.nz ], uc, y1 ), ib.vertex( inn( a, y1 ), [ - a.nx, 0, - a.nz ], ua, y1 ),
			);

		}

		// end walls where kept/removed changes along the perimeter
		for ( let j = 0; j < n; j ++ ) {

			const prev = kept[ ( j - 1 + n ) % n ], next = kept[ j ];
			if ( prev === next ) continue;
			const a = st[ j ];
			const pa = st[ ( j - 1 + n ) % n ], pn = st[ ( j + 1 ) % n ];
			const T = new THREE.Vector3( pn.x - pa.x, 0, pn.z - pa.z ).normalize();
			if ( ! next ) {} else T.negate(); // normal points into the removed side
			b.quad(
				b.vertex( out( a, y0 ), T, 0, y0 ), b.vertex( inn( a, y0 ), T, t, y0 ),
				b.vertex( inn( a, y1 ), T, t, y1 ), b.vertex( out( a, y1 ), T, 0, y1 ),
			);

		}

	}

	// caps at every height break (including the tube ends)
	for ( let i = 0; i < Y.length; i ++ ) {

		const y = Y[ i ];
		const below = i > 0 ? slices[ i - 1 ].kept : null;
		const above = i < slices.length ? slices[ i ].kept : null;
		for ( let j = 0; j < n; j ++ ) {

			const kb = below ? below[ j ] : false, ka = above ? above[ j ] : false;
			if ( kb === ka ) continue;
			const ny = kb ? 1 : - 1;
			const a = st[ j ], c = st[ ( j + 1 ) % n ];
			const nrm = [ 0, ny, 0 ];
			const oa = out( a, y ), oc = out( c, y ), ia = inn( a, y ), ic = inn( c, y );
			b.quad( b.vertex( oa, nrm, oa[ 0 ], oa[ 2 ] ), b.vertex( oc, nrm, oc[ 0 ], oc[ 2 ] ), b.vertex( ic, nrm, ic[ 0 ], ic[ 2 ] ), b.vertex( ia, nrm, ia[ 0 ], ia[ 2 ] ) );

		}

	}

	const g = b.build( 'slotted-tube' );
	g.userData.engraveFloor = fb.count ? fb.build( 'slotted-tube-engrave-floor' ) : null;
	g.userData.inner = ib !== b && ib.count ? ib.build( 'slotted-tube-inner' ) : null;
	g.userData.tube = { width: W, depth: D, length: L, wall: t, radius: R, cuts: cuts.length, slices: slices.length };
	return g;

}

/** Perimeter-ordered (CCW) copy of a contour with duplicate end point removed. */
function ccw( pts, wantCCW = true ) {

	const c = pts.map( ( p ) => p.clone() );
	if ( c.length > 2 && c[ 0 ].distanceToSquared( c[ c.length - 1 ] ) < 1e-14 ) c.pop();
	if ( THREE.ShapeUtils.isClockWise( c ) === wantCCW ) c.reverse();
	return c;

}

// One flat panel (segment a->c of a face over slice heights ys) with recessed shapes cut into it.
function engraveCell( b, fb, a, c, ys, cell, t, ib ) {

	const f = TUBE_FACES[ cell.face ];
	const N = new THREE.Vector3( ...f.n ), U = new THREE.Vector3( ...f.u );
	const hOut = a.x * N.x + a.z * N.z;
	const d = cell.depth;
	const P3 = ( s, y, h ) => new THREE.Vector3().addScaledVector( N, h ).addScaledVector( U, s ).setY( y );
	const sLo = Math.min( a.s, c.s ), sHi = Math.max( a.s, c.s );
	// panel outline carries every slice height on its sides (no T-junctions with neighbours)
	const mid = ys.slice( 1, - 1 );
	const y0 = ys[ 0 ], y1 = ys[ ys.length - 1 ];
	const rect = [ new THREE.Vector2( sLo, y0 ), new THREE.Vector2( sHi, y0 ), ...mid.map( ( y ) => new THREE.Vector2( sHi, y ) ),
		new THREE.Vector2( sHi, y1 ), new THREE.Vector2( sLo, y1 ), ...mid.slice().reverse().map( ( y ) => new THREE.Vector2( sLo, y ) ) ];
	const outers = cell.shapes.map( ( sh ) => ccw( sh.outer, true ) );
	const islands = cell.shapes.flatMap( ( sh ) => ( sh.holes ?? [] ).map( ( h ) => ccw( h, true ) ) );

	// surface with the shapes removed
	const flat = [ ...rect, ...outers.flat() ];
	const ids = flat.map( ( v ) => b.vertex( P3( v.x, v.y, hOut ), N, v.x, v.y ) );
	for ( const [ i, j, k ] of THREE.ShapeUtils.triangulateShape( rect.map( ( v ) => v.clone() ), outers.map( ( o ) => o.map( ( v ) => v.clone() ) ) ) ) b.tri( ids[ i ], ids[ j ], ids[ k ] );
	// island tops back at the surface
	for ( const isl of islands ) {

		const iid = isl.map( ( v ) => b.vertex( P3( v.x, v.y, hOut ), N, v.x, v.y ) );
		for ( const [ i, j, k ] of THREE.ShapeUtils.triangulateShape( isl.map( ( v ) => v.clone() ), [] ) ) b.tri( iid[ i ], iid[ j ], iid[ k ] );

	}

	// walls: normals face into the recess
	const wall = ( loop, sign ) => {

		for ( let i = 0; i < loop.length; i ++ ) {

			const p = loop[ i ], q = loop[ ( i + 1 ) % loop.length ];
			const e = new THREE.Vector2().subVectors( q, p ).normalize();
			// CCW loop: left normal (-e.y, e.x) points into the loop
			const n2 = new THREE.Vector2( - e.y, e.x ).multiplyScalar( sign );
			const nrm = new THREE.Vector3().addScaledVector( U, n2.x ).setY( n2.y );
			const l = p.distanceTo( q );
			b.quad(
				b.vertex( P3( p.x, p.y, hOut ), nrm, 0, 0 ), b.vertex( P3( q.x, q.y, hOut ), nrm, l, 0 ),
				b.vertex( P3( q.x, q.y, hOut - d ), nrm, l, d ), b.vertex( P3( p.x, p.y, hOut - d ), nrm, 0, d ),
			);

		}

	};

	outers.forEach( ( o ) => wall( o, 1 ) );
	islands.forEach( ( o ) => wall( o, - 1 ) );

	if ( cell.through ) {

		// cut right through the wall: the inner surface gets the same openings, no floor
		const hIn = hOut - t;
		const iid = flat.map( ( v ) => ib.vertex( P3( v.x, v.y, hIn ), N.clone().negate(), v.x, v.y ) );
		for ( const [ i, j, k ] of THREE.ShapeUtils.triangulateShape( rect.map( ( v ) => v.clone() ), outers.map( ( o ) => o.map( ( v ) => v.clone() ) ) ) ) ib.tri( iid[ i ], iid[ k ], iid[ j ] );
		return;

	}

	// floors (separate geometry: usually a darker "cut" material)
	cell.shapes.forEach( ( sh, si ) => {

		const o = outers[ si ];
		const hs = ( sh.holes ?? [] ).map( ( h ) => ccw( h, false ) );
		const all = [ ...o, ...hs.flat() ];
		const fid = all.map( ( v ) => fb.vertex( P3( v.x, v.y, hOut - d ), N, v.x, v.y ) );
		for ( const [ i, j, k ] of THREE.ShapeUtils.triangulateShape( o.map( ( v ) => v.clone() ), hs.map( ( h ) => h.map( ( v ) => v.clone() ) ) ) ) fb.tri( fid[ i ], fid[ j ], fid[ k ] );

	} );

	void t;

}
