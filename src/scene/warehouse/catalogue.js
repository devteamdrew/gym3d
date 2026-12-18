// Equipment catalogue of the warehouse scene: one entry per item the gym floor holds.
// The scene reads it for the footprint of every slot; slots whose piece is not modelled in this repository
// are drawn as labelled, translucent placeholders of that footprint.
//
// Fields
//   id      kebab-case asset id (= src/assets/<id> when the piece is modelled)
//   name    what it is
//   cat     category key (CATEGORIES)
//   status  'built' (modelled here) | 'planned' (placeholder only) | 'scene' (part of the warehouse shell)
//   dims    [ width (across the front, X), depth (Z), height (Y) ] metres, footprint of ONE unit
//   mech    mechanics of the real item: cables, pivot arms, carriages, belts, live controls
//   note    optional

export const CATEGORIES = {
	'free-weights': 'Free weights',
	'racks-benches': 'Racks, platforms and benches',
	'plate-loaded': 'Plate-loaded (lever / carriage)',
	selectorized: 'Selectorized and cable',
	cardio: 'Cardio',
	functional: 'Functional and conditioning',
	fittings: 'Accessories and fittings',
};

// prettier-ignore
export const CATALOGUE = [
	// ---------------------------------------------------------------- free weights
	{ id: 'olympic-barbell', name: 'Olympic barbell, men 20 kg / women 15 kg', cat: 'free-weights', status: 'built', dims: [ 2.2, 0.05, 0.05 ], mech: 'none (sleeves rotate, knurl shader)', note: "women's bar is the womens15 variant" },
	{ id: 'technique-bar', name: 'Aluminium technique bar', cat: 'free-weights', status: 'built', dims: [ 2.01, 0.05, 0.05 ], mech: 'none' },
	{ id: 'ez-curl-bar', name: 'Olympic EZ curl bar', cat: 'free-weights', status: 'built', dims: [ 1.25, 0.2, 0.05 ], mech: 'none' },
	{ id: 'trap-bar', name: 'Trap / hex bar, raised handles', cat: 'free-weights', status: 'built', dims: [ 2.2, 0.8, 0.2 ], mech: 'none' },
	{ id: 'safety-squat-bar', name: 'Safety squat bar', cat: 'free-weights', status: 'built', dims: [ 2.2, 0.5, 0.3 ], mech: 'none' },
	{ id: 'multi-grip-bar', name: 'Swiss / multi-grip bar', cat: 'free-weights', status: 'built', dims: [ 2.1, 0.55, 0.05 ], mech: 'none' },
	{ id: 'fixed-barbells', name: 'Fixed barbells 10-45 kg, straight + EZ', cat: 'free-weights', status: 'built', dims: [ 1.4, 0.12, 0.12 ], mech: 'none' },
	{ id: 'fixed-barbell-rack', name: 'Vertical fixed-barbell rack (10)', cat: 'free-weights', status: 'built', dims: [ 1.6, 0.6, 1.6 ], mech: 'none' },
	{ id: 'iron-plates', name: 'Olympic iron grip plates 1.25-25 kg', cat: 'free-weights', status: 'built', dims: [ 0.45, 0.05, 0.45 ], mech: 'none', note: 'loaded on every plate-loaded machine and most bars' },
	{ id: 'bumper-plates', name: 'Bumper plates 5-25 kg (450 mm)', cat: 'free-weights', status: 'built', dims: [ 0.45, 0.09, 0.45 ], mech: 'none' },
	{ id: 'change-plates', name: 'Change plates 0.5-5 kg', cat: 'free-weights', status: 'built', dims: [ 0.25, 0.03, 0.25 ], mech: 'none' },
	{ id: 'collars', name: 'Spring clips + lever-clamp collars', cat: 'free-weights', status: 'built', dims: [ 0.1, 0.06, 0.1 ], mech: 'none' },
	{ id: 'plate-tree', name: 'Plate tree (6 horns + 2 bar holders)', cat: 'free-weights', status: 'built', dims: [ 0.75, 0.75, 1.3 ], mech: 'none' },
	{ id: 'bumper-rack', name: 'Bumper plate storage rack', cat: 'free-weights', status: 'built', dims: [ 1.3, 0.55, 0.5 ], mech: 'none' },
	{ id: 'dumbbells', name: 'Round-head urethane dumbbells 2.5-50 kg', cat: 'free-weights', status: 'built', dims: [ 0.45, 0.22, 0.22 ], mech: 'none (20 sizes)', note: 'one generator, 20 sizes, instanced per size' },
	{ id: 'dumbbell-rack', name: '2-tier saddle dumbbell rack, 3 m', cat: 'free-weights', status: 'built', dims: [ 3.0, 0.75, 0.85 ], mech: 'none', note: 'publishes dumbbell saddle anchors' },
	{ id: 'kettlebells', name: 'Competition steel kettlebells 8-48 kg', cat: 'free-weights', status: 'built', dims: [ 0.21, 0.21, 0.28 ], mech: 'none' },
	{ id: 'kettlebell-rack', name: 'Kettlebell shelf rack (2 tier)', cat: 'free-weights', status: 'built', dims: [ 1.8, 0.6, 0.9 ], mech: 'none' },
	{ id: 'barbell-storage', name: 'Vertical barbell holder (gun rack)', cat: 'free-weights', status: 'built', dims: [ 1.0, 0.5, 0.6 ], mech: 'none' },
	{ id: 'landmine', name: 'Landmine base', cat: 'free-weights', status: 'built', dims: [ 0.6, 0.6, 0.35 ], mech: 'swivel sleeve' },

	// ---------------------------------------------------------------- racks, platforms, benches
	{ id: 'power-rack', name: 'Commercial power rack', cat: 'racks-benches', status: 'built', dims: [ 1.67, 1.41, 2.44 ], mech: 'J-cups + safeties (holes)' },
	{ id: 'half-rack', name: 'Half rack with plate storage', cat: 'racks-benches', status: 'planned', dims: [ 1.7, 1.8, 2.44 ], mech: 'J-cups + spotter arms' },
	{ id: 'squat-stand', name: 'Squat stand', cat: 'racks-benches', status: 'planned', dims: [ 1.25, 1.2, 2.3 ], mech: 'J-cups' },
	{ id: 'lifting-platform', name: 'Olympic lifting platform 3.0 x 2.4 m', cat: 'racks-benches', status: 'built', dims: [ 3.0, 2.4, 0.05 ], mech: 'none' },
	{ id: 'rack-platform', name: 'Inlaid rack platform', cat: 'racks-benches', status: 'planned', dims: [ 2.4, 3.0, 0.05 ], mech: 'none' },
	{ id: 'olympic-flat-bench', name: 'Olympic flat bench', cat: 'racks-benches', status: 'built', dims: [ 1.32, 1.3, 1.3 ], mech: 'none' },
	{ id: 'olympic-incline-bench', name: 'Olympic incline bench', cat: 'racks-benches', status: 'built', dims: [ 1.32, 1.5, 1.5 ], mech: 'seat holes (live)' },
	{ id: 'olympic-decline-bench', name: 'Olympic decline bench', cat: 'racks-benches', status: 'built', dims: [ 1.32, 1.78, 1.3 ], mech: 'leg hold holes (live)' },
	{ id: 'adjustable-bench', name: 'Multi-adjustable bench', cat: 'racks-benches', status: 'built', dims: [ 0.63, 1.3, 0.46 ], mech: 'back + seat angle (live setAdjust)' },
	{ id: 'flat-utility-bench', name: 'Flat utility bench', cat: 'racks-benches', status: 'planned', dims: [ 0.6, 1.25, 0.45 ], mech: 'none' },
	{ id: 'preacher-curl-bench', name: 'Preacher curl bench', cat: 'racks-benches', status: 'built', dims: [ 1.1, 1.2, 1.0 ], mech: 'seat height (pin)' },
	{ id: 'military-bench', name: 'Olympic military (shoulder press) bench', cat: 'racks-benches', status: 'built', dims: [ 1.4, 1.5, 1.6 ], mech: 'none' },
	{ id: 'ab-bench', name: 'Adjustable decline / ab bench', cat: 'racks-benches', status: 'built', dims: [ 0.65, 1.7, 0.95 ], mech: 'angle (pin)' },
	{ id: 'smith-machine', name: 'Smith machine (7 deg, counterbalanced)', cat: 'racks-benches', status: 'built', dims: [ 2.2, 1.25, 2.36 ], mech: 'linear bearings, hooks, hidden counterweight (live)' },

	// ---------------------------------------------------------------- plate-loaded
	{ id: 'iso-bench-press', name: 'Iso-lateral bench press', cat: 'plate-loaded', status: 'built', dims: [ 1.9, 1.8, 1.35 ], mech: '2 independent pivot arms, horns' },
	{ id: 'iso-incline-press', name: 'Iso-lateral incline press', cat: 'plate-loaded', status: 'built', dims: [ 1.9, 1.8, 1.6 ], mech: '2 pivot arms' },
	{ id: 'iso-decline-press', name: 'Iso-lateral decline press', cat: 'plate-loaded', status: 'built', dims: [ 1.9, 1.8, 1.5 ], mech: '2 pivot arms' },
	{ id: 'iso-wide-chest', name: 'Iso-lateral wide chest', cat: 'plate-loaded', status: 'planned', dims: [ 1.9, 1.6, 1.5 ], mech: '2 pivot arms' },
	{ id: 'iso-shoulder-press', name: 'Iso-lateral shoulder press', cat: 'plate-loaded', status: 'built', dims: [ 1.9, 1.5, 1.7 ], mech: '2 pivot arms' },
	{ id: 'iso-row', name: 'Iso-lateral row', cat: 'plate-loaded', status: 'built', dims: [ 1.6, 1.6, 1.5 ], mech: '2 pivot arms, chest pad' },
	{ id: 'iso-high-row', name: 'Iso-lateral high row', cat: 'plate-loaded', status: 'built', dims: [ 1.8, 1.6, 2.1 ], mech: '2 pivot arms (overhead), thigh pad' },
	{ id: 'iso-low-row', name: 'Iso-lateral low row', cat: 'plate-loaded', status: 'planned', dims: [ 1.7, 1.8, 1.4 ], mech: '2 pivot arms' },
	{ id: 'iso-front-pulldown', name: 'Iso-lateral front lat pulldown', cat: 'plate-loaded', status: 'built', dims: [ 1.8, 1.6, 2.2 ], mech: '2 pivot arms (overhead)' },
	{ id: 'iso-dy-row', name: 'Iso-lateral D.Y. row', cat: 'plate-loaded', status: 'planned', dims: [ 1.8, 1.6, 2.0 ], mech: '2 pivot arms' },
	{ id: 't-bar-row', name: 'Chest-supported T-bar row', cat: 'plate-loaded', status: 'planned', dims: [ 1.0, 2.0, 1.3 ], mech: '1 pivot arm, 2 handle grips' },
	{ id: 'seated-dip', name: 'Seated dip', cat: 'plate-loaded', status: 'planned', dims: [ 1.5, 1.6, 1.5 ], mech: '2 pivot arms' },
	{ id: 'leg-press-45', name: '45 deg linear leg press', cat: 'plate-loaded', status: 'built', dims: [ 1.9, 2.45, 1.6 ], mech: 'sled carriage on rails, safety stops, 6 horns' },
	{ id: 'seated-leg-press', name: 'Plate-loaded seated leg press (pivot)', cat: 'plate-loaded', status: 'planned', dims: [ 1.5, 2.2, 1.5 ], mech: 'pivoting foot plate arm' },
	{ id: 'hack-squat', name: 'Plate-loaded hack squat', cat: 'plate-loaded', status: 'built', dims: [ 1.6, 2.3, 1.9 ], mech: 'carriage on 45 deg rails, shoulder pads, stops' },
	{ id: 'v-squat', name: 'V-squat', cat: 'plate-loaded', status: 'planned', dims: [ 1.6, 2.0, 1.9 ], mech: 'pivot arm with shoulder yoke' },
	{ id: 'pendulum-squat', name: 'Pendulum squat', cat: 'plate-loaded', status: 'built', dims: [ 1.5, 2.4, 2.0 ], mech: 'rear pivot pendulum arm, shoulder yoke, adjustable stop' },
	{ id: 'belt-squat', name: 'Belt squat', cat: 'plate-loaded', status: 'planned', dims: [ 1.4, 2.3, 1.3 ], mech: 'lever arm + hip belt chain' },
	{ id: 'seated-calf', name: 'Seated calf raise', cat: 'plate-loaded', status: 'planned', dims: [ 0.9, 1.4, 1.0 ], mech: 'lever with knee pads' },
	{ id: 'standing-calf', name: 'Standing calf raise', cat: 'plate-loaded', status: 'planned', dims: [ 1.2, 1.4, 1.9 ], mech: 'lever with shoulder pads' },
	{ id: 'glute-drive', name: 'Plate-loaded hip thrust', cat: 'plate-loaded', status: 'planned', dims: [ 1.6, 2.1, 1.0 ], mech: 'lever with hip belt pad' },
	{ id: 'ground-base-combo', name: 'Ground-base combo incline / decline', cat: 'plate-loaded', status: 'planned', dims: [ 1.5, 2.4, 1.6 ], mech: 'floor-pivot arm, standing platform' },
	{ id: 'ground-base-jammer', name: 'Ground-base jammer', cat: 'plate-loaded', status: 'built', dims: [ 1.4, 2.7, 1.2 ], mech: '2 floor-pivot arms' },
	{ id: 'iso-leg-extension', name: 'Iso-lateral leg extension', cat: 'plate-loaded', status: 'planned', dims: [ 1.4, 1.5, 1.3 ], mech: '2 pivot arms' },
	{ id: 'iso-kneeling-leg-curl', name: 'Iso-lateral kneeling leg curl', cat: 'plate-loaded', status: 'planned', dims: [ 1.2, 1.6, 1.2 ], mech: '2 pivot arms' },

	// ---------------------------------------------------------------- selectorized + cable
	{ id: 'lat-pulldown', name: 'Selectorized lat pulldown', cat: 'selectorized', status: 'built', dims: [ 0.84, 1.37, 2.26 ], mech: 'cable over 2 sheaves, stack, pin (live setPull)' },
	{ id: 'cable-crossover', name: 'Cable crossover (2 stacks, adjustable pulleys)', cat: 'selectorized', status: 'built', dims: [ 4.6, 1.0, 2.4 ], mech: '2 stacks, sliding pulley carriages, floating pulleys' },
	{ id: 'functional-trainer', name: 'Dual adjustable pulley (functional trainer)', cat: 'selectorized', status: 'built', dims: [ 1.6, 1.0, 2.2 ], mech: '2 stacks, swivel pulleys on columns, floating pulleys' },
	{ id: 'cable-column', name: 'Single adjustable cable column', cat: 'selectorized', status: 'built', dims: [ 0.8, 0.9, 2.2 ], mech: '1 stack, sliding pulley' },
	{ id: 'seated-row', name: 'Selectorized seated row', cat: 'selectorized', status: 'planned', dims: [ 1.3, 1.6, 1.6 ], mech: 'stack, cable, rotating handles' },
	{ id: 'chest-press', name: 'Selectorized chest press', cat: 'selectorized', status: 'planned', dims: [ 1.4, 1.6, 1.6 ], mech: 'stack, cam, pivot arms' },
	{ id: 'shoulder-press', name: 'Selectorized shoulder press', cat: 'selectorized', status: 'built', dims: [ 1.4, 1.5, 1.7 ], mech: 'stack, cam, pivot arms' },
	{ id: 'pec-fly-rear-delt', name: 'Pec fly / rear delt', cat: 'selectorized', status: 'planned', dims: [ 1.4, 1.7, 2.1 ], mech: 'stack, 2 rotating arms, cable' },
	{ id: 'leg-extension', name: 'Selectorized leg extension', cat: 'selectorized', status: 'built', dims: [ 1.4, 1.4, 1.5 ], mech: 'stack, cam, pivot arm, shin pad' },
	{ id: 'seated-leg-curl', name: 'Selectorized seated leg curl', cat: 'selectorized', status: 'built', dims: [ 1.3, 1.5, 1.5 ], mech: 'stack, cam, pivot arm, thigh hold-down' },
	{ id: 'lying-leg-curl', name: 'Selectorized lying (prone) leg curl', cat: 'selectorized', status: 'built', dims: [ 1.1, 1.9, 1.3 ], mech: 'stack, cam, pivot arm' },
	{ id: 'hip-abductor', name: 'Hip abductor', cat: 'selectorized', status: 'planned', dims: [ 1.0, 1.8, 1.4 ], mech: 'stack, 2 swinging leg pads' },
	{ id: 'hip-adductor', name: 'Hip adductor', cat: 'selectorized', status: 'planned', dims: [ 1.0, 1.8, 1.4 ], mech: 'stack, 2 swinging leg pads' },
	{ id: 'glute-kickback', name: 'Selectorized glute kickback', cat: 'selectorized', status: 'planned', dims: [ 1.1, 1.4, 1.6 ], mech: 'stack, pivot arm, chest pad' },
	{ id: 'assisted-dip-chin', name: 'Assisted dip / chin', cat: 'selectorized', status: 'planned', dims: [ 1.3, 1.4, 2.4 ], mech: 'counterweight stack, kneel pad lever' },
	{ id: 'biceps-curl', name: 'Selectorized biceps curl', cat: 'selectorized', status: 'built', dims: [ 1.1, 1.3, 1.4 ], mech: 'stack, cam, pivot arm' },
	{ id: 'triceps-extension', name: 'Selectorized triceps extension', cat: 'selectorized', status: 'built', dims: [ 1.1, 1.3, 1.4 ], mech: 'stack, cam, pivot arm' },
	{ id: 'ab-crunch', name: 'Selectorized abdominal crunch', cat: 'selectorized', status: 'built', dims: [ 1.2, 1.4, 1.5 ], mech: 'stack, pivot arm' },
	{ id: 'back-extension-select', name: 'Selectorized back extension', cat: 'selectorized', status: 'planned', dims: [ 1.1, 1.4, 1.4 ], mech: 'stack, pivot back pad' },

	// ---------------------------------------------------------------- cardio
	{ id: 'treadmill', name: 'Treadmill (motorised)', cat: 'cardio', status: 'built', dims: [ 0.9, 2.1, 1.6 ], mech: 'motor belt (scrolling), deck, console (live speed)' },
	{ id: 'curved-treadmill', name: 'Curved non-motorised treadmill', cat: 'cardio', status: 'planned', dims: [ 0.9, 1.95, 1.6 ], mech: 'curved slat belt on bearings (live)' },
	{ id: 'upright-bike', name: 'Upright bike', cat: 'cardio', status: 'planned', dims: [ 0.6, 1.1, 1.5 ], mech: 'crank (live rpm), enclosed flywheel' },
	{ id: 'recumbent-bike', name: 'Recumbent bike', cat: 'cardio', status: 'planned', dims: [ 0.7, 1.7, 1.3 ], mech: 'crank, seat slide' },
	{ id: 'spin-bike', name: 'Indoor cycle (spin bike)', cat: 'cardio', status: 'planned', dims: [ 0.6, 1.3, 1.2 ], mech: 'exposed flywheel, crank, magnetic brake' },
	{ id: 'air-bike', name: 'Fan air bike', cat: 'cardio', status: 'built', dims: [ 0.7, 1.4, 1.3 ], mech: 'fan flywheel, linked arm handles + crank (live)' },
	{ id: 'rower', name: 'Air rower', cat: 'cardio', status: 'built', dims: [ 0.6, 2.45, 1.0 ], mech: 'fan flywheel, chain, seat on monorail (live stroke)' },
	{ id: 'ski-erg', name: 'Ski erg (floor stand)', cat: 'cardio', status: 'planned', dims: [ 0.6, 1.25, 2.1 ], mech: 'fan flywheel, 2 cords + handles' },
	{ id: 'stair-climber', name: 'Stair climber (revolving stairs)', cat: 'cardio', status: 'built', dims: [ 0.9, 1.5, 2.0 ], mech: 'revolving step chain (live)' },
	{ id: 'elliptical', name: 'Elliptical cross-trainer', cat: 'cardio', status: 'planned', dims: [ 0.8, 2.0, 1.7 ], mech: 'linked pedal arms + handles' },

	// ---------------------------------------------------------------- functional
	{ id: 'turf-lane', name: 'Sled turf lane (2 lanes)', cat: 'functional', status: 'scene', dims: [ 30.7, 4.3, 0.02 ], mech: 'none', note: 'built as a warehouse floor zone' },
	{ id: 'sled', name: 'Push / pull sled', cat: 'functional', status: 'planned', dims: [ 0.75, 1.1, 1.05 ], mech: 'skid runners, plate horns, push poles' },
	{ id: 'rig', name: 'Free-standing pull-up rig (5 bays)', cat: 'functional', status: 'planned', dims: [ 9.6, 1.85, 3.65 ], mech: 'J-cups, pull-up bars, ring straps' },
	{ id: 'plyo-boxes-soft', name: 'Soft plyo box stack', cat: 'functional', status: 'planned', dims: [ 0.9, 0.75, 0.9 ], mech: 'none' },
	{ id: 'plyo-box-wood', name: 'Wooden 3-in-1 plyo box', cat: 'functional', status: 'planned', dims: [ 0.76, 0.6, 0.5 ], mech: 'none' },
	{ id: 'battle-rope', name: 'Battle rope 15 m + anchor', cat: 'functional', status: 'planned', dims: [ 1.0, 7.5, 0.1 ], mech: 'rope wave (live)' },
	{ id: 'med-balls', name: 'Medicine balls + rack', cat: 'functional', status: 'planned', dims: [ 1.2, 0.5, 1.4 ], mech: 'none' },
	{ id: 'wall-ball-target', name: 'Wall-ball target', cat: 'functional', status: 'planned', dims: [ 0.6, 0.1, 0.6 ], mech: 'none' },
	{ id: 'slam-balls', name: 'Slam balls', cat: 'functional', status: 'planned', dims: [ 0.3, 0.3, 0.3 ], mech: 'none' },
	{ id: 'sandbags', name: 'Strongman sandbags', cat: 'functional', status: 'planned', dims: [ 0.55, 0.55, 0.35 ], mech: 'none' },
	{ id: 'ghd', name: 'Glute-ham developer', cat: 'functional', status: 'planned', dims: [ 0.8, 1.9, 1.15 ], mech: 'pad + foot plate adjust (pins)' },
	{ id: 'reverse-hyper', name: 'Reverse hyper', cat: 'functional', status: 'planned', dims: [ 1.0, 1.5, 1.3 ], mech: 'pendulum arm + strap, plate horn' },
	{ id: 'back-extension', name: '45 deg back extension', cat: 'functional', status: 'planned', dims: [ 0.8, 1.35, 1.0 ], mech: 'pad height (pin)' },
	{ id: 'dip-station', name: 'Free-standing dip station', cat: 'functional', status: 'planned', dims: [ 0.9, 0.9, 1.4 ], mech: 'none' },
	{ id: 'climbing-rope', name: 'Climbing rope 5 m (rig-hung)', cat: 'functional', status: 'planned', dims: [ 0.05, 0.05, 5.0 ], mech: 'hangs / sways (live)' },
	{ id: 'gymnastic-rings', name: 'Gymnastic rings on straps', cat: 'functional', status: 'planned', dims: [ 0.5, 0.2, 2.5 ], mech: 'hangs (live)' },
	{ id: 'yoke', name: 'Strongman yoke', cat: 'functional', status: 'planned', dims: [ 1.4, 0.8, 1.8 ], mech: 'none' },
	{ id: 'farmers-handles', name: "Farmer's walk handles", cat: 'functional', status: 'planned', insp: 'commercial gym equipment', dims: [ 1.4, 0.2, 0.25 ], mech: 'none' },
	{ id: 'agility-kit', name: 'Hurdles, ladder, cones', cat: 'functional', status: 'planned', dims: [ 0.6, 4.0, 0.3 ], mech: 'none' },

	// ---------------------------------------------------------------- accessories + fittings
	{ id: 'rubber-flooring', name: 'Rubber tiles 1 m (20 / 40 mm)', cat: 'fittings', status: 'scene', dims: [ 1.0, 1.0, 0.02 ], mech: 'none', note: 'src/materials/floor.js, laid per zone' },
	{ id: 'polished-concrete', name: 'Polished concrete slab (walkways)', cat: 'fittings', status: 'scene', dims: [ 54, 30, 0 ], mech: 'none' },
	{ id: 'mirror-wall', name: 'Frameless mirror wall panels', cat: 'fittings', status: 'scene', dims: [ 1.2, 0.01, 2.0 ], mech: 'none' },
	{ id: 'chalk-bowl', name: 'Chalk bowl on stand', cat: 'fittings', status: 'planned', dims: [ 0.5, 0.5, 1.0 ], mech: 'none' },
	{ id: 'water-fountain', name: 'Bottle-filler water fountain', cat: 'fittings', status: 'planned', dims: [ 0.5, 0.3, 1.2 ], mech: 'none' },
	{ id: 'foam-rollers', name: 'Foam rollers + wall rack', cat: 'fittings', status: 'planned', dims: [ 1.2, 0.3, 1.4 ], mech: 'none' },
	{ id: 'mats', name: 'Stretch mats + mat rack', cat: 'fittings', status: 'planned', dims: [ 0.6, 1.8, 0.02 ], mech: 'none' },
	{ id: 'cleaning-station', name: 'Wipes + spray cleaning station', cat: 'fittings', status: 'planned', dims: [ 0.4, 0.4, 1.3 ], mech: 'none' },
	{ id: 'speakers', name: 'Truss-hung speakers', cat: 'fittings', status: 'planned', dims: [ 0.25, 0.25, 0.4 ], mech: 'none' },
	{ id: 'hvls-fan', name: 'HVLS ceiling fan, 7.3 m', cat: 'fittings', status: 'planned', dims: [ 7.3, 7.3, 0.45 ], mech: 'slow rotation (live)', note: 'iconic in a warehouse; hangs from the trusses' },
	{ id: 'band-board', name: 'Resistance band peg board', cat: 'fittings', status: 'planned', dims: [ 1.2, 0.15, 1.2 ], mech: 'none' },
	{ id: 'lockers', name: 'Lockers (changing block)', cat: 'fittings', status: 'planned', dims: [ 1.2, 0.5, 1.8 ], mech: 'none' },
	{ id: 'reception-desk', name: 'Reception desk', cat: 'fittings', status: 'planned', dims: [ 3.6, 0.9, 1.1 ], mech: 'none' },
];

export const CATALOGUE_BY_ID = Object.fromEntries( CATALOGUE.map( ( e ) => [ e.id, e ] ) );
