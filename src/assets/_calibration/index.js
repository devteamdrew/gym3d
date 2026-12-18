// Calibration asset: proves the render environment, every material factory and
// the geometry kit before real equipment is modelled.
//   - 1 m reference cube (left)
//   - swatch board: one column per material = 3"x3" 11ga tube section + sphere
//     (knurl gets a 29 mm bar instead), left to right in SWATCHES order
//   - 3"x3" 11ga perforated upright, 1" holes @ 2" front/back, 3/4" @ 4" sides
//   - the same tube lying down (holes up), plus hardware samples
//
// Working demo of the universal finish system (src/core/finish.js, CONVENTIONS.md
// "Finishes"): no mesh owns a material; every mesh is tagged with a finish slot and
// initFinish() hands out materials, so presets / per-slot colours and types switch live.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];

// [ label, finish slot, seed, factory params ]  (knurl is built separately)
export const SWATCHES = [
	[ 'powder-coat black', 'frame', 0 ],
	[ 'powder-coat colour', 'accent', 2 ],
	[ 'painted steel', 'swatchPaint', 0 ],
	[ 'chrome', 'metal', 0 ],
	[ 'zinc', 'hardware', 0 ],
	[ 'zinc (yellow)', 'yellowZinc', 0 ],
	[ 'rubber', 'rubber', 0, { flecks: 0.12 } ],
	[ 'UHMW', 'plastic', 0 ],
	[ 'knurl', null ],
];

/** Mesh tagged with a finish slot (no material: initFinish assigns it). */
function mesh( geo, slot, name, pos = [ 0, 0, 0 ], tag = {} ) {

	const m = new THREE.Mesh( geo );
	m.name = name;
	m.position.set( ...pos );
	return finishTag( m, slot, tag );

}

/** @param {object} [options] options.finish: finish spec (preset name or per-slot patch), see src/core/finish.js */
export function build( options = {} ) {

	const root = new THREE.Group();
	root.name = '_calibration';

	// --- 1 m reference cube ----------------------------------------------------
	root.add( mesh( G.createBevelBoxGeometry( { width: 1, height: 1, depth: 1, radius: 0.004 } ), 'cube', 'reference-cube-1m', [ - 2.05, 0.5, - 0.05 ] ) );

	// --- swatch board ------------------------------------------------------------
	const board = new THREE.Group();
	board.name = 'swatch-board';
	const pitch = 0.235;
	const n = SWATCHES.length;
	const bw = pitch * n + 0.06, bd = 0.32, bt = 0.02;
	board.add( mesh( G.createBevelBoxGeometry( { width: bw, height: bt, depth: bd, radius: 0.003 } ), 'board', 'board', [ 0, bt / 2, 0 ], { seed: 7, params: { sheen: 0.05 } } ) );

	const tubeL = 0.3;
	const tubeGeo = G.createTubeGeometry( { length: tubeL, wall: T11 } );
	const sphereR = 0.062;
	const sphereGeo = new THREE.SphereGeometry( sphereR, 96, 64 );
	const innerHalf = 1.5 * I - T11;
	const sphereY = bt + tubeL + Math.sqrt( sphereR ** 2 - innerHalf ** 2 ) + 0.0004;

	SWATCHES.forEach( ( [ label, slot, seed, params ], i ) => {

		const x = ( i - ( n - 1 ) / 2 ) * pitch;
		const col = new THREE.Group();
		col.name = `swatch:${label}`;
		col.position.x = x;
		if ( slot ) {

			const tag = { seed, params };
			col.add( mesh( tubeGeo, slot, `${label} tube`, [ 0, bt, 0 ], tag ) );
			col.add( mesh( sphereGeo, slot, `${label} sphere`, [ 0, sphereY, 0 ], tag ) );

		} else {

			// knurl: vertical 29 mm bar (knurled band) + a short bar lying across the board
			const r = 0.0145;
			const barL = 0.42;
			const vtag = { family: 'knurl', params: { radius: r, axis: [ 0, 1, 0 ], bands: [ [ - barL / 2 + 0.05, barL / 2 - 0.05 ] ] } };
			col.add( mesh( G.createChamferedCylinderGeometry( { radius: r, length: barL, chamfer: 0.0015 } ), 'knurl', 'knurl bar', [ 0, bt + barL / 2 + 0.012, 0 ], vtag ) );
			col.add( mesh( G.createSleeveGeometry( { radius: 0.03, innerRadius: r + 0.0002, length: 0.012, chamfer: 0.001, center: false } ), 'metal', 'knurl collar', [ 0, bt, 0 ], { family: 'turned', params: { axis: [ 0, 1, 0 ] } } ) );
			const htag = { family: 'knurl', params: { radius: r, axis: [ 1, 0, 0 ], density: 1.4, bands: [ [ - 0.09, - 0.005 ], [ 0.005, 0.09 ] ] } };
			col.add( mesh( G.createChamferedCylinderGeometry( { radius: r, length: 0.2, chamfer: 0.0012, axis: 'x' } ), 'knurl', 'knurl bar (split band)', [ 0, bt + r, 0.11 ], htag ) );

		}

		board.add( col );

	} );

	root.add( board );

	// --- perforated 3"x3" 11ga upright -----------------------------------------
	const holes = [
		{ faces: [ 'front', 'back' ], diameter: I, spacing: 2 * I, start: 3 * I, end: 1.0 - 3 * I },
		{ faces: [ 'left', 'right' ], diameter: 0.75 * I, spacing: 4 * I, start: 4 * I, end: 1.0 - 4 * I },
	];
	const upright = new THREE.Group();
	upright.name = 'perforated-upright';
	upright.position.set( 1.55, 0, - 0.05 );
	const frameTag = { seed: 3 };
	const plateT = 0.0095;
	const foot = G.createPlateGeometry( G.roundedRectShape( 0.2, 0.2, 0.012 ), { thickness: plateT, bevel: 0.0015 } ).rotateX( - Math.PI / 2 ).translate( 0, plateT / 2, 0 );
	upright.add( mesh( foot, 'frame', 'base plate', [ 0, 0, 0 ], frameTag ) );
	upright.add( mesh( G.createTubeGeometry( { length: 1.0, holes } ), 'frame', 'tube 3x3 perforated', [ 0, plateT, 0 ], frameTag ) );
	upright.add( mesh( G.createEndCapGeometry(), 'rubber', 'end cap', [ 0, plateT + 1.0, 0 ], { params: { roughness: 0.6 } } ) );
	// four bolts through the base plate
	const boltGeo = G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3 * I } );
	const washerGeo = G.createWasherGeometry( { outerDiameter: 1.06 * I, innerDiameter: 0.53 * I, thickness: 0.08 * I } );
	for ( const [ sx, sz ] of [ [ 1, 1 ], [ - 1, 1 ], [ 1, - 1 ], [ - 1, - 1 ] ] ) {

		const p = [ sx * 0.075, plateT, sz * 0.075 ];
		upright.add( mesh( washerGeo, 'hardware', 'washer', p ) );
		const bolt = mesh( boltGeo, 'hardware', 'bolt head', [ p[ 0 ], plateT + 0.08 * I, p[ 2 ] ] );
		bolt.rotation.y = ( sx * 0.3 + sz * 0.7 );
		upright.add( bolt );

	}

	root.add( upright );

	// --- same tube lying down, holes facing up (shows the through-holes) --------
	const lyingL = 0.7;
	const lying = mesh( G.createTubeGeometry( { length: lyingL, center: true, holes: [ { faces: [ 'left', 'right' ], diameter: I, spacing: 2 * I, start: 2 * I, end: lyingL - 2 * I } ] } ), 'accent', 'tube 3x3 lying', [ 0.25, 1.5 * I, 0.5 ], { seed: 5 } );
	lying.rotation.z = - Math.PI / 2; // tube axis -> +X, left/right faces -> up/down
	root.add( lying );

	// --- loose hardware on the board's front lip ---------------------------------
	const nut = mesh( G.createHexNutGeometry(), 'hardware', 'hex nut', [ - 0.55, 0, 0.42 ] );
	root.add( nut );
	const bolt2 = mesh( G.createHexBoltHeadGeometry( { shank: { length: 0.05 } } ), 'yellowZinc', 'hex bolt', [ - 0.42, 0, 0.42 ] );
	bolt2.rotation.x = Math.PI / 2; // lying on its side, resting on a flat of the head
	bolt2.position.y = ( 15 / 16 ) * I / 2;
	root.add( bolt2 );
	root.add( mesh( G.createWasherGeometry(), 'hardware', 'washer', [ - 0.68, 0, 0.42 ] ) );

	return initFinish( root, meta, options.finish );

}
