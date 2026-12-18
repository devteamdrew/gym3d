// IWF change plates (`change-plates`), 0.5 / 1 / 1.5 / 2 / 2.5 / 5 kg, rubber-coated steel, 50.4 mm
// bore, colour-through IWF colours (0.5 white, 1 green, 1.5 yellow, 2 blue, 2.5 red, 5 white), in the
// style of commercial IWF change plates: raised outer lip, recessed field, raised collar ring round
// a rubber-lined bore, printed weight numerals left (upright) and right (turned) on both faces.
// Numbers only, no brand text.
//
// Drawn by the bumper-plates machinery (style 'change', material 'change'): same instancing (one
// InstancedMesh per size and part: plate + numbers), LODs, finish slots and presets (Competition =
// IWF coded) and the plate-loading family 'change'.
//
// build( { weight = 2.5, set = 'off', plateColor = 'auto', detail = 'high', finish } )
//   set 'off'     one plate standing on its rim facing +Z, origin at the floor contact centre
//   set 'lineup'  every size standing in a row, smallest left
//   set 'pairs'   the 6 sizes as stacked pairs lying flat (a change-plate tray, no rack)
//   set 'bar'     a men's bar: 25 + 20 kg bumpers, then 2.5 / 2 / 1.5 / 1 / 0.5 kg change plates, a side
import * as THREE from 'three';
import meta from './meta.json';
import { createBumperInstances, stripForeignDefaults, bumperFrame } from '../bumper-plates/plates.js';
import { loadedBarScene } from '../bumper-plates/index.js';
import { changeSpec, snapChangeWeight, CHANGE_SIZES, CHANGE_CODED } from './sizes.js';

export { changeSpec, snapChangeWeight, CHANGE_SIZES, CHANGE_CODED };

const dimsOf = ( s ) => ( { weight: s.weight, units: 'kg', diameter: s.D, thickness: s.T, bore: s.bore, collarRing: + ( 2 * s.rCol ).toFixed( 4 ), source: s.source } );

export function build( options = {} ) {

	const detail = [ 'high', 'low', 'far' ].includes( options.detail ) ? options.detail : 'high';
	const set = [ 'lineup', 'pairs', 'bar' ].includes( options.set ) ? options.set : 'off';
	const finish = stripForeignDefaults( options.finish, 'change', options );
	if ( set === 'bar' ) {

		const perSide = [ { weight: 25, material: 'bumper' }, { weight: 20, material: 'bumper' }, ...[ 2.5, 2, 1.5, 1, 0.5 ].map( ( w ) => ( { weight: w, material: 'change' } ) ) ];
		return loadedBarScene( { name: 'change-plates', perSide, detail, plateColor: options.plateColor, finish, meta } );

	}

	let weights, mats;
	if ( set === 'lineup' ) {

		const specs = CHANGE_SIZES.map( ( w ) => changeSpec( w ) );
		const gap = 0.03, width = specs.reduce( ( a, s ) => a + s.D, 0 ) + gap * ( specs.length - 1 );
		let x = - width / 2;
		weights = CHANGE_SIZES;
		mats = specs.map( ( s, i ) => {

			const m = bumperFrame( new THREE.Vector3( x + s.R, s.R, 0 ), undefined, 0.3 * i );
			x += s.D + gap;
			return m;

		} );

	} else if ( set === 'pairs' ) {

		// two rows of three stacked pairs, lying flat
		weights = [];
		mats = [];
		CHANGE_SIZES.forEach( ( w, i ) => {

			const s = changeSpec( w );
			const x = ( ( i % 3 ) - 1 ) * 0.25, z = ( Math.floor( i / 3 ) - 0.5 ) * 0.25;
			for ( let k = 0; k < 2; k ++ ) {

				weights.push( w );
				mats.push( bumperFrame( new THREE.Vector3( x, s.h + k * s.T, z ), new THREE.Vector3( 0, 1, 0 ), 0.7 * i + 1.9 * k ) );

			}

		} );

	} else {

		const w = snapChangeWeight( options.weight ?? 2.5, options.units ?? 'kg' );
		const s = changeSpec( w );
		weights = [ w ];
		mats = [ bumperFrame( new THREE.Vector3( 0, s.R, 0 ), undefined, Number( options.spin ) || 0 ) ];

	}

	const root = createBumperInstances( weights, mats, { material: 'change', detail, plateColor: options.plateColor, finish } );
	root.name = 'change-plates';
	const specs = [ ...new Set( weights ) ].map( ( w ) => changeSpec( w ) );
	root.userData.dims = set === 'off' ? dimsOf( specs[ 0 ] ) : { set, sizes: specs.map( dimsOf ) };
	root.userData.anchors = set === 'off' ? { bore: { centre: new THREE.Vector3( 0, specs[ 0 ].R, 0 ), axis: new THREE.Vector3( 0, 0, 1 ), diameter: specs[ 0 ].bore, thickness: specs[ 0 ].T } } : {};
	return root;

}
