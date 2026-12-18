// Two-tier saddle dumbbell rack in the style of a commercial two-tier dumbbell rack (21 x 90 x 33 in, 5 pairs per tier, 1,400 lb per tier). Two tilted sheet-steel trays,
// each with a low straight front and back lip, 10 front + 10 back moulded cradle bands (a round
// head sits in each), a rubber mat strip between two rails, carried by two A-frame end stands:
// curved front leg, rear post bending forward to the upper tray, diagonal brace, tray arms,
// foot plates on rubber pads with anchor bolts.
//
// build( { load = 'lb-5-50', pairs = true, instanced = true, headColor, detail, finish } )
//   load: 'none' | 'lb-5-50' | 'lb-55-100' | 'lb-105-150' | 'kg-2.5-25' | 'kg-27.5-50'
//         | 'kg-52.5-67.5' (7 pairs) | 'kg-45-67.5' (heaviest)
//         | [weights] (each racked as a pair, lightest on the upper tier, ascending left to right)
//         | 'lb:5,10,15' (same as a list)
// userData.anchors.saddles  one entry per saddle position (20)
// userData.anchors.saddleMatrix( name, weight, units ) -> Matrix4 of a racked dumbbell's handle centre
// createRackInstances( transforms, { load, finish, headColor, detail } ) -> many racks, instanced
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, applyFinish } from '../../core/finish.js';
import { createBevelBoxGeometry, createPlateGeometry, createHexBoltHeadGeometry, createHexNutGeometry, createWasherGeometry, createEndCapGeometry, INCH } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { createSweptTubeGeometry, bentPath } from '../_shared/swept-tube.js';
import { buildDumbbellInstances, createDumbbellBody, dumbbellSpec, HEAD_COLORS, finishWithHeadColor } from '../dumbbells/index.js';

// ---- dimensions (metres); published: L 90 in, D 21 in, H 33 in ------------------------------
export const RACK = {
	length: 90 * INCH, // 2.286 tray length = overall width
	depth: 21 * INCH, // 0.5334 footprint
	height: 33 * INCH, // 0.8382 top of the upper tray
	tilt: THREE.MathUtils.degToRad( 12 ), // trays slope down toward the front (estimate)
	trayDepth: 14 * INCH, // 0.3556 tray, front lip to back lip (estimate)
	sheet: 0.0030, // 11 ga tray sheet
	lip: 0.022, // straight lip height above the tray floor (ref 04: low band under the cradle arcs)
	endPlate: 0.066,
	pitch: 8.5 * INCH, // 0.2159 saddle pitch (85 in of tray / 10)
	saddles: 10, // per tier
	saddleWidth: 0.145, // cradle arc chord (ref 04: ~145 mm)
	saddleRadius: 0.160, // cradle arc radius (> largest head radius 0.102: a head sits on the arc bottom)
	saddleFloor: 0.026, // arc bottom = head contact height above the tray floor (4 mm above the lip)
	saddleBand: 0.012, // moulded cradle band thickness (ref 04)
	saddleInset: 0.006, // body set back under the band, front and back
	saddleZ: [ 0.082, 0.172 ], // |z| range of the front / back saddle rows (tray local)
	matHalf: 0.068,
	railZ: 0.0745,
	standX: 27 * INCH, // 0.6858 end stands, inset 18 in from the tray ends
	footZ: 8 * INCH, // 0.2032 foot centres front / back
	upper: { z: - 0.0875 },
	lower: { z: 0.080, y: 0.360 },
	post: { w: 2 * INCH, d: 3 * INCH }, // stand tubes: 2 in across (X) x 3 in
	arm: { w: 1.5 * INCH, h: 2 * INCH }, // tray arms
	brace: 1.5 * INCH,
	foot: { x: 3.5 * INCH, z: 5 * INCH, t: 0.375 * INCH, pad: 0.005 },
};
RACK.footZ = RACK.depth / 2 - RACK.foot.z / 2; // foot plates reach the published 21 in exactly

export const LOADS = {
	none: [],
	'lb-5-50': [ 5, 10, 15, 20, 25, 30, 35, 40, 45, 50 ],
	'lb-55-100': [ 55, 60, 65, 70, 75, 80, 85, 90, 95, 100 ],
	'lb-105-150': [ 105, 110, 115, 120, 125, 130, 135, 140, 145, 150 ],
	'kg-2.5-25': [ 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25 ],
	'kg-27.5-50': [ 27.5, 30, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50 ],
	// 67.5 kg (149 lb, 204 mm head) is the heaviest that fits: limits are 150 lb per dumbbell, 1,400 lb per
	// tier and the 216 mm pitch; 70 kg / 155 lb and up have 220+ mm heads
	'kg-52.5-67.5': [ 52.5, 55, 57.5, 60, 62.5, 65, 67.5 ], // 7 pairs: 575 kg up, 265 kg down
	'kg-45-67.5': [ 45, 47.5, 50, 52.5, 55, 57.5, 60, 62.5, 65, 67.5 ], // 500 kg up, 625 kg (1,378 lb) down
};

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );

/** Points along an arc centred (cx, cy), angles a0 -> a1, n segments (n even keeps the midpoint). */
const arc = ( cx, cy, r, a0, a1, n ) => Array.from( { length: n + 1 }, ( _, i ) => {

	const a = a0 + ( a1 - a0 ) * ( i / n );
	return new THREE.Vector2( cx + r * Math.cos( a ), cy + r * Math.sin( a ) );

} );

const shapeOf = ( pts ) => new THREE.Shape( pts );

/** Saddle x positions along the tray (tray local). */
export const saddleX = ( i ) => ( i - ( RACK.saddles - 1 ) / 2 ) * RACK.pitch;

/** Tier frames: tray-local origin = top of the tray floor at the tray centre; local +Z front, +Y tray normal. */
export function tierMatrices() {

	const q = new THREE.Quaternion().setFromAxisAngle( V( 1, 0, 0 ), RACK.tilt );
	const lower = new THREE.Matrix4().compose( V( 0, RACK.lower.y, RACK.lower.z ), q, V( 1, 1, 1 ) );
	// upper tier: highest point (back top corner of the end plates) at the published 33 in
	const c = Math.cos( RACK.tilt ), s = Math.sin( RACK.tilt );
	const top = RACK.endPlate * c + ( RACK.trayDepth / 2 - 0.012 ) * s; // chamfered back corner
	const topCorner = Math.max( top, ( RACK.endPlate - 0.012 ) * c + ( RACK.trayDepth / 2 ) * s );
	const upper = new THREE.Matrix4().compose( V( 0, RACK.height - topCorner, RACK.upper.z ), q, V( 1, 1, 1 ) );
	return { upper, lower };

}

// ---- tray (one tier) in tray-local space ------------------------------------------------------
function lipShape() {

	// straight front / back lip (ref 04: a plain band under the cradle arcs; the cradle bottoms
	// sit just above it so the big heads can overhang the tray edge)
	const L = RACK.length / 2 - RACK.sheet, t = RACK.sheet, h = RACK.lip;
	return shapeOf( [ new THREE.Vector2( - L, - t ), new THREE.Vector2( L, - t ), new THREE.Vector2( L, h ), new THREE.Vector2( - L, h ) ] );

}

// Saddle cradle (refs 03 + 04): a moulded curved band whose tips curl outward into small wings,
// proud of a narrower solid body underneath (the band overhangs the body front and back, which
// gives the dark shadow line under the arc seen in ref 04). The band's top arc is the contact
// surface: its lowest point (a vertex: 16 even segments) sits at saddleFloor.
const saddleGeom = () => {

	const w = RACK.saddleWidth / 2, R = RACK.saddleRadius, cy = RACK.saddleFloor + R;
	const Rb = R + RACK.saddleBand;
	const yE = cy - Math.sqrt( R * R - w * w );
	const xu = w + 0.003;
	const yU = cy - Math.sqrt( Rb * Rb - xu * xu );
	const at = ( r, x ) => Math.atan2( - Math.sqrt( r * r - x * x ), x );
	const wingL = [ [ - w - 0.005, yE + 0.0045 ], [ - w - 0.011, yE + 0.005 ], [ - w - 0.0135, yE + 0.0025 ], [ - w - 0.0135, yE - 0.002 ], [ - w - 0.009, yE - 0.005 ] ];
	const wingR = wingL.map( ( [ x, y ] ) => [ - x, y ] ).reverse();
	const v2 = ( [ x, y ] ) => new THREE.Vector2( x, y );
	const band = shapeOf( [
		...arc( 0, cy, Rb, at( Rb, - xu ), at( Rb, xu ), 12 ),
		...wingR.map( v2 ),
		...arc( 0, cy, R, at( R, w ), at( R, - w ), 16 ), // even: a vertex at the arc bottom
		...wingL.map( v2 ),
	] );
	// body: floor up into the band's underside (1 mm overlap), slight draft on the sides
	const xb = w - 0.004, Rc = Rb - 0.001;
	const body = shapeOf( [
		v2( [ - xb + 0.003, 0 ] ), v2( [ xb - 0.003, 0 ] ), v2( [ xb, 0.004 ] ),
		...arc( 0, cy, Rc, at( Rc, xb ), at( Rc, - xb ), 10 ),
		v2( [ - xb, 0.004 ] ),
	] );
	const depth = RACK.saddleZ[ 1 ] - RACK.saddleZ[ 0 ];
	const g1 = createPlateGeometry( band, { thickness: depth, bevel: 0.0015, bevelSegments: 2, creaseAngle: 50 } );
	const g2 = createPlateGeometry( body, { thickness: depth - 2 * RACK.saddleInset, bevel: 0.001, bevelSegments: 1, creaseAngle: 50 } );
	return mergeAll( [ g1, g2 ] );

};

function endPlateShape() {

	const d = RACK.trayDepth / 2, h = RACK.endPlate, t = RACK.sheet, c = 0.012;
	return shapeOf( [ V( - d, - t ), V( d, - t ), V( d, h - c ), V( d - c, h ), V( - d + c, h ), V( - d, h - c ) ].map( ( p ) => new THREE.Vector2( p.x, p.y ) ) );

}

/** Geometry for one tier, by slot, in tray-local space. Cached (both tiers share it). */
let TIER_CACHE = null;
function tierParts() {

	if ( TIER_CACHE ) return TIER_CACHE;
	const t = RACK.sheet, L = RACK.length, D = RACK.trayDepth;
	const trays = [], plastic = [], rubber = [], frame = [], hardware = [];

	// pan: floor, two straight lips, two end plates, two mat rails
	trays.push( createBevelBoxGeometry( { width: L - 2 * t, height: t, depth: D - 2 * t, radius: 0.0008 } ).translate( 0, - t / 2, 0 ) );
	for ( const sz of [ 1, - 1 ] ) {

		const lip = createPlateGeometry( lipShape(), { thickness: t, bevel: 0.0008, bevelSegments: 2, curveSegments: 16 } );
		lip.translate( 0, 0, sz * ( D / 2 - t / 2 ) );
		trays.push( lip );
		trays.push( createBevelBoxGeometry( { width: L - 2 * t - 0.01, height: 0.010, depth: 0.007, radius: 0.0012 } ).translate( 0, 0.005, sz * RACK.railZ ) );

	}

	for ( const sx of [ 1, - 1 ] ) {

		const e = createPlateGeometry( endPlateShape(), { thickness: t, bevel: 0.0008, bevelSegments: 2 } );
		e.rotateY( Math.PI / 2 ).translate( sx * ( L / 2 - t / 2 ), 0, 0 );
		trays.push( e );

	}

	// saddles: 10 front + 10 back cradles
	const zc = ( RACK.saddleZ[ 0 ] + RACK.saddleZ[ 1 ] ) / 2;
	const sad = saddleGeom();
	for ( let i = 0; i < RACK.saddles; i ++ ) for ( const sz of [ 1, - 1 ] ) plastic.push( sad.clone().translate( saddleX( i ), 0, sz * zc ) );
	sad.dispose();

	// rubber mat strip
	rubber.push( createBevelBoxGeometry( { width: L - 2 * t - 0.03, height: 0.004, depth: 2 * RACK.matHalf, radius: 0.0012 } ).translate( 0, 0.002, 0 ) );

	// arms under the tray at each stand (capped ends) + bolts through floor and arm
	const ah = RACK.arm.h, aw = RACK.arm.w;
	const armY = - t - ah / 2;
	for ( const sx of [ 1, - 1 ] ) {

		for ( const bz of [ - 0.105, 0.105 ] ) {

			// carriage-bolt dome on the floor sits under the saddles; nut + washer under the arm
			hardware.push( createHexNutGeometry( { acrossFlats: 9 / 16 * INCH, height: 21 / 64 * INCH, boreRadius: 0.0045 } ).rotateX( Math.PI ).translate( sx * RACK.standX, - t - ah - 0.0015, bz ) );
			hardware.push( createWasherGeometry( { outerDiameter: 0.8125 * INCH, innerDiameter: 0.40625 * INCH, thickness: 0.0015 } ).rotateX( Math.PI ).translate( sx * RACK.standX, - t - ah, bz ) );

		}

	}

	TIER_CACHE = { trays, plastic, rubber, frame, hardware, armY };
	return TIER_CACHE;

}

// ---- stands (root space) -----------------------------------------------------------------------
function tube( points, o ) {

	return createSweptTubeGeometry( { points, width: o.w, depth: o.d, radius: 2 * 0.1196 * INCH, cornerSegments: 4, side: V( 1, 0, 0 ), ...o } );

}

function standParts( M ) {

	const frame = [], plastic = [], rubber = [], hardware = [];
	const { upper, lower } = M;
	const t = RACK.sheet, ah = RACK.arm.h;
	const up = ( m ) => V( 0, 1, 0 ).transformDirection( m );
	const at = ( m, y, z ) => V( 0, y, z ).applyMatrix4( m );
	const nU = up( upper ), nL = up( lower );
	const armBottom = - t - ah;
	const footTop = RACK.foot.pad + RACK.foot.t;
	const fz = RACK.footZ;

	for ( const sx of [ 1, - 1 ] ) {

		const X = sx * RACK.standX;
		const xs = ( p ) => p.clone().setX( X );

		// arms: upper (capped both ends), lower (front capped, back buried in the rear post)
		const aU0 = at( upper, - t - ah / 2, - 0.168 ), aU1 = at( upper, - t - ah / 2, 0.168 );
		frame.push( tube( [ xs( aU0 ), xs( aU1 ) ], { w: RACK.arm.w, d: ah, side: V( 1, 0, 0 ) } ) );
		// lower arm runs back until its axis meets the rear post axis (z = -footZ)
		const dirL = V( 0, 0, - 1 ).transformDirection( lower );
		const aL0 = at( lower, - t - ah / 2, 0.168 );
		const k = ( - fz - aL0.z ) / dirL.z;
		const aL1 = aL0.clone().addScaledVector( dirL, k );
		frame.push( tube( [ xs( aL0 ), xs( aL1 ) ], { w: RACK.arm.w, d: ah } ) );
		// arm end caps (plastic): front of both arms, back of the upper arm
		for ( const [ p, d ] of [ [ aU0, V( 0, 0, - 1 ).transformDirection( upper ) ], [ aU1, V( 0, 0, 1 ).transformDirection( upper ) ], [ aL0, V( 0, 0, 1 ).transformDirection( lower ) ] ] ) {

			const cap = createEndCapGeometry( { width: RACK.arm.w, depth: ah, radius: 0.004, thickness: 0.004, plug: 0.01 } );
			const q = new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), d );
			cap.applyMatrix4( new THREE.Matrix4().compose( xs( p ), q, V( 1, 1, 1 ) ) );
			plastic.push( cap );

		}

		// rear post: vertical from the rear foot, bends forward to the upper arm's underside
		const postTop = at( upper, armBottom, - 0.03 ).setX( X );
		const knee = V( X, 0.52, - fz );
		const rp = bentPath( [ V( X, footTop, - fz ), knee, postTop ], 0.15, 14 );
		frame.push( tube( rp, { w: RACK.post.w, d: RACK.post.d, cutEnd: { point: postTop, normal: nU } } ) );

		// front leg: vertical from the front foot, sweeps back to the lower arm's underside
		const legTop = at( lower, armBottom, - 0.02 ).setX( X );
		const lp = bentPath( [ V( X, footTop, fz ), V( X, 0.15, fz ), legTop ], 0.24, 16 );
		frame.push( tube( lp, { w: RACK.post.w, d: RACK.post.d, cutEnd: { point: legTop, normal: nL } } ) );

		// diagonal brace front leg (low) -> rear post (mid), ends buried in both tubes
		frame.push( tube( [ V( X, 0.085, fz ), V( X, 0.30, - fz ) ], { w: RACK.brace, d: RACK.brace } ) );

		// foot plates + rubber pads + anchor bolts
		for ( const z of [ fz, - fz ] ) {

			frame.push( createBevelBoxGeometry( { width: RACK.foot.x, height: RACK.foot.t, depth: RACK.foot.z, radius: 0.0025 } ).translate( X, RACK.foot.pad + RACK.foot.t / 2, z ) );
			rubber.push( createBevelBoxGeometry( { width: RACK.foot.x - 0.004, height: RACK.foot.pad, depth: RACK.foot.z - 0.004, radius: 0.0015 } ).translate( X, RACK.foot.pad / 2, z ) );
			for ( const bz of [ - 1, 1 ] ) {

				hardware.push( createHexBoltHeadGeometry( { acrossFlats: 9 / 16 * INCH, height: 15 / 64 * INCH } ).translate( X, footTop, z + bz * 0.0515 ) );

			}

		}

	}

	return { frame, plastic, rubber, hardware };

}

// ---- assembly ---------------------------------------------------------------------------------
let FRAME_CACHE = null;
/** Whole rack frame merged per slot in root space (cached): 6 meshes. */
function frameGeometry() {

	if ( FRAME_CACHE ) return FRAME_CACHE;
	const M = tierMatrices();
	const P = tierParts();
	const slots = { trays: [], plastic: [], rubber: [], mat: [], frame: [], hardware: [] };
	for ( const m of [ M.upper, M.lower ] ) {

		for ( const g of P.trays ) slots.trays.push( g.clone().applyMatrix4( m ) );
		for ( const g of P.plastic ) slots.plastic.push( g.clone().applyMatrix4( m ) );
		for ( const g of P.rubber ) slots.mat.push( g.clone().applyMatrix4( m ) );
		for ( const g of P.hardware ) slots.hardware.push( g.clone().applyMatrix4( m ) );

	}

	const S = standParts( M );
	for ( const k of [ 'frame', 'plastic', 'rubber', 'hardware' ] ) slots[ k ].push( ...S[ k ] );
	const out = {};
	for ( const [ k, list ] of Object.entries( slots ) ) if ( list.length ) out[ k ] = mergeAll( list, `rack-${k}` );
	FRAME_CACHE = { geoms: out, M };
	return FRAME_CACHE;

}

const SLOT_OF = { trays: 'trays', plastic: 'plastic', rubber: 'rubber', mat: 'mat', frame: 'frame', hardware: 'hardware' };
const TAG_OPTS = { mat: { seed: 3 } };

function frameMeshes( parent ) {

	const { geoms } = frameGeometry();
	for ( const [ k, g ] of Object.entries( geoms ) ) {

		const m = new THREE.Mesh( g );
		m.name = `rack-${k}`;
		finishTag( m, SLOT_OF[ k ], TAG_OPTS[ k ] ?? {} );
		parent.add( m );

	}

}

/** Saddle anchors: 20 entries, upper tier first, left to right. */
function saddleAnchors( M ) {

	const list = [];
	const tiers = [ [ 'upper', M.upper ], [ 'lower', M.lower ] ];
	tiers.forEach( ( [ tier, m ], ti ) => {

		const q = new THREE.Quaternion().setFromRotationMatrix( m );
		const normal = V( 0, 1, 0 ).applyQuaternion( q );
		const axis = V( 0, 0, 1 ).applyQuaternion( q ); // dumbbell axis (+X end face points this way: front)
		const rq = q.clone().multiply( new THREE.Quaternion().setFromAxisAngle( V( 0, 1, 0 ), - Math.PI / 2 ) );
		for ( let i = 0; i < RACK.saddles; i ++ ) {

			const contact = V( saddleX( i ), RACK.saddleFloor, 0 ).applyMatrix4( m );
			list.push( {
				name: `${tier}-${i + 1}`, tier, order: i, index: ti * RACK.saddles + i,
				pair: Math.floor( i / 2 ), side: i % 2 ? 'right' : 'left',
				contact, // lowest point of the cradle arc, midway between the front and back saddles
				normal, // tray normal at the contact: handle centre = contact + normal * headRadius
				axis, // dumbbell axis direction when racked (its +X end faces the front)
				quaternion: rq, // orientation of a racked dumbbell's own frame (axis X, numbers up Y)
				contactFront: V( saddleX( i ), RACK.saddleFloor, ( RACK.saddleZ[ 0 ] + RACK.saddleZ[ 1 ] ) / 2 ).applyMatrix4( m ),
				contactBack: V( saddleX( i ), RACK.saddleFloor, - ( RACK.saddleZ[ 0 ] + RACK.saddleZ[ 1 ] ) / 2 ).applyMatrix4( m ),
				saddleSpan: RACK.saddleZ.slice(), maxHeadDiameter: 0.204,
				handleCentre: null, matrix: null, loaded: null,
			} );

		}

	} );
	return list;

}

/** Matrix (rack space) of the handle centre of a dumbbell racked in saddle `s`. */
export function saddleMatrix( s, weight, units = 'lb' ) {

	const R = dumbbellSpec( weight, units ).headRadius;
	const p = s.contact.clone().addScaledVector( s.normal, R );
	return new THREE.Matrix4().compose( p, s.quaternion, V( 1, 1, 1 ) );

}

/** Resolve a load option to { units, sizes[20 or fewer, saddle order] }. */
export function resolveLoad( load, pairs = true ) {

	let units = 'lb', list = [];
	if ( Array.isArray( load ) ) list = load.slice();
	else if ( typeof load === 'string' && LOADS[ load ] ) {

		list = LOADS[ load ];
		if ( load.startsWith( 'kg' ) ) units = 'kg';

	} else if ( typeof load === 'string' && /^(lb|kg)\s*:/.test( load ) ) {

		units = load.slice( 0, 2 );
		list = load.split( ':' )[ 1 ].split( ',' ).map( Number ).filter( Number.isFinite );

	} else if ( typeof load === 'string' && load.trim().startsWith( '[' ) ) list = JSON.parse( load );
	if ( list.length && typeof list[ 0 ] === 'object' ) {

		units = list[ 0 ].units ?? units;
		list = list.map( ( o ) => o.weight );

	}

	list = list.slice().sort( ( a, b ) => a - b );
	const singles = pairs ? list.flatMap( ( w ) => [ w, w ] ) : list;
	return { units, sizes: singles.slice( 0, 2 * RACK.saddles ) };

}

export function build( options = {} ) {

	const root = new THREE.Group();
	root.name = 'dumbbell-rack';
	frameMeshes( root );
	const { M } = frameGeometry();
	const saddles = saddleAnchors( M );

	const { units, sizes } = resolveLoad( options.load ?? 'lb-5-50', options.pairs !== false );
	const detail = [ 'low', 'far' ].includes( options.detail ) ? options.detail : 'high';
	const mats = [];
	sizes.forEach( ( w, i ) => {

		const s = saddles[ i ];
		const m = saddleMatrix( s, w, units );
		s.loaded = { weight: dumbbellSpec( w, units ).weight, units };
		s.matrix = m;
		s.handleCentre = V().setFromMatrixPosition( m );
		mats.push( m );

	} );

	let dbDraws = 0;
	if ( sizes.length ) {

		if ( options.instanced === false ) {

			sizes.forEach( ( w, i ) => {

				const b = createDumbbellBody( w, units, detail );
				mats[ i ].decompose( b.position, b.quaternion, b.scale );
				root.add( b );
				dbDraws += 4;

			} );

		} else {

			const g = buildDumbbellInstances( sizes, mats, { units, detail } );
			root.add( g );
			dbDraws = g.userData.instancing.draws;

		}

	}

	root.userData.anchors = {
		saddles,
		saddleMatrix: ( name, weight, u = 'lb' ) => saddleMatrix( saddles.find( ( s ) => s.name === name ), weight, u ),
	};
	root.userData.dims = {
		width: RACK.length, depth: RACK.depth, height: RACK.height,
		tiltDeg: THREE.MathUtils.radToDeg( RACK.tilt ), pitch: RACK.pitch, trayDepth: RACK.trayDepth,
		capacityPerTierLb: 1400, load: { units, sizes },
	};
	root.userData.instancing = { frameDraws: Object.keys( frameGeometry().geoms ).length, dumbbellDraws: dbDraws };
	root.userData.setHeadColor = ( c ) => applyFinish( root, { heads: { color: HEAD_COLORS[ c ] ?? c } } );
	return initFinish( root, meta, finishWithHeadColor( options.finish, options.headColor ) );

}

/**
 * Many racks for a scene: rack frame parts as InstancedMeshes (one per slot) + every racked
 * dumbbell through the dumbbell instancing helper. Draw calls = 6 + 4 x distinct sizes.
 * @param {THREE.Matrix4[]} transforms  rack placements (rack origin = floor centre)
 * @param {object} [o] load (one load for all, or an array, one per rack), finish, headColor, detail
 */
export function createRackInstances( transforms, o = {} ) {

	const root = new THREE.Group();
	root.name = 'dumbbell-rack-instances';
	const { geoms, M } = frameGeometry();
	for ( const [ k, g ] of Object.entries( geoms ) ) {

		const im = new THREE.InstancedMesh( g, undefined, transforms.length );
		transforms.forEach( ( t, i ) => im.setMatrixAt( i, t ) );
		im.instanceMatrix.needsUpdate = true;
		im.computeBoundingSphere();
		im.name = `rack-${k}-x${transforms.length}`;
		finishTag( im, SLOT_OF[ k ], TAG_OPTS[ k ] ?? {} );
		root.add( im );

	}

	const saddles = saddleAnchors( M );
	const allSizes = [], allMats = [];
	let units = 'lb';
	transforms.forEach( ( t, r ) => {

		const load = Array.isArray( o.load ) && typeof o.load[ 0 ] !== 'number' ? o.load[ r ] : o.load ?? 'lb-5-50';
		const L = resolveLoad( load );
		units = L.units;
		L.sizes.forEach( ( w, i ) => {

			allSizes.push( { weight: w, units: L.units } );
			allMats.push( t.clone().multiply( saddleMatrix( saddles[ i ], w, L.units ) ) );

		} );

	} );
	if ( allSizes.length ) root.add( buildDumbbellInstances( allSizes, allMats, { units, detail: o.detail ?? 'high' } ) );
	let draws = 0, tris = 0;
	root.traverse( ( x ) => {

		if ( x.isInstancedMesh ) {

			draws ++;
			tris += ( x.geometry.index.count / 3 ) * x.count;

		}

	} );
	root.userData.instancing = { racks: transforms.length, dumbbells: allSizes.length, draws, tris };
	return initFinish( root, meta, finishWithHeadColor( o.finish, o.headColor ) );

}
