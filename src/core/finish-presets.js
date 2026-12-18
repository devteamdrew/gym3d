// Named finish looks usable on any asset. A preset lists only the slots it cares
// about; every other slot keeps the asset's own default (see finish.js).
//
// Slot value = { type, color, roughness?, wear? }; colours are 0xRRGGBB (sRGB) or '#rrggbb'.
// Types: powderCoat, paint, ceramicCoat, chrome, zinc, blackZinc, bareSteel, brass,
//        vinyl, rubber, uhmw, gripTape  (see FINISH_TYPES in finish.js).
//
// Presets may name slots an asset does not have (e.g. `shaft` on a bench): they are ignored.

const BLACK = 0x1b1c1e;
const NAVY = 0x1b3a73;
// House platinum: a light warm-grey METALLIC powder coat (commercial-style platinum). The colour
// alone (no flake) reads near-white under the studio key, so it always travels with its metalness.
// Every asset whose own default is platinum uses this same value (meta.json defaultFinish.frame).
export const PLATINUM = 0x7d7c79;
export const PLATINUM_METALNESS = 0.35;
const PLATINUM_COAT = { type: 'powderCoat', color: PLATINUM, metalness: PLATINUM_METALNESS };
const COMP_BLUE = 0x1d4f9c; // competition blue (IWF / IPF plate blue)
const COMP_RED = 0xc8102e; // competition red

export const PRESETS = [
	{
		name: 'Stealth Black',
		slots: {
			frame: { type: 'powderCoat', color: BLACK },
			upholstery: { type: 'vinyl', color: 0x17181a },
			metal: { type: 'blackZinc', color: 0x2d2e31 },
			hardware: { type: 'blackZinc', color: 0x2d2e31 },
			rubber: { type: 'rubber', color: 0x161718 },
			plastic: { type: 'uhmw', color: 0x141414 },
			grip: { type: 'gripTape', color: 0x3a3b3d },
			accent: { type: 'powderCoat', color: BLACK },
			shaft: { type: 'blackZinc', color: 0x2d2e31 },
		},
	},
	{
		name: 'Platinum / Navy',
		slots: {
			frame: { ...PLATINUM_COAT },
			upholstery: { type: 'vinyl', color: NAVY },
			metal: { type: 'chrome', color: 0xe4e6e8 },
			hardware: { type: 'zinc', color: 0xc9d0d6 },
			rubber: { type: 'rubber', color: 0x161718 },
			// navy UHMW (end caps, dome caps, J-cup liners): the navy reads on assets without pads too
			plastic: { type: 'uhmw', color: NAVY },
			grip: { type: 'gripTape', color: 0x6e7072 },
			accent: { type: 'paint', color: NAVY },
			shaft: { type: 'chrome', color: 0xcdd0d2 },
		},
	},
	{
		name: 'Platinum / Black',
		slots: {
			frame: { ...PLATINUM_COAT },
			upholstery: { type: 'vinyl', color: 0x17181a },
			metal: { type: 'chrome', color: 0xe4e6e8 },
			hardware: { type: 'blackZinc', color: 0x2d2e31 }, // black fasteners on platinum: the "black" of the name on unpadded assets
			rubber: { type: 'rubber', color: 0x161718 },
			plastic: { type: 'uhmw', color: 0x141414 },
			grip: { type: 'gripTape', color: 0x3a3b3d },
			accent: { type: 'paint', color: 0x17181a },
			shaft: { type: 'chrome', color: 0xcdd0d2 },
		},
	},
	{
		name: 'Red / Black',
		slots: {
			frame: { type: 'powderCoat', color: 0xa8141b },
			upholstery: { type: 'vinyl', color: 0x17181a },
			metal: { type: 'chrome', color: 0xe4e6e8 },
			hardware: { type: 'blackZinc', color: 0x2d2e31 },
			rubber: { type: 'rubber', color: 0x161718 },
			plastic: { type: 'uhmw', color: 0x141414 },
			grip: { type: 'gripTape', color: 0x3a3b3d },
			accent: { type: 'powderCoat', color: BLACK },
			shaft: { type: 'blackZinc', color: 0x2d2e31 },
		},
	},
	{
		name: 'White / Grey',
		slots: {
			frame: { type: 'powderCoat', color: 0xe8e8e4 },
			upholstery: { type: 'vinyl', color: 0x6c6f73 },
			metal: { type: 'chrome', color: 0xe4e6e8 },
			hardware: { type: 'zinc', color: 0xc9d0d6 },
			rubber: { type: 'rubber', color: 0x2a2b2d },
			plastic: { type: 'uhmw', color: 0xf2f0ea },
			grip: { type: 'gripTape', color: 0x8d9093 },
			accent: { type: 'powderCoat', color: 0x6c6f73 },
			shaft: { type: 'chrome', color: 0xcdd0d2 },
		},
	},
	{
		// Raw Steel: bare brushed steel with saddle-tan pads (industrial look; the tan keeps it apart
		// from the platinum presets on padded assets)
		name: 'Raw Steel',
		slots: {
			frame: { type: 'bareSteel', color: 0xa9abad },
			upholstery: { type: 'vinyl', color: 0x6b4a30 },
			metal: { type: 'bareSteel', color: 0xa9abad },
			hardware: { type: 'zinc', color: 0xc9d0d6 },
			rubber: { type: 'rubber', color: 0x161718 },
			plastic: { type: 'uhmw', color: 0x141414 },
			grip: { type: 'gripTape', color: 0x3a3b3d },
			accent: { type: 'bareSteel', color: 0x8f9195 },
			shaft: { type: 'bareSteel', color: 0xa9abad },
		},
	},
	{
		// Competition: gloss competition-blue frame with red pads / trim and bright chrome everywhere
		// (the IWF / IPF blue-red of calibrated plates); deliberately NOT a red frame, so it never reads
		// as a Red / Black clone. Assets map it further in meta.json (colour-coded plates, comp bar).
		name: 'Competition',
		slots: {
			frame: { type: 'paint', color: COMP_BLUE },
			upholstery: { type: 'vinyl', color: 0xa8141b },
			metal: { type: 'chrome', color: 0xe4e6e8 },
			hardware: { type: 'chrome', color: 0xe4e6e8 },
			rubber: { type: 'rubber', color: 0x161718 },
			plastic: { type: 'uhmw', color: 0x141414 },
			grip: { type: 'gripTape', color: 0x3a3b3d },
			accent: { type: 'paint', color: COMP_RED },
			shaft: { type: 'chrome', color: 0xcdd0d2 },
		},
	},
];

export const PRESET_NAMES = PRESETS.map( ( p ) => p.name );

const norm = ( s ) => String( s ).toLowerCase().replace( /[^a-z0-9]+/g, '' );

/** Find a preset by name, tolerant of case / spacing / punctuation ("platinum-navy" = "Platinum / Navy"). */
export function findPreset( name ) {

	const n = norm( name );
	return PRESETS.find( ( p ) => norm( p.name ) === n ) ?? null;

}

// ---- per-asset preset mapping ---------------------------------------------------------------
// House presets name the standard slots only. An asset maps them onto its own look in meta.json,
// all table-driven (no per-asset code in core):
//
//   "finishSlots": { "insert": { ..., "presetFrom": "metal" } }
//       the slot takes the preset's value of another slot (or the first of a list that the preset
//       names), INSTEAD of the preset's own value for this slot. A value whose type the slot does not
//       allow is reduced to its colour (the slot keeps its own type): e.g. tray mats that wear the
//       preset's accent colour.
//
//   "presetFinish": { "Competition": { "shaft": { "type": "chrome", "color": "#cdd0d2" }, "mat": null } }
//       per preset (names as in findPreset), slot values for this asset, applied over the asset default
//       after the preset (and presetFrom). null = keep the asset default for this slot under the preset.
//       A partial value ({ color }) keeps the asset default's type.
//
// Precedence for a preset: asset default < preset slots < presetFrom < presetFinish < locks < explicit
// slot values in the spec.

/** meta.presetFinish entry for a preset ({} if none). */
export function assetPresetTable( meta, preset ) {

	const tbl = meta?.presetFinish;
	const p = typeof preset === 'string' ? findPreset( preset ) : preset;
	if ( ! tbl || typeof tbl !== 'object' || ! p ) return {};
	for ( const [ k, v ] of Object.entries( tbl ) ) if ( norm( k ) === norm( p.name ) && v && typeof v === 'object' ) return v;
	return {};

}

/**
 * The slot values a house preset gives THIS asset: preset slots, re-routed through
 * finishSlots[slot].presetFrom, then meta.presetFinish[preset] on top (null entries removed).
 * @param {object|string} preset  preset object or name
 * @param {object} meta           asset meta.json
 * @param {(slot:string)=>string[]|undefined} [typesOf]  allowed types of a slot (presetFrom values of
 *                                another type are reduced to their colour); undefined = no check
 * @returns {object} { slot: value } (values are copies)
 */
export function presetSlotsFor( preset, meta, typesOf = () => undefined ) {

	const p = typeof preset === 'string' ? findPreset( preset ) : preset;
	if ( ! p ) return {};
	const out = {};
	for ( const [ k, v ] of Object.entries( p.slots ) ) out[ k ] = { ...v };
	for ( const [ slot, d ] of Object.entries( meta?.finishSlots ?? {} ) ) {

		if ( ! d || d.presetFrom == null ) continue;
		const src = [].concat( d.presetFrom ).find( ( s ) => p.slots[ s ] !== undefined );
		if ( src === undefined ) continue;
		const v = p.slots[ src ];
		const types = typesOf( slot );
		out[ slot ] = ! types || types.includes( v.type ) ? { ...v } : { color: v.color };

	}

	for ( const [ slot, v ] of Object.entries( assetPresetTable( meta, p ) ) ) {

		if ( v === null ) delete out[ slot ];
		else out[ slot ] = typeof v === 'object' ? { ...v } : v;

	}

	return out;

}

// ---- preset locks -----------------------------------------------------------------------
// A real part can keep its own finish whatever look the rest of the machine gets (the black
// version of a bench still ships a bright zinc ladder). An asset opts in per slot in meta.json:
//
//   "finishSlots": { "metal": { "label": "...", "default": { ... }, "presetLock": true } }
//
// presetLock: true                      keep the asset default for this slot under every preset
// presetLock: [ 'Stealth Black', ... ]  only under these presets (names as in findPreset)
//
// The kept value is meta.defaultFinish[slot] (if an object entry) else meta.finishSlots[slot].default.
// lockFinishSpec( spec, meta ) rewrites a preset spec into { preset, <locked slot>: default } so
// the plain finish system applies it unchanged; per-slot edits after the preset still work, and an
// explicit slot value in the spec wins over the lock.

/** [{ slot, presets: string[] | null, value }] for the slots this asset locks. */
export function presetLocks( meta ) {

	const out = [];
	for ( const [ slot, d ] of Object.entries( meta?.finishSlots ?? {} ) ) {

		if ( ! d || ! d.presetLock ) continue;
		const df = meta.defaultFinish && typeof meta.defaultFinish === 'object' ? meta.defaultFinish[ slot ] : undefined;
		const value = df ?? d.default;
		if ( value == null ) continue;
		out.push( { slot, presets: Array.isArray( d.presetLock ) ? d.presetLock : null, value } );

	}

	return out;

}

/** Finish spec with the asset's preset locks folded in (returns the input untouched when nothing applies). */
export function lockFinishSpec( spec, meta ) {

	const locks = presetLocks( meta );
	if ( ! locks.length || spec == null || spec === '' ) return spec;
	let obj;
	if ( typeof spec === 'string' ) {

		const t = spec.trim();
		if ( ! t.startsWith( '{' ) ) obj = { preset: t };
		else {

			try {

				obj = JSON.parse( t );

			} catch {

				return spec;

			}

		}

	} else if ( typeof spec === 'object' ) obj = { ...spec };
	else return spec;

	if ( ! obj || obj.preset == null ) return spec;
	const p = findPreset( obj.preset );
	if ( ! p ) return spec;
	const reach = presetSlotsFor( p, meta ); // slots this preset reaches on this asset
	const own = assetPresetTable( meta, p );
	let changed = false;
	for ( const l of locks ) {

		if ( l.presets && ! l.presets.some( ( n ) => norm( n ) === norm( p.name ) ) ) continue;
		// an explicit spec value wins; a slot the preset does not reach needs no lock; the asset's own
		// presetFinish entry for this preset is more specific than the lock
		if ( obj[ l.slot ] !== undefined || ! ( l.slot in reach ) || l.slot in own ) continue;
		obj[ l.slot ] = typeof l.value === 'object' ? { ...l.value } : l.value;
		changed = true;

	}

	return changed ? obj : spec;

}
