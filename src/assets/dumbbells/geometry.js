// Cached dumbbell geometry. One set of buffers per (size, detail): building the same size
// twice, or racking it twenty times, reuses the same BufferGeometry objects.
// Frame: handle axis along X, handle centre at the origin, +Y up. Heads are solids of
// revolution (revolveProfile) with the outer face triangulated separately so the weight
// numbers are real recesses (walls + white floors), not decals.
import * as THREE from 'three';
import { MeshBuilder, revolveProfile, orientAxis, stencilTextShapes, stencilTextWidth } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { dumbbellSpec } from './sizes.js';

export const DETAIL = {
	high: { seg: 64, arc: 6, handleSeg: 40, cut: true }, // close-ups: numbers cut in (walls + floors)
	low: { seg: 32, arc: 3, handleSeg: 20, cut: true }, // racks in view
	far: { seg: 20, arc: 2, handleSeg: 10, cut: false }, // bulk / far: numbers are thin plates 0.4 mm proud of an uncut face
};

/** Head segments for the 220 / 235 mm bands: keeps the facets as small as on a 204 mm head. */
const BIG_HEAD_SEG = { high: 72, low: 40, far: 24 };

const CACHE = new Map();
const NUMBER_DEPTH = 0.0006; // recess of the painted numbers

const arcPts = ( cx, cy, r, a0, a1, n ) => Array.from( { length: n + 1 }, ( _, i ) => {

	const a = a0 + ( a1 - a0 ) * ( i / n );
	return [ cx + r * Math.cos( a ), cy + r * Math.sin( a ) ];

} );

/** 2D (r, a) profile of one head's visible revolved surfaces, a = 0 at the inner face. */
function headProfiles( s, n ) {

	const R = s.headRadius, W = s.headWidth, fo = s.filletOuter, fi = s.filletInner;
	const rim = [
		[ s.insertRadius, 0 ],
		...arcPts( R - fi, fi, fi, - Math.PI / 2, 0, n ),
		...arcPts( R - fo, W - fo, fo, 0, Math.PI / 2, n ),
	];
	const ch = 0.0006;
	const disc = [ [ s.discRadius + ch, W ], [ s.discRadius, W - s.discRecess ], [ 0, W - s.discRecess ] ];
	return { rim, disc, faceOuter: R - fo, faceInner: s.discRadius + ch };

}

/** Closed (r, a) outline of the whole head solid (for the fit check SDF). */
export function headSolidOutline( s ) {

	const R = s.headRadius, W = s.headWidth, fo = s.filletOuter, fi = s.filletInner;
	return [
		[ 0, 0 ],
		...arcPts( R - fi, fi, fi, - Math.PI / 2, 0, 8 ),
		...arcPts( R - fo, W - fo, fo, 0, Math.PI / 2, 8 ),
		[ 0, W ],
	];

}

/** Number label shapes (digits from the shared stencil font, plus a square decimal point). */
function labelShapes( label, h ) {

	const parts = String( label ).split( '' );
	const dotW = 0.3 * h, sp = 0.14 * h;
	const widths = parts.map( ( c ) => ( c === '.' ? dotW : stencilTextWidth( c, h, 0.14 ) ) );
	const total = widths.reduce( ( a, b ) => a + b, 0 ) + sp * ( parts.length - 1 );
	const out = [];
	let x = - total / 2;
	parts.forEach( ( c, i ) => {

		const cx = x + widths[ i ] / 2;
		if ( c === '.' ) {

			const d = 0.17 * h;
			out.push( { outer: [ [ cx - d / 2, - h / 2 ], [ cx + d / 2, - h / 2 ], [ cx + d / 2, - h / 2 + d ], [ cx - d / 2, - h / 2 + d ] ].map( ( p ) => new THREE.Vector2( ...p ) ), holes: [] } );

		} else out.push( ...stencilTextShapes( c, h, { cx, weight: 1.45 } ) );
		x += widths[ i ] + sp;

	} );
	return { shapes: out, width: total };

}

const ccw = ( pts ) => ( THREE.ShapeUtils.isClockWise( pts ) ? pts.slice().reverse() : pts );
const cw = ( pts ) => ( THREE.ShapeUtils.isClockWise( pts ) ? pts : pts.slice().reverse() );

/**
 * Outer end face of the +X head: flat annulus between the disc recess and the rim fillet,
 * with the weight number cut in twice (left and right of the disc, as on the real head).
 * Face coords (u right, v up) seen from +X: world = (xF, v, -u).
 */
function buildFace( s, seg, faceOuter, faceInner, xF, cut = true ) {

	const face = new MeshBuilder(), floor = new MeshBuilder(), walls = new MeshBuilder();
	// rings matching the revolve vertices: revolve phi -> (y = -r cos phi, z = r sin phi)
	const ring = ( r ) => Array.from( { length: seg }, ( _, k ) => {

		const p = ( k / seg ) * Math.PI * 2;
		return new THREE.Vector2( - r * Math.sin( p ), - r * Math.cos( p ) );

	} );

	const D = s.headDiameter;
	const digits = s.label.replace( '.', '' ).length;
	const h = ( digits >= 3 ? 0.068 : 0.08 ) * D; // ref 01: numbers ~0.07-0.08 D tall
	const off = 0.285 * D;
	const glyphs = [];
	for ( const side of [ - 1, 1 ] ) {

		const { shapes } = labelShapes( s.label, h );
		for ( const sh of shapes ) glyphs.push( sh.outer.map( ( p ) => new THREE.Vector2( p.x + side * off, p.y ) ) );

	}

	const outer = ccw( ring( faceOuter ) );
	const holes = [ cw( ring( faceInner ) ), ...( cut ? glyphs.map( cw ) : [] ) ];
	const tris = THREE.ShapeUtils.triangulateShape( outer, holes );
	const flat = [ outer, ...holes ].flat();
	const to3 = ( p, x ) => [ x, p.y, - p.x ];
	const ids = flat.map( ( p ) => face.vertex( to3( p, xF ), [ 1, 0, 0 ], p.x, p.y ) );
	for ( const [ a, b, c ] of tris ) face.tri( ids[ a ], ids[ b ], ids[ c ] );

	// glyph walls (urethane) and floors (paint)
	const xB = cut ? xF - NUMBER_DEPTH : xF + 0.0004;
	for ( const g0 of glyphs ) {

		const g = ccw( g0 );
		const n = g.length;
		for ( let i = 0; cut && i < n; i ++ ) {

			const a = g[ i ], b = g[ ( i + 1 ) % n ];
			const d = new THREE.Vector2().subVectors( b, a );
			if ( d.lengthSq() < 1e-14 ) continue;
			d.normalize();
			// inward 2D normal (-dv, du) mapped (u, v) -> world (0, v, -u)
			const nrm = [ 0, d.x, d.y ];
			const q = [ to3( a, xF ), to3( b, xF ), to3( b, xB ), to3( a, xB ) ].map( ( p ) => walls.vertex( p, nrm, 0, 0 ) );
			walls.quad( q[ 0 ], q[ 1 ], q[ 2 ], q[ 3 ] );

		}

		const t2 = THREE.ShapeUtils.triangulateShape( g, [] );
		const fid = g.map( ( p ) => floor.vertex( to3( p, xB ), [ 1, 0, 0 ], p.x, p.y ) );
		for ( const [ a, b, c ] of t2 ) floor.tri( fid[ a ], fid[ b ], fid[ c ] );

	}

	return { face: face.build(), walls: walls.build(), floor: floor.build(), numberHeight: h, numberOffset: off };

}

/** Mirror a +X part onto the -X end by a 180 degree turn about Y (keeps winding and keeps the numbers readable). */
function bothEnds( g ) {

	const l = g.clone().rotateY( Math.PI );
	return mergeAll( [ g, l ] );

}

/**
 * Geometry set for one dumbbell size (cached).
 * @returns {{ spec, heads, numbers, inserts, handle, tris }}
 */
export function getDumbbellGeometry( weight, units = 'lb', detail = 'high' ) {

	const s = dumbbellSpec( weight, units );
	const det = DETAIL[ detail ] ?? DETAIL.high;
	const key = `${s.key}|${detail}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );

	const x0 = s.handleLength / 2, xF = x0 + s.headWidth;
	const seg = s.headDiameter > 0.204 ? BIG_HEAD_SEG[ detail ] ?? BIG_HEAD_SEG.high : det.seg;
	const P = headProfiles( s, det.arc );
	const shift = ( g ) => g.translate( x0, 0, 0 );
	const rim = shift( orientAxis( revolveProfile( P.rim, { segments: seg, creaseAngle: 40 } ), 'x' ) );
	const disc = shift( orientAxis( revolveProfile( P.disc, { segments: seg, creaseAngle: 30 } ), 'x' ) );
	const F = buildFace( s, seg, P.faceOuter, P.faceInner, xF, det.cut );
	const headR = mergeAll( [ rim, disc, F.face, F.walls ] );
	const heads = bothEnds( headR );
	heads.name = `dumbbell-heads-${s.key}`;
	const numbers = bothEnds( F.floor );
	numbers.name = `dumbbell-numbers-${s.key}`;

	const inserts = getInsertGeometry( s, det );
	const handle = getHandleGeometry( s, det );
	const count = ( g ) => g.index.count / 3;
	const set = { spec: s, heads, numbers, inserts, handle, numberHeight: F.numberHeight, numberOffset: F.numberOffset };
	set.tris = count( heads ) + count( numbers ) + count( inserts ) + count( handle );
	CACHE.set( key, set );
	return set;

}

function getInsertGeometry( s, det ) {

	const key = `insert|${s.handleDiameter}|${det.seg}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );
	const p = s.insertProud, ri = s.insertRadius, ch = 0.0007;
	const prof = [ [ s.collarRadius - 0.0002, - p ], [ ri - ch, - p ], [ ri, - p + ch ], [ ri, 0.0005 ] ];
	const g = orientAxis( revolveProfile( prof, { segments: det.seg, creaseAngle: 30 } ), 'x' ).translate( s.handleLength / 2, 0, 0 );
	const both = bothEnds( g );
	both.name = `dumbbell-inserts-${s.handleDiameter.toFixed( 5 )}`;
	CACHE.set( key, both );
	return both;

}

/** Knurled handle + collar flanges, x from -(gap/2 - proud) to +(gap/2 - proud). */
function getHandleGeometry( s, det ) {

	const key = `handle|${s.handleDiameter}|${det.handleSeg}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );
	const xs = s.handleLength / 2 - s.insertProud, L = s.collarLength;
	const rc = s.collarRadius, rh = s.handleRadius, ch = 0.0008;
	const half = [
		[ rc, - xs ], [ rc, - xs + 3.4e-3 ], [ rc - 0.0006, - xs + 4.0e-3 ], [ rc, - xs + 4.6e-3 ],
		[ rc, - xs + L - ch ], [ rc - ch, - xs + L ], [ rh + 0.0004, - xs + L ], [ rh, - xs + L + 0.0004 ],
	];
	const prof = [ ...half, ...half.slice().reverse().map( ( [ r, y ] ) => [ r, - y ] ) ];
	const g = orientAxis( revolveProfile( prof, { segments: det.handleSeg, creaseAngle: 35 } ), 'x' );
	g.name = `dumbbell-handle-${s.handleDiameter.toFixed( 5 )}`;
	CACHE.set( key, g );
	return g;

}

/** Knurl band on the handle (handle-local X), shared by every size with that handle. */
export const knurlBand = ( s ) => {

	const e = s.handleLength / 2 - s.insertProud - s.collarLength - 0.0085;
	return [ - e, e ];

};

/** Number of cached buffers (for the cache test). */
export const geometryCacheSize = () => CACHE.size;
