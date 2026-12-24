// The gym's own finishes. They are explicit per-slot colours, not house presets, so nested plates and
// bumpers keep their own colours. House look: matte black frames, red pads, chrome and black fasteners.
import { STANDARD_SLOTS } from '../../core/finish.js';

const RED = '#a40e17';
const BLACK = '#232528'; // about 2 % : a matte black that still shows its shape

const black = { type: 'powderCoat', color: BLACK, metalness: null };
const machine = {
	frame: black, arm: black, bearing: black, cover: { color: '#1f2022', metalness: null },
	upholstery: { type: 'vinyl', color: RED },
	hardware: { type: 'zinc', color: '#c9d0d6' },
	accent: { type: 'paint', color: RED, metalness: null },
	plastic: { color: '#1c1d1f' }, shroud: { color: '#26282b', metalness: null }, skirt: { color: '#232528' },
	placard: { color: '#161618' }, stack: { color: '#1b1c1e' }, stitch: { color: RED },
	seat: { color: RED }, handle: { color: '#1c1d1f' }, trays: black, brackets: black, tubes: black, apron: { color: '#1b1c1e' }, clamp: black,
	motor: { color: '#1f2123' },
};

export const SCENE_FINISHES = {
	// black frame, red pads: about three quarters of the gym
	house: machine,
	// the heroes: red frame, black pads
	red: { ...machine, frame: { type: 'powderCoat', color: RED, metalness: null }, upholstery: { type: 'vinyl', color: '#17181a' }, accent: { type: 'paint', color: BLACK, metalness: null }, cage: { color: RED }, doors: { color: RED, metalness: null }, seat: { color: '#1a1b1d' }, stitch: { color: RED } },
	// second set of the big rows: platinum frame, red pads
	platinum: { ...machine, frame: { type: 'powderCoat', color: '#7d7c79', metalness: 0.35 } },
	// raw brushed steel
	steel: { ...machine, frame: { type: 'bareSteel', color: '#a9abad' } },
};

// what a slot of one asset does differently (its bars, plates and kit keep the asset's own colours)
const PER_ASSET = {
	'iron-plates': {}, 'bumper-plates': {}, 'change-plates': {}, collars: {}, kettlebells: {}, dumbbells: {}, 'fixed-barbells': {},
	'olympic-barbell': {}, 'ez-curl-bar': {}, 'trap-bar': {}, 'multi-grip-bar': {}, 'technique-bar': { shaft: { color: RED }, endcap: { color: RED } },
	'safety-squat-bar': { upholstery: { color: RED } },
	'lifting-platform': { frame: { color: '#1b1c1e' } },
	'cable-crossover': { accent: { type: 'paint', color: RED } },
	'hvls-fan': { airfoils: { type: 'powderCoat', color: '#1d1e20' }, accent: { color: RED }, motor: { color: '#1f2123' } },
	mats: { ...machine, mat: { color: '#1c1d1f' }, eyelet: { color: RED } },
	'foam-rollers': { ...machine, core: { color: RED } },
	'water-fountain': {}, 'cleaning-station': {}, 'chalk-bowl': { frame: black }, speakers: { frame: black, clamp: black, grille: { color: '#232427' } },
	'reception-desk': { frame: black, panels: { color: '#1b1c1e' } },
	'band-board': { frame: black },
};

/** Finish spec of a slot: the named scene finish cut down to the slots this asset has. */
export function sceneFinish( name, asset, meta ) {

	const src = PER_ASSET[ asset ] ?? SCENE_FINISHES[ name ] ?? null;
	if ( ! src ) return name; // a house preset by name
	const own = meta?.finishSlots ?? {};
	const out = {};
	for ( const [ slot, v ] of Object.entries( name === 'red' && asset === 'cable-crossover' ? { ...SCENE_FINISHES.red, ...src, accent: { color: '#e9e9e4' } } : src ) ) {

		if ( ! ( slot in own ) && ! ( slot in STANDARD_SLOTS ) ) continue;
		const types = own[ slot ]?.types;
		const p = { ...v };
		if ( types && p.type && ! types.includes( p.type ) ) delete p.type;
		out[ slot ] = p;

	}

	return out;

}
