// Round urethane dumbbells in the style of a commercial round urethane line:
// flat round urethane heads (7 diameter bands, width from real density), recessed centre
// disc, weight number recessed twice on each end face, steel insert ring on the inner face,
// chrome collar flanges and a medium diamond-knurled chrome handle (1-1/4 in up to 100 lb,
// 1-3/8 in above, 6 in between the heads).
//
// build( { weight = 35, units = 'lb', set = false, detail = 'high', headColor, finish } )
//   single: handle axis along X, resting on its heads (origin at floor centre).
//   set: true | 'all' -> every size of `units` in rows; 'heavy' -> only 155-220 lb / 62.5-100 kg, two
//   rows; 'bands' -> first + last size of every head band, one row; [ weights ] -> those, one row.
//   In sets the dumbbells lie with their axis along Z (faces front).
// createDumbbellInstances( sizes, transforms, { units, detail, finish, headColor } ) -> Group of
//   InstancedMeshes (4 per distinct size), transforms = handle-centre frames (axis = local X).
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, applyFinish } from '../../core/finish.js';
import { getDumbbellGeometry, knurlBand } from './geometry.js';
import { dumbbellSpec, snapWeight, LB_SIZES, KG_SIZES, HEAVY_LB_SIZES, HEAVY_KG_SIZES, BANDS } from './sizes.js';

export { dumbbellSpec, snapWeight, LB_SIZES, KG_SIZES, HEAVY_LB_SIZES, HEAVY_KG_SIZES, BANDS, getDumbbellGeometry };

/** Head colour presets (the `heads` slot is urethane; numbers stay white). */
export const HEAD_COLORS = { black: '#141517', grey: '#4a4d52', red: '#8e1a1e', blue: '#1d3c80' };

/** Parts of one dumbbell: finish slot + geometry key. Shared by build() and the instancing helper. */
export const PARTS = [ 'heads', 'numbers', 'inserts', 'handle' ];

function tagPart( mesh, part, spec ) {

	if ( part === 'heads' ) return finishTag( mesh, 'heads', { params: { peel: 0.12, peelScale: 2600, sheen: 0.22 } } ); // cast urethane: satin, no orange peel
	if ( part === 'numbers' ) return finishTag( mesh, 'numbers' );
	if ( part === 'inserts' ) return finishTag( mesh, 'inserts', { family: 'turned', params: { axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ] } } );
	// knurl: cheap normal-map knurl (createKnurlMaterial), one material per handle diameter
	return finishTag( mesh, 'metal', { family: 'knurl', params: { radius: + spec.handleRadius.toFixed( 6 ), axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ], bands: [ knurlBand( spec ).map( ( v ) => + v.toFixed( 5 ) ) ], density: 1.15, sharpness: 0.75 } } );

}

/**
 * One dumbbell body (4 meshes on cached geometry), handle centre at the group origin, axis X.
 * Not finished: the caller's root runs initFinish (so a rack shares one material per slot).
 */
export function createDumbbellBody( weight, units = 'lb', detail = 'high' ) {

	const G = getDumbbellGeometry( weight, units, detail );
	const body = new THREE.Group();
	body.name = `dumbbell-${G.spec.label}${units}`;
	for ( const part of PARTS ) {

		const m = new THREE.Mesh( G[ part ] );
		m.name = `${part}-${G.spec.key}`;
		tagPart( m, part, G.spec );
		body.add( m );

	}

	body.userData.spec = G.spec;
	body.userData.instancing = { key: `${G.spec.key}|${detail}`, weight: G.spec.weight, units, detail, parts: PARTS, tris: G.tris };
	return body;

}

const dimsOf = ( s ) => ( {
	weight: s.weight, units: s.units, massKg: + s.massKg.toFixed( 3 ), band: s.band,
	headDiameter: s.headDiameter, headWidth: + s.headWidth.toFixed( 5 ),
	handleLength: s.handleLength, handleDiameter: + s.handleDiameter.toFixed( 5 ),
	overallLength: + s.overallLength.toFixed( 5 ),
} );

/** Combine options.finish with options.headColor into one finish spec. */
export function finishWithHeadColor( finish, headColor ) {

	if ( ! headColor || headColor === 'default' ) return finish;
	const heads = { color: HEAD_COLORS[ headColor ] ?? headColor };
	if ( finish == null || finish === '' ) return { heads };
	if ( typeof finish === 'string' ) {

		const t = finish.trim();
		if ( t.startsWith( '{' ) ) return { ...JSON.parse( t ), heads };
		return { preset: t, heads };

	}

	return { ...finish, heads };

}

function layoutSet( root, units, mode, detail ) {

	const list = units === 'kg' ? KG_SIZES : LB_SIZES;
	let rows;
	if ( Array.isArray( mode ) ) rows = [ mode.map( ( w ) => snapWeight( w, units ) ) ];
	else if ( mode === 'heavy' ) {

		const heavy = units === 'kg' ? HEAVY_KG_SIZES : HEAVY_LB_SIZES;
		const n = Math.ceil( heavy.length / 2 );
		rows = [ heavy.slice( 0, n ), heavy.slice( n ) ];

	} else if ( mode === 'bands' ) {

		const byBand = new Map();
		for ( const w of list ) {

			const s = dumbbellSpec( w, units );
			if ( ! byBand.has( s.band ) ) byBand.set( s.band, [] );
			byBand.get( s.band ).push( w );

		}

		const pick = [];
		for ( const ws of byBand.values() ) pick.push( ...new Set( [ ws[ 0 ], ws[ ws.length - 1 ] ] ) );
		rows = [ pick ];

	} else {

		rows = [];
		for ( let i = 0; i < list.length; i += 10 ) rows.push( list.slice( i, i + 10 ) );

	}

	const gap = 0.045;
	let z = 0;
	const items = [];
	rows.forEach( ( row ) => {

		const specs = row.map( ( w ) => dumbbellSpec( w, units ) );
		const width = specs.reduce( ( a, s ) => a + s.headDiameter, 0 ) + gap * ( specs.length - 1 );
		const depth = Math.max( ...specs.map( ( s ) => s.overallLength ) );
		let x = - width / 2;
		specs.forEach( ( s ) => {

			const b = createDumbbellBody( s.weight, units, detail );
			b.rotation.y = - Math.PI / 2; // +X end face turns to +Z (front), numbers upright
			b.position.set( x + s.headRadius, s.headRadius, z );
			root.add( b );
			items.push( b );
			x += s.headDiameter + gap;

		} );
		z -= depth + 0.12;

	} );
	// centre on the floor footprint
	root.updateMatrixWorld( true );
	const box = new THREE.Box3().setFromObject( root );
	const c = box.getCenter( new THREE.Vector3() );
	for ( const b of items ) b.position.x -= c.x, b.position.z -= c.z;
	return items;

}

export function build( options = {} ) {

	const units = options.units === 'kg' ? 'kg' : 'lb';
	const detail = [ 'low', 'far' ].includes( options.detail ) ? options.detail : 'high';
	const root = new THREE.Group();
	root.name = 'dumbbells';
	const setMode = options.set === true || options.set === 'all' ? 'all' : [ 'bands', 'heavy' ].includes( options.set ) || ( Array.isArray( options.set ) && options.set.length ) ? options.set : null;

	if ( setMode ) {

		const items = layoutSet( root, units, setMode, detail );
		root.userData.dims = { set: setMode, units, sizes: items.map( ( b ) => dimsOf( b.userData.spec ) ) };
		root.userData.anchors = {};

	} else {

		const weight = snapWeight( options.weight ?? ( units === 'kg' ? 15 : 35 ), units );
		const body = createDumbbellBody( weight, units, detail );
		const s = body.userData.spec;
		body.position.y = s.headRadius; // resting on both heads
		root.add( body );
		root.userData.dims = dimsOf( s );
		const band = knurlBand( s );
		root.userData.anchors = {
			// handle centre, axis along X; a hand closes around the knurl band
			grip: {
				position: new THREE.Vector3( 0, s.headRadius, 0 ),
				axis: new THREE.Vector3( 1, 0, 0 ),
				radius: s.handleRadius,
				knurl: band,
				clear: [ - ( s.handleLength / 2 - s.insertProud - s.collarLength ), s.handleLength / 2 - s.insertProud - s.collarLength ],
			},
		};
		root.userData.instancing = body.userData.instancing;

	}

	root.userData.setHeadColor = ( c ) => applyFinish( root, { heads: { color: HEAD_COLORS[ c ] ?? c } } );
	return initFinish( root, meta, finishWithHeadColor( options.finish, options.headColor ) );

}

/**
 * Many dumbbells for a scene: one InstancedMesh per (distinct size, part), not yet finished
 * (for hosts like the rack that run initFinish on their own root).
 * @param {Array<number|{weight:number,units?:string}>} sizes  one entry per dumbbell
 * @param {THREE.Matrix4[]} transforms  handle-centre frames (dumbbell axis = local X, numbers upright = local Y)
 * @param {object} [o] units ('lb'), detail ('high'|'low')
 */
export function buildDumbbellInstances( sizes, transforms, o = {} ) {

	const root = new THREE.Group();
	root.name = 'dumbbell-instances';
	const groups = new Map();
	sizes.forEach( ( item, i ) => {

		const w = typeof item === 'object' ? item.weight : item;
		const u = ( typeof item === 'object' && item.units ) || o.units || 'lb';
		const s = dumbbellSpec( w, u );
		if ( ! groups.has( s.key ) ) groups.set( s.key, { w: s.weight, u, mats: [] } );
		groups.get( s.key ).mats.push( transforms[ i ] );

	} );

	let tris = 0, draws = 0;
	for ( const { w, u, mats } of groups.values() ) {

		const G = getDumbbellGeometry( w, u, o.detail ?? 'high' );
		for ( const part of PARTS ) {

			const im = new THREE.InstancedMesh( G[ part ], undefined, mats.length );
			im.name = `${part}-${G.spec.key}-x${mats.length}`;
			mats.forEach( ( m, k ) => im.setMatrixAt( k, m ) );
			im.instanceMatrix.needsUpdate = true;
			im.computeBoundingSphere();
			tagPart( im, part, G.spec );
			root.add( im );
			draws ++;
			tris += ( G[ part ].index.count / 3 ) * mats.length;

		}

	}

	root.userData.instancing = { draws, instances: sizes.length, tris, sizes: [ ...groups.keys() ] };
	return root;

}

/**
 * Same as buildDumbbellInstances, finished with the dumbbells' own finish slots.
 * @param {object} [o] units, detail, finish, headColor
 * @returns {THREE.Group} userData.instancing = { draws, instances, tris, sizes }
 */
export function createDumbbellInstances( sizes, transforms, o = {} ) {

	const root = buildDumbbellInstances( sizes, transforms, o );
	return initFinish( root, meta, finishWithHeadColor( o.finish, o.headColor ) );

}
