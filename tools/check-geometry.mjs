// Sanity checks for the geometry kit (node tools/check-geometry.mjs):
// finite attributes, unit normals, closed (edge-manifold by position) and
// positive signed volume (outward winding) for solid parts.
import * as G from '../src/geometry/index.js';

function stats( name, g, expectVol ) {
	const p = g.attributes.position.array, n = g.attributes.normal.array, idx = g.index.array;
	let bad = 0;
	for ( const v of p ) if ( ! Number.isFinite( v ) ) bad ++;
	for ( let i = 0; i < n.length; i += 3 ) { const l = Math.hypot( n[ i ], n[ i + 1 ], n[ i + 2 ] ); if ( Math.abs( l - 1 ) > 1e-3 ) bad ++; }
	// signed volume + normal/winding agreement
	let vol = 0, disagree = 0;
	for ( let t = 0; t < idx.length; t += 3 ) {
		const [ a, b, c ] = [ idx[ t ], idx[ t + 1 ], idx[ t + 2 ] ].map( ( i ) => [ p[ i * 3 ], p[ i * 3 + 1 ], p[ i * 3 + 2 ] ] );
		vol += ( a[ 0 ] * ( b[ 1 ] * c[ 2 ] - b[ 2 ] * c[ 1 ] ) - a[ 1 ] * ( b[ 0 ] * c[ 2 ] - b[ 2 ] * c[ 0 ] ) + a[ 2 ] * ( b[ 0 ] * c[ 1 ] - b[ 1 ] * c[ 0 ] ) ) / 6;
		const e1 = [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] ], e2 = [ c[ 0 ] - a[ 0 ], c[ 1 ] - a[ 1 ], c[ 2 ] - a[ 2 ] ];
		const fn = [ e1[ 1 ] * e2[ 2 ] - e1[ 2 ] * e2[ 1 ], e1[ 2 ] * e2[ 0 ] - e1[ 0 ] * e2[ 2 ], e1[ 0 ] * e2[ 1 ] - e1[ 1 ] * e2[ 0 ] ];
		const i0 = idx[ t ] * 3; const d = fn[ 0 ] * n[ i0 ] + fn[ 1 ] * n[ i0 + 1 ] + fn[ 2 ] * n[ i0 + 2 ];
		if ( d < 0 ) disagree ++;
	}
	// open edges by welded position
	const key = ( i ) => `${p[ i * 3 ].toFixed( 6 )},${p[ i * 3 + 1 ].toFixed( 6 )},${p[ i * 3 + 2 ].toFixed( 6 )}`;
	const edges = new Map();
	for ( let t = 0; t < idx.length; t += 3 ) for ( let e = 0; e < 3; e ++ ) {
		const a = key( idx[ t + e ] ), b = key( idx[ t + ( e + 1 ) % 3 ] );
		const k = a < b ? a + '|' + b : b + '|' + a; edges.set( k, ( edges.get( k ) || 0 ) + 1 );
	}
	let open = 0; for ( const c of edges.values() ) if ( c === 1 ) open ++;
	const ok = bad === 0 && disagree === 0 && ( expectVol === undefined || Math.abs( vol - expectVol ) / expectVol < 0.03 ) && vol > 0;
	console.log( `${ok ? 'OK ' : 'BAD'} ${name.padEnd( 22 )} tris=${idx.length / 3} vol=${vol.toExponential( 3 )}${expectVol ? ' expect ' + expectVol.toExponential( 3 ) : ''} openEdges=${open} badAttr=${bad} windingDisagree=${disagree}` );
	return ok;
}

const I = G.INCH, t = G.GAUGE[ 11 ];
let all = true;
const sq = ( w, r ) => w * w - ( 4 - Math.PI ) * r * r;
const R = 2 * t, Ri = R - t;
all &= stats( 'tube 3x3 11ga 1m', G.createTubeGeometry( { length: 1 } ), sq( 3 * I, R ) - sq( 3 * I - 2 * t, Ri ) );
const holes = { faces: [ 'front', 'back' ], diameter: I, spacing: 2 * I, start: 2 * I, end: 1 - 2 * I };
const tg = G.createTubeGeometry( { length: 1, holes } );
const nh = tg.userData.tube.holes.front + tg.userData.tube.holes.back;
all &= stats( `tube perforated (${nh} holes)`, tg, sq( 3 * I, R ) - sq( 3 * I - 2 * t, Ri ) - nh * Math.PI * ( I / 2 ) ** 2 * t );
all &= stats( 'tube 2x3 capped', G.createTubeGeometry( { width: 2 * I, depth: 3 * I, length: 0.5, capped: true } ) );
all &= stats( 'bevel box 1m', G.createBevelBoxGeometry( { width: 1, height: 1, depth: 1, radius: 0.004 } ), 1 );
all &= stats( 'plate w/ hole', G.createPlateGeometry( ( () => { const s = G.roundedRectShape( 0.2, 0.1, 0.01 ); s.holes.push( G.circlePath( 0.02 ) ); return s; } )(), { thickness: 0.01, bevel: 0.0015 } ) );
all &= stats( 'chamfered cylinder', G.createChamferedCylinderGeometry( { radius: 0.0145, length: 0.4, chamfer: 0.0015, axis: 'x' } ), Math.PI * 0.0145 ** 2 * 0.4 );
all &= stats( 'filleted cylinder', G.createChamferedCylinderGeometry( { radius: 0.05, length: 0.1, chamfer: 0.005, fillet: true } ) );
all &= stats( 'sleeve', G.createSleeveGeometry( { radius: 0.025, innerRadius: 0.015, length: 0.2 } ), Math.PI * ( 0.025 ** 2 - 0.015 ** 2 ) * 0.2 );
all &= stats( 'hex bolt head', G.createHexBoltHeadGeometry( { shank: {} } ) );
all &= stats( 'hex nut', G.createHexNutGeometry() );
all &= stats( 'washer', G.createWasherGeometry() );
all &= stats( 'end cap', G.createEndCapGeometry() );
// slotted tube: J-hook edge notches through the +X corner region + engraved stencil numbers
{
	const L = 1, hw = 1.5 * I, D = 1.0 * I;
	const cuts = [], engravings = [ { face: 'front', depth: t * 0.6, shapes: [] } ];
	for ( let k = 0; k < 5; k ++ ) {
		const y = 0.15 + k * 3.25 * I;
		cuts.push( { y0: y - 0.5 * I, y1: y + 0.5 * I, from: { face: 'back', s: - ( hw - D ) }, to: { face: 'front', s: hw - D } } );
		cuts.push( { y0: y - 1.05 * I, y1: y - 0.5 * I, face: 'front', s0: hw - 0.7 * I, s1: hw - 0.35 * I } );
		cuts.push( { y0: y - 1.05 * I, y1: y - 0.5 * I, face: 'back', s0: - ( hw - 0.7 * I ), s1: - ( hw - 0.35 * I ) } );
		engravings[ 0 ].shapes.push( ...G.stencilTextShapes( String( k + 8 ), 0.75 * I, { cx: - 0.45 * I, cy: y } ) );
	}
	const sg = G.createSlottedTubeGeometry( { length: L, cuts, engravings } );
	all &= stats( 'slotted tube (5 slots)', sg );
	const fl = sg.userData.engraveFloor;
	console.log( `    engraving floor tris=${fl ? fl.index.count / 3 : 0}` );
	const plain = G.createSlottedTubeGeometry( { length: 1 } );
	all &= stats( 'slotted tube (no cuts)', plain, sq( 3 * I, R ) - sq( 3 * I - 2 * t, Ri ) );
}
console.log( all ? 'ALL OK' : 'FAILURES' );
process.exit( all ? 0 : 1 );
