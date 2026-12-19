// GYM3D motion tests (dev only; motion.html + tools/render-motion.mjs).
//
// One plate-loaded machine per page load, empty or loaded with real plates, worked like a person would
// use it, driven ONLY through the asset's live controls (viewer.setControl -> the meta.json "live"
// setters). Every frame is a pure function of n (t = n / 60): the camera orbit, the control values and
// the virtual clock (motion.html) that the machines' own timed animations (racking-handle swing) run on.
//
//   window.__motion.setup({ asset, variant: 'empty'|'loaded', label }) -> info (frames, keyFrames, load)
//   window.__motion.renderFrame(n) -> data URL (jpeg)
import * as THREE from 'three';
import { Viewer } from '../core/viewer.js';
import { loadOnto, mountsOf } from '../assets/_shared/plate-loading.js';

const W = 1920, H = 1080, FPS = 60;
const app = document.getElementById( 'app' );
const out = document.getElementById( 'out' );
const viewer = new Viewer( app, { pixelRatio: 1 } );
viewer.controls.enabled = false;
window.removeEventListener( 'resize', viewer._resize );
const clock = window.__vclock;
const CLOCK0 = 10000; // ms of virtual time before frame 0 (the build happens at 0: setHandles animates only > 400 ms after build)
const deg = THREE.MathUtils.degToRad;
const clamp01 = ( x ) => Math.min( 1, Math.max( 0, x ) );

// --------------------------------------------------------------------- easing (no linear robot motion)
const smoother = ( x ) => x * x * x * ( x * ( x * 6 - 15 ) + 10 );
const sineInOut = ( x ) => 0.5 - 0.5 * Math.cos( Math.PI * x );
// lowering under load: eased in, a long controlled middle, a soft arrival at the bottom
const EASE_LOWER = ( x ) => 0.55 * smoother( x ) + 0.45 * sineInOut( x );
// driving up: a slightly firmer start out of the hole, decelerating into lockout
const EASE_PRESS = ( x ) => {

	const y = 1 - ( 1 - x ) ** 2.4;
	return 0.6 * smoother( x ) + 0.4 * y;

};

/** Deterministic tiny variation in [-1, 1] per (seed, i). */
function jitter( seed, i ) {

	const s = Math.sin( ( seed * 12.9898 + i * 78.233 ) ) * 43758.5453;
	return 2 * ( s - Math.floor( s ) ) - 1;

}

// --------------------------------------------------------------------- the machines
// kind 'sled': release handles -> reps on sledTravel -> lock. kind 'lever': 2 both-arm reps, then L, then R.
const MACHINES = {
	'hack-squat': { kind: 'sled', load: { 'sled-1': [ 45, 45, 45 ], 'sled-2': [ 45, 45, 45 ] }, reps: 3, depth: [ 0.93, 0.96, 0.91 ], seed: 3 },
	'leg-press-45': { kind: 'sled', load: { 'sled-1': [ 45, 45, 45, 45 ], 'sled-2': [ 45, 45, 45, 45 ], 'sled-3': [ 45, 45, 45, 45 ], 'sled-4': [ 45, 45, 45, 45 ] }, reps: 3, depth: [ 0.92, 0.95, 0.9 ], seed: 7 },
	'iso-bench-press': { kind: 'lever', loadOption: 2, depth: [ 0.94, 0.96, 0.93, 0.95 ], seed: 11 },
	'iso-shoulder-press': { kind: 'lever', loadOption: 2, depth: [ 0.95, 0.93, 0.96, 0.94 ], seed: 13 },
	'iso-high-row': { kind: 'lever', loadOption: 2, depth: [ 0.95, 0.93, 0.96, 0.94 ], seed: 17 },
	'iso-incline-press': { kind: 'lever', loadOption: 2, depth: [ 0.95, 0.93, 0.96, 0.94 ], seed: 19 },
	'iso-decline-press': { kind: 'lever', loadOption: 2, depth: [ 0.95, 0.93, 0.96, 0.94 ], seed: 23 },
	'iso-front-pulldown': { kind: 'lever', loadOption: 2, depth: [ 0.95, 0.93, 0.96, 0.94 ], seed: 29 },
	// ground base jammer: both arms press together twice, then left, then right; seen from the front quarter
	'ground-base-jammer': { kind: 'lever', loadOption: 2, buildOpts: { load: 2, storage: true }, depth: [ 0.95, 0.93, 0.96, 0.94 ], seed: 59 },
	// pendulum squat: ONE arm (control 'swing': 0 = top / standing, 1 = bottom on the stop post, the default). Slow full reps
	// 1 -> 0 -> 1 at the default stop hole; loaded = 'working' (2 + 2 x 45 on the carriage horns, 25 lb on the tail horn).
	'pendulum-squat': { kind: 'pendulum', loadOption: 'working', reps: 3, seed: 31, dir: [ 0.93, 0.17, 0.33 ], orbit: 18, fill: 0.88 },
	// landmine: bar with 2 x 25 kg plates on the far end (always built loaded, whatever --variant says). Controls yaw + pitch only;
	// pitch never goes below the build's computed lowest pitch (userData.state.pitchMin) + a 1 deg margin.
	'landmine': { kind: 'landmine', buildOpts: { yaw: 0, pitch: 30, barbell: 'mens20', load: '2x25' }, seed: 37, dir: [ - 0.75, 0.55, 1 ], orbit: 20, fill: 0.95 },
	// kind 'stack': selectorized machine, one arm control (0 = on the stop, 1 = full stroke), reps with the pin set by buildOpts;
	// the weight stack rises and falls with the cable. `before`: a setup control eased in first and back out after the last rep.
	'shoulder-press': { kind: 'stack', control: 'press', buildOpts: { selectedPlate: 7, seatHeight: 3 }, reps: 3, depth: [ 0.95, 0.97, 0.93 ], seed: 41 },
	'biceps-curl': { kind: 'stack', control: 'curl', buildOpts: { selectedPlate: 6 }, before: { key: 'handleAngle', v: 48, seconds: 0.8 }, reps: 3, depth: [ 0.96, 0.98, 0.94 ], seed: 43, dir: [ 0.95, 0.2, 0.3 ], orbit: 34, fill: 0.88 },
	'triceps-extension': { kind: 'stack', control: 'extension', buildOpts: { selectedPlate: 6 }, before: { key: 'handleAngle', v: 36, seconds: 0.8 }, reps: 3, depth: [ 0.96, 0.98, 0.94 ], seed: 47, dir: [ 0.95, 0.2, 0.3 ], orbit: 34, fill: 0.88 },
	'leg-extension': { kind: 'stack', control: 'extension', buildOpts: { selectedPlate: 6 }, reps: 3, depth: [ 0.96, 0.98, 0.94 ], seed: 59, dir: [ 0.9, 0.25, 0.45 ], orbit: 34, fill: 0.88 },
	'seated-leg-curl': { kind: 'stack', control: 'curl', buildOpts: { selectedPlate: 6 }, reps: 3, depth: [ 0.96, 0.98, 0.94 ], seed: 61, dir: [ 0.9, 0.25, 0.45 ], orbit: 34, fill: 0.88 },
	'lying-leg-curl': { kind: 'stack', control: 'curl', buildOpts: { selectedPlate: 6 }, reps: 3, depth: [ 0.96, 0.98, 0.94 ], seed: 67, dir: [ 0.9, 0.25, 0.45 ], orbit: 34, fill: 0.88 },
	'ab-crunch': { kind: 'stack', control: 'crunch', buildOpts: { selectedPlate: 6 }, reps: 3, depth: [ 0.96, 0.98, 0.94 ], seed: 53, dir: [ 0.95, 0.2, 0.3 ], orbit: 34, fill: 0.88 },
	// kind 'steps': a bench with fixed lock positions; `setter( value, { animate: true } )` runs the bench's own timed change on
	// the virtual clock, then it holds while the lock is engaged. frameU = in-between poses for the framing (userData.setLever).
	'ab-bench': {
		kind: 'steps', setter: 'setBackAngle', initial: 15, swing: 1, hold: 1.3, frameU: [ 0, 0.25, 0.5, 0.75, 1 ],
		steps: [ [ 25, 'low, rail on the block' ], [ 15, 'high, lever past centre' ], [ 25, 'low, rail on the block' ], [ 15, 'high, lever past centre' ] ],
		dir: [ - 0.9, 0.3, - 0.32 ], orbit: 36, fill: 0.9,
	},
	// kind 'script': hand-written control tracks [ key, from, to, value, ease ]; `direct` = userData setters used instead of a
	// control; poses = control sets for the framing. Functional trainer: two reps with both handles from high carriages,
	// the right carriage slides down the column, then one low pull (lifting across the body).
	'functional-trainer': {
		kind: 'script', seconds: 12.2, buildOpts: { carriageHeightL: 4, carriageHeightR: 4, selectedPlateL: 7, selectedPlateR: 7, pullDirectionL: 32, pullDirectionR: 32, pullPitchL: - 30, pullPitchR: - 30 },
		direct: { slideR: [ 'slideCarriageR', 4 ] },
		script: [
			[ 'pullBoth', 0.5, 1.7, 0.72, 'press' ], [ 'pullBoth', 2.0, 3.6, 0, 'lower' ],
			[ 'pullBoth', 3.9, 5.1, 0.75, 'press' ], [ 'pullBoth', 5.4, 7.0, 0, 'lower' ],
			[ 'slideR', 7.2, 8.5, 18, 'smooth' ], [ 'pullPitchR', 7.2, 8.5, 38, 'smooth' ], [ 'pullDirectionR', 7.2, 8.5, 20, 'smooth' ],
			[ 'pullR', 8.8, 10.0, 0.75, 'press' ], [ 'pullR', 10.25, 11.8, 0, 'lower' ],
		],
		keys: [ [ 0.2, 'at rest, carriages high' ], [ 1.1, 'both handles pulled' ], [ 1.85, 'both stacks up' ], [ 7.9, 'right carriage slides down' ], [ 10.1, 'low pull, right stack up' ], [ 11.1, 'lowering' ] ],
		poses: [ { pullBoth: 0 }, { pullBoth: 0.75 }, { pullBoth: 0 } ],
		dir: [ - 0.42, 0.16, 0.9 ], orbit: 34, fill: 0.9,
	},
	// cable column: two reps from a high carriage, the carriage slides down the rail, then two low pulls
	'cable-column': {
		kind: 'script', seconds: 13.2, buildOpts: { carriageHeight: 14, selectedPlate: 8, pullPitch: - 30 },
		direct: { slide: [ 'slideCarriage', 14 ] },
		script: [
			[ 'pull', 0.5, 1.6, 0.72, 'press' ], [ 'pull', 1.85, 3.3, 0, 'lower' ],
			[ 'pull', 3.6, 4.7, 0.75, 'press' ], [ 'pull', 4.95, 6.4, 0, 'lower' ],
			[ 'slide', 6.6, 7.9, 2, 'smooth' ], [ 'pullPitch', 6.6, 7.9, 35, 'smooth' ],
			[ 'pull', 8.1, 9.2, 0.8, 'press' ], [ 'pull', 9.45, 10.8, 0, 'lower' ],
			[ 'pull', 11.0, 11.9, 0.6, 'press' ], [ 'pull', 12.0, 13.0, 0, 'lower' ],
		],
		keys: [ [ 0.2, 'at rest, carriage high' ], [ 1.1, 'high pull' ], [ 1.72, 'stack up' ], [ 7.25, 'carriage slides down' ], [ 9.3, 'low pull, stack up' ], [ 10.2, 'lowering' ] ],
		poses: [ { pull: 0 }, { pull: 0.75 }, { pull: 0 } ],
		dir: [ 0.86, 0.12, 0.5 ], orbit: 30, fill: 0.9,
	},
	// lockers: the tall door, one of the small doors, then all of them (door 0 = all)
	'lockers': {
		kind: 'script', seconds: 11.5, buildOpts: { open: 0, door: '1' }, direct: { pick: [ 'setDoor', 1 ] },
		script: [
			[ 'open', 0.4, 2.2, 1, 'smooth' ], [ 'open', 2.8, 4.2, 0, 'smooth' ],
			[ 'pick', 4.25, 4.3, 4, 'smooth' ], [ 'open', 4.4, 5.6, 1, 'smooth' ], [ 'open', 6.0, 7.2, 0, 'smooth' ],
			[ 'pick', 7.25, 7.3, 0, 'smooth' ], [ 'open', 7.4, 9.1, 1, 'smooth' ], [ 'open', 9.6, 11.2, 0, 'smooth' ],
		],
		keys: [ [ 0.2, 'closed' ], [ 1.2, 'key turned, tall door swinging' ], [ 2.5, 'tall door at 90 deg' ], [ 5.8, 'small door open' ], [ 8.2, 'all doors swinging' ], [ 9.3, 'all at 90 deg' ] ],
		poses: [ { door: 'all', open: 0 }, { open: 0.5 }, { open: 1 }, { open: 0 }, { door: '1' } ],
		dir: [ - 0.34, 0.16, 0.92 ], orbit: 22, fill: 0.88,
	},
	// cleaning station: the curved rear door, seen from behind; a slow full swing, then a half one
	'cleaning-station': {
		kind: 'script', seconds: 8.5, buildOpts: { door: 0 },
		script: [ [ 'door', 0.5, 2.8, 1, 'smooth' ], [ 'door', 3.5, 5.5, 0, 'smooth' ], [ 'door', 5.9, 6.9, 0.45, 'smooth' ], [ 'door', 7.1, 8.1, 0, 'smooth' ] ],
		keys: [ [ 0.2, 'shut' ], [ 1.3, 'door swinging' ], [ 1.8, 'half way' ], [ 3.1, 'open 115 deg' ], [ 4.6, 'closing' ], [ 7.0, 'ajar' ] ],
		poses: [ { door: 0 }, { door: 0.5 }, { door: 1 }, { door: 0 } ],
		dir: [ 0.42, 0.22, - 0.9 ], orbit: 24, fill: 0.86,
	},
	// truss speaker: tilts in its bracket from level to steep and back; the slack safety cable follows
	'speakers': {
		kind: 'script', seconds: 8.5, buildOpts: { tilt: 0, truss: true },
		script: [ [ 'tilt', 0.5, 2.6, 45, 'smooth' ], [ 'tilt', 3.2, 5.6, - 15, 'smooth' ], [ 'tilt', 6.1, 7.6, 20, 'smooth' ] ],
		keys: [ [ 0.2, 'level' ], [ 1.5, 'tilting down' ], [ 2.9, '45 deg down' ], [ 4.4, 'coming back' ], [ 5.8, '15 deg up' ], [ 8.0, '20 deg down' ] ],
		poses: [ { tilt: 0 }, { tilt: 45 }, { tilt: - 15 } ],
		dir: [ - 0.8, 0.08, 0.6 ], orbit: 26, fill: 0.8,
	},
	// ceiling fan: rotor phase = integral of (rpm / 60 rev/s): spins up from 10 to full speed (62 rpm), then eases to 20
	'hvls-fan': {
		kind: 'loop', phaseKey: 'spin', rateKey: 'rpm', cyclesPerSecPerUnit: 1 / 60, seconds: 12,
		profile: [ [ 0, 4, 10, 62 ], [ 4, 7.5, 62, 62 ], [ 7.5, 11.6, 62, 20 ] ],
		dir: [ 0.36, 0.34, 0.87 ], orbit: 24, fill: 0.9,
		keys: [ [ 0.3, '10 rpm' ], [ 2.5, 'spinning up' ], [ 5, 'full speed, 62 rpm' ], [ 7, 'full speed' ], [ 9.5, 'slowing' ], [ 11.6, '20 rpm' ] ],
	},
	// kind 'loop': a cardio machine driven by a loop phase control (CONVENTIONS "Loop controls"): the rate control
	// follows a smooth profile and the phase is the INTEGRAL of rate over time (no jumps), set as phase % 1.
	'stair-climber': { kind: 'loop', phaseKey: 'stairPhase', rateKey: 'stepRate', cyclesPerSecPerUnit: 1 / 60, seconds: 10, profile: [ [ 0, 4, 40, 90 ], [ 4, 8, 90, 90 ], [ 8, 10, 90, 50 ] ] },
	// air bike: crank phase = integral of (cadence rpm / 60 rev/s); arms (four-bar) and fan (4 turns per crank turn) follow the crank
	'air-bike': {
		kind: 'loop', phaseKey: 'crank', rateKey: 'cadence', cyclesPerSecPerUnit: 1 / 60, seconds: 12,
		profile: [ [ 0, 3.5, 30, 55 ], [ 3.5, 5.5, 55, 100 ], [ 5.5, 8, 100, 100 ], [ 8, 11.6, 100, 35 ] ],
		dir: [ - 0.82, 0.38, - 0.3 ], orbit: 40, fill: 0.84,
		keys: [ [ 0.3, 'slow start, 30 rpm' ], [ 2.5, 'building' ], [ 4.5, 'sprint ramp' ], [ 6.8, 'holding 100 rpm' ], [ 9.5, 'easing off' ], [ 11.6, 'slow, 35 rpm' ] ],
	},
	// treadmill: belt phase = integral of (0.1215726922 rev/s per mph x speed); incline is a second eased track
	'treadmill': {
		kind: 'loop', phaseKey: 'beltPhase', rateKey: 'speed', cyclesPerSecPerUnit: 0.1215726922, seconds: 12,
		profile: [ [ 0, 4, 2, 8 ] ],
		extra: { incline: [ [ 0, 5, 0, 0 ], [ 5, 8, 0, 15 ], [ 8, 9, 15, 15 ], [ 9, 11.5, 15, 5 ] ] },
		frameSets: [ { beltPhase: 0 }, { beltPhase: 0.5 }, { incline: 15 }, { incline: 0 } ],
		dir: [ - 0.62, 0.3, - 0.66 ], orbit: 24, fill: 0.84,
		keys: [ [ 0.3, 'start 2 mph, flat' ], [ 2, 'speed ramping' ], [ 4.5, '8 mph, flat' ], [ 7, 'incline rising' ], [ 9, '15 % incline' ], [ 11.6, 'back to 5 %' ] ],
	},
	// rower: stroke phase = integral of (strokeRate / 60 strokes/s); strokeRate set as a float directly (the control is int)
	'rower': {
		kind: 'loop', phaseKey: 'stroke', rateKey: 'strokeRate', rateDirect: 'setStrokeRate', cyclesPerSecPerUnit: 1 / 60, seconds: 10,
		profile: [ [ 0, 5, 20, 30 ] ],
		frameSets: [ 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9 ].flatMap( ( p ) => [ { strokeRate: 20, stroke: p }, { strokeRate: 30, stroke: p } ] ),
		dir: [ - 0.92, 0.28, - 0.3 ], orbit: 20, fill: 0.84,
		keys: [ [ 0.2, 'catch, 20 spm' ], [ 1.1, 'drive' ], [ 2.4, 'ramping' ], [ 4.4, 'near 30 spm' ], [ 6.5, 'holding 30 spm' ], [ 9.4, 'holding 30 spm' ] ],
	},
};

/** Value at time t of a track of eased segments [from, to, v0, v1] (holds the last value after the end). */
function segValue( segs, t ) {

	for ( const [ a, b, v0, v1 ] of segs ) if ( t <= b ) return v0 + ( v1 - v0 ) * smoother( clamp01( ( t - a ) / ( b - a ) ) );
	return segs[ segs.length - 1 ][ 3 ];

}

/** Rate (control units) at time t for a loop machine. */
function loopRate( M, t ) {

	return segValue( M.profile, t );

}

/**
 * Choreography as control tracks: { key: [ { from, to, v, ease } | { at, v, snap: true } ] } (seconds),
 * plus the clip length and the sheet's key times.
 */
function choreograph( id ) {

	const M = MACHINES[ id ];
	if ( M.kind === 'loop' ) {

		// phase integrated from the continuous rate at 8 substeps per frame (trapezoid): pure function of the frame number
		const frames = Math.round( M.seconds * FPS ), sub = 8, phases = new Float64Array( frames + 1 ), rates = new Float64Array( frames + 1 );
		let ph = 0;
		for ( let n = 0; n <= frames; n ++ ) {

			phases[ n ] = ph;
			rates[ n ] = loopRate( M, n / FPS );
			for ( let k = 0; k < sub; k ++ ) {

				const t0 = ( n + k / sub ) / FPS, t1 = ( n + ( k + 1 ) / sub ) / FPS;
				ph += 0.5 * ( loopRate( M, t0 ) + loopRate( M, t1 ) ) * M.cyclesPerSecPerUnit * ( t1 - t0 );

			}

		}

		const extra = {};
		for ( const [ k, segs ] of Object.entries( M.extra ?? {} ) ) extra[ k ] = Float64Array.from( { length: frames + 1 }, ( _, n ) => segValue( segs, n / FPS ) );
		if ( M.keys ) return { tracks: {}, seconds: M.seconds, phases, rates, extra, key: M.keys };
		return { tracks: {}, seconds: M.seconds, phases, rates, extra, key: [ [ 0.4, 'slow start (40/min)' ], [ 1.8, 'ramping up' ], [ 3.8, 'near peak (90/min)' ], [ 6, 'holding 90/min' ], [ 8.6, 'easing down' ], [ 9.8, 'settling (~50/min)' ] ] };

	}

	const tracks = {};
	const push = ( k, seg ) => ( tracks[ k ] ??= [] ).push( seg );
	const key = []; // [ t, what ]
	const j = ( i, amt ) => 1 + amt * jitter( M.seed, i );
	let t;
	if ( M.kind === 'sled' ) {

		const SWING = 0.38; // the asset's own handle swing (setHandles, ~380 ms)
		const release = 0.55;
		push( 'handles', { at: release, v: 'released', snap: true } );
		key.push( [ release + SWING * 0.45, 'handles mid-swing (release)' ] );
		t = release + SWING + 0.35;
		for ( let r = 0; r < M.reps; r ++ ) {

			const down = 1.2 * j( r * 4 + 1, 0.05 ), hold = 0.24 * j( r * 4 + 2, 0.25 ), up = 1.0 * j( r * 4 + 3, 0.05 ), top = 0.3 * j( r * 4 + 4, 0.3 );
			const depth = M.depth[ r % M.depth.length ];
			push( 'sledTravel', { from: t, to: t + down, v: depth, ease: EASE_LOWER } );
			key.push( [ t + down * 0.5, `rep ${r + 1} lowering` ] );
			key.push( [ t + down + hold * 0.5, `rep ${r + 1} bottom` ] );
			t += down + hold;
			push( 'sledTravel', { from: t, to: t + up, v: 0, ease: EASE_PRESS } );
			key.push( [ t + up * 0.5, `rep ${r + 1} pushing up` ] );
			t += up + ( r < M.reps - 1 ? top : 0.28 );

		}

		push( 'handles', { at: t, v: 'locked', snap: true } );
		key.push( [ t + SWING * 0.45, 'handles mid-swing (lock)' ] );
		t += SWING + 0.5;

	} else if ( M.kind === 'landmine' ) {

		// bottom of the arc: the computed lowest pitch + 1 deg (never below it); tops are press-height arcs
		const lo = Math.ceil( ( viewer.asset.userData.state.pitchMin + 1 ) * 2 ) / 2;
		const up = ( k, a, b, v, ease ) => push( k, { from: a, to: b, v, ease } );
		const P = 'pitch', Y = 'yaw';
		key.push( [ 0.2, 'loaded bar, rest at 30 deg' ] );
		// press arcs: the bar rises to ~60 deg and comes back to the floor-side bottom, twice (yaw fixed)
		up( P, 0.4, 1.5, 60, EASE_PRESS );
		key.push( [ 1.55, 'press arc 1: top' ] );
		up( P, 1.65, 2.9, lo, EASE_LOWER );
		up( P, 3.1, 4.2, 64, EASE_PRESS );
		key.push( [ 4.25, 'press arc 2: top' ] );
		up( P, 4.35, 5.4, 44, EASE_LOWER );
		// landmine rotation: bar at chest height, swivel sweeps side to side
		up( Y, 5.4, 6.4, 44, sineInOut );
		key.push( [ 6.4, 'swivel sweep: right' ] );
		up( Y, 6.55, 8.1, - 44, sineInOut );
		key.push( [ 8.1, 'swivel sweep: left' ] );
		// combined arc: swivel and press together, diagonal up across the body, then back through centre
		up( Y, 8.25, 9.65, 30, EASE_PRESS );
		up( P, 8.25, 9.65, 66, EASE_PRESS );
		key.push( [ 9.65, 'combined arc: top' ] );
		up( Y, 9.8, 11.2, 0, EASE_LOWER );
		up( P, 9.8, 11.2, 30, EASE_LOWER );
		t = 11.6;

	} else if ( M.kind === 'steps' ) {

		t = 0.9;
		key.push( [ 0.4, 'high, lever past centre' ] );
		const seg = [];
		for ( const [ v, what ] of M.steps ) {

			seg.push( { snap: true, at: t, v } );
			key.push( [ t + M.swing / 2, `lever swinging to ${v} deg` ] );
			t += M.swing + M.hold;
			key.push( [ t - M.hold / 2, `${v} deg: ${what}` ] );

		}

		return { tracks: {}, steps: seg, seconds: t, key };

	} else if ( M.kind === 'script' ) {

		const ease = { press: EASE_PRESS, lower: EASE_LOWER, smooth: smoother };
		for ( const [ k, from, to, v, e ] of M.script ) push( k, { from, to, v, ease: ease[ e ] } );
		key.push( ...M.keys );
		t = M.seconds;

	} else if ( M.kind === 'stack' ) {

		t = 0.5;
		key.push( [ 0.2, 'at rest on the stop, stack down' ] );
		if ( M.before ) {

			push( M.before.key, { from: t, to: t + M.before.seconds, v: M.before.v, ease: smoother } );
			t += M.before.seconds + 0.3;

		}

		for ( let r = 0; r < M.reps; r ++ ) {

			const up = 1.35 * j( r * 4 + 1, 0.05 ), hold = 0.3 * j( r * 4 + 2, 0.25 ), down = 1.9 * j( r * 4 + 3, 0.05 ), rest = 0.35 * j( r * 4 + 4, 0.25 );
			push( M.control, { from: t, to: t + up, v: M.depth[ r % M.depth.length ], ease: EASE_PRESS } );
			key.push( [ t + up * 0.4, `rep ${r + 1} lifting` ] );
			t += up + hold;
			key.push( [ t - hold * 0.5, `rep ${r + 1} top, stack up` ] );
			push( M.control, { from: t, to: t + down, v: 0, ease: EASE_LOWER } );
			key.push( [ t + down * 0.5, `rep ${r + 1} lowering` ] );
			t += down + rest;

		}

		if ( M.before ) {

			push( M.before.key, { from: t, to: t + M.before.seconds, v: 0, ease: smoother } );
			t += M.before.seconds;

		}

		t += 0.4;

	} else if ( M.kind === 'pendulum' ) {

		t = 0.6;
		key.push( [ 0.2, 'at rest on the stop post' ] );
		for ( let r = 0; r < M.reps; r ++ ) {

			const up = 2.3 * j( r * 4 + 1, 0.05 ), top = 0.55 * j( r * 4 + 2, 0.25 ), down = 2.5 * j( r * 4 + 3, 0.05 ), bottom = 0.55 * j( r * 4 + 4, 0.25 );
			push( 'swing', { from: t, to: t + up, v: 0, ease: EASE_PRESS } );
			key.push( [ t + up * 0.5, `rep ${r + 1} rising` ] );
			t += up + top;
			key.push( [ t - top * 0.5, `rep ${r + 1} top stop` ] );
			push( 'swing', { from: t, to: t + down, v: 1, ease: EASE_LOWER } );
			key.push( [ t + down * 0.5, `rep ${r + 1} lowering` ] );
			t += down + bottom;

		}

		t += 0.3;

	} else {

		t = 0.4;
		const order = [ 'armsBoth', 'armsBoth', 'armLeft', 'armRight' ];
		order.forEach( ( k, r ) => {

			const press = 0.95 * j( r * 4 + 1, 0.05 ), hold = 0.14 * j( r * 4 + 2, 0.3 ), back = 1.15 * j( r * 4 + 3, 0.05 ), rest = 0.22 * j( r * 4 + 4, 0.3 );
			const depth = M.depth[ r % M.depth.length ];
			push( k, { from: t, to: t + press, v: depth, ease: EASE_PRESS } );
			key.push( [ t + press + hold * 0.5, `${k} rep ${r + 1} locked out` ] );
			t += press + hold;
			push( k, { from: t, to: t + back, v: 0, ease: EASE_LOWER } );
			key.push( [ t + back * 0.5, `${k} rep ${r + 1} returning` ] );
			t += back + rest;

		} );
		t += 0.3;

	}

	return { tracks, seconds: t, key };

}

function trackValue( segs, init, t ) {

	let v = init;
	for ( const s of segs ) {

		if ( s.snap ) {

			if ( t >= s.at ) v = s.v;
			else break;
			continue;

		}

		if ( t >= s.to ) v = s.v;
		else if ( t > s.from ) {

			const u = clamp01( ( t - s.from ) / ( s.to - s.from ) );
			v = v + ( s.v - v ) * s.ease( u );
			break;

		} else break;

	}

	return v;

}

// --------------------------------------------------------------------- framing
/** World-space vertex samples of every visible mesh under the pivot (plates included, per instance). */
function collectPoints( pts ) {

	viewer.scene.updateMatrixWorld( true );
	const v = new THREE.Vector3(), m = new THREE.Matrix4(), mi = new THREE.Matrix4();
	viewer.pivot.traverse( ( o ) => {

		if ( ! o.isMesh || ! o.visible ) return;
		for ( let a = o.parent; a; a = a.parent ) if ( ! a.visible ) return;
		const pos = o.geometry.attributes.position;
		if ( ! pos ) return;
		const n = o.isInstancedMesh ? o.count : 1;
		const stride = Math.max( 1, Math.floor( pos.count * n / 1500 ) );
		for ( let k = 0; k < n; k ++ ) {

			if ( o.isInstancedMesh ) {

				o.getMatrixAt( k, mi );
				m.multiplyMatrices( o.matrixWorld, mi );

			} else m.copy( o.matrixWorld );
			for ( let i = 0; i < pos.count; i += stride ) pts.push( v.fromBufferAttribute( pos, i ).applyMatrix4( m ).clone() );

		}

	} );
	return pts;

}

function orbitDir( el, az ) {

	return new THREE.Vector3( Math.cos( el ) * Math.sin( az ), Math.sin( el ), Math.cos( el ) * Math.cos( az ) );

}

/**
 * Target + distance so every point stays inside +-fill (NDC) at every orbit angle: project through the
 * real camera, re-centre the target on the extents and rescale the distance, a few times over.
 */
function fitCamera( pts, el, az0, az1, fill ) {

	const bb = new THREE.Box3().setFromPoints( pts );
	const target = bb.getCenter( new THREE.Vector3() );
	let dist = bb.getSize( new THREE.Vector3() ).length() * 1.6;
	const cam = viewer.camera.clone();
	cam.aspect = W / H;
	cam.updateProjectionMatrix();
	const q = new THREE.Vector3(), Y = new THREE.Vector3( 0, 1, 0 );
	let ext = null;
	for ( let it = 0; it < 8; it ++ ) {

		let x0 = Infinity, x1 = - Infinity, y0 = Infinity, y1 = - Infinity;
		for ( let i = 0; i <= 12; i ++ ) {

			cam.position.copy( target ).addScaledVector( orbitDir( el, az0 + ( az1 - az0 ) * i / 12 ), dist );
			cam.lookAt( target );
			cam.updateMatrixWorld();
			for ( const p of pts ) {

				q.copy( p ).project( cam );
				if ( q.x < x0 ) x0 = q.x;
				if ( q.x > x1 ) x1 = q.x;
				if ( q.y < y0 ) y0 = q.y;
				if ( q.y > y1 ) y1 = q.y;

			}

		}

		ext = { x0, x1, y0, y1 };
		// re-centre in the middle orbit angle's screen basis (NDC offset -> world at the target's depth)
		const dir = orbitDir( el, ( az0 + az1 ) / 2 );
		const right = new THREE.Vector3().crossVectors( Y, dir ).normalize();
		const up = new THREE.Vector3().crossVectors( dir, right ).normalize();
		const tv = Math.tan( deg( cam.fov ) / 2 ) * dist, th = tv * cam.aspect;
		target.addScaledVector( right, ( x0 + x1 ) / 2 * th ).addScaledVector( up, ( y0 + y1 ) / 2 * tv );
		const k = Math.max( ( x1 - x0 ) / 2 / fill, ( y1 - y0 ) / 2 / fill );
		dist *= 0.35 + 0.65 * k;

	}

	return { target, dist, ext };

}

// --------------------------------------------------------------------- setup / frames
let clip = null;

async function setup( o ) {

	const M = MACHINES[ o.asset ];
	if ( ! M ) throw new Error( `no motion test for "${o.asset}" (have ${Object.keys( MACHINES ).join( ', ' )})` );
	const loaded = o.variant === 'loaded';
	clock.set( 0 );
	const opts = {};
	if ( loaded && M.loadOption != null ) opts.load = M.loadOption;
	if ( M.buildOpts ) Object.assign( opts, M.buildOpts );
	viewer.setAsset( o.asset, opts );
	const root = viewer.asset;
	const warnings = [];
	let load = null;
	if ( loaded && M.load ) {

		const r = loadOnto( root, M.load, { units: 'lb', material: 'rubber', detail: 'high' } );
		load = { total: r.total, rejected: Object.entries( r.results ?? {} ).flatMap( ( [ k, x ] ) => ( x.rejected ?? [] ).map( ( y ) => ( { mount: k, ...y } ) ) ) };
		const mounts = mountsOf( root ).filter( ( m ) => M.load[ m.name ] );
		load.follow = mounts.map( ( m ) => `${m.name}->${m.follow === root ? 'ROOT (static!)' : m.follow.name || m.follow.type}` );

	}

	if ( loaded && M.loadOption != null ) load = { option: M.loadOption, loaded: ( root.userData.loaded ?? [] ).map( ( x ) => ( { mount: x.mount?.name, total: x.total, rejected: x.rejected } ) ) };
	viewer.setEnv( 'studio' );
	viewer._fitEnv();

	// framing over the whole moving range: both pose extremes (snapped: the build was at clock 0)
	const pts = [];
	if ( M.kind === 'loop' && M.frameSets ) {

		// every extreme of every driven control (e.g. incline 0 and 15 %, stroke phases at both rates)
		for ( const set of M.frameSets ) {

			for ( const [ k, v ] of Object.entries( set ) ) {

				if ( k === M.rateKey && M.rateDirect ) viewer.asset.userData[ M.rateDirect ]( v );
				else viewer.setControl( k, v );

			}

			collectPoints( pts );

		}

		for ( const [ k, v ] of Object.entries( M.initial ?? {} ) ) viewer.setControl( k, v );
		viewer.setControl( M.phaseKey, 0 );
		viewer.setControl( M.rateKey, M.profile[ 0 ][ 2 ] );
		for ( const k of Object.keys( M.extra ?? {} ) ) viewer.setControl( k, M.extra[ k ][ 0 ][ 2 ] );
		if ( M.rateDirect ) viewer.asset.userData[ M.rateDirect ]( M.profile[ 0 ][ 2 ] );

	} else if ( M.kind === 'loop' ) {

		// both ends of the loop plus a mid pose: the steps stay inside the same envelope, but be safe
		for ( const v of [ 0, 0.25, 0.5, 0.75 ] ) {

			viewer.setControl( M.phaseKey, v );
			collectPoints( pts );

		}

		viewer.setControl( M.phaseKey, 0 );

	} else if ( M.kind === 'sled' ) {

		viewer.setControl( 'handles', 'released' );
		for ( const v of [ 0, 1 ] ) {

			viewer.setControl( 'sledTravel', v );
			collectPoints( pts );

		}

		viewer.setControl( 'sledTravel', 0 );
		viewer.setControl( 'handles', 'locked' );

	} else if ( M.kind === 'landmine' ) {

		// framing over the whole envelope: yaw -45..45 x pitch lowest..70
		const lo = viewer.asset.userData.state.pitchMin;
		for ( const yaw of [ - 45, 0, 45 ] ) for ( const pitch of [ lo, 30, 66 ] ) {

			viewer.setControl( 'yaw', yaw );
			viewer.setControl( 'pitch', pitch );
			collectPoints( pts );

		}

		viewer.setControl( 'yaw', 0 );
		viewer.setControl( 'pitch', 30 );

	} else if ( M.kind === 'steps' ) {

		for ( const u of M.frameU ) {

			viewer.asset.userData.setLever( u );
			collectPoints( pts );

		}

		viewer.asset.userData[ M.setter ]( M.initial );

	} else if ( M.kind === 'script' ) {

		for ( const set of M.poses ) {

			for ( const [ k, v ] of Object.entries( set ) ) viewer.setControl( k, v );
			collectPoints( pts );

		}

	} else if ( M.kind === 'stack' ) {

		collectPoints( pts );
		if ( M.before ) viewer.setControl( M.before.key, M.before.v );
		for ( const v of [ 0, 0.25, 0.5, 0.75, 1 ] ) {

			viewer.setControl( M.control, v );
			collectPoints( pts );

		}

		viewer.setControl( M.control, 0 );
		if ( M.before ) viewer.setControl( M.before.key, 0 );

	} else if ( M.kind === 'pendulum' ) {

		for ( const v of [ 0, 0.25, 0.5, 0.75, 1 ] ) {

			viewer.setControl( 'swing', v );
			collectPoints( pts );

		}

		viewer.setControl( 'swing', 1 );

	} else {

		for ( const v of [ 0, 1 ] ) {

			viewer.setControl( 'armsBoth', v );
			collectPoints( pts );

		}

		viewer.setControl( 'armsBoth', 0 );

	}

	collectPoints( pts );
	clock.flush();

	const hero = new THREE.Vector3( ...( M.dir ?? viewer.meta.views?.hero?.dir ?? [ -0.7, 0.3, 0.65 ] ) ).normalize();
	const el = Math.asin( hero.y ), azc = Math.atan2( hero.x, hero.z );
	const ORBIT = deg( M.orbit ?? 26 );
	const az0 = azc - ORBIT / 2, az1 = azc + ORBIT / 2;
	const fit = fitCamera( pts, el, az0, az1, M.fill ?? 0.84 );
	const ch = choreograph( o.asset );
	const frames = Math.round( ch.seconds * FPS );
	const init = {};
	for ( const k of Object.keys( ch.tracks ) ) init[ k ] = M.direct?.[ k ] ? M.direct[ k ][ 1 ] : viewer.controlValues[ k ];
	clip = { o, M, ch, frames, el, az0, az1, fit, init, cur: { ...init }, label: o.label ?? `${o.asset} ${o.variant} v1` };
	await viewer.compile();
	// key frames for the contact sheet: 6 of the choreography's moments
	const want = M.kind === 'loop'
		? [ 0, 1, 2, 3, 4, 5 ]
		: M.kind === 'sled'
		? [ 0, 1, 2, 7, 9, ch.key.length - 1 ]
		: M.kind === 'steps' || M.kind === 'script'
		? [ 0, 1, 2, 3, 4, 5 ]
		: M.kind === 'pendulum' || M.kind === 'stack'
		? [ 0, 1, 2, 3, 5, 6 ]
		: M.kind === 'landmine'
		? [ 0, 1, 2, 3, 4, 5 ]
		: [ 0, 2, 3, 5, 7, ch.key.length - 2 ];
	const keyFrames = want.map( ( i ) => ch.key[ Math.min( i, ch.key.length - 1 ) ] ).map( ( [ t, what ] ) => ( { frame: Math.round( t * FPS ), what } ) );
	return {
		asset: o.asset, variant: o.variant, frames, seconds: + ( frames / FPS ).toFixed( 3 ), fps: FPS, load, warnings,
		keyFrames, events: ch.key.map( ( [ t, what ] ) => ( { frame: Math.round( t * FPS ), what } ) ),
		camera: { dist: + fit.dist.toFixed( 3 ), target: fit.target.toArray().map( ( x ) => + x.toFixed( 3 ) ), ext: fit.ext, npts: pts.length, size: new THREE.Box3().setFromPoints( pts ).getSize( new THREE.Vector3() ).toArray().map( ( x ) => + x.toFixed( 3 ) ) },
		gpu: ( () => {

			const gl = viewer.renderer.getContext();
			const ext = gl.getExtension( 'WEBGL_debug_renderer_info' );
			return ext ? gl.getParameter( ext.UNMASKED_RENDERER_WEBGL ) : gl.getParameter( gl.RENDERER );

		} )(),
	};

}

function burnIn( ctx, text ) {

	ctx.save();
	ctx.font = '600 26px Consolas, "Cascadia Mono", monospace';
	const w = ctx.measureText( text ).width;
	ctx.fillStyle = 'rgba(0,0,0,0.72)';
	ctx.fillRect( 18, 18, w + 24, 42 );
	ctx.fillStyle = '#ffffff';
	ctx.textBaseline = 'middle';
	ctx.fillText( text, 30, 40 );
	ctx.restore();

}

/** Frame n -> state (controls, virtual clock, camera) -> rendered data URL. Call in order n = 0, 1, 2... */
function renderFrame( n, { quality = 0.95, probe = false } = {} ) {

	const { ch, fit, el, az0, az1 } = clip;
	const t = n / FPS;
	clock.set( CLOCK0 + t * 1000 );
	if ( clip.M.kind === 'loop' ) {

		const M = clip.M;
		const rate = ch.rates[ n ];
		if ( clip.cur[ M.rateKey ] !== rate ) {

			if ( M.rateDirect ) viewer.asset.userData[ M.rateDirect ]( rate );
			else viewer.setControl( M.rateKey, rate );
			clip.cur[ M.rateKey ] = rate;

		}

		for ( const [ k, arr ] of Object.entries( ch.extra ) ) if ( clip.cur[ k ] !== arr[ n ] ) {

			viewer.setControl( k, arr[ n ] );
			clip.cur[ k ] = arr[ n ];

		}

		viewer.setControl( M.phaseKey, ch.phases[ n ] % 1 );

	}

	if ( clip.M.kind === 'steps' ) {

		const v = trackValue( ch.steps, clip.M.initial, t );
		if ( ( clip.cur.step ?? clip.M.initial ) !== v ) viewer.asset.userData[ clip.M.setter ]( v, { animate: true } );
		clip.cur.step = v;

	}

	// controls: handles before sledTravel (the order the tracks were pushed)
	for ( const [ k, segs ] of Object.entries( ch.tracks ) ) {

		const v = trackValue( segs, clip.init[ k ], t );
		if ( clip.cur[ k ] !== v ) {

			const direct = clip.M.direct?.[ k ];
			if ( direct ) viewer.asset.userData[ direct[ 0 ] ]( v );
			else viewer.setControl( k, v );
			clip.cur[ k ] = v;

		}

	}

	clock.flush(); // the machines' own timed animations step on frame time

	// camera: slow eased orbit around the hero 3/4 angle
	const u = clamp01( t / ( clip.frames / FPS ) );
	const dir = orbitDir( el, az0 + ( az1 - az0 ) * sineInOut( u ) );
	viewer.camera.position.copy( fit.target ).addScaledVector( dir, fit.dist );
	viewer.camera.lookAt( fit.target );
	viewer.camera.updateMatrixWorld();
	viewer.post.render();
	const ctx = out.getContext( '2d' );
	ctx.drawImage( viewer.renderer.domElement, 0, 0, W, H );
	burnIn( ctx, clip.label );
	const url = out.toDataURL( 'image/jpeg', quality );
	if ( ! probe ) return url;
	const s = viewer.asset.userData.state ?? {};
	const ctl = { ...viewer.controlValues };
	if ( clip.M.kind === 'loop' ) ctl.__rate = ch.rates[ n ], ctl.__phase = ch.phases[ n ];
	return { url, state: JSON.parse( JSON.stringify( s ) ), ctl };

}

window.__motion = { setup, renderFrame, viewer, machines: Object.keys( MACHINES ) };
document.documentElement.dataset.ready = '1';
