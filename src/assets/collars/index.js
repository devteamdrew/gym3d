// Barbell collars (`collars`): spring clip, lever cam-lock clamp (commercial style) and a 2.5 kg
// competition collar, 50 mm Olympic bore. No brand text. Geometry, specs and the finished collar
// group live in collars.js (plate-loading.js imports it: addCollar / loadPlates { collar }).
//
// build( { type = 'leverClamp', set = 'off', open = false, detail = 'high', finish } )
//   set 'off'   one collar: clamps stand on their flat, the spring clip lies flat (as on the real machine)
//   set 'pair'  two collars of the type side by side
//   set 'trio'  the three types in a row (spring, lever clamp, competition)
//   set 'bar'   a men's bar with 25 + 20 + 15 + 10 kg bumpers a side and the collars clamped outside
//               (competition: 25 + 20 kg bumpers + 2.5 / 1.5 kg change plates, the competition load)
import * as THREE from 'three';
import meta from './meta.json';
import { initFinish } from '../../core/finish.js';
import { collarSpec, createCollar, getCollarGeometry, COLLAR_TYPES, DETAIL } from './collars.js';
import { loadedBarScene } from '../bumper-plates/index.js';
import { mountsOf, addCollar } from '../_shared/plate-loading.js';

export { collarSpec, createCollar, getCollarGeometry, COLLAR_TYPES };

/** A collar posed for display: lowest point on the floor, centred in X / Z. */
function posed( type, o, x = 0 ) {

	const g = createCollar( type, { detail: o.detail, open: o.open, own: false } ); // finished by the scene root
	const spec = g.userData.collar.spec;
	const holder = new THREE.Group();
	holder.name = `collar-${spec.type}`;
	if ( spec.type === 'spring' ) g.rotation.x = - Math.PI / 2; // lying flat, axis up
	holder.add( g );
	holder.updateMatrixWorld( true );
	const bb = new THREE.Box3().setFromObject( holder );
	g.position.set( x - ( bb.min.x + bb.max.x ) / 2, - bb.min.y, - ( bb.min.z + bb.max.z ) / 2 );
	holder.userData.box = bb.translate( g.position );
	return { holder, collar: g, spec };

}

/**
 * The viewer rebuilds with getFinish( old ): explicit values for the OLD build's slots only, the preset
 * hidden. Collars of another type have other slots, so make the preset explicit: it then reaches them.
 */
function carryPreset( finish ) {

	if ( ! finish || typeof finish !== 'object' || ! finish.preset ) return finish;
	return { ...finish, preset: finish.preset };

}

export function build( options = {} ) {

	options = { ...options, finish: carryPreset( options.finish ) };
	const spec = collarSpec( options.type ?? 'leverClamp' ) ?? collarSpec( 'leverClamp' );
	const type = spec.type;
	const detail = DETAIL[ options.detail ] ? options.detail : 'high';
	const open = options.open === true || options.open === 'true';
	const set = [ 'pair', 'trio', 'bar' ].includes( options.set ) ? options.set : 'off';

	if ( set === 'bar' ) {

		const comp = type === 'competition';
		const perSide = comp
			? [ { weight: 25, material: 'bumper' }, { weight: 20, material: 'bumper' }, { weight: 2.5, material: 'change' }, { weight: 1.5, material: 'change' } ]
			: [ 25, 20, 15, 10 ];
		const root = loadedBarScene( {
			name: 'collars', perSide, material: 'bumper', detail, finish: options.finish, meta,
			after: ( bar ) => {

				for ( const m of mountsOf( bar ) ) addCollar( m, type, { detail, open } );

			},
		} );
		root.userData.dims = { ...root.userData.dims, collar: type, collarWidth: spec.width };
		return root;

	}

	const root = new THREE.Group();
	root.name = 'collars';
	const types = set === 'trio' ? [ 'spring', 'leverClamp', 'competition' ] : set === 'pair' ? [ type, type ] : [ type ];
	const items = types.map( ( t ) => posed( t, { detail, open } ) );
	// lay out along X with a gap
	const gap = 0.04;
	const widths = items.map( ( it ) => it.holder.userData.box.max.x - it.holder.userData.box.min.x );
	let x = - ( widths.reduce( ( a, w ) => a + w, 0 ) + gap * ( items.length - 1 ) ) / 2;
	items.forEach( ( it, i ) => {

		it.holder.position.x = x + widths[ i ] / 2;
		if ( set === 'pair' && i === 1 ) it.holder.rotation.y = Math.PI; // the pair faces each other, like a left / right sleeve
		x += widths[ i ] + gap;
		root.add( it.holder );

	} );

	const nested = items.map( ( it ) => it.collar );
	root.userData.dims = set === 'off'
		? { type, width: spec.width, bore: spec.bore, massKg: spec.massKg, source: spec.source }
		: { set, types: items.map( ( it ) => ( { type: it.spec.type, width: it.spec.width, bore: it.spec.bore, massKg: it.spec.massKg } ) ) };
	root.userData.anchors = {};
	if ( set === 'off' ) {

		const c = items[ 0 ].collar;
		c.updateMatrixWorld( true );
		const centre = new THREE.Vector3( 0, 0, 0 ).applyMatrix4( c.matrixWorld );
		const axis = new THREE.Vector3( 0, 0, 1 ).transformDirection( c.matrixWorld );
		root.userData.anchors.bore = { centre, axis, diameter: spec.bore, width: spec.width };

	}

	root.userData.collars = nested.map( ( c ) => c.userData.collar );
	return initFinish( root, meta, options.finish );

}
