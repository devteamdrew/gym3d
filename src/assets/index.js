// Asset registry. To add an asset: create src/assets/<id>/index.js (export build)
// and meta.json, then add one import pair and one ASSETS entry below. Static imports
// keep the single-file build working.
import * as calibration from './_calibration/index.js';
import calibrationMeta from './_calibration/meta.json';
import * as powerRack from './power-rack/index.js';
import powerRackMeta from './power-rack/meta.json';
import * as olympicBarbell from './olympic-barbell/index.js';
import olympicBarbellMeta from './olympic-barbell/meta.json';
import * as olympicFlatBench from './olympic-flat-bench/index.js';
import olympicFlatBenchMeta from './olympic-flat-bench/meta.json';
import * as olympicInclineBench from './olympic-incline-bench/index.js';
import olympicInclineBenchMeta from './olympic-incline-bench/meta.json';
import * as olympicDeclineBench from './olympic-decline-bench/index.js';
import olympicDeclineBenchMeta from './olympic-decline-bench/meta.json';
import * as latPulldown from './lat-pulldown/index.js';
import latPulldownMeta from './lat-pulldown/meta.json';
import * as adjustableBench from './adjustable-bench/index.js';
import adjustableBenchMeta from './adjustable-bench/meta.json';
import * as smithMachine from './smith-machine/index.js';
import smithMachineMeta from './smith-machine/meta.json';
import * as cableCrossover from './cable-crossover/index.js';
import cableCrossoverMeta from './cable-crossover/meta.json';
import * as liftingPlatform from './lifting-platform/index.js';
import liftingPlatformMeta from './lifting-platform/meta.json';
import * as dumbbells from './dumbbells/index.js';
import dumbbellsMeta from './dumbbells/meta.json';
import * as dumbbellRack from './dumbbell-rack/index.js';
import dumbbellRackMeta from './dumbbell-rack/meta.json';
import * as legPress45 from './leg-press-45/index.js';
import legPress45Meta from './leg-press-45/meta.json';
import * as plateTree from './plate-tree/index.js';
import plateTreeMeta from './plate-tree/meta.json';
import * as ironPlates from './iron-plates/index.js';
import ironPlatesMeta from './iron-plates/meta.json';
import * as hackSquat from './hack-squat/index.js';
import hackSquatMeta from './hack-squat/meta.json';
import * as isoRow from './iso-row/index.js';
import isoRowMeta from './iso-row/meta.json';
import * as isoBenchPress from './iso-bench-press/index.js';
import isoBenchPressMeta from './iso-bench-press/meta.json';
import * as isoShoulderPress from './iso-shoulder-press/index.js';
import isoShoulderPressMeta from './iso-shoulder-press/meta.json';
import * as shoulderPress from './shoulder-press/index.js';
import shoulderPressMeta from './shoulder-press/meta.json';
import * as bicepsCurl from './biceps-curl/index.js';
import bicepsCurlMeta from './biceps-curl/meta.json';
import * as tricepsExtension from './triceps-extension/index.js';
import tricepsExtensionMeta from './triceps-extension/meta.json';
import * as legExtension from './leg-extension/index.js';
import legExtensionMeta from './leg-extension/meta.json';
import * as seatedLegCurl from './seated-leg-curl/index.js';
import seatedLegCurlMeta from './seated-leg-curl/meta.json';
import * as lyingLegCurl from './lying-leg-curl/index.js';
import lyingLegCurlMeta from './lying-leg-curl/meta.json';
import * as abCrunch from './ab-crunch/index.js';
import abCrunchMeta from './ab-crunch/meta.json';
import * as pendulumSquat from './pendulum-squat/index.js';
import pendulumSquatMeta from './pendulum-squat/meta.json';
import * as isoInclinePress from './iso-incline-press/index.js';
import isoInclinePressMeta from './iso-incline-press/meta.json';
import * as isoHighRow from './iso-high-row/index.js';
import isoHighRowMeta from './iso-high-row/meta.json';
import * as isoFrontPulldown from './iso-front-pulldown/index.js';
import isoFrontPulldownMeta from './iso-front-pulldown/meta.json';
import * as isoDeclinePress from './iso-decline-press/index.js';
import isoDeclinePressMeta from './iso-decline-press/meta.json';
import * as rower from './rower/index.js';
import rowerMeta from './rower/meta.json';
import * as treadmill from './treadmill/index.js';
import treadmillMeta from './treadmill/meta.json';
import * as airBike from './air-bike/index.js';
import airBikeMeta from './air-bike/meta.json';
import * as stairClimber from './stair-climber/index.js';
import stairClimberMeta from './stair-climber/meta.json';
import * as ezCurlBar from './ez-curl-bar/index.js';
import ezCurlBarMeta from './ez-curl-bar/meta.json';
import * as trapBar from './trap-bar/index.js';
import trapBarMeta from './trap-bar/meta.json';
import * as fixedBarbells from './fixed-barbells/index.js';
import fixedBarbellsMeta from './fixed-barbells/meta.json';
import * as fixedBarbellRack from './fixed-barbell-rack/index.js';
import fixedBarbellRackMeta from './fixed-barbell-rack/meta.json';
import * as barbellStorage from './barbell-storage/index.js';
import barbellStorageMeta from './barbell-storage/meta.json';
import * as safetySquatBar from './safety-squat-bar/index.js';
import safetySquatBarMeta from './safety-squat-bar/meta.json';
import * as multiGripBar from './multi-grip-bar/index.js';
import multiGripBarMeta from './multi-grip-bar/meta.json';
import * as techniqueBar from './technique-bar/index.js';
import techniqueBarMeta from './technique-bar/meta.json';
import * as bumperPlates from './bumper-plates/index.js';
import bumperPlatesMeta from './bumper-plates/meta.json';
import * as changePlates from './change-plates/index.js';
import changePlatesMeta from './change-plates/meta.json';
import * as collars from './collars/index.js';
import collarsMeta from './collars/meta.json';
import * as bumperRack from './bumper-rack/index.js';
import bumperRackMeta from './bumper-rack/meta.json';
import * as kettlebells from './kettlebells/index.js';
import kettlebellsMeta from './kettlebells/meta.json';
import * as kettlebellRack from './kettlebell-rack/index.js';
import kettlebellRackMeta from './kettlebell-rack/meta.json';
import * as militaryBench from './military-bench/index.js';
import militaryBenchMeta from './military-bench/meta.json';
import * as abBench from './ab-bench/index.js';
import abBenchMeta from './ab-bench/meta.json';
import * as preacherCurlBench from './preacher-curl-bench/index.js';
import preacherCurlBenchMeta from './preacher-curl-bench/meta.json';
import * as groundBaseJammer from './ground-base-jammer/index.js';
import groundBaseJammerMeta from './ground-base-jammer/meta.json';
import * as landmine from './landmine/index.js';
import landmineMeta from './landmine/meta.json';
import * as functionalTrainer from './functional-trainer/index.js';
import functionalTrainerMeta from './functional-trainer/meta.json';
import * as cableColumn from './cable-column/index.js';
import cableColumnMeta from './cable-column/meta.json';
import * as lockers from './lockers/index.js';
import lockersMeta from './lockers/meta.json';
import * as receptionDesk from './reception-desk/index.js';
import receptionDeskMeta from './reception-desk/meta.json';
import * as hvlsFan from './hvls-fan/index.js';
import hvlsFanMeta from './hvls-fan/meta.json';
import * as waterFountain from './water-fountain/index.js';
import waterFountainMeta from './water-fountain/meta.json';
import * as foamRollers from './foam-rollers/index.js';
import foamRollersMeta from './foam-rollers/meta.json';
import * as mats from './mats/index.js';
import matsMeta from './mats/meta.json';
import * as bandBoard from './band-board/index.js';
import bandBoardMeta from './band-board/meta.json';
import * as chalkBowl from './chalk-bowl/index.js';
import chalkBowlMeta from './chalk-bowl/meta.json';
import * as cleaningStation from './cleaning-station/index.js';
import cleaningStationMeta from './cleaning-station/meta.json';
import * as speakers from './speakers/index.js';
import speakersMeta from './speakers/meta.json';
import * as halfRack from './half-rack/index.js';
import halfRackMeta from './half-rack/meta.json';
import * as flatUtilityBench from './flat-utility-bench/index.js';
import flatUtilityBenchMeta from './flat-utility-bench/meta.json';

export const ASSETS = {
	_calibration: { meta: calibrationMeta, build: calibration.build },
	'power-rack': { meta: powerRackMeta, build: powerRack.build },
	'olympic-barbell': { meta: olympicBarbellMeta, build: olympicBarbell.build },
	'olympic-flat-bench': { meta: olympicFlatBenchMeta, build: olympicFlatBench.build },
	'olympic-incline-bench': { meta: olympicInclineBenchMeta, build: olympicInclineBench.build },
	'olympic-decline-bench': { meta: olympicDeclineBenchMeta, build: olympicDeclineBench.build },
	'lat-pulldown': { meta: latPulldownMeta, build: latPulldown.build },
	'adjustable-bench': { meta: adjustableBenchMeta, build: adjustableBench.build },
	'smith-machine': { meta: smithMachineMeta, build: smithMachine.build },
	'cable-crossover': { meta: cableCrossoverMeta, build: cableCrossover.build },
	'lifting-platform': { meta: liftingPlatformMeta, build: liftingPlatform.build },
	dumbbells: { meta: dumbbellsMeta, build: dumbbells.build },
	'dumbbell-rack': { meta: dumbbellRackMeta, build: dumbbellRack.build },
	'leg-press-45': { meta: legPress45Meta, build: legPress45.build },
	'plate-tree': { meta: plateTreeMeta, build: plateTree.build },
	'iron-plates': { meta: ironPlatesMeta, build: ironPlates.build },
	'hack-squat': { meta: hackSquatMeta, build: hackSquat.build },
	'iso-row': { meta: isoRowMeta, build: isoRow.build },
	'iso-bench-press': { meta: isoBenchPressMeta, build: isoBenchPress.build },
	'iso-shoulder-press': { meta: isoShoulderPressMeta, build: isoShoulderPress.build },
	'shoulder-press': { meta: shoulderPressMeta, build: shoulderPress.build },
	'biceps-curl': { meta: bicepsCurlMeta, build: bicepsCurl.build },
	'triceps-extension': { meta: tricepsExtensionMeta, build: tricepsExtension.build },
	'leg-extension': { meta: legExtensionMeta, build: legExtension.build },
	'seated-leg-curl': { meta: seatedLegCurlMeta, build: seatedLegCurl.build },
	'lying-leg-curl': { meta: lyingLegCurlMeta, build: lyingLegCurl.build },
	'ab-crunch': { meta: abCrunchMeta, build: abCrunch.build },
	'pendulum-squat': { meta: pendulumSquatMeta, build: pendulumSquat.build },
	'iso-incline-press': { meta: isoInclinePressMeta, build: isoInclinePress.build },
	'iso-high-row': { meta: isoHighRowMeta, build: isoHighRow.build },
	'iso-front-pulldown': { meta: isoFrontPulldownMeta, build: isoFrontPulldown.build },
	'iso-decline-press': { meta: isoDeclinePressMeta, build: isoDeclinePress.build },
	rower: { meta: rowerMeta, build: rower.build },
	treadmill: { meta: treadmillMeta, build: treadmill.build },
	'air-bike': { meta: airBikeMeta, build: airBike.build },
	'stair-climber': { meta: stairClimberMeta, build: stairClimber.build },
	'ez-curl-bar': { meta: ezCurlBarMeta, build: ezCurlBar.build },
	'trap-bar': { meta: trapBarMeta, build: trapBar.build },
	'fixed-barbells': { meta: fixedBarbellsMeta, build: fixedBarbells.build },
	'fixed-barbell-rack': { meta: fixedBarbellRackMeta, build: fixedBarbellRack.build },
	'barbell-storage': { meta: barbellStorageMeta, build: barbellStorage.build },
	'safety-squat-bar': { meta: safetySquatBarMeta, build: safetySquatBar.build },
	'multi-grip-bar': { meta: multiGripBarMeta, build: multiGripBar.build },
	'technique-bar': { meta: techniqueBarMeta, build: techniqueBar.build },
	'bumper-plates': { meta: bumperPlatesMeta, build: bumperPlates.build },
	'change-plates': { meta: changePlatesMeta, build: changePlates.build },
	collars: { meta: collarsMeta, build: collars.build },
	'bumper-rack': { meta: bumperRackMeta, build: bumperRack.build },
	kettlebells: { meta: kettlebellsMeta, build: kettlebells.build },
	'kettlebell-rack': { meta: kettlebellRackMeta, build: kettlebellRack.build },
	'military-bench': { meta: militaryBenchMeta, build: militaryBench.build },
	'ab-bench': { meta: abBenchMeta, build: abBench.build },
	'preacher-curl-bench': { meta: preacherCurlBenchMeta, build: preacherCurlBench.build },
	'ground-base-jammer': { meta: groundBaseJammerMeta, build: groundBaseJammer.build },
	landmine: { meta: landmineMeta, build: landmine.build },
	'functional-trainer': { meta: functionalTrainerMeta, build: functionalTrainer.build },
	'cable-column': { meta: cableColumnMeta, build: cableColumn.build },
	lockers: { meta: lockersMeta, build: lockers.build },
	'reception-desk': { meta: receptionDeskMeta, build: receptionDesk.build },
	'hvls-fan': { meta: hvlsFanMeta, build: hvlsFan.build },
	'water-fountain': { meta: waterFountainMeta, build: waterFountain.build },
	'foam-rollers': { meta: foamRollersMeta, build: foamRollers.build },
	mats: { meta: matsMeta, build: mats.build },
	'band-board': { meta: bandBoardMeta, build: bandBoard.build },
	'chalk-bowl': { meta: chalkBowlMeta, build: chalkBowl.build },
	'cleaning-station': { meta: cleaningStationMeta, build: cleaningStation.build },
	speakers: { meta: speakersMeta, build: speakers.build },
	'half-rack': { meta: halfRackMeta, build: halfRack.build },
	'flat-utility-bench': { meta: flatUtilityBenchMeta, build: flatUtilityBench.build },
};

export const ASSET_IDS = Object.keys( ASSETS );
