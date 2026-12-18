// Bumper plate "toaster" rack (`bumper-rack`), commercial horizontal-rack style: a low welded
// trolley, two 2 in rails between two 3 in square end blocks, six A-frame rod dividers forming five
// graded slots, rubber feet, an L handle with a bright grip sleeve at one end and two wheels on the
// other block's ends (tilt and roll). 450 mm bumpers stand on their rims across both rails. No brand decal.
//
// build( { load = 'colour', detail = 'high', finish } )
//   load 'empty' | 'colour' (IWF colour bumpers, 3 a slot) | 'black' (black training bumpers, 2 a slot)
//        | 'mixed' (colour 5-15 kg, black 20 / 25 kg)
// Anchors: plateHorns = the five slots ('slot-1' smallest, handle end .. 'slot-5' wheel end), kind
// 'storage', axis +X from the slot's handle-side divider face, centre at the height a 450 mm plate
// rests on the rails; minPlate / maxPlate keep it to 450 mm bumpers (plate-loading.js: 'too-small' /
// 'too-large'). Load with loadOnto( rack, { 'slot-4': [ 20, 20 ] }, { units: 'kg', material: 'bumper' } ).
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { revolveProfile, orientAxis, createBevelBoxGeometry } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { rodGeometry } from './rod.js';
import { loadOnto } from '../_shared/plate-loading.js';

const MM = 0.001;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/** Every dimension (m). SOURCE = published commercial dimensions, else ESTIMATED. */
export const RACK = Object.freeze( ( () => {

	const foot = 30 * MM, block = 76.2 * MM, rail = 50.8 * MM, rod = 16 * MM;
	const yBlock = foot + block / 2; // block centre
	const yRail = foot + block - rail / 2 - 3 * MM; // rail top 3 mm under the block top
	const zRail = 105 * MM;
	const blockLen = 313 * MM; // across; + wheels and bolts = 387 overall (SOURCE)
	// along X: footprint 972 (SOURCE) = handle block outer face .. wheel block outer face
	const xWheelOut = 0.5745 - 24 * MM, xHandleOut = xWheelOut - 0.972;
	const xHandleIn = xHandleOut + block, xWheelIn = xWheelOut - block;
	const R = 0.225, yPlate = yRail + Math.sqrt( ( R + rail / 2 ) ** 2 - zRail ** 2 );
	// six A-frame dividers, five graded slots (handle end smallest), filling the inner span
	const widths = [ 70, 120, 120, 199, 199 ].map( ( w ) => w * MM );
	const clear = ( xWheelIn - xHandleIn - 6 * rod - widths.reduce( ( a, b ) => a + b, 0 ) ) / 2; // end clearance
	const dividers = [];
	let x = xHandleIn + clear + rod / 2;
	dividers.push( x );
	for ( const w of widths ) {

		x += rod / 2 + w + rod / 2;
		dividers.push( x );

	}

	return {
		foot, block, rail, rod, yBlock, yRail, zRail, blockLen, xWheelOut, xHandleOut, xHandleIn, xWheelIn,
		R, yPlate, widths, dividers, clear, apex: 0.286 - rod / 2, height: 0.286, length: 1.149, width: 0.387,
		wheel: { r: 34 * MM, w: 24 * MM }, handle: { r: 12.7 * MM, out: 138 * MM, grip: 110 * MM, gripR: 16 * MM },
	};

} )() );

const LOADS = {
	empty: null,
	colour: { 'slot-1': [ 5, 5, 5, 5 ], 'slot-2': [ 10, 10, 10 ], 'slot-3': [ 15, 15 ], 'slot-4': [ 20, 20, 20 ], 'slot-5': [ 25, 25, 25 ] },
	black: { 'slot-1': [ 5, 5 ], 'slot-2': [ 10, 10 ], 'slot-3': [ 15, 15 ], 'slot-4': [ 20, 20 ], 'slot-5': [ 25, 25 ] },
};

function box( cx, cy, cz, w, h, d, r ) {

	return createBevelBoxGeometry( { width: w, height: h, depth: d, radius: r, segments: 3 } ).translate( cx, cy, cz );

}

/** Solid of revolution about +Z from a CCW (r, z) loop, at (x, y). */
const lathe = ( prof, seg, x = 0, y = 0, axis = 'z' ) => orientAxis( revolveProfile( prof, { segments: seg, closed: true, creaseAngle: 35 } ), axis ).translate( x, y, 0 );

function frameGeometry( det ) {

	const K = RACK;
	const parts = [];
	const radial = det.radial;
	// rails (open-ended into the blocks)
	for ( const z of [ - K.zRail, K.zRail ] ) parts.push( rodGeometry( [ V( K.xHandleIn - 4 * MM, K.yRail, z ), V( K.xWheelIn + 4 * MM, K.yRail, z ) ], { radius: K.rail / 2, radial: radial * 2, caps: 'none' } ) );
	// end blocks (3 in square tube)
	for ( const x of [ K.xHandleOut + K.block / 2, K.xWheelOut - K.block / 2 ] ) parts.push( box( x, K.yBlock, 0, K.block, K.block, K.blockLen, 4 * MM ) );
	// A-frame dividers across both rails: legs from the rail tops to a rounded apex
	const yLeg = K.yRail + K.rail / 2 - 3 * MM;
	// the corner point sits above the apex so the 22 mm fillet's top reaches it
	const bend = 22 * MM, half = Math.atan2( K.zRail, K.apex - yLeg );
	const yTop = K.apex + bend / Math.sin( half ) - bend;
	for ( const x of K.dividers ) parts.push( rodGeometry( [ V( x, yLeg, - K.zRail ), V( x, yTop, 0 ), V( x, yLeg, K.zRail ) ], { radius: K.rod / 2, bend, radial, caps: 'none' } ) );
	// L handle: out of the handle block's outer face near the back, along Z to the front
	const H = K.handle, yH = K.yBlock - 6 * MM;
	const hx = K.xHandleOut - H.out;
	parts.push( rodGeometry( [ V( K.xHandleOut + 2 * MM, yH, - 0.075 ), V( hx, yH, - 0.075 ), V( hx, yH, 0.150 - H.grip ) ], { radius: H.r, bend: 30 * MM, radial, caps: 'none' } ) );
	return mergeAll( parts, 'bumper-rack-frame' );

}

function trimGeometry( det ) {

	const K = RACK;
	const plastic = [], rubber = [], metal = [], hardware = [];
	// square end caps on the block ends, dome plugs on the block tops
	for ( const x of [ K.xHandleOut + K.block / 2, K.xWheelOut - K.block / 2 ] ) for ( const s of [ - 1, 1 ] ) plastic.push( box( x, K.yBlock, s * ( K.blockLen / 2 + 1.5 * MM ), K.block - 2 * MM, K.block - 2 * MM, 5 * MM, 1.5 * MM ) );
	for ( const [ x, z ] of [ [ K.xHandleOut + K.block / 2, - 0.045 ], [ K.xHandleOut + K.block / 2, 0.045 ], [ K.xWheelOut - K.block / 2, - 0.045 ], [ K.xWheelOut - K.block / 2, 0.045 ] ] ) {

		const d = lathe( [ [ 0, 0 ], [ 14.5 * MM, 0 ], [ 14.5 * MM, 1.8 * MM ], [ 13 * MM, 4.2 * MM ], [ 8 * MM, 6 * MM ], [ 0, 6.5 * MM ] ], det.small, 0, 0, 'y' );
		plastic.push( d.translate( x, K.foot + K.block - 0.5 * MM, z ) );

	}

	// rubber feet under both blocks
	for ( const x of [ K.xHandleOut + K.block / 2, K.xWheelOut - K.block / 2 ] ) for ( const s of [ - 1, 1 ] ) rubber.push( box( x, K.foot / 2 + 0.5 * MM, s * 0.115, 62 * MM, K.foot + 1 * MM, 62 * MM, 3 * MM ) );
	// wheels on the wheel block's ends (axis along Z), just off the floor
	const W = K.wheel, xw = K.xWheelOut - 10 * MM, yw = W.r + 6 * MM;
	for ( const s of [ - 1, 1 ] ) {

		const z0 = K.blockLen / 2 + 3 * MM;
		const tyre = lathe( [ [ 10 * MM, z0 ], [ W.r - 3 * MM, z0 ], [ W.r, z0 + 3 * MM ], [ W.r, z0 + W.w - 3 * MM ], [ W.r - 3 * MM, z0 + W.w ], [ 10 * MM, z0 + W.w ] ], det.seg );
		const hub = lathe( [ [ 0, z0 - 3 * MM ], [ 14 * MM, z0 - 3 * MM ], [ 14 * MM, z0 + W.w + 1.5 * MM ], [ 0, z0 + W.w + 1.5 * MM ] ], det.small );
		const bolt = lathe( [ [ 0, z0 + W.w + 1.5 * MM ], [ 9 * MM, z0 + W.w + 1.5 * MM ], [ 9 * MM, z0 + W.w + 7 * MM ], [ 7.5 * MM, z0 + W.w + 8.5 * MM ], [ 0, z0 + W.w + 8.5 * MM ] ], 6 ); // hex head
		for ( const g of [ tyre, hub, bolt ] ) {

			g.translate( xw, yw, 0 );
			if ( s < 0 ) g.scale( 1, 1, - 1 ); // mirrored to -Z (normals follow; winding fixed below)

		}

		rubber.push( flipIfNeeded( tyre, s ) );
		metal.push( flipIfNeeded( hub, s ) );
		hardware.push( flipIfNeeded( bolt, s ) );

	}

	// grip sleeve + end cap on the handle's free end
	const H = K.handle, yH = K.yBlock - 6 * MM, hx = K.xHandleOut - H.out;
	const zg0 = 0.150 - H.grip - 4 * MM;
	metal.push( lathe( [ [ H.r + 0.2 * MM, zg0 ], [ H.gripR - 1 * MM, zg0 ], [ H.gripR, zg0 + 1 * MM ], [ H.gripR, 0.150 - 1.5 * MM ], [ H.gripR - 1.5 * MM, 0.150 ], [ H.r + 0.2 * MM, 0.150 ] ], det.seg, hx, yH ) );
	plastic.push( lathe( [ [ 0, 0.150 - 0.5 * MM ], [ H.gripR - 2 * MM, 0.150 - 0.5 * MM ], [ H.gripR - 2.5 * MM, 0.150 + 2 * MM ], [ 0, 0.150 + 2.5 * MM ] ], det.seg, hx, yH ) );
	return { plastic, rubber, metal, hardware };

}

/** A part mirrored to -Z by a negative scale has flipped winding: swap it back. */
function flipIfNeeded( g, s ) {

	if ( s > 0 ) return g;
	const idx = g.index.array;
	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = idx[ i + 1 ];
		idx[ i + 1 ] = idx[ i + 2 ];
		idx[ i + 2 ] = t;

	}

	return g;

}

const DETAIL = { high: { radial: 12, seg: 48, small: 20 }, low: { radial: 8, seg: 24, small: 12 }, far: { radial: 6, seg: 16, small: 8 } };

/** The five slots as plate-loading storage horns (axis +X, at the 450 mm plate's resting centre). */
function slotAnchors() {

	const K = RACK;
	return K.widths.map( ( w, i ) => {

		const x0 = K.dividers[ i ] + K.rod / 2, x1 = K.dividers[ i + 1 ] - K.rod / 2;
		return {
			name: `slot-${i + 1}`, kind: 'storage', start: V( x0, K.yPlate, 0 ), end: V( x1, K.yPlate, 0 ), length: x1 - x0,
			diameter: 0.05, sleeveDiameter: 0, maxPlate: 0.452, minPlate: 0.445, cradle: 'rails',
		};

	} );

}

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high;
	const root = new THREE.Group();
	root.name = 'bumper-rack';
	const add = ( geo, slot, name, o = {} ) => {

		const m = new THREE.Mesh( geo, undefined );
		m.name = name;
		finishTag( m, slot, o );
		root.add( m );
		return m;

	};
	add( frameGeometry( det ), 'frame', 'frame' );
	const T = trimGeometry( det );
	add( mergeAll( T.plastic, 'caps' ), 'plastic', 'caps' );
	add( mergeAll( T.rubber, 'rubber' ), 'rubber', 'feet-wheels' );
	add( mergeAll( T.metal, 'metal' ), 'metal', 'grip-hubs' );
	add( mergeAll( T.hardware, 'bolts' ), 'hardware', 'wheel-bolts' );
	const K = RACK;
	root.userData.dims = { length: K.length, width: K.width, height: K.height, footprint: [ 0.972, 0.387 ], slots: K.widths.map( ( w ) => + ( w * 1000 ).toFixed( 1 ) ), plateCentre: + K.yPlate.toFixed( 4 ) };
	root.userData.anchors = { plateHorns: slotAnchors() };
	initFinish( root, meta, options.finish );

	const load = options.load ?? 'colour';
	if ( load !== 'empty' ) {

		const black = load === 'black';
		const map = LOADS[ black ? 'black' : 'colour' ];
		if ( load === 'mixed' ) {

			loadOnto( root, { 'slot-1': map[ 'slot-1' ], 'slot-2': map[ 'slot-2' ], 'slot-3': map[ 'slot-3' ] }, { units: 'kg', material: 'bumper', detail: options.detail, spin: 'random' } );
			loadOnto( root, { 'slot-4': LOADS.black[ 'slot-4' ], 'slot-5': LOADS.black[ 'slot-5' ] }, { units: 'kg', material: 'bumper-black', detail: options.detail, spin: 'random' } );

		} else loadOnto( root, map, { units: 'kg', material: black ? 'bumper-black' : 'bumper', detail: options.detail, spin: 'random' } );

	}

	return root;

}
