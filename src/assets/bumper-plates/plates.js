// Bumper plates as instanced, finished groups: the part the rest of the catalogue uses
// (plate-loading.js registers the two bumper families from here). No import of plate-loading.js
// here (it imports this file).
//
// createBumperInstances( items, transforms, o ) -> finished Group of InstancedMeshes, one per
//   (distinct plate, part): items = weights or { weight, units, material }, transforms = plate-centre
//   frames (plate axis = local Z). o: material ('bumper' | 'bumper-black'), detail, plateColor
//   ('auto' | 'coded' | 'black' | 'grey' | 'navy' | '#hex'), finish, seed.
// createBumperLOD( weight, o ) -> THREE.LOD (high / low / far at LOD_DISTANCES), finished.
// BUMPER_FAMILIES: the plate-loading family records ({ name, owns, spec, instances, envelope }).
//
// Finish slots (own, like iron-plates): plate (rubber), insert (steel; follows the preset's metal),
// numbers (white paint on the colour style, moulded rubber on the black style). Colour coding is a
// per-instance tint (instanceColor on the plate part; the plate slot colour is white then):
// the colour style is IWF colour-coded by default and under the Competition preset; every other
// preset gives its own black / grey / navy look (meta.presetFinish).
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, applyFinish, resetFinish } from '../../core/finish.js';
import { findPreset, PRESET_NAMES } from '../../core/finish-presets.js';
import { getBumperGeometry, DETAIL } from './geometry.js';
import { bumperSpec, bumperEnvelope, styleOf, CODED, BUMPER_MATERIALS } from './sizes.js';

export const LOD_DISTANCES = { high: 0, low: 2.5, far: 8 };
export const PLATE_COLORS = { black: '#151617', grey: '#5f6266', navy: '#1c2a47', red: '#8e1c20', blue: '#1d3f7a', green: '#2f6b3a' };
export const WHITE_NUMBERS = { type: 'plateRubber', color: '#e9e9e4', roughness: 0.62 }; // printed ink: matte, like the rubber

/** Surface params per style (geometry-bound factory options, see CONVENTIONS "Finishes"). */
const PLATE_LOOK = {
	color: { type: 'plateRubber', roughness: 0.6, params: { pebble: 3200, slope: 0.022, chalk: 0.16 } },
	black: { type: 'rubber', roughness: 0.88, params: { flecks: 0.025, fleckColor: '#5a5d61' } },
	change: { type: 'plateRubber', roughness: 0.64, params: { pebble: 3600, slope: 0.02, chalk: 0.12 } },
};

function tagPart( mesh, part, style, seed = 0 ) {

	if ( part === 'plate' ) return finishTag( mesh, 'plate', { seed, params: PLATE_LOOK[ style ].params } );
	if ( part === 'numbers' ) return finishTag( mesh, 'numbers', { seed } );
	return finishTag( mesh, 'insert', { family: 'turned', seed, params: { axis: [ 0, 0, 1 ], origin: [ 0, 0, 0 ] } } );

}

const isAuto = ( pc ) => [ undefined, null, '', 'auto', 'default' ].includes( pc );
const lookup = ( tbl, name ) => Object.entries( tbl ?? {} ).find( ( [ k ] ) => ! k.startsWith( '_' ) && findPreset( k )?.name === name )?.[ 1 ];

/** 'coded' | '#hex' tint mode for a style, an explicit plateColor and a house preset (or null). */
export function plateMode( style, plateColor, preset ) {

	if ( ! isAuto( plateColor ) ) return plateColor === 'coded' ? 'coded' : ( PLATE_COLORS[ plateColor ] ?? plateColor );
	const p = preset ? findPreset( preset ) : null;
	if ( p ) {

		const v = lookup( meta.presetPlateColor, p.name );
		if ( v !== undefined ) return v === 'coded' ? 'coded' : ( PLATE_COLORS[ v ] ?? v );

	}

	return style === 'black' ? PLATE_COLORS.black : 'coded';

}

/** Slot defaults for a style + options (no preset). */
export function baseSlots( style, o ) {

	const L = PLATE_LOOK[ style ];
	const mode = plateMode( style, o.plateColor, null );
	const plate = { type: L.type, color: mode === 'coded' ? '#ffffff' : mode, roughness: L.roughness };
	const numbers = style !== 'black' || mode === 'coded' ? { ...WHITE_NUMBERS } : { type: L.type, color: plate.color, roughness: L.roughness };
	const insert = style !== 'black' ? { type: 'zinc', color: '#aeb5bb', roughness: 0.42 } : { type: 'bareSteel', color: '#c8cacc' };
	return { plate, numbers, insert };

}

/** meta.presetFinish for these options: the preset's plate colour (white when colour-coded), numbers, insert. */
function presetTable( style, o ) {

	const table = {};
	for ( const name of PRESET_NAMES ) {

		const e = {};
		for ( const [ k, v ] of Object.entries( lookup( meta.presetFinish, name ) ?? {} ) ) e[ k ] = v && typeof v === 'object' ? { ...v } : v;
		const mode = plateMode( style, o.plateColor, name );
		e.plate = { color: mode === 'coded' ? '#ffffff' : mode };
		if ( e.numbers?.plain ) e.numbers = { type: e.numbers.type, color: e.plate.color };
		table[ name ] = e;

	}

	return table;

}

function finishMeta( style, o ) {

	const b = baseSlots( style, o );
	return {
		...meta,
		finishSlots: {
			...meta.finishSlots,
			plate: { ...meta.finishSlots.plate, default: b.plate },
			numbers: { ...meta.finishSlots.numbers, default: b.numbers },
			insert: { ...meta.finishSlots.insert, default: b.insert },
		},
		presetFinish: presetTable( style, o ),
	};

}

/** Per-instance plate tints: IWF colour by weight (coded) or white (= the slot colour). */
function paintInstances( root, mode ) {

	const c = new THREE.Color();
	root.traverse( ( m ) => {

		if ( ! m.isInstancedMesh || ! m.instanceColor ) return;
		const part = m.userData.bumperPart;
		if ( part !== 'plate' && part !== 'numbers' ) return;
		for ( let k = 0; k < m.count; k ++ ) {

			const sp = m.userData.spec;
			// numbers: dark print on the white coded discs (5 kg bumper, 0.5 / 5 kg change), else the slot colour
			if ( part === 'plate' ) c.set( mode === 'coded' ? sp.coded : '#ffffff' );
			else c.set( mode === 'coded' && sp.darkPrint ? '#25272a' : '#ffffff' );
			m.setColorAt( k, c );

		}

		m.instanceColor.needsUpdate = true;

	} );

}

function addHooks( root, style, o ) {

	const fm = root.userData.bumperFinishMeta;
	root.userData.onFinishPreset = ( preset ) => {

		root.userData.bumperPreset = preset;
		paintInstances( root, plateMode( style, o.plateColor, preset ) );

	};
	// plates loaded on a host follow its house preset (finish.js "Nested finishes"); an explicit finish holds
	root.userData.finishFollow = ( preset ) => {

		if ( o.finish != null && o.finish !== '' ) return null;
		return preset ? applyFinish( root, preset ) : resetFinish( root );

	};
	root.userData.setPlateColor = ( v ) => {

		o.plateColor = v;
		fm.presetFinish = presetTable( style, o );
		const preset = root.userData.bumperPreset ?? null;
		const mode = plateMode( style, v, preset );
		paintInstances( root, mode );
		const patch = { plate: { color: mode === 'coded' ? '#ffffff' : mode } };
		if ( style === 'black' && mode !== 'coded' && root.userData.finish?.numbers?.color === root.userData.finish?.plate?.color ) patch.numbers = { color: patch.plate.color };
		return applyFinish( root, patch );

	};

}

const same = ( a, b ) => !! a && !! b && a.type === b.type && String( a.color ).toLowerCase() === String( b.color ).toLowerCase() && ( a.roughness ?? null ) === ( b.roughness ?? null );

/**
 * A finish carried over from a build of the OTHER style (the viewer keeps getFinish( old ) across a
 * style rebuild): slots that still equal the other style's defaults are dropped, so the new style
 * gets its own defaults (crumb rubber + moulded numbers, or white print + zinc disc). Real edits stay.
 */
export function stripForeignDefaults( finish, style, o = {} ) {

	if ( ! finish || typeof finish !== 'object' ) return finish;
	const other = baseSlots( style === 'color' ? 'black' : 'color', o );
	const out = {};
	for ( const [ k, v ] of Object.entries( finish ) ) if ( ! same( v, other[ k ] ) ) out[ k ] = v;
	if ( finish.preset ) out.preset = finish.preset;
	return out;

}

const itemOf = ( it, o ) => ( typeof it === 'object' && it !== null
	? { weight: it.weight, units: it.units ?? o.units ?? 'kg', material: it.material ?? o.material ?? 'bumper' }
	: { weight: it, units: o.units ?? 'kg', material: o.material ?? 'bumper' } );

/**
 * Many bumper plates of ONE style: one InstancedMesh per (distinct plate, part), finished.
 * @param {Array<number|{weight,units?,material?}>} items
 * @param {THREE.Matrix4[]} transforms plate-centre frames, plate axis = local Z
 * @param {object} [o] material, units, detail, plateColor, finish, seed
 */
export function createBumperInstances( items, transforms, o = {} ) {

	o = { ...o };
	const style = styleOf( o.material ?? itemOf( items[ 0 ] ?? 20, o ).material );
	o.material = BUMPER_MATERIALS[ style ];
	const root = new THREE.Group();
	root.name = 'bumper-instances';
	const groups = new Map();
	items.forEach( ( raw, i ) => {

		const it = itemOf( raw, o );
		const s = bumperSpec( it.weight, it.units, o.material );
		if ( ! groups.has( s.key ) ) groups.set( s.key, { s, mats: [] } );
		groups.get( s.key ).mats.push( transforms[ i ] );

	} );

	let tris = 0, draws = 0;
	const detail = DETAIL[ o.detail ] ? o.detail : 'high';
	for ( const { s, mats } of groups.values() ) {

		const G = getBumperGeometry( s.weight, 'kg', s.material, detail );
		for ( const part of G.parts ) {

			const im = new THREE.InstancedMesh( G[ part ], undefined, mats.length );
			im.name = `${part}-${s.key}-x${mats.length}`;
			mats.forEach( ( m, k ) => im.setMatrixAt( k, m ) );
			if ( part === 'plate' || part === 'numbers' ) mats.forEach( ( m, k ) => im.setColorAt( k, new THREE.Color( 1, 1, 1 ) ) );
			im.instanceMatrix.needsUpdate = true;
			im.computeBoundingSphere();
			im.computeBoundingBox();
			im.userData.bumperPart = part;
			im.userData.plateKey = s.key;
			im.userData.spec = s;
			tagPart( im, part, style, o.seed ?? 0 );
			root.add( im );
			draws ++;
			tris += ( G[ part ].index.count / 3 ) * mats.length;

		}

	}

	root.userData.instancing = { draws, instances: items.length, tris, keys: [ ...groups.keys() ], detail };
	root.userData.items = items.map( ( it ) => itemOf( it, o ) );
	root.userData.style = style;
	const fm = finishMeta( style, o );
	root.userData.bumperFinishMeta = fm;
	addHooks( root, style, o );
	initFinish( root, fm, o.finish );
	paintInstances( root, plateMode( style, o.plateColor, typeof o.finish === 'string' && findPreset( o.finish ) ? o.finish : null ) );
	return root;

}

/** Plate-centre frame: centre position, plate axis (local Z) along `axis`, spun by `spin` rad. */
export function bumperFrame( centre, axis = new THREE.Vector3( 0, 0, 1 ), spin = 0 ) {

	const q = new THREE.Quaternion().setFromUnitVectors( new THREE.Vector3( 0, 0, 1 ), axis.clone().normalize() );
	if ( spin ) q.multiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), spin ) );
	return new THREE.Matrix4().compose( centre, q, new THREE.Vector3( 1, 1, 1 ) );

}

/** THREE.LOD of one bumper (high / low / far), finished; plate centre at the origin. */
export function createBumperLOD( weight, o = {} ) {

	const lod = new THREE.LOD();
	lod.name = 'bumper-lod';
	for ( const d of [ 'high', 'low', 'far' ] ) {

		const g = createBumperInstances( [ weight ], [ new THREE.Matrix4() ], { ...o, detail: d } );
		lod.addLevel( g, LOD_DISTANCES[ d ] );

	}

	return lod;

}

/** plate-loading.js families: 'bumper' (colour), 'bumper-black' and 'change' (IWF change plates). */
export const BUMPER_FAMILIES = [ 'color', 'black', 'change' ].map( ( style ) => Object.freeze( {
	name: BUMPER_MATERIALS[ style ],
	owns: ( m ) => m === BUMPER_MATERIALS[ style ] || ( style === 'color' && m === 'bumper-color' ),
	spec: ( w, u, m ) => bumperSpec( w, u, m === 'bumper-color' ? 'bumper' : m ),
	instances: ( items, mats, o ) => createBumperInstances( items, mats, { ...o, material: BUMPER_MATERIALS[ style ], numbers: undefined } ),
	envelope: bumperEnvelope,
} ) );
