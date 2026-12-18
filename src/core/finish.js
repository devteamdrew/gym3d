// Universal finish system: one place that decides what every tagged mesh of an
// asset is made of and what colour it is, switchable live.
//
//   finishTag( mesh, 'frame', { seed, family, params } )   tag a mesh with a slot
//   initFinish( root, meta, options.finish )               call last in build(); returns root
//   applyFinish( root, patch )                             change finish live
//   getFinish( root )                                      full current finish
//
// A slot value is { type, color, roughness?, wear?, metalness? }. Types map to the factories in
// src/materials (see FINISH_TYPES). A finish spec (options.finish, meta.defaultFinish,
// the ?finish= URL param, applyFinish patches) is any of:
//   'Platinum / Navy'                              preset name (resets to asset defaults + preset)
//   { preset: 'Stealth Black', frame: 0xc4471c }   preset, then per-slot overrides
//   { frame: { color: '#c4471c' }, metal: 'zinc' } partial per-slot patch (merged over the current finish)
//   a JSON string of an object (what the URL param carries)
// A bare slot value is a colour (number, '#rrggbb', CSS name) or a type name.
// metalness (0..1, optional) overrides the factory's metalness, e.g. the metallic flake of a platinum
// powder coat; it survives colour changes but is dropped when the type changes (null = factory default).
//
// Colour / roughness / wear changes edit the existing materials IN PLACE (no rebuild, no
// shader recompile). Type changes swap in a cached material of the new type; the plain
// fallback twin of every material is kept in step so GLB export carries the finish.
//
// Preset locks (meta.finishSlots[slot].presetLock) apply on every path: initFinish (build({ finish })),
// applyFinish and the viewer all fold them in through lockFinishSpec.
//
// Nested finishes: a finished group inside another finished group (real plates loaded on a leg press,
// a plate tree, a bar) keeps its OWN slots and is skipped by the host's initFinish. House presets
// still reach it: when the host's preset changes (initFinish / applyFinish / resetFinish), every
// nested group with a `userData.finishFollow( presetName | null )` hook is called with it (plates map
// it onto plate / insert / numbers); per-slot host edits (a frame colour) do not reach it. Groups
// added after the host was built call followHostFinish( host, group ) (plate-loading.js does).
// See CONVENTIONS.md "Finishes".
import * as THREE from 'three';
import * as M from '../materials/index.js';
import { getFallback } from '../materials/fallback.js';
import { PRESETS, PRESET_NAMES, PLATINUM, findPreset, lockFinishSpec, presetSlotsFor, assetPresetTable } from './finish-presets.js';
// Asset-specific surface factories behind core finish types (the factories live with the asset that
// introduced them; the types are declared here so every slot, preset and the viewer know them).
import { createPlateSurfaceMaterial } from '../assets/iron-plates/materials.js';
import { createPlatformWoodMaterial, createDropRubberMaterial, WOOD_SWATCHES } from '../assets/lifting-platform/materials.js';

export { PRESETS, PRESET_NAMES, findPreset, lockFinishSpec, presetSlotsFor, assetPresetTable };

// ---- colour helpers --------------------------------------------------------------
const toHex = ( c ) => `#${new THREE.Color( c ).getHexString()}`;
const WHITE = new THREE.Color( 0xffffff );
const isFn = ( f ) => typeof f === 'function';

/** Lift near-black colours to a real-world floor, keeping hue. Must match createPowderCoatMaterial's
 *  blackFloor default (0.012) so live colour edits behave exactly like a fresh build. */
const BLACK_FLOOR = 0.012;
function liftBlack( c, floor = BLACK_FLOOR ) {

	const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
	if ( lum < floor && lum > 0 ) c.multiplyScalar( floor / lum );
	else if ( lum === 0 ) c.setScalar( floor );
	return c;

}

/** Plain stand-in when a factory is not available yet (so a finish never crashes a build). */
const plain = ( color, roughness, metalness = 0 ) => new THREE.MeshPhysicalMaterial( { color, roughness, metalness } );

function dielectric( m ) {

	m.metalness = 0;
	getFallback( m ).metalness = 0;
	return m;

}

// ---- types -------------------------------------------------------------------------
// make( family, { color, seed, params } ) -> custom material. Families describe how the
// mesh is shaped, because some metals are shaded by geometry-bound procedures:
//   default  generic surface (tubes, plates, bolts, spheres ...)
//   turned   lathe-turned part of revolution (sleeves, collars, caps); params: axis, origin
//   shaft    ray-marched barbell shaft; params: axis, origin, radius, segments, knurl, pitch ...
//   knurl    diamond-knurled bar; params: radius, axis, origin, bands ...
const TURNED = { chrome: 'chrome', zinc: 'zinc', blackZinc: 'blackOxide', bareSteel: 'steel', brass: 'bronze', ceramicCoat: 'blackOxide' };
const KNURL = { chrome: 'chrome', zinc: 'bright', blackZinc: 'black', bareSteel: 'bright', brass: 'bright', ceramicCoat: 'black' };
const SHAFT = { chrome: 'hardChrome', blackZinc: 'blackZinc', bareSteel: 'bareSteel', ceramicCoat: 'ceramicCoat' };

function metal( type, family, o, surface ) {

	const hex = new THREE.Color( o.color ).getHex();
	const diel = type === 'ceramicCoat';
	if ( family === 'turned' && isFn( M.createTurnedMetalMaterial ) ) {

		const m = M.createTurnedMetalMaterial( { ...o.params, finish: TURNED[ type ], color: hex, seed: o.seed } );
		return diel ? dielectric( m ) : m;

	}

	if ( family === 'shaft' && isFn( M.createBarbellShaftMaterial ) ) {

		return M.createBarbellShaftMaterial( { ...o.params, finish: SHAFT[ type ] ?? 'bareSteel', color: hex, seed: o.seed } );

	}

	if ( family === 'knurl' && isFn( M.createKnurlMaterial ) ) {

		const m = M.createKnurlMaterial( { ...o.params, finish: KNURL[ type ], seed: o.seed } );
		return diel ? dielectric( m ) : m;

	}

	return surface();

}

export const FINISH_TYPES = {
	powderCoat: {
		label: 'Powder coat', kind: 'coating', color: 0x1b1c1e, lift: true,
		swatches: [ 0x1b1c1e, 0x3a3d41, PLATINUM, 0xe8e8e4, 0xa8141b, 0xc4471c, 0x1b3a73, 0x1f4a35 ],
		make: ( f, o ) => M.createPowderCoatMaterial( { ...o.params, color: o.color, seed: o.seed } ),
	},
	paint: {
		label: 'Gloss paint', kind: 'coating', color: 0xc8102e,
		swatches: [ 0xc8102e, 0x1d4f9c, 0xe0b020, 0xe8e8e4, 0x17181a, 0x2f7d4f ],
		make: ( f, o ) => M.createPaintedSteelMaterial( { ...o.params, color: o.color, seed: o.seed } ),
	},
	ceramicCoat: {
		label: 'Ceramic coat', kind: 'coating', color: 0x37506e, lift: true,
		swatches: [ 0x37506e, 0x3d4a3a, 0x8a7a5c, 0x2b2b2b, 0xa8141b, 0x8f939a ],
		make: ( f, o ) => metal( 'ceramicCoat', f, o, () => M.createPowderCoatMaterial( { peel: 0.25, sheen: 0.12, roughness: 0.5, wear: 0.1, ...o.params, color: o.color, seed: o.seed } ) ),
	},
	chrome: {
		label: 'Chrome', kind: 'metal', color: 0xe4e6e8,
		swatches: [ 0xe4e6e8, 0xb8bcc0, 0x6f7377, 0x3a3c3f, 0xd6b25e ],
		make: ( f, o ) => metal( 'chrome', f, o, () => M.createChromeMaterial( { ...o.params, color: o.color, seed: o.seed } ) ),
	},
	zinc: {
		label: 'Zinc', kind: 'metal', color: 0xc9d0d6,
		swatches: [ 0xc9d0d6, 0xd9c27a ],
		make: ( f, o ) => metal( 'zinc', f, o, () => M.createZincMaterial( { ...o.params, color: o.color, seed: o.seed } ) ),
	},
	blackZinc: {
		label: 'Black zinc', kind: 'metal', color: 0x2d2e31,
		swatches: [ 0x2d2e31, 0x3b3d40, 0x1a1b1d ],
		make: ( f, o ) => metal( 'blackZinc', f, o, () => M.createZincMaterial( { roughness: 0.3, ...o.params, color: o.color, seed: o.seed } ) ),
	},
	bareSteel: {
		label: 'Bare steel', kind: 'metal', color: 0xa9abad,
		swatches: [ 0xa9abad, 0x8f9195, 0xc2c4c6 ],
		make: ( f, o ) => metal( 'bareSteel', f, o, () => M.createZincMaterial( { roughness: 0.26, ...o.params, color: o.color, seed: o.seed } ) ),
	},
	brass: {
		label: 'Brass', kind: 'metal', color: 0xc9a15a,
		swatches: [ 0xc9a15a, 0xb5814c, 0xd8b36a ],
		make: ( f, o ) => metal( 'brass', f, o, () => M.createChromeMaterial( { roughness: 0.18, ...o.params, color: o.color, seed: o.seed } ) ),
	},
	vinyl: {
		label: 'Vinyl', kind: 'coating', color: 0x17181a, sheenMix: 0.35,
		swatches: [ 0x17181a, 0x3a3d41, 0x6c6f73, 0x1b3a73, 0xa8141b, 0x1d4f9c, 0xb08a5a, 0xe8e8e4 ],
		make: ( f, o ) => ( isFn( M.createUpholsteryMaterial )
			? M.createUpholsteryMaterial( { ...o.params, color: o.color, seed: o.seed } )
			: plain( o.color, 0.5 ) ),
	},
	rubber: {
		label: 'Rubber', kind: 'coating', color: 0x161718,
		swatches: [ 0x161718, 0x2a2b2d, 0x8c1c1c, 0x1d3f7a ],
		make: ( f, o ) => M.createRubberMaterial( { ...o.params, color: o.color, seed: o.seed } ),
	},
	uhmw: {
		label: 'UHMW', kind: 'coating', color: 0x141414,
		swatches: [ 0x141414, 0xf2f0ea, 0x3a6ea5, 0xa8141b ],
		make: ( f, o ) => M.createUHMWMaterial( { ...o.params, color: o.color, seed: o.seed } ),
	},
	gripTape: {
		label: 'Grip tape', kind: 'coating', color: 0x6e7072, sheenMix: 0.4,
		swatches: [ 0x6e7072, 0x3a3b3d, 0x8d9093, 0xa8141b ],
		make: ( f, o ) => ( isFn( M.createGripTapeMaterial )
			? M.createGripTapeMaterial( { ...o.params, color: o.color, seed: o.seed } )
			: plain( o.color, 0.92 ) ),
	},
	// nylon-coated 7x19 wire rope (cable machines); not in any standard slot: assets declare a
	// `cable` slot in meta.finishSlots with types: ['cable']
	cable: {
		label: 'Coated cable', kind: 'coating', color: 0x1a1b1d,
		swatches: [ 0x1a1b1d, 0x3a3d41, 0x8d9196, 0xc9ccd0, 0xa8141b, 0x1d4f9c ],
		make: ( f, o ) => ( isFn( M.createCableMaterial )
			? M.createCableMaterial( { ...o.params, color: o.color, seed: o.seed } )
			: plain( o.color, 0.35 ) ),
	},
	// Olympic plates (iron-plates): overmolded rubber / cast urethane, pebbled moulding, edge wear, chalk
	plateRubber: {
		label: 'Plate rubber', kind: 'coating', color: 0x151617, sheenMix: 0.18,
		swatches: [ 0x151617, 0x2b2d30, 0x4b4e52, 0x8c1c1c, 0x1d3f7a, 0x2f6b3a ],
		make: ( f, o ) => createPlateSurfaceMaterial( { ...o.params, kind: 'rubber', color: o.color, seed: o.seed } ),
	},
	plateUrethane: {
		label: 'Plate urethane', kind: 'coating', color: 0x131416, sheenMix: 0.18,
		swatches: [ 0x131416, 0x2b2d30, 0x4b4e52, 0xa2262a, 0x1f4f9a, 0x2f6b3a, 0xc9a227, 0xd9d9d4 ],
		make: ( f, o ) => createPlateSurfaceMaterial( { ...o.params, kind: 'urethane', color: o.color, seed: o.seed } ),
	},
	// lifting platform: lacquered hardwood strips (swatches = wood presets) and drop-zone crumb rubber
	wood: {
		label: 'Lacquered wood', kind: 'coating', color: WOOD_SWATCHES.maple,
		swatches: Object.values( WOOD_SWATCHES ),
		make: ( f, o ) => createPlatformWoodMaterial( { ...o.params, color: o.color, seed: o.seed } ),
	},
	dropRubber: {
		label: 'Drop-zone rubber', kind: 'coating', color: 0x161718, sheenMix: 0.12,
		swatches: [ 0x161718, 0x232427, 0x2e3033, 0x3a2a26 ],
		make: ( f, o ) => createDropRubberMaterial( { ...o.params, color: o.color, seed: o.seed } ),
	},
};

const ALL_METAL = [ 'chrome', 'zinc', 'blackZinc', 'bareSteel', 'brass' ];

/** Standard slots. meta.finishSlots may override any of them or add new ones. */
export const STANDARD_SLOTS = {
	frame: { label: 'Frame', types: [ 'powderCoat', 'paint', 'ceramicCoat', 'bareSteel', 'zinc', 'chrome' ], default: { type: 'powderCoat', color: 0x1b1c1e } },
	upholstery: { label: 'Upholstery', types: [ 'vinyl' ], default: { type: 'vinyl', color: 0x17181a } },
	metal: { label: 'Metal', types: [ ...ALL_METAL, 'ceramicCoat' ], default: { type: 'chrome', color: 0xe4e6e8 } },
	hardware: { label: 'Hardware', types: [ 'zinc', 'blackZinc', 'bareSteel', 'chrome', 'brass' ], default: { type: 'zinc', color: 0xc9d0d6 } },
	rubber: { label: 'Rubber', types: [ 'rubber' ], default: { type: 'rubber', color: 0x161718 } },
	plastic: { label: 'Plastic', types: [ 'uhmw', 'rubber' ], default: { type: 'uhmw', color: 0x141414 } },
	grip: { label: 'Grip', types: [ 'gripTape' ], default: { type: 'gripTape', color: 0x6e7072 } },
	accent: { label: 'Accent', types: [ 'paint', 'powderCoat', ...ALL_METAL, 'ceramicCoat', 'vinyl' ], default: { type: 'paint', color: 0xc8102e } },
};

// ---- finish spec parsing -------------------------------------------------------------
/** Normalise any finish spec to { preset?, slots: { name: rawPatch } }. */
export function parseFinishSpec( input ) {

	const out = { slots: {} };
	if ( input == null || input === '' ) return out;
	if ( typeof input === 'string' ) {

		const t = input.trim();
		if ( ! t.startsWith( '{' ) ) {

			out.preset = t;
			return out;

		}

		try {

			input = JSON.parse( t );

		} catch ( e ) {

			console.warn( '[finish] could not parse finish JSON:', e.message );
			return out;

		}

	}

	if ( typeof input !== 'object' ) return out;
	for ( const [ k, v ] of Object.entries( input ) ) {

		if ( k === 'preset' ) out.preset = v;
		else if ( k === 'slots' && v && typeof v === 'object' ) Object.assign( out.slots, v );
		else out.slots[ k ] = v;

	}

	return out;

}

const HEX_RE = /^(#[0-9a-f]{3}|#?[0-9a-f]{6})$/i;

/** Raw slot patch (colour | type name | object) -> { type?, color?('#hex'), roughness?, wear?, metalness? }. */
function normPatch( v ) {

	if ( v == null ) return {};
	if ( typeof v === 'number' || v.isColor ) return { color: toHex( v ) };
	if ( typeof v === 'string' ) {

		if ( FINISH_TYPES[ v ] ) return { type: v };
		if ( HEX_RE.test( v ) ) return { color: toHex( v.startsWith( '#' ) ? v : `#${v}` ) };
		if ( THREE.Color.NAMES[ v.toLowerCase() ] !== undefined ) return { color: toHex( v.toLowerCase() ) };
		console.warn( `[finish] unrecognised slot value "${v}"` );
		return {};

	}

	const out = {};
	if ( v.type !== undefined ) out.type = v.type;
	if ( v.color !== undefined ) out.color = toHex( v.color );
	if ( v.roughness !== undefined ) out.roughness = v.roughness;
	if ( v.wear !== undefined ) out.wear = v.wear;
	if ( v.metalness !== undefined ) out.metalness = v.metalness;
	return out;

}

/** Merge a patch over a slot value; type changes reset colour/roughness sensibly. */
function mergeValue( name, def, cur, rawPatch ) {

	const p = normPatch( rawPatch );
	const next = { ...cur };
	if ( p.type !== undefined && p.type !== cur.type ) {

		if ( ! FINISH_TYPES[ p.type ] ) console.warn( `[finish] unknown type "${p.type}" for slot "${name}"` );
		else if ( ! def.types.includes( p.type ) ) console.warn( `[finish] slot "${name}" does not allow type "${p.type}" (allowed: ${def.types.join( ', ' )})` );
		else {

			// coating -> coating keeps the colour; anything involving a metal takes the new type's own colour
			const keep = p.color === undefined && FINISH_TYPES[ cur.type ].kind === 'coating' && FINISH_TYPES[ p.type ].kind === 'coating';
			next.type = p.type;
			if ( p.color === undefined && ! keep ) next.color = toHex( FINISH_TYPES[ p.type ].color );
			delete next.roughness;
			delete next.metalness;

		}

	}

	if ( p.color !== undefined ) next.color = p.color;
	if ( p.roughness !== undefined ) {

		if ( p.roughness === null ) delete next.roughness;
		else next.roughness = p.roughness;

	}

	if ( p.wear !== undefined ) {

		if ( p.wear === null ) delete next.wear;
		else next.wear = p.wear;

	}

	if ( p.metalness !== undefined ) {

		if ( p.metalness === null ) delete next.metalness;
		else next.metalness = p.metalness;

	}

	return next;

}

/** { type, color } -> full value with hex-string colour (type default colour if none). */
function fullValue( name, def, v ) {

	const type = v?.type && def.types.includes( v.type ) ? v.type : def.types[ 0 ];
	const out = { type, color: toHex( v?.color ?? FINISH_TYPES[ type ].color ) };
	if ( v?.roughness != null ) out.roughness = v.roughness;
	if ( v?.wear != null ) out.wear = v.wear;
	if ( v?.metalness != null ) out.metalness = v.metalness;
	return out;

}

/**
 * Apply a parsed spec. base0 = asset defaults (used when a preset resets), cur = starting point.
 * A preset reaches the asset through presetSlotsFor (preset slots, finishSlots[].presetFrom,
 * meta.presetFinish), each value merged over the asset default of its slot.
 */
function compute( slots, base0, cur, spec, quiet = false, meta = null ) {

	const parsed = parseFinishSpec( spec );
	let base = cur;
	if ( parsed.preset !== undefined ) {

		base = { ...base0 };
		const preset = findPreset( parsed.preset );
		if ( ! preset ) console.warn( `[finish] unknown preset "${parsed.preset}" (have: ${PRESET_NAMES.join( ', ' )})` );
		else {

			const own = assetPresetTable( meta, preset );
			for ( const [ name, v ] of Object.entries( presetSlotsFor( preset, meta, ( n ) => slots[ n ]?.types ) ) ) {

				if ( ! slots[ name ] ) {

					if ( name in own && ! quiet ) console.warn( `[finish] presetFinish "${preset.name}": unknown slot "${name}"` );
					continue;

				}

				// a preset colour carries its own metalness: the asset default's flake (platinum 0.35)
				// must not turn the preset's black / red into a metallic
				const from = { ...base0[ name ] };
				if ( v && typeof v === 'object' && v.color !== undefined && v.metalness === undefined ) delete from.metalness;
				base[ name ] = mergeValue( name, slots[ name ], from, v );

			}

		}

	} else base = { ...base };

	for ( const [ name, v ] of Object.entries( parsed.slots ) ) {

		if ( ! slots[ name ] ) {

			if ( ! quiet ) console.warn( `[finish] unknown slot "${name}" (have: ${Object.keys( slots ).join( ', ' )})` );
			continue;

		}

		base[ name ] = mergeValue( name, slots[ name ], base[ name ], v );

	}

	return base;

}

/** The preset a finish spec names (canonical name), null for none / unknown. Reads a hidden `preset`
 *  on getFinish() output too, so a rebuild with the current finish keeps following the same preset. */
function presetName( spec ) {

	let name = null;
	if ( typeof spec === 'string' ) {

		const t = spec.trim();
		if ( ! t ) return null;
		if ( ! t.startsWith( '{' ) ) name = t;
		else {

			try {

				name = JSON.parse( t )?.preset ?? null;

			} catch {

				return null;

			}

		}

	} else if ( spec && typeof spec === 'object' ) name = spec.preset ?? null;
	return name == null ? null : findPreset( name )?.name ?? null;

}

// ---- material entries ---------------------------------------------------------------------
const snap = ( m ) => ( { rough: m.roughness ?? 0.5, cc: m.clearcoatRoughness ?? 0, metal: m.metalness ?? 0 } );
const readWear = ( m ) => m.gymUniforms?.uWear?.value ?? m.gymUniforms?.uUphWear?.value?.x ?? null;

function writeWear( m, w ) {

	const u = m.gymUniforms;
	if ( ! u ) return;
	if ( u.uWear ) u.uWear.value = w;
	if ( u.uUphWear ) u.uUphWear.value.x = w;

}

/** One cached material (custom + plain twin) that can take a slot value in place. */
class Entry {

	constructor( type, mat ) {

		this.type = type;
		this.mat = mat;
		this.fb = getFallback( mat );
		this.baseM = snap( mat );
		this.baseF = snap( this.fb );
		this.baseWear = readWear( mat );
		// fallback colour = custom colour * tint (the knurl fallback is darker, for instance)
		const ratio = ( a, b ) => ( b > 1e-6 ? a / b : 1 );
		this.tint = new THREE.Color( ratio( this.fb.color.r, mat.color.r ), ratio( this.fb.color.g, mat.color.g ), ratio( this.fb.color.b, mat.color.b ) );

	}

	apply( v ) {

		const T = FINISH_TYPES[ v.type ];
		const c = new THREE.Color( v.color );
		if ( T.lift ) liftBlack( c );
		for ( const m of new Set( [ this.mat, this.fb ] ) ) {

			m.color.copy( c );
			if ( T.sheenMix !== undefined && m.sheenColor ) m.sheenColor.copy( c ).lerp( WHITE, T.sheenMix );

		}

		if ( this.fb !== this.mat ) this.fb.color.copy( c ).multiply( this.tint );
		this._rough( this.mat, this.baseM, v.roughness, 0 );
		if ( this.fb !== this.mat ) this._rough( this.fb, this.baseF, v.roughness, this.baseF.rough - this.baseM.rough );
		for ( const [ m, b ] of [ [ this.mat, this.baseM ], [ this.fb, this.baseF ] ] ) if ( m.metalness !== undefined ) m.metalness = v.metalness === undefined ? b.metal : THREE.MathUtils.clamp( v.metalness, 0, 1 );
		const w = v.wear ?? this.baseWear;
		if ( w !== null && w !== undefined ) writeWear( this.mat, w );

	}

	_rough( m, base, r, delta ) {

		const rough = r === undefined ? base.rough : THREE.MathUtils.clamp( r + delta, 0, 1 );
		if ( m.roughness === undefined ) return;
		m.roughness = rough;
		if ( base.cc > 0 && base.rough > 0 && m.clearcoat > 0 ) m.clearcoatRoughness = Math.min( 1, base.cc * rough / base.rough );

	}

	dispose() {

		this.mat.dispose();
		if ( this.fb !== this.mat ) this.fb.dispose();

	}

}

// ---- per-asset state -----------------------------------------------------------------------
const STATES = new WeakMap();

function state( root ) {

	const st = STATES.get( root );
	if ( ! st ) throw new Error( 'finish: this group was never initialised - call initFinish(root, meta, options.finish) at the end of build()' );
	return st;

}

/**
 * Tag a mesh with a finish slot. Returns the mesh.
 * @param {THREE.Mesh} mesh
 * @param {string} slot   frame | upholstery | metal | hardware | rubber | plastic | grip | accent | a slot declared in meta.finishSlots
 * @param {object} [o]
 * @param {'default'|'turned'|'shaft'|'knurl'} [o.family]  how the part is shaped (default 'default')
 * @param {number} [o.seed]    pattern seed (parts with the same slot/type/seed/params share one material)
 * @param {object} [o.params]  geometry-bound factory options (axis, origin, radius, segments, stitch, flecks ...)
 */
export function finishTag( mesh, slot, o = {} ) {

	mesh.userData.finishSlot = slot;
	if ( o.family ) mesh.userData.finishFamily = o.family;
	if ( o.seed !== undefined ) mesh.userData.finishSeed = o.seed;
	if ( o.params ) mesh.userData.finishParams = o.params;
	return mesh;

}

function buildSlotDefs( meta ) {

	const defs = {};
	const declared = meta?.finishSlots ?? {};
	const names = [ ...Object.keys( STANDARD_SLOTS ), ...Object.keys( declared ).filter( ( k ) => ! STANDARD_SLOTS[ k ] ) ];
	for ( const name of names ) {

		const std = STANDARD_SLOTS[ name ];
		const d = declared[ name ] ?? {};
		const types = ( d.types ?? std?.types ?? [] ).filter( ( t ) => {

			if ( FINISH_TYPES[ t ] ) return true;
			console.warn( `[finish] slot "${name}": unknown type "${t}" in meta` );
			return false;

		} );
		if ( ! types.length ) continue;
		const def = { name, label: d.label ?? std?.label ?? name, types };
		def.default = fullValue( name, def, { ...( std?.default ?? {} ), ...( d.default ?? {} ) } );
		defs[ name ] = def;

	}

	return defs;

}

function setMeshMaterial( mesh, mat ) {

	if ( mesh.__gymCustomMaterial ) {

		mesh.__gymCustomMaterial = mat; // viewer is in fallback mode: keep showing the twin
		mesh.material = getFallback( mat );

	} else mesh.material = mat;

}

function assignSlot( st, name, value ) {

	const live = new Set();
	for ( const mesh of st.meshes.get( name ) ) {

		const u = mesh.userData;
		const family = u.finishFamily ?? 'default';
		const seed = u.finishSeed ?? 0;
		const params = u.finishParams ?? {};
		const key = [ name, value.type, family, seed, JSON.stringify( params ) ].join( '|' );
		let entry = st.entries.get( key );
		if ( ! entry ) {

			const T = FINISH_TYPES[ value.type ];
			entry = new Entry( value.type, T.make( family, { color: FINISH_TYPES[ value.type ].color, seed, params } ) );
			st.entries.set( key, entry );

		}

		entry.apply( value );
		live.add( entry );
		setMeshMaterial( mesh, entry.mat );

	}

	st.live.set( name, live );

}

const same = ( a, b ) => a.type === b.type && a.color === b.color && a.roughness === b.roughness && a.wear === b.wear && a.metalness === b.metalness;

function commit( root, st, next ) {

	for ( const name of st.meshes.keys() ) {

		const o = st.current[ name ], n = next[ name ];
		if ( o && same( o, n ) ) continue;
		if ( ! o || o.type !== n.type ) assignSlot( st, name, n );
		else for ( const e of st.live.get( name ) ) e.apply( n );

	}

	st.current = next;
	root.userData.finish = getFinish( root );
	for ( const n of nestedFinishes( root ) ) follow( n, st.preset );

}

// ---- nested finishes (plates on a host) --------------------------------------------------------
const FOLLOWED = new WeakMap(); // nested group -> the host preset it last followed

/** Finished groups below root, not descending into them (they manage their own subtree). */
function nestedFinishes( root ) {

	const out = [];
	const walk = ( o ) => {

		for ( const c of o.children ) {

			if ( STATES.has( c ) ) out.push( c );
			else walk( c );

		}

	};

	walk( root );
	return out;

}

function follow( group, preset ) {

	const hook = group.userData.finishFollow;
	if ( typeof hook !== 'function' ) return;
	if ( ( FOLLOWED.get( group ) ?? null ) === preset ) return;
	FOLLOWED.set( group, preset );
	hook( preset );

}

/**
 * Let a finished group that was added to a built host (plates loaded after build) take the host's
 * current house preset now (its `userData.finishFollow` hook). No-op if either side has no finish.
 */
export function followHostFinish( host, group ) {

	const st = STATES.get( host );
	if ( ! st || ! STATES.has( group ) ) return;
	follow( group, st.preset );

}

/**
 * The asset's own preset hook: `root.userData.onFinishPreset( presetName | null )` runs after a house
 * preset is applied to the root (initFinish / applyFinish with a preset, every time) and after
 * resetFinish (null). For looks a slot table can not express (per-instance colours, e.g. colour-coded
 * plates by weight). The hook may call applyFinish on the root; it is not re-entered meanwhile.
 */
function presetHook( root, st ) {

	const hook = root.userData.onFinishPreset;
	if ( typeof hook !== 'function' || st.inHook ) return;
	st.inHook = true;
	try {

		hook( st.preset );

	} finally {

		st.inHook = false;

	}

}

/** The house preset the group's finish last applied (canonical name), or null. */
export const getFinishPreset = ( root ) => state( root ).preset;

// ---- public API ------------------------------------------------------------------------------
/**
 * Wire the finish system into a built asset. Call last in build(). Collects every mesh with
 * userData.finishSlot, resolves defaults (standard slot < meta.finishSlots < meta.defaultFinish
 * < `spec`) and assigns the materials.
 * @param {THREE.Group} root
 * @param {object} meta   the asset's meta.json (finishSlots, defaultFinish)
 * @param {string|object} [spec]  options.finish
 * @returns {THREE.Group} root
 */
export function initFinish( root, meta, spec ) {

	if ( STATES.has( root ) ) disposeFinish( root );
	const slots = buildSlotDefs( meta );
	const meshes = new Map();
	const unknown = [], untagged = [];
	const visit = ( o ) => {

		if ( o !== root && STATES.has( o ) ) return; // a nested finished group (plates): its own slots
		if ( o.isMesh ) {

			const s = o.userData.finishSlot;
			if ( ! s ) untagged.push( o.name || o.uuid );
			else if ( ! slots[ s ] ) unknown.push( { mesh: o.name || o.uuid, slot: s } );
			else {

				if ( ! meshes.has( s ) ) meshes.set( s, [] );
				meshes.get( s ).push( o );

			}

		}

		for ( const c of o.children ) visit( c );

	};

	visit( root );
	if ( untagged.length ) console.warn( `[finish] ${meta?.id ?? root.name}: ${untagged.length} untagged mesh(es): ${untagged.slice( 0, 6 ).join( ', ' )}${untagged.length > 6 ? ', ...' : ''}` );
	for ( const u of unknown ) console.warn( `[finish] ${meta?.id ?? root.name}: mesh "${u.mesh}" uses undeclared slot "${u.slot}"` );

	// ordered like the slot defs
	const used = new Map( Object.keys( slots ).filter( ( n ) => meshes.has( n ) ).map( ( n ) => [ n, meshes.get( n ) ] ) );
	const slotDefaults = Object.fromEntries( Object.entries( slots ).map( ( [ n, d ] ) => [ n, d.default ] ) );
	const defaults = compute( slots, slotDefaults, slotDefaults, meta?.defaultFinish, true, meta );
	const st = { meta, slots, meshes: used, defaults, current: {}, entries: new Map(), live: new Map(), unknown, untagged, preset: presetName( spec ), inHook: false };
	STATES.set( root, st );
	commit( root, st, compute( slots, defaults, defaults, lockFinishSpec( spec, meta ), false, meta ) );
	if ( parseFinishSpec( spec ).preset !== undefined ) presetHook( root, st );
	return root;

}

/**
 * Change the finish live. `patch` is a finish spec (see header). A preset name or { preset } resets
 * every slot to the asset default first; a plain per-slot patch merges over the current finish.
 * @returns the full current finish
 */
export function applyFinish( root, patch ) {

	const st = state( root );
	const p = parseFinishSpec( patch ).preset;
	if ( p !== undefined && findPreset( p ) ) st.preset = findPreset( p ).name;
	commit( root, st, compute( st.slots, st.defaults, st.current, lockFinishSpec( patch, st.meta ), false, st.meta ) );
	if ( p !== undefined && findPreset( p ) ) presetHook( root, st );
	return getFinish( root );

}

/** Back to the asset's own default finish (meta.defaultFinish over the slot defaults). */
export function resetFinish( root ) {

	const st = state( root );
	st.preset = null;
	commit( root, st, { ...st.defaults } );
	presetHook( root, st );
	return getFinish( root );

}

const out = ( v ) => ( { ...v } );

/** Current full finish of the slots this asset uses: { slot: { type, color:'#rrggbb', roughness?, wear?, metalness? } }. Plain JSON. */
export function getFinish( root ) {

	const st = state( root );
	const f = Object.fromEntries( [ ...st.meshes.keys() ].map( ( n ) => [ n, out( st.current[ n ] ) ] ) );
	// hidden (not in JSON / Object.keys): lets build( { finish: getFinish( old ) } ) keep the preset for nested groups
	Object.defineProperty( f, 'preset', { value: st.preset, enumerable: false } );
	return f;

}

/** The asset's default finish (what resetFinish restores). */
export function getDefaultFinish( root ) {

	const st = state( root );
	return Object.fromEntries( [ ...st.meshes.keys() ].map( ( n ) => [ n, out( st.defaults[ n ] ) ] ) );

}

/** Everything a UI needs: used slots with labels, allowed types (+ swatches) and current values, plus preset names. */
export function getFinishInfo( root ) {

	const st = state( root );
	return {
		presets: PRESET_NAMES,
		slots: [ ...st.meshes.keys() ].map( ( n ) => ( {
			name: n,
			label: st.slots[ n ].label,
			types: st.slots[ n ].types.map( ( t ) => ( { id: t, label: FINISH_TYPES[ t ].label, kind: FINISH_TYPES[ t ].kind, color: toHex( FINISH_TYPES[ t ].color ), swatches: FINISH_TYPES[ t ].swatches.map( toHex ) } ) ),
			value: out( st.current[ n ] ),
			default: out( st.defaults[ n ] ),
			meshes: st.meshes.get( n ).length,
		} ) ),
	};

}

/** Checklist helper: which meshes are untagged / use undeclared slots, which declared slots are unused. */
export function auditFinish( root ) {

	const st = state( root );
	return {
		untagged: [ ...st.untagged ],
		unknownSlots: [ ...st.unknown ],
		usedSlots: [ ...st.meshes.keys() ],
		unusedDeclared: Object.keys( st.meta?.finishSlots ?? {} ).filter( ( n ) => ! st.meshes.has( n ) ),
	};

}

/** True if this group was initialised with initFinish (assets that have not adopted the system return false). */
export const hasFinish = ( root ) => STATES.has( root );

/** Release the finish materials (call when an asset is discarded). */
export function disposeFinish( root ) {

	const st = STATES.get( root );
	if ( ! st ) return;
	for ( const e of st.entries.values() ) e.dispose();
	STATES.delete( root );

}
