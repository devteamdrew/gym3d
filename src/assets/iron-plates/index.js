// Olympic grip plates (`iron-plates`) in the style of commercial round rubber / urethane Olympic plates: black overmolded rubber (or urethane) over a cast core, a rounded handle ring
// split into segments by parting grooves, 4 trapezoid grip cut-outs on 10 lb / 250 mm and up,
// a recessed web, a raised hub boss, a pressed stainless centre insert with flared lips and
// raised numerals left and right of the hub on both faces. Numbers only, no brand text.
//
// build( { weight = 45, units = 'lb', material = 'rubber', set = false, detail = 'high',
//          plateColor = 'black', numbers = 'auto', spin = 0, finish } )
//   single: plate standing on its rim facing +Z (axis Z), origin at the floor contact centre.
//   set: true | 'lineup' -> every published size of `units` in a row on their rims, smallest left
//   (instanced). Geometry is cached per weight + units + material + detail (getPlateGeometry).
// createPlateInstances( items, transforms, o ) -> Group of InstancedMeshes (3 per distinct plate),
//   items = weights or { weight, units, material, color }, transforms = plate-centre frames
//   (plate axis = local Z). o: units, material, detail, plateColor, numbers, finish.
// createPlateLOD( weight, o ) -> THREE.LOD with the high / low / far levels (LOD_DISTANCES).
// Plate loading onto bars, horns and sleeves: src/assets/_shared/plate-loading.js.
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, applyFinish, resetFinish } from '../../core/finish.js';
import { findPreset, PRESET_NAMES } from '../../core/finish-presets.js';
import { getPlateGeometry, PARTS, DETAIL, geometryCacheSize } from './geometry.js';
import { plateSpec, snapWeight, plateEnvelope, LB_SIZES, KG_SIZES, MATERIALS, CODED, LB } from './sizes.js';

export { plateSpec, snapWeight, plateEnvelope, LB_SIZES, KG_SIZES, MATERIALS, CODED, LB, getPlateGeometry, PARTS, DETAIL, geometryCacheSize };

/** Plate colour presets (`plateColor`); 'coded' = colour by weight (CODED table). */
export const PLATE_COLORS = { black: '#151617', grey: '#4b4e52', red: '#8e1c20', blue: '#1d3f7a', navy: '#1c2a47', green: '#2f6b3a', coded: null };
/** Camera distance (m) at which each detail level takes over (createPlateLOD, scene LOD picks). */
export const LOD_DISTANCES = { high: 0, low: 2.5, far: 8 };
export const detailForDistance = ( d ) => ( d >= LOD_DISTANCES.far ? 'far' : d >= LOD_DISTANCES.low ? 'low' : 'high' );

const WHITE_NUMBERS = { type: 'paint', color: '#dcdcd6', roughness: 0.45 };

function tagPart( mesh, part, seed = 0 ) {

	if ( part === 'plate' ) return finishTag( mesh, 'plate', { seed } );
	if ( part === 'numbers' ) return finishTag( mesh, 'numbers', { seed } );
	return finishTag( mesh, 'insert', { family: 'turned', params: { axis: [ 0, 0, 1 ], origin: [ 0, 0, 0 ] } } );

}

const isDefaultColor = ( pc ) => [ undefined, null, '', 'default', 'black' ].includes( pc );
const colourOf = ( pc, codedColor ) => ( pc === 'coded' ? ( codedColor ?? '#ffffff' ) : ( PLATE_COLORS[ pc ] ?? pc ) );
const numbersModeOf = ( o ) => ( o.numbers === 'white' || ( ( o.numbers == null || o.numbers === 'auto' ) && o.material === 'urethane' ) ? 'white' : 'plate' );

/**
 * The plates' OWN slots from the build options (no finish spec): the material picks the plate type,
 * plateColor the colour, `numbers` plain (same as the plate) or white-filled (urethane default).
 * With o.finish the spec is merged on top (per-slot values win; a preset name is passed through and
 * mapped by the finish system through meta.presetFinish, see finishMeta).
 */
export function plateFinish( o = {}, codedColor = null ) {

	const material = o.material === 'urethane' ? 'urethane' : 'rubber';
	const type = material === 'urethane' ? 'plateUrethane' : 'plateRubber';
	const color = colourOf( isDefaultColor( o.plateColor ) ? 'black' : o.plateColor, codedColor );
	const slots = { plate: { type, color } };
	slots.numbers = numbersModeOf( { ...o, material } ) === 'white' ? { ...WHITE_NUMBERS } : { type, color };
	let f = o.finish;
	if ( f == null || f === '' ) return slots;
	if ( typeof f === 'string' ) {

		const t = f.trim();
		f = t.startsWith( '{' ) ? JSON.parse( t ) : { preset: t };

	}

	return { ...slots, ...f };

}

/** meta.presetPlateColor[preset] (plateColor name / 'coded' / '#hex'), or undefined. */
function presetPlateColor( preset ) {

	const p = preset ? findPreset( preset ) : null;
	if ( ! p ) return undefined;
	for ( const [ k, v ] of Object.entries( meta.presetPlateColor ?? {} ) ) if ( ! k.startsWith( '_' ) && findPreset( k )?.name === p.name ) return v;
	return undefined;

}

/**
 * House presets -> plate slots for these options, as a meta.presetFinish table (written into `m`):
 * meta.presetPlateColor gives the plate colour, meta.presetFinish the rest (numbers fill, cast-iron
 * type); the insert follows the preset's `metal` (finishSlots.insert.presetFrom). An explicit
 * plateColor option keeps its colour under every preset; plain numbers follow the plate colour,
 * white-filled numbers stay white unless the preset paints them.
 */
function presetTable( o, codedColor ) {

	const table = {};
	const mode = numbersModeOf( o );
	const lookup = ( tbl, name ) => Object.entries( tbl ?? {} ).find( ( [ k ] ) => ! k.startsWith( '_' ) && findPreset( k )?.name === name )?.[ 1 ];
	for ( const name of PRESET_NAMES ) {

		const e = {};
		for ( const [ k, v ] of Object.entries( lookup( meta.presetFinish, name ) ?? {} ) ) e[ k ] = v && typeof v === 'object' ? { ...v } : v;
		const pc = lookup( meta.presetPlateColor, name );
		const painted = ( v ) => v && v.type === 'paint';
		if ( isDefaultColor( o.plateColor ) ) {

			if ( pc !== undefined && e.plate === undefined ) e.plate = { color: colourOf( pc, codedColor ) };

		} else {

			// a chosen plate colour holds under every preset (only painted number fills still change)
			e.plate = { color: colourOf( o.plateColor, codedColor ) };
			if ( ! painted( e.numbers ) ) delete e.numbers;

		}

		if ( mode === 'white' ) {

			if ( e.numbers !== undefined && ! painted( e.numbers ) ) delete e.numbers;

		} else if ( e.plate && e.numbers === undefined ) e.numbers = { ...e.plate };
		if ( Object.keys( e ).length ) table[ name ] = e;

	}

	return table;

}

/** meta for initFinish: option-based plate / numbers defaults + the preset table for these options. */
function finishMeta( o, codedColor ) {

	const base = plateFinish( { ...o, finish: undefined }, codedColor );
	return {
		...meta,
		finishSlots: {
			...meta.finishSlots,
			plate: { ...meta.finishSlots.plate, default: base.plate },
			numbers: { ...meta.finishSlots.numbers, default: base.numbers },
		},
		presetFinish: presetTable( o, codedColor ),
	};

}

/**
 * One plate body (3 meshes on cached geometry), plate centre at the group origin, axis Z.
 * Not finished: the caller's root runs initFinish (so a stack shares one material per slot).
 */
export function createPlateBody( weight, units = 'lb', material = 'rubber', detail = 'high', seed = 0 ) {

	const G = getPlateGeometry( weight, units, material, detail );
	const body = new THREE.Group();
	body.name = `plate-${G.spec.label}${G.spec.units}`;
	for ( const part of G.parts ) {

		const m = new THREE.Mesh( G[ part ] );
		m.name = `${part}-${G.spec.key}`;
		tagPart( m, part, seed );
		body.add( m );

	}

	body.userData.spec = G.spec;
	body.userData.instancing = { key: `${G.spec.key}|${G.detail}`, parts: G.parts, tris: G.tris };
	return body;

}

const dimsOf = ( s ) => ( {
	weight: s.weight, units: s.units, material: s.material, massKg: + s.massKg.toFixed( 3 ),
	diameter: s.D, thickness: s.T, bore: s.bore, handles: s.handles, hubDiameter: s.rHub * 2,
	insertDiameter: s.insert.rLip * 2, webThickness: + s.Tw.toFixed( 5 ), rimWidth: + s.rimW.toFixed( 5 ), source: s.source,
} );

const itemOf = ( it, o ) => ( typeof it === 'object' && it !== null
	? { weight: it.weight, units: it.units ?? o.units ?? 'lb', material: it.material ?? o.material ?? 'rubber', color: it.color }
	: { weight: it, units: o.units ?? 'lb', material: o.material ?? 'rubber' } );

/**
 * Many plates: one InstancedMesh per (distinct plate, part), not finished yet.
 * Every plate part carries an instanceColor (white = the slot colour; plateColor 'coded' or an
 * item `color` tints that instance, with the plate slot colour then set to white).
 * @param {Array<number|{weight,units?,material?,color?}>} items
 * @param {THREE.Matrix4[]} transforms plate-centre frames, plate axis = local Z
 * @param {object} [o] units, material, detail ('high'|'low'|'far'), plateColor, seed
 */
export function buildPlateInstances( items, transforms, o = {} ) {

	const root = new THREE.Group();
	root.name = 'plate-instances';
	const groups = new Map();
	const coded = o.plateColor === 'coded';
	items.forEach( ( raw, i ) => {

		const it = itemOf( raw, o );
		const s = plateSpec( it.weight, it.units, it.material );
		if ( ! groups.has( s.key ) ) groups.set( s.key, { s, mats: [], cols: [] } );
		const g = groups.get( s.key );
		g.mats.push( transforms[ i ] );
		g.cols.push( it.color ?? ( coded ? CODED[ s.units ][ s.weight ] : '#ffffff' ) );

	} );

	let tris = 0, draws = 0;
	const c = new THREE.Color();
	for ( const { s, mats, cols } of groups.values() ) {

		const G = getPlateGeometry( s.weight, s.units, s.material, o.detail ?? 'high' );
		for ( const part of G.parts ) {

			const im = new THREE.InstancedMesh( G[ part ], undefined, mats.length );
			im.name = `${part}-${s.key}-x${mats.length}`;
			mats.forEach( ( m, k ) => {

				im.setMatrixAt( k, m );
				if ( part !== 'insert' ) im.setColorAt( k, c.set( part === 'plate' ? cols[ k ] : '#ffffff' ) );

			} );
			im.instanceMatrix.needsUpdate = true;
			if ( im.instanceColor ) im.instanceColor.needsUpdate = true;
			im.computeBoundingSphere();
			im.computeBoundingBox();
			im.userData.plateKey = s.key;
			tagPart( im, part, o.seed ?? 0 );
			root.add( im );
			draws ++;
			tris += ( G[ part ].index.count / 3 ) * mats.length;

		}

	}

	root.userData.instancing = { draws, instances: items.length, tris, keys: [ ...groups.keys() ], detail: o.detail ?? 'high' };
	root.userData.items = items.map( ( it ) => itemOf( it, o ) );
	return root;

}

/** Per-instance plate tint of an instanced group: colour by weight (coded) or white (= slot colour). */
function paintInstances( root, coded ) {

	const c = new THREE.Color();
	root.traverse( ( o ) => {

		if ( ! o.isInstancedMesh || ! o.userData.plateKey || ! o.name.startsWith( 'plate-' ) || ! o.instanceColor ) return;
		const [ , u, w ] = /^(lb|kg)([\d.]+)-/.exec( o.userData.plateKey );
		for ( let k = 0; k < o.count; k ++ ) o.setColorAt( k, c.set( coded ? CODED[ u ][ Number( w ) ] : '#ffffff' ) );
		o.instanceColor.needsUpdate = true;

	} );

}

/** Live colour change on an instanced plate group (plate colour or 'coded'). */
function setInstancedColor( root, value ) {

	const coded = value === 'coded';
	paintInstances( root, coded );
	applyFinish( root, { plate: { color: coded ? '#ffffff' : ( PLATE_COLORS[ value ] ?? value ) } } );

}

function addLiveSetters( root, o, codedSingle, fm ) {

	// the preset table follows the live choices: a chosen plate colour / numbers mode survives later presets
	const refresh = () => {

		fm.presetFinish = presetTable( o, root.userData.instancing?.draws !== undefined && root.userData.items ? '#ffffff' : codedSingle );

	};

	root.userData.setPlateColor = ( v ) => {

		o.plateColor = v; // a later house preset (finishFollow / applyFinish) keeps this colour choice
		refresh();
		if ( root.userData.instancing?.draws !== undefined && root.userData.items ) return setInstancedColor( root, v );
		const col = v === 'coded' ? codedSingle : ( PLATE_COLORS[ v ] ?? v );
		const patch = { plate: { color: col } };
		if ( root.userData.numbersMode !== 'white' ) patch.numbers = { color: col };
		return applyFinish( root, patch );

	};
	root.userData.setNumbers = ( v ) => {

		o.numbers = v;
		root.userData.numbersMode = v;
		const material = o.material === 'urethane' ? 'urethane' : 'rubber';
		const mode = v === 'white' || ( ( v == null || v === 'auto' ) && material === 'urethane' ) ? 'white' : 'plate';
		root.userData.numbersMode = mode;
		refresh();
		const plate = root.userData.finish?.plate;
		return applyFinish( root, { numbers: mode === 'white' ? WHITE_NUMBERS : { type: plate?.type ?? 'plateRubber', color: plate?.color ?? PLATE_COLORS.black } } );

	};

}

/**
 * Plates loaded on a host (plate-loading.js) keep their own slots (plate / insert / numbers) but follow
 * the host's HOUSE PRESET live: src/core/finish.js calls userData.finishFollow( presetName | null )
 * when the host's preset changes. The preset is applied to the plates themselves, so it maps exactly
 * as on a stand-alone plate (meta.presetPlateColor / presetFinish, insert <- preset metal; a chosen
 * plateColor wins); null = back to the plates' own finish. Plates given an explicit options.finish
 * keep it and ignore the host.
 */
function addFinishFollow( root, o ) {

	root.userData.finishFollow = ( preset ) => {

		if ( o.finish != null && o.finish !== '' ) return null;
		return preset ? applyFinish( root, preset ) : resetFinish( root );

	};

}

/**
 * Instanced groups: a preset whose plate colour is 'coded' (Competition) tints every instance by its
 * weight (the slot colour is white then); any other preset / reset puts the plain tint back.
 * Called by finish.js after every preset / reset on the group (userData.onFinishPreset).
 */
function addPresetHook( root, o ) {

	root.userData.onFinishPreset = ( preset ) => {

		const pc = isDefaultColor( o.plateColor ) ? ( preset ? presetPlateColor( preset ) : undefined ) : o.plateColor;
		paintInstances( root, pc === 'coded' );

	};

}

/**
 * Same as buildPlateInstances, finished with the plates' own finish slots.
 * @returns {THREE.Group} userData.instancing = { draws, instances, tris, keys }
 */
export function createPlateInstances( items, transforms, o = {} ) {

	const root = buildPlateInstances( items, transforms, o );
	root.userData.numbersMode = numbersModeOf( o );
	o = { ...o };
	const fm = finishMeta( o, '#ffffff' );
	addLiveSetters( root, o, null, fm );
	addFinishFollow( root, o );
	addPresetHook( root, o );
	return initFinish( root, fm, o.finish );

}

/** THREE.LOD of one plate (high / low / far at LOD_DISTANCES), finished; plate centre at the origin. */
export function createPlateLOD( weight, o = {} ) {

	const lod = new THREE.LOD();
	lod.name = 'plate-lod';
	const s = plateSpec( weight, o.units, o.material );
	for ( const d of [ 'high', 'low', 'far' ] ) lod.addLevel( createPlateBody( s.weight, s.units, s.material, d, o.seed ?? 0 ), LOD_DISTANCES[ d ] );
	o = { ...o, units: s.units, material: s.material };
	const fm = finishMeta( o, CODED[ s.units ][ s.weight ] );
	addLiveSetters( lod, o, CODED[ s.units ][ s.weight ], fm );
	addFinishFollow( lod, o );
	return initFinish( lod, fm, o.finish );

}

/** Plate-centre frame: centre position, plate axis (local Z) along `axis`, spun by `spin` rad. */
export function plateFrame( centre, axis = new THREE.Vector3( 0, 0, 1 ), spin = 0 ) {

	const q = new THREE.Quaternion().setFromUnitVectors( new THREE.Vector3( 0, 0, 1 ), axis.clone().normalize() );
	if ( spin ) q.multiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), spin ) );
	return new THREE.Matrix4().compose( centre, q, new THREE.Vector3( 1, 1, 1 ) );

}

function lineup( root, o, detail ) {

	const list = o.units === 'kg' ? KG_SIZES : LB_SIZES;
	const specs = list.map( ( w ) => plateSpec( w, o.units, o.material ) );
	const gap = 0.04;
	const width = specs.reduce( ( a, s ) => a + s.D, 0 ) + gap * ( specs.length - 1 );
	let x = - width / 2;
	const mats = specs.map( ( s ) => {

		const m = plateFrame( new THREE.Vector3( x + s.R, s.R, 0 ) );
		x += s.D + gap;
		return m;

	} );
	const inst = buildPlateInstances( specs.map( ( s ) => s.weight ), mats, { ...o, detail } );
	inst.name = 'plate-lineup';
	root.add( inst );
	root.userData.instancing = inst.userData.instancing;
	root.userData.items = inst.userData.items;
	return specs;

}

export function build( options = {} ) {

	const units = options.units === 'kg' ? 'kg' : 'lb';
	const material = options.material === 'urethane' ? 'urethane' : 'rubber';
	const detail = DETAIL[ options.detail ] ? options.detail : 'high';
	const o = { ...options, units, material };
	const root = new THREE.Group();
	root.name = 'iron-plates';
	const setMode = options.set === true || options.set === 'lineup' || options.set === 'all';
	let coded = null;

	if ( setMode ) {

		const specs = lineup( root, o, detail );
		root.userData.dims = { set: 'lineup', units, material, sizes: specs.map( dimsOf ) };
		root.userData.anchors = {};

	} else {

		const weight = snapWeight( options.weight ?? ( units === 'kg' ? 20 : 45 ), units );
		const body = createPlateBody( weight, units, material, detail );
		const s = body.userData.spec;
		body.position.y = s.R; // standing on its rim
		body.rotation.z = Number( options.spin ) || 0;
		root.add( body );
		root.userData.dims = dimsOf( s );
		root.userData.plate = s;
		// the bore: where a sleeve / horn passes (plate frame on the floor)
		root.userData.anchors = { bore: { centre: new THREE.Vector3( 0, s.R, 0 ), axis: new THREE.Vector3( 0, 0, 1 ), diameter: s.bore, thickness: s.T } };
		root.userData.instancing = body.userData.instancing;
		coded = CODED[ units ][ s.weight ];

	}

	root.userData.numbersMode = numbersModeOf( o );
	const fm = finishMeta( o, setMode ? '#ffffff' : coded );
	addLiveSetters( root, o, coded, fm );
	if ( setMode ) addPresetHook( root, o );
	return initFinish( root, fm, o.finish );

}
