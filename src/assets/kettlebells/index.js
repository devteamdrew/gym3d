// Competition kettlebells (`kettlebells`), 8-48 kg, every weight the same size (280 mm tall,
// 208 mm body, 33 mm handle), in two styles:
//   style 'color'  colour style: whole body powder-coated in the colour coded to its weight,
//                  horn roots painted to 213 mm, bare stainless handle above, printed white numeral
//   style 'black'  black style: black cast iron body and handle, a colour band on each horn
// Numbers only, no brand text.
//
// build( { weight = 24, style = 'color', set = 'off', bodyColor = 'auto', detail = 'high', finish } )
//   set 'off'    one bell, base centre at the origin, numeral facing +Z
//   set 'lineup' every weight in a row, 8 kg on the left
//   set 'pair'   two bells of `weight` side by side (double-bell work)
// Instanced: bells.js createKettlebellInstances (one InstancedMesh per part for all bells + one per
// numeral), with LODs (createKettlebellLOD). Racks: kettlebell-rack loads them on its shelves.
import * as THREE from 'three';
import { createKettlebellInstances, createKettlebellLOD, kettlebellFrame, bodyMode, baseSlots, BODY_COLORS, LOD_DISTANCES } from './bells.js';
import { kettlebellSpec, snapWeight, KG_SIZES, CODED, KB, STYLES, yCentre, hornX, barY } from './sizes.js';
import { getKettlebellGeometry, DETAIL } from './geometry.js';

export { createKettlebellInstances, createKettlebellLOD, kettlebellFrame, bodyMode, BODY_COLORS, LOD_DISTANCES, kettlebellSpec, snapWeight, KG_SIZES, CODED, KB, STYLES, getKettlebellGeometry, DETAIL };

const dimsOf = ( s ) => ( { weight: s.weight, units: 'kg', height: s.height, width: s.width, baseDiameter: s.baseDiameter, handleDiameter: s.handleDiameter, window: s.window, handleWidth: + s.handleWidth.toFixed( 4 ), colour: s.coded } );

/** Anchors of one bell in its own frame: base pad (what it stands on) and the grip (top bar). */
export function bellAnchors() {

	return {
		base: { centre: new THREE.Vector3( 0, 0, 0 ), radius: KB.baseR, normal: new THREE.Vector3( 0, - 1, 0 ) },
		grip: { position: new THREE.Vector3( 0, barY(), 0 ), axis: new THREE.Vector3( 1, 0, 0 ), radius: KB.barR, span: [ - ( hornX() - KB.bend ), hornX() - KB.bend ] },
		sphere: { centre: new THREE.Vector3( 0, yCentre(), 0 ), radius: KB.R },
	};

}

const same = ( a, b ) => !! a && !! b && typeof a === 'object' && a.type === b.type && String( a.color ).toLowerCase() === String( b.color ).toLowerCase();

/**
 * The viewer rebuilds with getFinish( old ) (preset hidden): re-expose the preset, and drop slots
 * that still hold the OTHER style's (or another body colour's) defaults, so the new build gets its own.
 */
export function carryFinish( finish, style, o = {} ) {

	if ( ! finish || typeof finish !== 'object' ) return finish;
	const others = [ 'color', 'black' ].flatMap( ( st ) => [ undefined, 'coded', ...Object.keys( BODY_COLORS ) ].map( ( bc ) => baseSlots( st, { bodyColor: bc } ) ) );
	const own = baseSlots( style, o );
	const out = {};
	for ( const [ k, v ] of Object.entries( finish ) ) if ( same( v, own[ k ] ) || ! others.some( ( b ) => same( v, b[ k ] ) ) ) out[ k ] = v;
	if ( finish.preset ) out.preset = finish.preset;
	return out;

}

export function build( options = {} ) {

	const style = options.style === 'black' ? 'black' : 'color';
	const detail = DETAIL[ options.detail ] ? options.detail : 'high';
	const set = [ 'lineup', 'pair' ].includes( options.set ) ? options.set : 'off';
	const w = snapWeight( options.weight ?? 24 );
	let weights, mats;
	if ( set === 'lineup' ) {

		const pitch = 2 * KB.R + 0.04, x0 = - ( ( KG_SIZES.length - 1 ) * pitch ) / 2;
		weights = KG_SIZES;
		mats = KG_SIZES.map( ( _, i ) => kettlebellFrame( new THREE.Vector3( x0 + i * pitch, 0, 0 ) ) );

	} else if ( set === 'pair' ) {

		weights = [ w, w ];
		mats = [ - 1, 1 ].map( ( s ) => kettlebellFrame( new THREE.Vector3( s * ( KB.R + 0.012 ), 0, 0 ), - s * 0.12 ) );

	} else {

		weights = [ w ];
		mats = [ kettlebellFrame( new THREE.Vector3(), 0 ) ];

	}

	const finish = carryFinish( options.finish, style, options );
	const root = createKettlebellInstances( weights, mats, { style, detail, bodyColor: options.bodyColor, finish } );
	root.name = 'kettlebells';
	const specs = weights.map( kettlebellSpec );
	root.userData.dims = set === 'off' ? dimsOf( specs[ 0 ] ) : { set, style, sizes: specs.map( dimsOf ) };
	root.userData.anchors = set === 'off' ? bellAnchors() : {};
	return root;

}
