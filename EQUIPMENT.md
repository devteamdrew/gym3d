# Equipment

68 pieces so far, generated from the asset registry (`src/assets/index.js`) and each piece's `meta.json`.
Size is the bounding box of the piece as it builds by default, in metres (width x depth x height, Y up, +Z front); pieces that
open loaded with a bar, plates or weights are measured with that load. "Moves" lists the live controls
(parts that move without a rebuild); "options" are build-time switches such as units, detail level or style.

| Piece id | Name | Group | Size (m) | Moves |
| --- | --- | --- | --- | --- |
| `iso-bench-press` | Iso-Lateral Bench Press | Chest | 1.695 x 1.223 x 1.829 | Both arms, Left arm (-X), Right arm (+X), Seat height (pop-pin hole) (+2 options) |
| `iso-incline-press` | Iso-Lateral Incline Press | Chest | 1.387 x 1.168 x 1.905 | Both arms, Left arm (-X), Right arm (+X), Seat height (pop-pin hole) (+2 options) |
| `iso-decline-press` | Iso-Lateral Decline Press | Chest | 1.702 x 1.306 x 1.727 | Both arms, Left arm (-X), Right arm (+X), Seat height (pop-pin hole) (+2 options) |
| `lat-pulldown` | Selectorized Lat Pulldown | Back | 1.093 x 1.341 x 2.261 | Pull, Pin (plates lifted) (+4 options) |
| `iso-front-pulldown` | Iso-Lateral Front Pulldown | Back | 1.245 x 1.651 x 2.006 | Both arms, Left arm (-X), Right arm (+X), Seat height (pop-pin hole), Thigh pad (0 = highest) (+2 options) |
| `iso-row` | Iso-Lateral Row | Back | 1.27 x 1.549 x 1.321 | Both arms, Left arm (-X), Right arm (+X), Seat height (pop-pin hole) (+1 option) |
| `iso-high-row` | Iso-Lateral High Row | Back | 1.45 x 1.625 x 2.006 | Both arms, Left arm (-X), Right arm (+X), Seat height (pop-pin hole), Thigh rollers (pin hole) (+2 options) |
| `leg-press-45` | 45 Degree Linear Leg Press | Legs | 1.651 x 2.414 x 1.8 | Sled travel, Bottom stop, Back pad (+1 option) |
| `hack-squat` | Plate-Loaded Hack Squat | Legs | 1.549 x 2.163 x 1.513 | Sled travel, ROM stop, Footplate (+2 options) |
| `pendulum-squat` | Pendulum Squat | Legs | 1.529 x 2.519 x 2.007 | Swing (0 top, 1 bottom on the stop), Stop post hole (1 low .. 6 high) (+2 options) |
| `leg-extension` | Leg Extension | Legs | 1.065 x 1.183 x 1.626 | Extension, Pin (plates lifted), Start position (1 = full range), Shin roller (1 = lowest), Back pad (1 = forward), Add-on weights (5 lb) (+2 options) |
| `seated-leg-curl` | Seated Leg Curl | Legs | 1.071 x 1.433 x 1.626 | Curl, Pin (plates lifted), Start position (1 = full range), Ankle roller (1 = short shin), Thigh pad (1 = highest), Back pad (1 = forward), Add-on weights (5 lb) (+2 options) |
| `lying-leg-curl` | Lying Leg Curl | Legs | 0.948 x 1.675 x 1.398 | Curl, Pin (plates lifted), Start position (1 = full range), Ankle roller (1 = short shin), Add-on weights (5 lb) (+2 options) |
| `shoulder-press` | Shoulder Press | Shoulders | 1.421 x 1.526 x 1.626 | Press, Pin (plates lifted), Seat position, Add-on weights (5 lb) (+2 options) |
| `iso-shoulder-press` | Iso-Lateral Shoulder Press | Shoulders | 1.524 x 1.325 x 1.848 | Both arms, Left arm (-X), Right arm (+X), Seat height (pop-pin hole) (+2 options) |
| `ground-base-jammer` | Ground Base Jammer | Shoulders | 2.015 x 1.666 x 2.115 | Both arms, Left arm (-X), Right arm (+X) (+2 options) |
| `biceps-curl` | Biceps Curl | Arms | 1.041 x 1.149 x 1.398 | Curl, Pin (plates lifted), Handle swing, Seat position (1 = highest), Add-on weights (5 lb) (+2 options) |
| `triceps-extension` | Triceps Extension | Arms | 1.125 x 1.045 x 1.398 | Extension, Pin (plates lifted), Handle swing, Seat position (1 = highest), Add-on weights (5 lb) (+2 options) |
| `preacher-curl-bench` | Preacher Curl Bench | Arms | 0.864 x 0.965 x 1.067 | Seat height |
| `ab-crunch` | Abdominal Crunch | Core | 0.901 x 1.569 x 1.398 | Crunch, Pin (plates lifted), Add-on weights (5 lb) (+2 options) |
| `ab-bench` | Adjustable Ab / Decline Bench | Core | 0.711 x 1.633 x 0.94 | Back pad decline |
| `power-rack` | Commercial Power Rack | Racks and cables | 1.67 x 1.422 x 2.438 | static (+2 options) |
| `half-rack` | Half Rack | Racks and cables | 2.2 x 1.498 x 2.438 | static (+6 options) |
| `smith-machine` | Smith Machine (7 deg angled, counterbalanced) | Racks and cables | 2.197 x 1.245 x 2.358 | Bar height, Bar stops (notch), Shroud covers (+1 option) |
| `lifting-platform` | Deadlift / Lifting Platform | Racks and cables | 2.409 x 1.926 x 0.087 | static (+1 option) |
| `cable-crossover` | Adjustable Cable Crossover | Racks and cables | 3.815 x 0.716 x 2.391 | Crossover fly (both handles), Left pull, Right pull, Left carriage hole (1 = 7 in, 24 = 76 in), Right carriage hole (1 = 7 in, 24 = 76 in), Left line of pull (swivel), Right line of pull (swivel), Left pull pitch, Right pull pitch, Left pin (plates lifted), Right pin (plates lifted) (+3 options) |
| `functional-trainer` | Functional Trainer | Racks and cables | 1.576 x 1.128 x 2.394 | Pull both handles, Left pull, Right pull, Left carriage position (2 = top, 21 = bottom), Right carriage position (2 = top, 21 = bottom), Left swivel (+ = inboard), Right swivel (+ = inboard), Left pull pitch, Right pull pitch, Left pin (plates lifted), Right pin (plates lifted) (+2 options) |
| `cable-column` | Cable Column | Racks and cables | 1.518 x 1.364 x 2.725 | Pull the handle, Carriage position (1 = bottom, 15 = top), Head swivel, Pull pitch (- = down), Pin (plates lifted) |
| `olympic-flat-bench` | Olympic Flat Bench | Benches | 1.321 x 1.295 x 1.295 | static |
| `olympic-incline-bench` | Olympic Incline Bench | Benches | 1.32 x 1.499 x 1.499 | Seat hole |
| `olympic-decline-bench` | Olympic Decline Bench | Benches | 1.321 x 1.778 x 1.295 | Leg hold hole |
| `adjustable-bench` | Multi-Adjustable Bench | Benches | 0.629 x 1.303 x 0.98 | Back angle, Seat angle (+1 option) |
| `flat-utility-bench` | Flat Utility Bench | Benches | 0.481 x 1.269 x 0.406 | static |
| `military-bench` | Olympic Military Bench | Benches | 1.321 x 1.601 x 1.651 | static |
| `olympic-barbell` | Olympic Barbell (IWF 20 kg men / 15 kg women) | Bars | 2.2 x 0.068 x 0.068 | static |
| `ez-curl-bar` | EZ Curl Bar (W camber, Olympic sleeves) | Bars | 1.384 x 0.087 x 0.075 | static (+3 options) |
| `trap-bar` | Trap / Hex Bar (raised + low handles) | Bars | 2.248 x 0.725 x 0.24 | static (+2 options) |
| `safety-squat-bar` | Safety Squat Bar (padded yoke, cambered sleeves) | Bars | 2.362 x 0.556 x 0.514 | static (+3 options) |
| `multi-grip-bar` | Multi-grip bar | Bars | 2.083 x 0.267 x 0.089 | static (+3 options) |
| `technique-bar` | Technique bar | Bars | 1.765 x 0.063 x 0.063 | static (+2 options) |
| `fixed-barbells` | Fixed Rubber Barbells (10-45 kg, straight + EZ) | Bars | 1.258 x 0.23 x 0.23 | static (+4 options) |
| `landmine` | Post Landmine (in a bumper stack) | Bars | 1.17 x 2.094 x 1.376 | Swivel (yaw), Sleeve pitch (+3 options) |
| `dumbbells` | Round Urethane Dumbbells (5-220 lb / 2.5-100 kg) | Weights and storage | 0.265 x 0.173 x 0.173 | static (+5 options) |
| `dumbbell-rack` | Two-Tier Saddle Dumbbell Rack (10 pairs) | Weights and storage | 2.286 x 0.533 x 0.941 | static (+4 options) |
| `kettlebells` | Competition Kettlebells (8-48 kg) | Weights and storage | 0.208 x 0.208 x 0.28 | static (+5 options) |
| `kettlebell-rack` | Kettlebell Rack (2-tier, 70 in) | Weights and storage | 1.946 x 0.605 x 0.98 | static (+3 options) |
| `iron-plates` | Olympic Grip Plates (2.5-100 lb / 1.25-25 kg) | Weights and storage | 0.432 x 0.046 x 0.432 | static (+7 options) |
| `bumper-plates` | Bumper Plates (5-25 kg, 450 mm) | Weights and storage | 0.45 x 0.054 x 0.45 | static (+5 options) |
| `change-plates` | Change Plates (0.5-5 kg, IWF) | Weights and storage | 0.21 x 0.019 x 0.21 | static (+4 options) |
| `collars` | Barbell Collars (spring clip, lever clamp, competition) | Weights and storage | 0.097 x 0.049 x 0.095 | static (+4 options) |
| `plate-tree` | Plate Tree | Weights and storage | 0.584 x 0.737 x 0.996 | static (+3 options) |
| `bumper-rack` | Bumper Plate Rack (toaster, 5 slots) | Weights and storage | 1.15 x 0.633 x 0.633 | static (+2 options) |
| `fixed-barbell-rack` | Fixed Barbell Rack (tree, holds 20) | Weights and storage | 1.312 x 1.38 x 1.74 | static (+4 options) |
| `barbell-storage` | Barbell Storage (9-bar vertical holder) | Weights and storage | 0.725 x 0.572 x 2.402 | static (+1 option) |
| `treadmill` | Commercial Treadmill | Cardio | 0.914 x 2.083 x 1.422 | Speed, Belt (one revolution), Incline |
| `rower` | Air Rower | Cardio | 0.607 x 2.447 x 1.154 | Stroke (one loop = one stroke), Stroke rate, Damper, Monitor tilt |
| `air-bike` | Fan Air Bike | Cardio | 0.763 x 1.471 x 1.329 | Crank (one turn), Cadence, Seat height (hole), Seat fore / aft (stop) |
| `stair-climber` | Stair Climber (revolving staircase) | Cardio | 0.863 x 1.542 x 2.001 | Step rate (steps/min), Staircase (one step) |
| `lockers` | Lockers (3 columns, 6 doors) | Gym fit-out | 1.235 x 0.534 x 1.93 | Open (+1 option) |
| `reception-desk` | Reception Desk (3.6 m) | Gym fit-out | 3.6 x 0.9 x 1.187 | Screen, keyboard, card reader |
| `water-fountain` | Bottle-Filler Water Fountain | Gym fit-out | 0.467 x 0.483 x 0.992 | static |
| `cleaning-station` | Wipes and Spray Station | Gym fit-out | 0.445 x 0.356 x 1.017 | Rear door (+3 options) |
| `hvls-fan` | Large Ceiling Fan (7.3 m) | Gym fit-out | 7.304 x 7.304 x 1.49 | Rotation, Speed (rpm) |
| `speakers` | Truss-Hung Speaker | Gym fit-out | 0.41 x 0.371 x 0.479 | Tilt (+2 options) |
| `foam-rollers` | Foam Rollers on a Wall Rack | Gym fit-out | 1.152 x 0.241 x 1.375 | static (+3 options) |
| `mats` | Stretch Mats on a Rack | Gym fit-out | 0.823 x 0.711 x 1.911 | static (+3 options) |
| `band-board` | Resistance Band Board | Gym fit-out | 1.253 x 0.204 x 1.119 | static (+3 options) |
| `chalk-bowl` | Chalk Bowl on a Stand | Gym fit-out | 0.507 x 0.487 x 0.978 | static (+2 options) |
