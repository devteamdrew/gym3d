// Olympic bumper plates (`bumper-plates`), kg set 5-25 kg, all 450 mm, 50.4 mm bore, in two styles:
//   style 'color'  colour-coded training / competition bumper
//   style 'black'  black crumb-rubber training bumper
// Numbers only, no brand text.
//
// build( { weight = 20, style = 'color', set = 'off', plateColor = 'auto', detail = 'high', finish } )
//   set 'off'     one plate standing on its rim facing +Z, origin at the floor contact centre
//   set 'lineup'  every size of the style standing in a row, smallest left
//   set 'stack'   every size lying flat, largest at the bottom (the reference stack)
//   set 'bar'     a men's 20 kg bar loaded 25 + 20 + 15 + 10 kg a side, resting on the plates
//   set 'bar-max' the max load per sleeve: 6 x 25 kg a side (414 mm sleeve)
// All plates are instanced (plates.js createBumperInstances: one InstancedMesh per size and part,
// 3 parts: plate, insert, numbers). Loading onto bars / sleeves / horns: plate-loading.js with
// material 'bumper' (colour) or 'bumper-black'.
import * as THREE from 'three';
import meta from './meta.json';
import { initFinish, applyFinish, resetFinish } from '../../core/finish.js';
import { createBumperInstances, stripForeignDefaults, bumperFrame, createBumperLOD, plateMode, PLATE_COLORS, LOD_DISTANCES, BUMPER_FAMILIES } from './plates.js';
import { bumperSpec, bumperEnvelope, snapWeight, KG_SIZES, CODED, STYLES, BUMPER_MATERIALS } from './sizes.js';
import { getBumperGeometry, DETAIL } from './geometry.js';
import { loadOnto, seatOnPlates } from '../_shared/plate-loading.js';
import { build as buildBarbell } from '../olympic-barbell/index.js';

export { createBumperInstances, bumperFrame, createBumperLOD, plateMode, PLATE_COLORS, LOD_DISTANCES, BUMPER_FAMILIES, bumperSpec, bumperEnvelope, snapWeight, KG_SIZES, CODED, STYLES, BUMPER_MATERIALS, getBumperGeometry, DETAIL };

const dimsOf = ( s ) => ( { weight: s.weight, units: 'kg', style: s.style, diameter: s.D, thickness: + s.T.toFixed( 4 ), bore: s.bore, insertDiameter: + ( 2 * s.rInsert ).toFixed( 4 ), source: s.source } );

/**
 * A men's (or women's) bar loaded both sides with `perSide` (weights in kg of `material`, or
 * { weight, units, material } items, loaded in order from the collar out), resting on its largest
 * plates. House presets on the scene root reach the bar and (through its nested finishes) its plates.
 * Used by bumper-plates (set 'bar' / 'bar-max'), change-plates and collars fit scenes.
 */
export function loadedBarScene( { name = 'bumper-plates', perSide, material = 'bumper', detail = 'high', plateColor, finish, variant = 'mens20', meta: m = meta, after } = {} ) {

	const root = new THREE.Group();
	root.name = name;
	const bar = buildBarbell( { variant } );
	const items = perSide.map( ( w ) => ( typeof w === 'object' ? { units: 'kg', ...w } : { weight: w, units: 'kg', material } ) );
	const res = loadOnto( bar, { left: items, right: items }, { units: 'kg', material, detail, plateColor, spin: 'random' } );
	if ( after ) after( bar, res );
	const R = Math.max( ...Object.values( res.results ).flatMap( ( r ) => r.plates.map( ( p ) => p.spec.R ) ) );
	seatOnPlates( bar ); // the bar rests on its largest plates
	bar.userData.finishFollow = ( preset ) => ( preset ? applyFinish( bar, preset ) : resetFinish( bar ) );
	root.add( bar );
	root.userData.load = { perSide: items, total: res.total, rejected: Object.values( res.results ).flatMap( ( r ) => r.rejected ) };
	root.userData.dims = { width: bar.userData.barSpec.length, depth: 2 * R, height: 2 * R };
	root.userData.parts = { bar };
	return initFinish( root, { ...m, finishSlots: {} }, finish );

}

const barScene = ( o, material, perSide ) => loadedBarScene( { perSide, material, detail: o.detail, plateColor: o.plateColor, finish: o.finish } );

export function build( options = {} ) {

	const style = options.style === 'black' ? 'black' : 'color';
	const material = BUMPER_MATERIALS[ style ];
	const detail = DETAIL[ options.detail ] ? options.detail : 'high';
	const o = { ...options, style, material, detail, finish: stripForeignDefaults( options.finish, style, options ) };
	const set = [ 'lineup', 'stack', 'bar', 'bar-max' ].includes( options.set ) ? options.set : 'off';

	if ( set === 'bar' ) return barScene( o, material, [ 25, 20, 15, 10 ] );
	if ( set === 'bar-max' ) {

		// as many 25 kg as the men's sleeve takes (414 mm usable: 6 colour, 4 black)
		const n = Math.floor( ( 0.414 + 1e-6 ) / bumperSpec( 25, 'kg', material ).T );
		return barScene( o, material, Array( n ).fill( 25 ) );

	}

	let weights, mats;
	if ( set === 'lineup' ) {

		const specs = KG_SIZES.map( ( w ) => bumperSpec( w, 'kg', material ) );
		const gap = 0.04, width = specs.reduce( ( a, s ) => a + s.D, 0 ) + gap * ( specs.length - 1 );
		let x = - width / 2;
		weights = KG_SIZES;
		mats = specs.map( ( s, i ) => {

			const m = bumperFrame( new THREE.Vector3( x + s.R, s.R, 0 ), undefined, 0.35 * i );
			x += s.D + gap;
			return m;

		} );

	} else if ( set === 'stack' ) {

		weights = KG_SIZES.slice().reverse(); // 25 at the bottom
		let y = 0;
		mats = weights.map( ( w, i ) => {

			const s = bumperSpec( w, 'kg', material );
			const m = bumperFrame( new THREE.Vector3( 0, y + s.h, 0 ), new THREE.Vector3( 0, 1, 0 ), 0.9 * i + 0.4 );
			y += s.T;
			return m;

		} );

	} else {

		const w = snapWeight( options.weight ?? 20, options.units ?? 'kg' );
		const s = bumperSpec( w, 'kg', material );
		weights = [ w ];
		mats = [ bumperFrame( new THREE.Vector3( 0, s.R, 0 ), undefined, Number( options.spin ) || 0 ) ];

	}

	const root = createBumperInstances( weights, mats, { material, detail, plateColor: o.plateColor, finish: o.finish } );
	root.name = 'bumper-plates';
	const specs = weights.map( ( w ) => bumperSpec( w, 'kg', material ) );
	root.userData.dims = set === 'off' ? dimsOf( specs[ 0 ] ) : { set, style, sizes: specs.map( dimsOf ) };
	if ( set === 'off' ) root.userData.anchors = { bore: { centre: new THREE.Vector3( 0, specs[ 0 ].R, 0 ), axis: new THREE.Vector3( 0, 0, 1 ), diameter: specs[ 0 ].bore, thickness: specs[ 0 ].T } };
	else root.userData.anchors = {};
	return root;

}
