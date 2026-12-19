// Gym reception desk: steel box-section frame, bolted sheet panels, laminated-oak counter and worktops.
// Dimensions and their sources: Metres, +Z = front (the visitor's side), origin floor centre.
//
// Timber: the wood shader draws its lamellas in the object-space XZ plane, along X. So worktops are modelled in place,
// while upright boards are modelled lying flat and stood up by their mesh (`stand`), which keeps the grain along the board.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { PartBin, cylY } from '../_shared/linear-carriage.js';
import meta from './meta.json';

const mm = 0.001;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/** All sizes in mm. */
export const DIM = {
	w: 3600, d: 900, h: 1100, work: 760, slab: 40, tube: 40,
	split: 762, // right end of the raised section's worktop
	counter: { x0: - 1800, x1: 780, z0: 110, z1: 450 },
	grommets: [ [ - 900, 60 ], [ 420, 60 ], [ 1620, - 370 ] ], grommetR: 40,
	monitorX: - 510, readerX: 420,
};

const D = DIM, T = D.tube;

/** Box from its faces; big parts get a two-step rounded edge, small ones a single bevel. */
function box( x0, x1, y0, y1, z0, z1, r = 1.5 ) {

	const s = [ x1 - x0, y1 - y0, z1 - z0 ];
	return G.createBevelBoxGeometry( { width: s[ 0 ] * mm, height: s[ 1 ] * mm, depth: s[ 2 ] * mm, radius: Math.min( r, ...s.map( ( v ) => v / 3 ) ) * mm, segments: r >= 2 ? 2 : 1 } )
		.translate( ( x0 + x1 ) / 2 * mm, ( y0 + y1 ) / 2 * mm, ( z0 + z1 ) / 2 * mm );

}

/** Horizontal board with round through-holes [ x, z, r ]. */
function slab( x0, x1, z0, z1, y0, y1, holes = [], r = 3 ) {

	const cx = ( x0 + x1 ) / 2, cz = ( z0 + z1 ) / 2, s = G.roundedRectShape( ( x1 - x0 ) * mm, ( z1 - z0 ) * mm, r * mm, 3 );
	for ( const [ x, z, hr ] of holes ) s.holes.push( new THREE.Path().absarc( ( x - cx ) * mm, - ( z - cz ) * mm, hr * mm, 0, Math.PI * 2, true ) );
	return G.createPlateGeometry( s, { thickness: ( y1 - y0 ) * mm, bevel: r * 0.9 * mm, bevelSegments: r > 2 ? 3 : 2, curveSegments: holes.length ? 20 : 3 } ).rotateX( - Math.PI / 2 ).translate( cx * mm, ( y0 + y1 ) / 2 * mm, cz * mm );

}

/** Pan-head bolt on a face: base at p, pointing along dir. */
const BOLT = [ [ 0, 0 ], [ 6.5, 0 ], [ 6.3, 1.2 ], [ 5, 2.8 ], [ 2.8, 3.6 ], [ 0, 3.8 ] ].map( ( p ) => p.map( ( v ) => v * mm ) );
const bolt = ( x, y, z, dir ) => G.revolveProfile( BOLT, { segments: 12, creaseAngle: 60 } ).applyQuaternion( new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), dir ) ).translate( x * mm, y * mm, z * mm );

const tube = ( pts, r ) => new THREE.TubeGeometry( new THREE.CatmullRomCurve3( pts.map( ( p ) => V( ...p ).multiplyScalar( mm ) ), false, 'centripetal' ), 40, r * mm, 8, false );

// ---- steel frame, sheet panels, fasteners ---------------------------------------------------------------------------
function steel( bin ) {

	const F = ( ...a ) => bin.add( 'frame', box( ...a, 2.5 ) ), P = ( ...a ) => bin.add( 'panels', box( ...a, 0.8 ) );
	const foot = ( x, z ) => { bin.add( 'hardware', cylY( 17 * mm, 8 * mm, { seg: 24, chamfer: 0.0015 } ).translate( x * mm, 0, z * mm ) ); bin.add( 'hardware', cylY( 5 * mm, 14 * mm, { seg: 10 } ).translate( x * mm, 7 * mm, z * mm ) ); };
	const zf0 = 390, zf1 = 430, zb0 = - 430, zb1 = - 390, top = D.h - D.slab, under = D.work - D.slab;
	const xl = - 1780, xr = 720; // outer left post and right post of the raised section

	// raised section: front frame
	for ( const x of [ xl, xr ] ) { F( x, x + T, 20, top, zf0, zf1 ); foot( x + T / 2, zf0 + T / 2 ); }
	for ( const y of [ 20, 600, 1020 ] ) F( xl + T, xr, y, y + T, zf0, zf1 );
	for ( const x of [ - 933, - 127 ] ) { F( x, x + T, 60, 600, zf0, zf1 ); foot( x + T / 2, zf0 + T / 2 ); }
	// ends of the raised section, rear posts, worktop bearer behind the front posts
	for ( const x of [ xl, xr ] ) {

		F( x, x + T, 20, under, zb0, zb1 );
		foot( x + T / 2, zb0 + T / 2 );
		for ( const y of [ 20, under - T ] ) F( x, x + T, y, y + T, zb1, zf0 );
		P( x + 18, x + 22, 59, under - T + 1, zb1 - 1, zf0 + 1 );

	}

	F( xl + T, xr, under - T, under, 349, zf0 - 0.2 );

	// sheet panels in the front bays with bolts round the edge
	const bays = [ [ xl + T, - 933 ], [ - 933 + T, - 127 ], [ - 127 + T, xr ] ];
	for ( const [ a, b ] of bays ) {

		P( a - 1, b + 1, 59, 601, 412, 416 );
		for ( const x of [ a + 22, ( a + b ) / 2, b - 22 ] ) for ( const y of [ 82, 330, 578 ] ) if ( y !== 330 || x !== ( a + b ) / 2 ) bin.add( 'hardware', bolt( x, y, 415.9, V( 0, 0, 1 ) ) );

	}

	// lower section: one end frame, flat rails under the top, recessed modesty panel
	const xe = 1740;
	for ( const z of [ zb0, zf0 ] ) { F( xe, xe + T, 20, under, z, z + T ); foot( xe + T / 2, z + T / 2 ); }
	for ( const y of [ 20, under - T ] ) F( xe, xe + T, y, y + T, zb1, zf0 );
	P( xe + 18, xe + 22, 59, under - T + 1, zb1 - 1, zf0 + 1 );
	for ( const z of [ zb0, - 70, zf0 ] ) F( xr + T, xe, under - 20, under, z, z + T );
	F( xr + T - 20, xe + 20, 60, 80, - 70, - 30 );
	P( xr + T - 20, xe + 20, 79, under - 19, - 52, - 48 );
	for ( const x of [ 800, 1100, 1400, 1700 ] ) for ( const y of [ 100, 678 ] ) bin.add( 'hardware', bolt( x, y, - 48.1, V( 0, 0, 1 ) ) );
	for ( const z of [ - 360, 0, 360 ] ) for ( const y of [ 82, 658 ] ) {

		bin.add( 'hardware', bolt( xe + 21.9, y, z, V( 1, 0, 0 ) ) );
		bin.add( 'hardware', bolt( xl + 18.1, y, z, V( - 1, 0, 0 ) ) );

	}

	// cable tray under the worktop: folded sheet with slots in its floor, on three straps
	const s = G.roundedRectShape( 1.34, 0.1, 0.002, 2 );
	for ( let i = 0; i < 16; i ++ ) { const p = new THREE.Path(), x = - 0.6 + i * 0.08; p.absarc( x, - 0.02, 0.005, Math.PI, 0, false ); p.absarc( x, 0.02, 0.005, 0, Math.PI, false ); p.closePath(); s.holes.push( p ); }
	bin.add( 'panels', G.createPlateGeometry( s, { thickness: 0.002, bevel: 0, curveSegments: 4 } ).rotateX( - Math.PI / 2 ).translate( - 0.5, 0.631, 0.21 ) );
	for ( const z of [ 161, 259 ] ) P( - 1170, 170, 630, 672, z - 1, z + 1 );
	for ( const x of [ - 1100, - 500, 100 ] ) for ( const z of [ 158.5, 261.5 ] ) P( x - 12, x + 12, 640, under, z - 1.6, z + 1.6 );

}

/** Pedestal under the worktop: carcass on a recessed plinth, fronts with shadow gaps, locks. Fronts = [ height, ... ] top down. */
function pedestal( bin, pulls, x0, x1, fronts ) {

	const P = ( ...a ) => bin.add( 'panels', box( ...a ) ), y1 = D.work - D.slab, y0 = 66, zb = 0, zf = - 405;
	P( x0, x1, y0, y1, zf, zb );
	P( x0 + 20, x1 - 20, 0, y0 + 1, zf + 45, zb - 20 );
	let y = y1 - 5;
	for ( const h of fronts ) {

		P( x0 + 1, x1 - 1, y - h, y, zf - 19, zf + 0.5 );
		pulls.push( [ ( x0 + x1 ) / 2, y - Math.min( 48, h / 2 ), zf - 19 ] );
		y -= h + 4;

	}

	bin.add( 'hardware', cylY( 9 * mm, 3 * mm, { seg: 24 } ).rotateX( - Math.PI / 2 ).translate( ( x1 - 40 ) * mm, ( y1 - 53 ) * mm, ( zf - 18.8 ) * mm ) );
	bin.add( 'hardware', box( x1 - 41, x1 - 39, y1 - 58, y1 - 48, zf - 22.6, zf - 21 ) );

}

// ---- timber -----------------------------------------------------------------------------------------------------------
/** A wood mesh whose boards are drawn flat (grain along local X, face = local +Y) and stood up: front = facing +Z, side = facing +X. */
function stand( geos, name, seed, how ) {

	const m = new THREE.Mesh( G.mergeAll( geos, name ) );
	m.name = name;
	finishTag( m, 'wood', { seed, params: WOOD } );
	if ( how === 'front' ) m.rotation.x = Math.PI / 2;
	if ( how === 'side' ) m.quaternion.setFromRotationMatrix( new THREE.Matrix4().makeBasis( V( 0, 0, - 1 ), V( 1, 0, 0 ), V( 0, - 1, 0 ) ) );
	return m;

}

const WOOD = { wear: 0.03, boardWidth: 0.045, grain: 0.22, toneVar: 0.3 };

function timber( pulls ) {

	const top = D.h - D.slab, c = D.counter, w0 = D.work - D.slab, w1 = D.work;
	const g = D.grommets.map( ( [ x, z ] ) => [ x, z, D.grommetR - 3 ] );
	const flat = [
		slab( c.x0, c.x1, c.z0, c.z1, top, D.h ),
		slab( - 1800, D.split, - 450, 389.6, w0, w1, g.slice( 0, 2 ) ),
		slab( D.split + 2, 1800, - 450, 450, w0, w1, g.slice( 2 ) ),
		slab( 741, 1759, - 428, - 53, 360, 382, [], 1.5 ), // parcel shelf
		slab( - 1757, - 1179, 130, 392.5, 900, 918, [], 1.5 ), slab( 121, 737, 130, 392.5, 900, 918, [], 1.5 ), // shelves under the counter
	];
	// front board: local x = world x, local z = - world y, local y = world z
	const front = ( x0, x1, y0, y1, z0, z1, r ) => slab( x0, x1, - y1, - y0, z0, z1, [], r );
	const fronts = [ front( - 1741, 721, 639, 1021, 392, 420, 2 ) ];
	for ( const [ x, y, z ] of pulls ) fronts.push( front( x - 60, x + 60, y - 9, y + 9, z - 22, z + 0.5, 2 ) );
	// cheeks and dividers: local x = - world z, local z = - world y, local y = world x
	const side = ( x0, x1 ) => slab( - 392, - 124, - top, - w1, x0, x1, [], 1.5 );
	const sides = [ side( - 1778, - 1756 ), side( - 1180, - 1160 ), side( 102, 122 ), side( 736, 758 ) ];
	return [ stand( flat, 'worktops', 3 ), stand( fronts, 'front boards', 5, 'front' ), stand( sides, 'cheeks', 7, 'side' ) ];

}

// ---- grommets (part of the desk) -----------------------------------------------------------------------------------------
function grommets( bin ) {

	const R = D.grommetR, y = D.work;
	for ( const [ x, z ] of D.grommets ) {

		const prof = [ [ R - 6, - 30 ], [ R - 3.2, - 30 ], [ R - 3.2, - 0.2 ], [ R + 4, - 0.2 ], [ R + 3.4, 1.6 ], [ R + 1.5, 2.4 ], [ R - 4.5, 2.4 ], [ R - 6, 1.4 ] ].map( ( p ) => p.map( ( v ) => v * mm ) );
		bin.add( 'plastic', G.revolveProfile( prof, { segments: 40, creaseAngle: 40, closed: true } ).translate( x * mm, y * mm, z * mm ) );
		// lid with a cable mouth on the visitor's side
		const s = new THREE.Shape(), r = ( R - 6 + 0.3 ) * mm, a = 0.42;
		s.absarc( 0, 0, r, - Math.PI / 2 + a, Math.PI * 1.5 - a, false );
		s.lineTo( - r * Math.sin( a ), - r * 0.45 );
		s.absarc( 0, - r * 0.45, r * Math.sin( a ), Math.PI, 0, true );
		s.closePath();
		bin.add( 'plastic', G.createPlateGeometry( s, { thickness: 2 * mm, bevel: 0.4 * mm, bevelSegments: 1, curveSegments: 18 } ).rotateX( - Math.PI / 2 ).translate( x * mm, ( y + 0.6 ) * mm, z * mm ) );

	}

}

// ---- contents: plain screen, keyboard, mouse, card reader ------------------------------------------------------------
function contents() {

	const bin = new PartBin(), P = ( ...a ) => bin.add( 'plastic', box( ...a ) ), y = D.work;
	// screen: faces the staff side (-Z), leaning back 4 deg
	const X = D.monitorX, lean = new THREE.Matrix4().makeTranslation( X * mm, ( y + 265 ) * mm, 12 * mm ).multiply( new THREE.Matrix4().makeRotationX( 0.07 ) );
	const on = ( key, geo ) => bin.add( key, geo, lean );
	on( 'plastic', box( - 271, 271, - 162, 162, - 6, 6, 2.5 ) );
	on( 'plastic', box( - 271, 271, - 162, - 146, - 8, 0, 1.5 ) ); // chin
	on( 'plastic', box( - 150, 150, - 110, 90, 5, 26, 8 ) ); // electronics hump
	on( 'plastic', box( - 50, 50, - 50, 50, 25, 32, 2 ) ); // stand plate
	on( 'screen', box( - 264, 264, - 144, 155, - 6.8, - 5, 0.5 ) );
	bin.add( 'plastic', slab( X - 115, X + 115, - 60, 120, y, y + 9, [], 4 ) );
	P( X - 26, X + 26, y + 8, y + 262, 46, 58, 3 );
	// keyboard: wedge with rows of blank keys
	const K = new THREE.Matrix4().makeTranslation( ( X - 20 ) * mm, ( y + 11.5 ) * mm, - 0.285 ).multiply( new THREE.Matrix4().makeRotationY( Math.PI ) ).multiply( new THREE.Matrix4().makeRotationX( 0.06 ) );
	const kb = ( key, geo ) => bin.add( key, geo, K );
	kb( 'plastic', box( - 218, 218, - 7, 5, - 66, 66, 4 ) );
	const rows = [ Array( 15 ).fill( 1 ), [ ...Array( 13 ).fill( 1 ), 2 ], [ 1.5, ...Array( 12 ).fill( 1 ), 1.5 ], [ 1.75, ...Array( 11 ).fill( 1 ), 2.25 ], [ 2.25, ...Array( 10 ).fill( 1 ), 2.75 ], [ 1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25 ] ];
	rows.forEach( ( r, j ) => {

		let x = - 142.5;
		for ( const k of r ) { kb( 'keys', box( x + 1, x + k * 19 - 1, 3, 9, - 55 + j * 19, - 38 + j * 19, 1.2 ) ); x += k * 19; }

	} );
	for ( let j = 0; j < 5; j ++ ) for ( let i = 0; i < 3; i ++ ) kb( 'keys', box( 152 + i * 19, 169 + i * 19, 3, 9, - 36 + j * 19, - 19 + j * 19, 1.2 ) );
	for ( const x of [ - 180, 180 ] ) P( X - 20 + x - 15, X - 20 + x + 15, y, y + 6, - 345, - 325 ); // feet
	for ( const x of [ - 180, 180 ] ) P( X - 20 + x - 15, X - 20 + x + 15, y, y + 12, - 235, - 222 );
	// mouse, on the staff member's right hand (-X when facing the desk from behind)
	const mouse = new THREE.SphereGeometry( 1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2 ).scale( 31 * mm, 34 * mm, 56 * mm ).translate( ( X - 300 ) * mm, y * mm, - 0.29 );
	bin.add( 'plastic', mouse );
	bin.add( 'keys', cylY( 9 * mm, 6 * mm, { seg: 18, chamfer: 0.0015 } ).rotateZ( Math.PI / 2 ).translate( ( X - 297 ) * mm, ( y + 25 ) * mm, - 0.322 ) );
	// cables: screen and keyboard into the near grommet
	const gx = D.grommets[ 0 ][ 0 ], gz = D.grommets[ 0 ][ 1 ];
	bin.add( 'plastic', tube( [ [ X - 60, y + 190, 36 ], [ X - 90, y + 120, 70 ], [ X - 170, y + 20, 100 ], [ X - 250, y + 4, 105 ], [ gx + 50, y + 5, 98 ], [ gx + 6, y + 6, gz + 24 ], [ gx, y - 30, gz + 19 ] ], 3 ) );
	bin.add( 'plastic', tube( [ [ X + 40, y + 10, - 222 ], [ X + 90, y + 3, - 160 ], [ X + 140, y + 2.2, - 60 ], [ X + 90, y + 2.2, 135 ], [ X - 120, y + 2.2, 140 ], [ gx + 70, y + 2.2, 118 ], [ gx - 4, y + 5, gz + 26 ], [ gx - 7, y - 30, gz + 19 ] ], 2 ) );

	// card reader on the counter, tilted to the visitor
	const R = new THREE.Matrix4().makeTranslation( D.readerX * mm, ( D.h + 27 ) * mm, 0.3 ).multiply( new THREE.Matrix4().makeRotationY( 0.12 ) ).multiply( new THREE.Matrix4().makeRotationX( 0.2 ) );
	const rd = ( key, geo ) => bin.add( key, geo, R );
	rd( 'plastic', box( - 39, 39, - 10, 12, - 85, 85, 6 ) );
	rd( 'plastic', box( - 32, 32, - 38, - 8, - 78, - 55, 3 ) ); // foot block
	rd( 'screen', box( - 31, 31, 11, 12.8, - 76, - 18, 0.6 ) );
	for ( let j = 0; j < 4; j ++ ) for ( let i = 0; i < 3; i ++ ) rd( 'keys', box( - 30 + i * 21, - 12 + i * 21, 11, 14.5, - 8 + j * 18, 5 + j * 18, 1.5 ) );
	rd( 'keys', box( - 28, 28, - 4, - 2, 84, 85.4, 0.4 ) ); // card slot
	bin.add( 'plastic', tube( [ [ D.readerX - 12, D.h + 34, 225 ], [ D.readerX - 16, D.h + 9, 190 ], [ D.readerX - 18, D.h + 2.6, 150 ], [ D.readerX - 18, D.h + 2.6, 114 ], [ D.readerX - 18, D.h - 6, 106.5 ], [ D.readerX - 16, D.h - 60, 107 ], [ D.readerX - 10, y + 90, 104 ], [ D.readerX, y + 10, D.grommets[ 1 ][ 1 ] + 28 ], [ D.readerX, y - 30, D.grommets[ 1 ][ 1 ] + 19 ] ], 2 ) );
	return bin.meshes( 'contents', { plastic: [ 'plastic', { seed: 22 } ], keys: [ 'keys', { seed: 23 } ], screen: [ 'screen', { seed: 24 } ] } );

}

/**
 * @param {object} [options]
 * @param {boolean} [options.contents=true]  screen, keyboard, mouse and card reader
 * @param {string|object} [options.finish]
 */
export function build( options = {} ) {

	const root = new THREE.Group();
	root.name = 'reception-desk';
	const bin = new PartBin(), pulls = [];
	steel( bin );
	pedestal( bin, pulls, - 1735, - 1295, [ 140, 140, 356 ] );
	pedestal( bin, pulls, 275, 715, [ 140, 500 ] );
	grommets( bin );
	const desk = new THREE.Group();
	desk.name = 'desk';
	desk.add( ...timber( pulls ), ...bin.meshes( 'desk', { frame: [ 'frame', { seed: 1 } ], panels: [ 'panels', { seed: 2 } ], hardware: [ 'hardware', { seed: 4 } ], plastic: [ 'plastic', { seed: 21 } ] } ) );
	const things = new THREE.Group();
	things.name = 'contents';
	things.add( ...contents() );
	root.add( desk, things );
	const state = { contents: true };
	root.userData.state = state;
	root.userData.parts = { desk, contents: things };
	root.userData.setContents = ( v ) => { state.contents = v !== false && v !== 'false'; things.visible = state.contents; things.traverse( ( o ) => { o.visible = state.contents; } ); };
	root.userData.setContents( options.contents ?? true );
	return initFinish( root, meta, options.finish );

}
