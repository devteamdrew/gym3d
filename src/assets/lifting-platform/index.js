// Deadlift / Olympic lifting platform, in the style of a commercial impact-suppression platform.
//
// Layout (top view, long axis X = bar direction, +Z = front where the lifter faces):
//   - charcoal 1.5 x 3 in steel tube frame (11 ga): two end rails across the full depth,
//     long-side rails along each rubber wing (the frame top shows as a 1.5 in border round
//     the wings only, as in the official top view)
//   - along the wood zone a 3/16 in steel side skin closes the long sides, so the wood runs
//     edge to edge and the side wall is steel all the way round (official 3/4 render)
//   - 1/4 in corner gusset plates bolted on top of the four corners (the only parts above
//     the 3.0 in surface: overall 3.25 in), 2 button-head bolts each
//   - plain hardwood-strip lifting centre (no wordmark), flush with the frame top
//   - two independent black recycled-rubber wings, thin seams to the wood and the frame
//   - hidden: rubber suspension layer under the wood, 1/4 in steel deck
//   - button-head bolts through the side walls
//
// Origin floor centre, Y up, metres. Everything is merged per finish slot: 4 meshes /
// 4 draw calls (frame, hardware, rubber, wood). Materials: finish system (CONVENTIONS.md
// "Finishes"); `wood` and `dropRubber` are asset-local finish types (materials.js).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import './materials.js'; // registers the `wood` and `dropRubber` finish types
import meta from './meta.json';

const I = G.INCH;

/** Real-world dimensions, inches. SOURCE / ESTIMATED tags on each value. */
export const DIM = {
	length: 94.5, // X, bar direction (SOURCE)
	width: 75.5, // Z (SOURCE)
	height: 3.25, // overall incl. gussets (SOURCE)
	surface: 3.0, // wood / rubber / frame top (ESTIMATED: 3 in tube + 1/4 in gusset = 3.25)
	tube: { w: 1.5, h: 3.0, wall: 0.1196 }, // 1.5 x 3 in, 11 ga (SOURCE size, ESTIMATED gauge)
	skin: 0.1875, // side skin along the wood zone (ESTIMATED)
	wood: { length: 43.5, thickness: 1.125, strip: 3.25 }, // ESTIMATED (official top view: 46 % of length)
	deck: 0.25, // ESTIMATED, hidden
	seam: 0.06, // gap between panels (1.5 mm), ESTIMATED
	gusset: { leg: 7.5, inner: 1.75, t: 0.25 }, // ESTIMATED from renders
	bolt: { r: 0.32, h: 0.17 }, // button head ~ M10 / 3/8 in (ESTIMATED)
};

const v3 = ( x, y, z ) => new THREE.Vector3( x, y, z );

function box( w, h, d, x, y, z, r = 0.0015, seg = 3 ) {

	return G.createBevelBoxGeometry( { width: w, height: h, depth: d, radius: r, segments: seg } ).translate( x, y, z );

}

/** Button-head bolt (dome) standing on y = 0 along +Y. */
function boltHead( r, h ) {

	const P = [ [ 0, 0 ], [ r, 0 ], [ r, 0.14 * h ], [ 0.96 * r, 0.38 * h ], [ 0.86 * r, 0.62 * h ], [ 0.7 * r, 0.83 * h ], [ 0.47 * r, 0.96 * h ], [ 0.2 * r, h ], [ 0, h ] ];
	return G.revolveProfile( P, { segments: 18, creaseAngle: 50 } );

}

/**
 * @param {object} [options]
 * @param {string|object} [options.finish]  preset name or per-slot patch (slots: frame, hardware, rubber, wood)
 * @param {number} [options.wear=0.35]      0..1 chalk and scuffs on wood and rubber, edge wear on the frame
 * @param {number} [options.seed=0]         pattern seed (strip layout, chalk, scuffs)
 */
export function build( options = {} ) {

	const wear = THREE.MathUtils.clamp( Number( options.wear ?? 0.35 ), 0, 1 );
	const seed = Number( options.seed ?? 0 ) | 0;
	const D = DIM;

	const L = D.length * I, Wd = D.width * I;
	const hx = L / 2, hz = Wd / 2;
	const top = D.surface * I;
	const tw = D.tube.w * I, th = D.tube.h * I, wall = D.tube.wall * I;
	const woodHalf = D.wood.length * I / 2;
	const skin = D.skin * I;
	const gap = D.seam * I;
	const deckT = D.deck * I;
	const woodT = D.wood.thickness * I;

	const root = new THREE.Group();
	root.name = 'lifting-platform';

	// ---- frame: tubes, side skins, deck, gussets ---------------------------------------
	const frame = [];
	// end rails (across the full depth), capped
	for ( const s of [ - 1, 1 ] ) {

		const g = G.createTubeGeometry( { width: tw, depth: th, length: Wd, wall, center: true, capped: true, cornerSegments: 4 } );
		g.rotateX( Math.PI / 2 ).translate( s * ( hx - tw / 2 ), th / 2, 0 );
		frame.push( g );

	}

	// long-side rails along each rubber wing
	const railLen = hx - tw - woodHalf;
	for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) {

		const g = G.createTubeGeometry( { width: th, depth: tw, length: railLen, wall, center: true, capped: true, cornerSegments: 4 } );
		g.rotateZ( - Math.PI / 2 ).translate( sx * ( woodHalf + railLen / 2 ), th / 2, sz * ( hz - tw / 2 ) );
		frame.push( g );

	}

	// side skins along the wood zone
	for ( const sz of [ - 1, 1 ] ) frame.push( box( 2 * woodHalf, th, skin, 0, th / 2, sz * ( hz - skin / 2 ), 0.0012, 2 ) );

	// deck (hidden structure under the rubber and the wood)
	frame.push( box( 2 * ( hx - tw ) - 0.002, deckT, 2 * ( hz - skin ) - 0.002, 0, deckT / 2, 0, 0.001, 1 ) );

	// corner gussets: outline follows both rails for `leg`, inner edge cut on the diagonal
	const gs = D.gusset;
	const a = gs.leg * I, c = gs.inner * I, gt = gs.t * I;
	const gussetBolts = [];
	for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) {

		// (du, dv) measured inward from the outer corner -> world X, Z
		const W = ( du, dv ) => [ sx * ( hx - du ), sz * ( hz - dv ) ];
		const pts = [ W( 0, 0 ), W( a, 0 ), W( a, c ), W( c, a ), W( 0, a ) ];
		const shape = new THREE.Shape( pts.map( ( [ x, z ] ) => new THREE.Vector2( x, - z ) ) );
		const g = G.createPlateGeometry( shape, { thickness: gt, bevel: 0.0016, bevelSegments: 2, creaseAngle: 40 } );
		g.rotateX( - Math.PI / 2 ).translate( 0, top + gt / 2, 0 );
		frame.push( g );
		gussetBolts.push( W( a - 1.0 * I, tw / 2 ), W( tw / 2, a - 1.0 * I ) );

	}

	const frameMesh = new THREE.Mesh( G.mergeAll( frame, 'frame' ), undefined );
	frameMesh.name = 'frame (tube rails, side skins, deck, corner gussets)';
	finishTag( frameMesh, 'frame', { seed, params: { wear: 0.06 + 0.3 * wear } } );
	root.add( frameMesh );

	// ---- hardware: button-head bolts ------------------------------------------------------
	const br = D.bolt.r * I, bh = D.bolt.h * I;
	const bolts = [];
	for ( const [ x, z ] of gussetBolts ) bolts.push( boltHead( br, bh ).translate( x, top + gt, z ) );
	const yMid = th / 2;
	// long sides: near each corner, mid-wing, next to the wood joint
	const longX = [ hx - 4.5 * I, woodHalf + railLen * 0.5, woodHalf + 2.25 * I ];
	for ( const sz of [ - 1, 1 ] ) for ( const sx of [ - 1, 1 ] ) for ( const x of longX ) {

		const g = boltHead( br, bh ).rotateX( sz * Math.PI / 2 ).translate( sx * x, yMid, sz * hz );
		bolts.push( g );

	}

	// end faces: near each corner and the middle
	for ( const sx of [ - 1, 1 ] ) for ( const z of [ - ( hz - 4.5 * I ), 0, hz - 4.5 * I ] ) {

		const g = boltHead( br, bh ).rotateZ( - sx * Math.PI / 2 ).translate( sx * hx, yMid, z );
		bolts.push( g );

	}

	const boltMesh = new THREE.Mesh( G.mergeAll( bolts, 'bolts' ), undefined );
	boltMesh.name = 'bolts (button heads)';
	finishTag( boltMesh, 'hardware', { seed } );
	root.add( boltMesh );

	// ---- rubber: two independent wings + suspension layer under the wood ----------------
	const rub = [];
	const wingX0 = woodHalf + gap, wingX1 = hx - tw - gap;
	const wingZ = hz - tw - gap;
	for ( const sx of [ - 1, 1 ] ) {

		rub.push( box( wingX1 - wingX0, top - deckT, 2 * wingZ, sx * ( wingX0 + wingX1 ) / 2, ( top + deckT ) / 2, 0, 0.0035, 3 ) );

	}

	const woodZ = hz - skin - gap;
	const woodX = woodHalf - gap;
	const woodBottom = top - woodT;
	rub.push( box( 2 * woodX, woodBottom - deckT, 2 * woodZ, 0, ( woodBottom + deckT ) / 2, 0, 0.001, 1 ) );
	const rubberMesh = new THREE.Mesh( G.mergeAll( rub, 'rubber' ), undefined );
	rubberMesh.name = 'rubber drop-zone wings (+ suspension layer)';
	finishTag( rubberMesh, 'rubber', { seed, params: { wear, dropZone: [ 0.62, 0.95, 0.42 ], woodHalf } } );
	root.add( rubberMesh );

	// ---- wood lifting centre ----------------------------------------------------------------
	const woodGeo = box( 2 * woodX, woodT, 2 * woodZ, 0, top - woodT / 2, 0, 0.0016, 3 );
	const woodMesh = new THREE.Mesh( woodGeo, undefined );
	woodMesh.name = 'wood lifting centre';
	finishTag( woodMesh, 'wood', { seed, params: { wear, boardWidth: D.wood.strip * I } } );
	root.add( woodMesh );

	// ---- anchors ------------------------------------------------------------------------------
	// Floor rests for a barbell in the centre of the wood, bar along X over z = 0.
	// 'plates': deadlift start height on 450 mm plates (bar axis = surface + 225 mm). The
	//   catalogue has no plates yet, so the bar shows floating at plate height; checkFit reports
	//   "floats" because there is no cradle (the plates are the cradle).
	// 'deck': the bare bar lying on the platform on its 68 mm collars (axis = surface + 34 mm).
	// Contacts are the shaft underside for a men's bar (14 mm shaft radius); a women's bar
	// (12.5 mm) sits 1.5 mm lower on these rests.
	const SHAFT_R = 0.014, PLATE_R = 0.225, COLLAR_R = 0.034, cx = 0.4;
	const floorRest = ( name, label, axisY, extra ) => ( {
		name, kind: 'floor', label,
		left: v3( - cx, axisY - SHAFT_R, 0 ), right: v3( cx, axisY - SHAFT_R, 0 ),
		faces: { left: [ - cx, - cx ], right: [ cx, cx ] },
		normal: v3( 0, 1, 0 ), active: true, axisY,
		view: { contact: [ 0.5, 0.3, 1 ] },
		...extra,
	} );
	const barRests = [
		floorRest( 'plates', 'Platform centre, on 450 mm plates (deadlift start)', top + PLATE_R, { plateRadius: PLATE_R } ),
		floorRest( 'deck', 'Platform centre, bar lying on its collars', top + COLLAR_R, { collarRadius: COLLAR_R } ),
	];
	root.userData.anchors = {
		surfaceY: top,
		barRest: barRests[ 0 ],
		barRests,
		defaultBarRest: 'plates',
		liftingArea: { min: v3( - woodX, top, - woodZ ), max: v3( woodX, top, woodZ ) },
		dropZones: [ - 1, 1 ].map( ( s ) => ( { min: v3( s < 0 ? - wingX1 : wingX0, top, - wingZ ), max: v3( s < 0 ? - wingX0 : wingX1, top, wingZ ) } ) ),
	};
	root.userData.options = { wear, seed };

	return initFinish( root, meta, options.finish );

}
