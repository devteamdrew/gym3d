// A 14 x 10 m strength studio: four half racks on platforms, a dumbbell wall, plate-loaded and cable machines, a turf lane.
const rack = ( x ) => ( { asset: 'half-rack', pos: [ x, - 4.02 ], rot: 0 } );
const bench = ( x, z, rot, backAngle ) => ( { asset: 'adjustable-bench', pos: [ x, z ], rot, options: { backAngle } } );
const platform = ( x ) => ( { floor: 'platform', rect: [ x - 1.22, x + 1.22, - 4.95, - 1.85 ] } );

export default {
	name: 'Strength studio',

	room: {
		length: 14, width: 10, height: 3.7,
		walls: { look: 'plaster', color: '#dcdad3', dado: { height: 1.2, color: '#2b3a34' }, north: { look: 'brick', color: '#6a5448', dado: null } },
		floor: 'concrete',
		ceiling: 'black',
		doors: [ { wall: 'west', at: 3.3, width: 1.9, height: 2.3, kind: 'glass' } ],
		windows: [ - 4.6, - 1.5, 1.6, 4.7 ].map( ( at ) => ( { wall: 'south', at, width: 2.5, height: 0.95, sill: 2.35 } ) ),
		mirrors: [ { wall: 'east', at: - 2.2, width: 4.8, height: 1.6, sill: 0.95 } ],
		strips: [ { wall: 'north', y: 3.2, color: '#fff1dc' } ],
		lights: { rows: 4 },
	},

	zones: [
		{ floor: 'rubber', rect: [ - 7, 7, - 5, - 0.35 ] },
		...[ - 5.3, - 2.45, 0.4, 3.25 ].map( platform ),
		{ floor: 'turf', rect: [ - 4.9, 4.9, 0.1, 1.7 ], color: '#3a5646' },
		{ floor: 'rubber', rect: [ - 4.2, 7, 2.2, 5 ] },
	],

	theme: { preset: 'Stealth Black', upholstery: '#2b4a3b', accent: '#2b4a3b' },
	mood: 'day',

	equipment: [
		// north wall: racks
		...[ - 5.3, - 2.45, 0.4, 3.25 ].map( rack ),
		bench( - 2.45, - 2.5, 0, 0 ),
		bench( 3.25, - 2.5, 0, 45 ),

		// east wall: dumbbells under the mirror
		{ asset: 'dumbbell-rack', pos: [ 6.66, - 3.45 ], rot: - 90, options: { load: 'lb-5-50' } },
		{ asset: 'dumbbell-rack', pos: [ 6.66, - 0.95 ], rot: - 90, options: { load: 'lb-55-100' } },
		bench( 4.9, - 0.95, - 90, 60 ),

		// south wall: machines, facing the turf
		{ asset: 'lat-pulldown', pos: [ - 3.3, 4.2 ], rot: 180, anim: true },
		{ asset: 'iso-row', pos: [ - 1.6, 4.12 ], rot: 180, load: 'ready', anim: true },
		{ asset: 'iso-bench-press', pos: [ 0.35, 4.28 ], rot: 180, load: 'ready', anim: true },
		{ asset: 'plate-tree', pos: [ 1.85, 4.5 ], rot: 180, load: 'ready' },
		{ asset: 'leg-press-45', pos: [ 3.45, 3.68 ], rot: 180, load: 'ready', anim: true },
		{ asset: 'hack-squat', pos: [ 5.75, 3.75 ], rot: 180, load: 'ready', anim: true },

		// west wall: cables and small kit
		{ asset: 'functional-trainer', pos: [ - 6.35, 0.9 ], rot: 90, anim: true },
		{ asset: 'kettlebell-rack', pos: [ - 6.66, - 1.2 ], rot: 90, options: { load: 'set' } },
		{ asset: 'water-fountain', pos: [ - 5.2, 4.75 ], rot: 180 },
	],

	shots: {
		wide: { pos: [ - 5.3, 1.7, 2.9 ], look: [ 1.5, 0.92, - 1.7 ], fov: 62, label: 'From the entrance' },
		racks: { pos: [ 5.0, 1.55, - 0.6 ], look: [ - 1.6, 1.05, - 4.2 ], fov: 54, label: 'Rack row' },
		machines: { pos: [ - 4.9, 1.6, 0.4 ], look: [ 1.6, 0.85, 4.2 ], fov: 58, label: 'Machines' },
		dumbbells: { pos: [ 3.4, 1.55, 1.2 ], look: [ 6.7, 0.9, - 2.4 ], fov: 58, label: 'Dumbbell wall' },
	},
};
