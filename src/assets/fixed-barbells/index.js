// Fixed (pre-loaded) barbells, 10-45 kg, straight or EZ handle. One parametric asset:
//   build({ weight, type, set, detail, finish })  single barbell / line-up, resting on its heads
//   buildFixedBarbellInstances( items, transforms, o )  many barbells for a rack: one InstancedMesh
//     per (weight, part) + one per handle part; transforms = handle-centre frames (axis = local X).
//     Translation-only frames keep the procedural knurl exact (it is drawn in object space).
// Under the Competition preset the head rings are colour-coded by weight (instance colours).
import * as THREE from 'three';
import { finishTag, initFinish, findPreset, getFinishPreset } from '../../core/finish.js';
import { fixedBarbellSpec, snapWeight, WEIGHTS, HANDLE, RING_CODED } from './sizes.js';
import { getHeadGeometry, getHandleGeometry, headOutline, DETAIL, geometryCacheSize } from './geometry.js';
import meta from './meta.json';

export { fixedBarbellSpec, snapWeight, WEIGHTS, HANDLE, RING_CODED, getHeadGeometry, getHandleGeometry, headOutline, DETAIL, geometryCacheSize };
export { meta };

const HEAD_PARTS = [ 'heads', 'ring', 'numbers' ];

function tag( mesh, part, extra = {} ) {

	if ( part === 'heads' ) return finishTag( mesh, 'heads', { params: { peel: 0.1, peelScale: 2200, sheen: 0.16 } } );
	if ( part === 'ring' ) return finishTag( mesh, 'ring' );
	if ( part === 'numbers' ) return finishTag( mesh, 'numbers' );
	if ( part === 'knurl' ) return finishTag( mesh, 'metal', { family: 'knurl', params: { radius: HANDLE.R + 0.00025, axis: extra.axis, origin: extra.origin, density: 1.05, sharpness: 0.72 } } );
	if ( part === 'straight' ) return finishTag( mesh, 'metal', { family: 'knurl', params: { radius: HANDLE.R, axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ], bands: extra.bands, density: 1.05, sharpness: 0.72 } } );
	return finishTag( mesh, 'metal' );

}

const itemOf = ( it ) => ( typeof it === 'object' ? { weight: snapWeight( it.weight ), type: it.type === 'ez' ? 'ez' : 'straight' } : { weight: snapWeight( it ), type: 'straight' } );

/**
 * Many fixed barbells (not yet finished: hosts run initFinish on their own root, or use
 * createFixedBarbellInstances).
 * @param {Array<number|{weight:number,type?:'straight'|'ez'}>} items
 * @param {THREE.Matrix4[]} transforms handle-centre frames
 * @param {object} [o] detail ('high'|'low'|'far')
 */
export function buildFixedBarbellInstances( items, transforms, o = {} ) {

	const detail = o.detail ?? 'high';
	const root = new THREE.Group();
	root.name = 'fixed-barbell-instances';
	const byWeight = new Map(), byType = new Map();
	items.map( itemOf ).forEach( ( it, i ) => {

		if ( ! byWeight.has( it.weight ) ) byWeight.set( it.weight, [] );
		byWeight.get( it.weight ).push( transforms[ i ] );
		if ( ! byType.has( it.type ) ) byType.set( it.type, [] );
		byType.get( it.type ).push( transforms[ i ] );

	} );

	let tris = 0, draws = 0;
	const add = ( geo, mats, name, part, extra ) => {

		const im = new THREE.InstancedMesh( geo, undefined, mats.length );
		im.name = name;
		mats.forEach( ( m, k ) => im.setMatrixAt( k, m ) );
		im.instanceMatrix.needsUpdate = true;
		im.computeBoundingSphere();
		im.computeBoundingBox();
		tag( im, part, extra );
		root.add( im );
		draws ++;
		tris += ( geo.index.count / 3 ) * mats.length;
		return im;

	};

	for ( const [ w, mats ] of byWeight ) {

		const G = getHeadGeometry( w, detail );
		for ( const part of HEAD_PARTS ) {

			if ( ! G[ part ] ) continue;
			const im = add( G[ part ], mats, `${part}-fb${w}-x${mats.length}`, part );
			im.userData.weight = w;
			if ( part === 'ring' ) for ( let k = 0; k < mats.length; k ++ ) im.setColorAt( k, new THREE.Color( '#ffffff' ) );

		}

	}

	for ( const [ type, mats ] of byType ) {

		const H = getHandleGeometry( type, detail );
		if ( type === 'straight' ) add( H.smooth, mats, `handle-straight-x${mats.length}`, 'straight', { bands: H.bands } );
		else {

			add( H.smooth, mats, `handle-ez-x${mats.length}`, 'smooth' );
			H.knurl.forEach( ( k, i ) => add( k.geo, mats, `knurl-ez-${i ? 'left' : 'right'}-x${mats.length}`, 'knurl', k ) );

		}

	}

	root.userData.instancing = { draws, instances: items.length, tris, weights: [ ...byWeight.keys() ] };
	addPresetHook( root );
	return root;

}

/** Competition: ring instance colours by weight; any other preset (or reset): plain (slot colour). */
function paintRings( root, coded ) {

	const c = new THREE.Color();
	root.traverse( ( o ) => {

		if ( ! o.isInstancedMesh || ! o.name.startsWith( 'ring-' ) || ! o.instanceColor ) return;
		for ( let k = 0; k < o.count; k ++ ) o.setColorAt( k, c.set( coded ? RING_CODED[ o.userData.weight ] : '#ffffff' ) );
		o.instanceColor.needsUpdate = true;

	} );

}

const isCompetition = ( preset ) => !! preset && findPreset( preset )?.name === findPreset( 'Competition' )?.name;

function addPresetHook( root ) {

	root.userData.onFinishPreset = ( preset ) => paintRings( root, isCompetition( preset ) );

}

/** initFinish + ring colours from the preset it resolved (a rebuild passing getFinish(old) keeps the
 * preset hidden on the spec, which initFinish records but does not hand to the hook). */
function finishGroup( root, spec ) {

	initFinish( root, meta, spec );
	paintRings( root, isCompetition( getFinishPreset( root ) ) );
	return root;

}

/** Same as buildFixedBarbellInstances, finished with the barbells' own slots. */
export function createFixedBarbellInstances( items, transforms, o = {} ) {

	return finishGroup( buildFixedBarbellInstances( items, transforms, o ), o.finish );

}

/** Handle-centre frame of a barbell resting on its heads on the floor at (x, z). */
export const restingFrame = ( weight, x = 0, z = 0 ) => new THREE.Matrix4().makeTranslation( x, fixedBarbellSpec( weight ).R, z );

/**
 * @param {object} [options]
 * @param {number} [options.weight=20]   10-45 kg (5 kg steps)
 * @param {'straight'|'ez'} [options.type='straight']
 * @param {'off'|'all'} [options.set='off']   'all' = the 8 weights side by side (front to back)
 * @param {'high'|'low'|'far'} [options.detail='high']
 * @param {string|object} [options.finish]
 */
export function build( options = {} ) {

	const type = options.type === 'ez' ? 'ez' : 'straight';
	const detail = DETAIL[ options.detail ] ? options.detail : 'high';
	let items, mats;
	if ( options.set === 'all' ) {

		items = WEIGHTS.map( ( weight ) => ( { weight, type } ) );
		let z = 0;
		mats = WEIGHTS.map( ( w, i ) => {

			const s = fixedBarbellSpec( w );
			if ( i ) z -= fixedBarbellSpec( WEIGHTS[ i - 1 ] ).R + s.R + 0.03;
			return restingFrame( w, 0, z );

		} );
		const mid = ( fixedBarbellSpec( WEIGHTS[ 0 ] ).R + z - fixedBarbellSpec( WEIGHTS[ WEIGHTS.length - 1 ] ).R ) / 2;
		mats.forEach( ( m ) => m.elements[ 14 ] -= mid );

	} else {

		const w = snapWeight( options.weight ?? 20 );
		items = [ { weight: w, type } ];
		mats = [ restingFrame( w ) ];

	}

	const root = buildFixedBarbellInstances( items, mats, { detail } );
	root.name = 'fixed-barbells';
	const s = fixedBarbellSpec( items[ 0 ].weight );
	root.userData.spec = s;
	root.userData.items = items;
	root.userData.stats = { tris: root.userData.instancing.tris, draws: root.userData.instancing.draws };
	root.userData.anchors = { grip: new THREE.Vector3( 0, s.R, 0 ) };
	return finishGroup( root, options.finish );

}

/**
 * Asset fit checks (tools/check-fit.mjs, BARS group): every weight and type rests on its heads
 * (lowest point y = 0), the handle and the EZ camber stay clear of the floor, the numerals sit on
 * the outer faces, and the ring stays inside the face flat.
 */
export function checkFits() {

	const out = [];
	for ( const type of [ 'straight', 'ez' ] ) {

		for ( const w of WEIGHTS ) {

			const s = fixedBarbellSpec( w );
			const G = getHeadGeometry( w, 'high' ), H = getHandleGeometry( type, 'high' );
			const box = ( g ) => ( g.computeBoundingBox(), g.boundingBox.clone() );
			const hb = box( G.heads ).translate( new THREE.Vector3( 0, s.R, 0 ) );
			const handle = box( H.smooth ).translate( new THREE.Vector3( 0, s.R, 0 ) );
			const nb = G.numbers ? box( G.numbers ) : null;
			const floor = hb.min.y;
			const clear = handle.min.y;
			const numOk = nb && nb.max.x > s.x1 && nb.max.x < s.x1 + 0.003 && nb.max.y < s.ringR[ 0 ];
			const ringOk = s.ringR[ 1 ] < s.R - s.fo;
			const pass = Math.abs( floor ) < 0.0005 && clear > 0.05 && numOk && ringOk;
			out.push( { asset: 'fixed-barbells', name: `${w} kg ${type} on the floor`, pass, detail: `head min y ${ ( floor * 1000 ).toFixed( 2 ) } mm, handle >= ${ ( clear * 1000 ).toFixed( 1 ) } mm off the floor, numerals ${numOk ? 'on' : 'OFF'} the face, ring ${ringOk ? 'inside' : 'OVER'} the face flat` } );

		}

	}

	return out;

}
