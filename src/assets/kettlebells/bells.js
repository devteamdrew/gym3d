// Kettlebells as instanced, finished groups (the part racks and scenes use).
//
// createKettlebellInstances( items, transforms, o ) -> finished Group of InstancedMeshes: the body,
//   roots, handle (and bands) are ONE InstancedMesh each for every bell (all weights share the
//   outside shape), numerals one per distinct weight. items = weights (kg) or { weight };
//   transforms = base-centre frames (Y up, numeral on local +Z). o: style ('color' | 'black'),
//   detail, bodyColor ('auto' | 'coded' | 'black' | 'grey' | 'navy' | '#hex'), finish.
// createKettlebellLOD( weight, o ) -> THREE.LOD (high / low / far), finished.
//
// Finish slots: body (powder coat; colour-coded per instance on the colour style), handle (bare
// stainless on the colour style; follows the preset's metal), numbers (white print), bands (black
// style handle bands, always colour-coded). Like the bumper plates, colour coding is a per-instance
// tint (the body slot colour is white then): IWF colours by default and under Competition,
// every other house preset gives its own look (meta.presetBodyColor + presetFinish).
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, applyFinish, resetFinish } from '../../core/finish.js';
import { findPreset, PRESET_NAMES } from '../../core/finish-presets.js';
import { getKettlebellGeometry, DETAIL } from './geometry.js';
import { kettlebellSpec } from './sizes.js';

export const LOD_DISTANCES = { high: 0, low: 3, far: 9 };
export const BODY_COLORS = { black: '#141516', grey: '#5f6266', navy: '#1c2a47', red: '#8e1c22', white: '#e4e4e0' };
const DARK_INK = '#2a2c2f';

const isAuto = ( v ) => [ undefined, null, '', 'auto', 'default' ].includes( v );
const lookup = ( tbl, name ) => Object.entries( tbl ?? {} ).find( ( [ k ] ) => ! k.startsWith( '_' ) && findPreset( k )?.name === name )?.[ 1 ];
const presetName = ( f ) => {

	if ( typeof f === 'string' ) return findPreset( f )?.name ?? null;
	if ( f && typeof f === 'object' && f.preset ) return findPreset( f.preset )?.name ?? null;
	return null;

};

/** 'coded' | '#hex' body mode for a style, an explicit bodyColor and a house preset (or null). */
export function bodyMode( style, bodyColor, preset ) {

	let v;
	if ( ! isAuto( bodyColor ) ) v = bodyColor;
	else {

		const p = preset ? findPreset( preset ) : null;
		v = p ? lookup( meta.presetBodyColor, p.name ) : undefined;
		if ( v === undefined ) v = style === 'black' ? 'black' : 'coded';

	}

	if ( v === 'coded' ) return style === 'black' ? BODY_COLORS.black : 'coded'; // black style: the band carries the code
	return BODY_COLORS[ v ] ?? v;

}

function tagPart( mesh, part, style ) {

	if ( part === 'body' ) return finishTag( mesh, 'body', { params: { peel: 0.5 } } );
	if ( part === 'roots' ) return finishTag( mesh, 'body', { params: { peel: 0.5 } } );
	if ( part === 'handle' ) return finishTag( mesh, style === 'black' ? 'body' : 'handle', style === 'black' ? { params: { peel: 0.5 } } : {} );
	if ( part === 'bands' ) return finishTag( mesh, 'bands' );
	return finishTag( mesh, 'numbers' );

}

/** Slot defaults for a style + options (no preset). */
export function baseSlots( style, o = {} ) {

	const mode = bodyMode( style, o.bodyColor, null );
	return {
		body: { type: 'powderCoat', color: mode === 'coded' ? '#ffffff' : mode, roughness: style === 'black' ? 0.62 : 0.46, wear: 0 },
		handle: { type: 'bareSteel', color: '#c3c6c9', roughness: 0.42 },
		numbers: { type: 'paint', color: '#ecece8', wear: 0 },
		bands: { type: 'paint', color: '#ffffff', wear: 0 },
	};

}

function presetTable( style, o ) {

	const table = {};
	for ( const name of PRESET_NAMES ) {

		const e = {};
		for ( const [ k, v ] of Object.entries( lookup( meta.presetFinish, name ) ?? {} ) ) e[ k ] = v && typeof v === 'object' ? { ...v } : v;
		const mode = bodyMode( style, o.bodyColor, name );
		e.body = { ...( e.body ?? {} ), color: mode === 'coded' ? '#ffffff' : mode };
		table[ name ] = e;

	}

	return table;

}

function finishMeta( style, o ) {

	const b = baseSlots( style, o );
	const slots = {};
	for ( const [ k, v ] of Object.entries( meta.finishSlots ) ) slots[ k ] = { ...v, default: b[ k ] };
	return { ...meta, finishSlots: slots, presetFinish: presetTable( style, o ) };

}

/** Per-instance tints: body colour code (coded) or white (= the slot colour); bands always coded. */
function paintInstances( root, mode ) {

	const c = new THREE.Color();
	root.traverse( ( m ) => {

		if ( ! m.isInstancedMesh || ! m.instanceColor ) return;
		const part = m.userData.kbPart, specs = m.userData.specs;
		for ( let k = 0; k < m.count; k ++ ) {

			const s = specs[ k ];
			if ( part === 'bands' ) c.set( s.coded );
			else if ( part === 'numbers' ) c.set( mode === 'coded' && s.darkPrint ? DARK_INK : '#ffffff' );
			else if ( part === 'body' || part === 'roots' || ( part === 'handle' && m.userData.style === 'black' ) ) c.set( mode === 'coded' ? s.coded : '#ffffff' );
			else c.set( '#ffffff' );
			m.setColorAt( k, c );

		}

		m.instanceColor.needsUpdate = true;

	} );

}

function addHooks( root, style, o ) {

	const fm = root.userData.kbFinishMeta;
	root.userData.onFinishPreset = ( preset ) => {

		root.userData.kbPreset = preset;
		paintInstances( root, bodyMode( style, o.bodyColor, preset ) );

	};
	// bells stored on a host follow its house preset; an explicit finish holds
	root.userData.finishFollow = ( preset ) => {

		if ( o.finish != null && o.finish !== '' ) return null;
		return preset ? applyFinish( root, preset ) : resetFinish( root );

	};
	root.userData.setBodyColor = ( v ) => {

		o.bodyColor = v;
		fm.presetFinish = presetTable( style, o );
		const mode = bodyMode( style, v, root.userData.kbPreset ?? null );
		paintInstances( root, mode );
		return applyFinish( root, { body: { color: mode === 'coded' ? '#ffffff' : mode } } );

	};

}

const weightOf = ( it ) => ( typeof it === 'object' && it !== null ? it.weight : it );

/**
 * Many kettlebells of one style, finished.
 * @param {Array<number|{weight:number}>} items kg
 * @param {THREE.Matrix4[]} transforms base-centre frames
 * @param {object} [o] style, detail, bodyColor, finish
 */
export function createKettlebellInstances( items, transforms, o = {} ) {

	o = { ...o };
	const style = o.style === 'black' ? 'black' : 'color';
	const detail = DETAIL[ o.detail ] ? o.detail : 'high';
	const root = new THREE.Group();
	root.name = 'kettlebell-instances';
	const specs = items.map( ( it ) => kettlebellSpec( weightOf( it ) ) );
	let tris = 0, draws = 0;
	const add = ( geo, part, idx ) => {

		if ( ! geo || ! idx.length ) return;
		const im = new THREE.InstancedMesh( geo, undefined, idx.length );
		im.name = `${part}${part === 'numbers' ? '-' + specs[ idx[ 0 ] ].weight : ''}-x${idx.length}`;
		idx.forEach( ( i, k ) => {

			im.setMatrixAt( k, transforms[ i ] );
			im.setColorAt( k, new THREE.Color( 1, 1, 1 ) );

		} );
		im.instanceMatrix.needsUpdate = true;
		im.computeBoundingSphere();
		im.computeBoundingBox();
		im.userData.kbPart = part;
		im.userData.style = style;
		im.userData.specs = idx.map( ( i ) => specs[ i ] );
		tagPart( im, part, style );
		root.add( im );
		draws ++;
		tris += ( geo.index.count / 3 ) * idx.length;

	};

	const all = specs.map( ( s, i ) => i );
	const G0 = getKettlebellGeometry( specs[ 0 ]?.weight ?? 16, detail, style );
	for ( const part of G0.parts ) if ( part !== 'numbers' ) add( G0[ part ], part, all );
	const byWeight = new Map();
	specs.forEach( ( s, i ) => {

		if ( ! byWeight.has( s.weight ) ) byWeight.set( s.weight, [] );
		byWeight.get( s.weight ).push( i );

	} );
	for ( const [ w, idx ] of byWeight ) add( getKettlebellGeometry( w, detail, style ).numbers, 'numbers', idx );

	root.userData.instancing = { draws, instances: items.length, tris, weights: [ ...byWeight.keys() ], detail, style };
	root.userData.items = specs.map( ( s ) => ( { weight: s.weight, units: 'kg' } ) );
	root.userData.style = style;
	const fm = finishMeta( style, o );
	root.userData.kbFinishMeta = fm;
	addHooks( root, style, o );
	initFinish( root, fm, o.finish );
	if ( root.userData.kbPreset === undefined ) paintInstances( root, bodyMode( style, o.bodyColor, presetName( o.finish ) ) );
	return root;

}

/** Base-centre frame: position, yaw about Y (rad). */
export function kettlebellFrame( position, yaw = 0 ) {

	return new THREE.Matrix4().compose( position, new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), yaw ), new THREE.Vector3( 1, 1, 1 ) );

}

/** THREE.LOD of one kettlebell (high / low / far), finished; base centre at the origin. */
export function createKettlebellLOD( weight, o = {} ) {

	const lod = new THREE.LOD();
	lod.name = 'kettlebell-lod';
	for ( const d of [ 'high', 'low', 'far' ] ) lod.addLevel( createKettlebellInstances( [ weight ], [ new THREE.Matrix4() ], { ...o, detail: d } ), LOD_DISTANCES[ d ] );
	return lod;

}
