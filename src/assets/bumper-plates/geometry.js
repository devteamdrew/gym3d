// Cached bumper plate geometry. One set of buffers per (size, style, detail): loading the same
// plate a hundred times reuses the same BufferGeometry objects (instancing).
//
// Plate frame: axis +Z, centre on the axis at the origin, faces at z = +/- T/2. Numerals left
// and right of the hub on both faces, reading upright (+Y) from the face they are on.
//
// Parts (one finish slot each):
//   plate    the rubber body (revolved section: rim band / lip, recessed field, collar ring or hub boss)
//   insert   the steel: large zinc disc + bore tube (color) or the small bore ring (black)
//   numbers  printed (color, white paint) or moulded raised (black) weight numerals, both faces
import * as THREE from 'three';
import { revolveProfile, orientAxis, createPlateGeometry } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { labelGlyphs } from '../iron-plates/digits.js';
import { bumperSpec } from './sizes.js';

export const DETAIL = {
	high: { seg: 144, insertSeg: 72, arc: 6, glyphSeg: 4, numbers: true },
	low: { seg: 64, insertSeg: 36, arc: 3, glyphSeg: 2, numbers: true },
	far: { seg: 32, insertSeg: 18, arc: 1, glyphSeg: 1, numbers: false },
};
export const PARTS = [ 'plate', 'insert', 'numbers' ]; // change plates have no insert

const MM = 0.001;
const CACHE = new Map();

const arc = ( cx, cy, r, a0, a1, n ) => Array.from( { length: n + 1 }, ( _, i ) => {

	const a = a0 + ( a1 - a0 ) * ( i / n );
	return [ cx + r * Math.cos( a ), cy + r * Math.sin( a ) ];

} );

function dedupe( pts, eps = 1e-9 ) {

	const out = [];
	for ( const p of pts ) {

		const q = out[ out.length - 1 ];
		if ( ! q || Math.hypot( p[ 0 ] - q[ 0 ], p[ 1 ] - q[ 1 ] ) > eps ) out.push( p );

	}

	while ( out.length > 2 && Math.hypot( out[ 0 ][ 0 ] - out[ out.length - 1 ][ 0 ], out[ 0 ][ 1 ] - out[ out.length - 1 ][ 1 ] ) < eps ) out.pop();
	return out;

}

/** Close a top-half path (from (R, 0) over the top face to (rIn, 0)) with its mirror: CCW loop. */
const mirrorClose = ( top ) => dedupe( [ ...top, ...top.slice().reverse().map( ( [ r, z ] ) => [ r, - z ] ) ] );

/** Upper half of the rubber body's section, (r, z), outer equator -> inner wall. */
export function bodyTopPath( s, n = 6 ) {

	const { R, h, co } = s;
	const na = Math.max( 1, n ), nb = Math.max( 1, Math.round( n / 2 ) );
	if ( s.style === 'color' ) {

		const zF = h - s.lipDrop, zC = h - s.colDrop, lr = s.lipRound, cr = s.colRound;
		return [
			[ R, 0 ],
			...arc( R - co, h - co, co, 0, Math.PI / 2, na ), // rounded rim edge
			// lip band inner edge: soft round, then a short draft down to the field
			...arc( s.rLip + lr * 0.4, h - lr, lr, Math.PI / 2, Math.PI * 0.9, nb ),
			[ s.rLip - 0.9 * MM, zF + 0.15 * MM ],
			[ s.rLip - 1.6 * MM, zF ],
			// field, then the collar ring round the disc (soft outer shoulder, crisp inner lip)
			[ s.rCol + cr, zF ],
			[ s.rCol + 0.3 * MM, zF + 0.1 * MM ],
			...arc( s.rCol - 0.6 * MM, zC - 0.6 * MM, 0.6 * MM, 0, Math.PI / 2, nb ),
			[ s.rDisc + 0.5 * MM, zC ],
			[ s.rDisc, zC - 0.4 * MM ],
			[ s.rDisc, 0 ],
		];

	}

	if ( s.style === 'change' ) {

		// rubber-coated change plate: lip, recessed field, raised collar ring, rubber-lined bore
		const zF = h - s.lipDrop, zC = h - s.colDrop, lr = s.lipRound, br = s.boreRound;
		return [
			[ R, 0 ],
			...arc( R - co, h - co, co, 0, Math.PI / 2, na ),
			...arc( s.rLip + lr * 0.4, h - lr, lr, Math.PI / 2, Math.PI * 0.9, nb ),
			[ s.rLip - 0.7 * MM, zF + 0.12 * MM ],
			[ s.rLip - 1.3 * MM, zF ],
			[ s.rCol + s.colRound, zF ],
			[ s.rCol + 0.25 * MM, zF + 0.1 * MM ],
			...arc( s.rCol - 0.6 * MM, zC - 0.6 * MM, 0.6 * MM, 0, Math.PI / 2, nb ),
			...arc( s.rb + br, zC - br, br, Math.PI / 2, Math.PI, na ),
			[ s.rb, 0 ],
		];

	}

	const zF = h - s.fieldDrop, zH = h - s.hubDrop;
	return [
		[ R, 0 ],
		...arc( R - co, h - co, co, 0, Math.PI / 2, na ),
		// outer band: rounded inner edge, a draft to the recessed field
		...arc( s.rBand + 1.2 * MM, h - 1.2 * MM, 1.2 * MM, Math.PI / 2, Math.PI * 0.8, nb ),
		[ s.rBand - 1.4 * MM, zF + 0.5 * MM ],
		...arc( s.rBand - 2.6 * MM, zF + 0.9 * MM, 0.9 * MM, - Math.PI * 0.28, - Math.PI / 2, nb ),
		// field -> hub boss (drafted wall, rounded top edge)
		...arc( s.rHub + 2.2 * MM, zF + 0.8 * MM, 0.8 * MM, - Math.PI / 2, - Math.PI * 0.72, nb ),
		[ s.rHub + 0.5 * MM, zH - 0.6 * MM ],
		...arc( s.rHub - 0.6 * MM, zH - 0.9 * MM, 0.9 * MM, Math.PI * 0.15, Math.PI / 2, nb ),
		// hub face -> step down to the steel ring
		[ s.rRing + 1.0 * MM, zH ],
		[ s.rRing, zH - 0.6 * MM ],
		[ s.rRing, 0 ],
	];

}

function bodyGeometry( s, det ) {

	const prof = mirrorClose( bodyTopPath( s, det.arc ) );
	const seg = Math.max( 24, Math.round( det.seg * Math.min( 1, s.D / 0.4 ) / 4 ) * 4 ); // small discs need fewer facets
	return orientAxis( revolveProfile( prof, { segments: seg, closed: true, creaseAngle: 32 } ), 'z' );

}

function insertGeometry( s, det ) {

	const rb = s.rb, rO = s.rInsert - 0.05 * MM, c = s.discChamfer, e = 0.4 * MM;
	const zi = s.h - ( s.style === 'color' ? s.discDrop : s.ringDrop );
	const top = s.style === 'color'
		? [
			[ rO, 0 ], [ rO, zi - e ], [ rO - e, zi ],
			// turned face with a faint step ring (the machined counterbore of the disc)
			[ rb + 15 * MM, zi ], [ rb + 14.2 * MM, zi - 0.25 * MM ], [ rb + c + 1.2 * MM, zi - 0.25 * MM ],
			[ rb + c, zi - 0.25 * MM - 0.6 * MM ], [ rb + 0.6 * MM, zi - c ], [ rb, zi - c - 0.6 * MM ], [ rb, 0 ],
		]
		: [ [ rO, 0 ], [ rO, zi - e ], [ rO - e, zi ], [ rb + c, zi ], [ rb, zi - c ], [ rb, 0 ] ];
	return orientAxis( revolveProfile( mirrorClose( top ), { segments: det.insertSeg, closed: true, creaseAngle: 30 } ), 'z' );

}

/** One label (centred at the origin) as a thin raised slab, top face at z = 0. */
function labelSlab( s, det, depth ) {

	const N = s.numbers;
	const glyphs = labelGlyphs( s.label, N.h, { aspect: N.aspect, gap: N.gap, seg: det.glyphSeg } );
	const geos = glyphs.map( ( g ) => {

		const shape = new THREE.Shape( g.outer.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ) );
		for ( const hp of g.holes ) shape.holes.push( new THREE.Path( hp.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ) ) );
		const geo = createPlateGeometry( shape, { thickness: depth, bevel: N.painted ? 0 : Math.min( 0.35 * MM, depth * 0.2 ), bevelSegments: 2, curveSegments: 4, creaseAngle: 55 } );
		geo.translate( 0, 0, - depth / 2 );
		return geo;

	} );
	return mergeAll( geos, 'label' );

}

function numbersGeometry( s, det ) {

	const N = s.numbers;
	const zField = s.h - ( s.style === 'black' ? s.fieldDrop : s.lipDrop );
	const embed = N.painted ? 0.25 * MM : 0.5 * MM;
	const parts = [];
	for ( const face of [ 1, - 1 ] ) for ( const side of [ - 1, 1 ] ) {

		const g = labelSlab( s, det, N.raise + embed );
		const flipped = side === - 1 ? N.flipLeft : ! N.flipLeft; // one side reads upright, the other turned
		if ( flipped ) g.rotateZ( Math.PI );
		g.translate( side * N.r, 0, zField + N.raise );
		if ( face === - 1 ) g.rotateY( Math.PI ); // back face: same layout seen from -Z
		parts.push( g );

	}

	return mergeAll( parts, 'bumper-numbers' );

}

/**
 * Cached geometry of one bumper plate.
 * @returns {{ spec, detail, parts: string[], plate, insert, numbers?, tris }}
 */
export function getBumperGeometry( weight, units = 'kg', material = 'bumper', detail = 'high' ) {

	const s = bumperSpec( weight, units, material );
	const dname = DETAIL[ detail ] ? detail : 'high';
	const key = `${s.key}|${dname}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );
	const det = DETAIL[ dname ];
	const out = { spec: s, detail: dname, parts: [ 'plate' ] };
	out.plate = bodyGeometry( s, det );
	out.plate.name = `bumper-${s.key}-${dname}`;
	if ( s.rInsert ) {

		out.insert = insertGeometry( s, det );
		out.insert.name = `bumper-insert-${s.key}-${dname}`;
		out.parts.push( 'insert' );

	}

	if ( det.numbers ) {

		out.numbers = numbersGeometry( s, det );
		out.parts.push( 'numbers' );

	}

	for ( const p of out.parts ) {

		out[ p ].computeBoundingSphere();
		out[ p ].computeBoundingBox();

	}

	out.tris = out.parts.reduce( ( a, p ) => a + out[ p ].index.count / 3, 0 );
	CACHE.set( key, out );
	return out;

}

export const geometryCacheSize = () => CACHE.size;
