// A home gym in a 6 x 6 m garage: rack on a platform, dumbbells and kettlebells, a rower and an air bike. The door is up.
export default {
	name: 'Garage gym',

	room: {
		length: 6, width: 6, height: 2.75,
		walls: { look: 'block', color: '#d8d6cf', dado: { height: 1.08, color: '#4a5358' } },
		floor: { look: 'concrete', color: '#85827c' },
		ceiling: 'joists',
		doors: [ { wall: 'south', at: 0, width: 2.7, height: 2.12, kind: 'garage', open: 1 } ],
		mirrors: [ { wall: 'east', at: - 0.6, width: 2.4, height: 1.25, sill: 1.12 } ],
		lights: [ [ - 2.2, - 1.3, 2.2, - 1.3 ], [ - 2.2, - 0.2, - 2.2, 2.4 ], [ 2.2, - 0.2, 2.2, 2.4 ] ],
	},

	zones: [
		{ floor: 'rubber', rect: [ - 3, 3, - 3, 1.0 ] },
		{ floor: 'platform', rect: [ - 1.95, 0.55, - 2.98, 0.1 ] },
	],

	theme: { preset: 'Stealth Black', upholstery: '#7a1a1c', accent: '#7a1a1c' },
	mood: 'day',

	equipment: [
		// north wall: the rack, its bench and its plates
		{ asset: 'power-rack', pos: [ - 0.7, - 2.22 ], rot: 0, load: 'ready' },
		{ asset: 'adjustable-bench', pos: [ - 0.7, - 0.72 ], rot: 0, options: { backAngle: 30 } },
		{ asset: 'plate-tree', pos: [ - 2.5, - 2.5 ], rot: 0, load: 'ready' },
		{ asset: 'kettlebell-rack', pos: [ 1.95, - 2.64 ], rot: 0, options: { load: 'set' } },
		{ asset: 'chalk-bowl', pos: [ 0.88, - 1.45 ], rot: 0 },
		{ asset: 'dumbbells', pos: [ - 0.18, - 0.5 ], rot: 84, options: { weight: 45 } },
		{ asset: 'dumbbells', pos: [ - 1.22, - 0.5 ], rot: 97, options: { weight: 45 } },

		// east wall: dumbbells under the mirror, then the bike and the bars
		{ asset: 'dumbbell-rack', pos: [ 2.68, - 0.6 ], rot: - 90 },
		{ asset: 'air-bike', pos: [ 2.2, 1.55 ], rot: - 90, anim: true },
		{ asset: 'barbell-storage', pos: [ 2.55, 2.68 ], rot: 180 },

		// west wall
		{ asset: 'foam-rollers', pos: [ - 2.87, - 0.95 ], rot: 90 },
		{ asset: 'rower', pos: [ - 2.3, 1.2 ], rot: 0, anim: true },
		{ asset: 'band-board', pos: [ - 2.88, 1.3 ], rot: 90 },
	],

	shots: {
		wide: { pos: [ 0.55, 1.6, 3.35 ], look: [ - 0.12, 0.88, - 1.6 ], fov: 64, label: 'From the door' },
		rack: { pos: [ 0.95, 1.35, 0.95 ], look: [ - 0.9, 1.0, - 2.2 ], fov: 58, label: 'Rack' },
		dumbbells: { pos: [ 0.6, 1.5, 0.9 ], look: [ 2.7, 0.75, - 0.9 ], fov: 58, label: 'Dumbbells and mirror' },
		cardio: { pos: [ 0.9, 1.45, - 1.0 ], look: [ - 1.6, 0.7, 2.2 ], fov: 64, label: 'Rower and the open door' },
	},
};
