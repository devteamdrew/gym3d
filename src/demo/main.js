// GYM3D demo reel renderer (dev only; demo.html + tools/render-demo.mjs).
//
// window.__demo.renderFrame(n) draws frame n of the chosen timeline at t = n / fps. Every input of
// the frame (shot, env, turntable angle, camera, finish, live control values, plate positions,
// labels and cards) is a pure function of n, the beat grid and src/demo/timeline.js: there is no
// wall clock and no requestAnimationFrame loop, so any frame renders the same on its own.
//
// It drives the catalogue's own Viewer (src/core/viewer.js: renderer, MSAA + GTAO + SMAA + ACES
// post chain, asset build, controls, bar on rest) without modifying it. Two deliberate work-arounds
// (src/core is not modified):
//   - environments: Viewer.setEnv() disposes the old env and rebuilds PMREM + stage on every switch,
//     so both envs are built once here and swapped in place (useEnv) - same objects the viewer
//     would build, just cached, so a studio -> gym cut costs nothing and cannot drift;
//   - the OrbitControls are never updated: the camera is placed directly each frame.
// Spin: STUDIO = turntable (piece turns, camera holds); GYM FLOOR = the piece and floor hold still and the
// camera orbits at the same speed and direction, see applyFrame / gymLock.
import * as THREE from 'three';
import { Viewer, normalizeControls, coerceControl } from '../core/viewer.js';
import { createEnvironment } from '../core/environment.js';
import { applyFinish, resetFinish, hasFinish, disposeFinish } from '../core/finish.js';
import { lockFinishSpec } from '../core/finish-presets.js';
import { ASSETS } from '../assets/index.js';
import { placeBar, checkFit } from '../core/fit.js';
import { mountsOf, loadPlates, unloadPlates, loadOnto } from '../assets/_shared/plate-loading.js';
import { makeGrid, constantGrid, beatToTime, beatFrame } from './beats.js';
import { TIMELINES } from './timeline.js';
import { composite, loadFonts, burnIn, FONT, ACCENT } from './overlay.js';

const W = 1920, H = 1080;
const q = new URLSearchParams( location.search );
const app = document.getElementById( 'app' );
const out = document.getElementById( 'out' );
const viewer = new Viewer( app, { pixelRatio: q.has( 'pr' ) ? Number( q.get( 'pr' ) ) : 1 } );
viewer.controls.enabled = false;
window.removeEventListener( 'resize', viewer._resize ); // fixed 1920x1080 output, whatever the window does

const deg = THREE.MathUtils.degToRad;
const EASE = {
	linear: ( x ) => x,
	inOut: ( x ) => 0.5 - 0.5 * Math.cos( Math.PI * x ),
	out: ( x ) => 1 - ( 1 - x ) ** 3,
	in: ( x ) => x ** 3,
	snap: ( x ) => ( x > 0 ? 1 : 0 ),
};
const clamp01 = ( x ) => Math.min( 1, Math.max( 0, x ) );

// ---------------------------------------------------------------- environments (cached, swapped in place)
const envs = {};
function useEnv( name ) {

	envs[ name ] ??= createEnvironment( viewer.renderer, name );
	const e = envs[ name ];
	if ( viewer.env === e ) return;
	if ( viewer.env ) viewer.scene.remove( viewer.env.stage );
	viewer.env = e;
	viewer.scene.add( e.stage );
	e.apply( viewer.scene, viewer.renderer );
	viewer.post.setAO( e.preset.ao );
	viewer._fitEnv(); // aim the lights + shadow frustum + contact shadow at the current asset

}

/** Drop the cached envs; the next useEnv builds them new. A grid redraws its env's contact shadow once per tile, and
 * after that the studio stays almost empty for the rest of the run (cause not known).
 */
function freshEnvs() {

	if ( viewer.env ) viewer.scene.remove( viewer.env.stage );
	for ( const k of Object.keys( envs ) ) {

		envs[ k ].dispose();
		delete envs[ k ];

	}

	viewer.env = null;

}

// ---------------------------------------------------------------- reel state
let reel = null; // { tl, grid, fps, shots, frames, cards, burn, format, quality }
let cur = null; // the built shot: { shot, plates, frame, ctl, finishKey }

/** Lay the timeline's shots end to end on the grid; skip pending shots and assets not registered yet. */
function layout( tl, grid, fps ) {

	const shots = [];
	const skipped = [];
	const warnings = [];
	let at = 0;
	for ( const s of tl.shots ) {

		const a = s.at ?? at;
		at = a + s.beats;
		// multi-piece shots (grid / scene) carry their pieces in tiles / items: missing pieces drop out at build
		if ( s.pending || ( ! s.kind && ! ASSETS[ s.asset ] ) ) {

			// a missing piece never shifts the rest of the reel off the bar lines: the shot before it holds
			// on for its beats (otherwise later shots slide off their bars)
			skipped.push( { id: s.id, asset: s.asset, why: s.pending ? 'pending' : 'asset not registered' } );
			const prev = shots[ shots.length - 1 ];
			if ( prev ) {

				prev.beats = at - prev.at;
				prev.f1 = beatFrame( grid, at, fps );

			}

			continue;

		}

		const ns = { ...s, at: a, f0: beatFrame( grid, a, fps ), f1: beatFrame( grid, a + s.beats, fps ) };
		for ( const k of [ 'tiles', 'items' ] ) {

			if ( ! s[ k ] ) continue;
			const miss = s[ k ].filter( ( x ) => x.pending || ! ASSETS[ x.asset ] );
			for ( const x of miss ) skipped.push( { id: `${s.id}/${x.asset}`, asset: x.asset, why: x.pending ? 'pending' : 'asset not registered' } );
			ns[ k ] = s[ k ].filter( ( x ) => ! x.pending && ASSETS[ x.asset ] );

		}

		shots.push( ns );

	}

	const bpb = grid.beatsPerBar ?? 4;
	if ( tl.barLines !== false ) for ( const s of shots ) if ( Math.abs( s.at / bpb - Math.round( s.at / bpb ) ) > 1e-6 ) warnings.push( `${s.id} starts on beat ${s.at}: not a bar line` );
	for ( const w of warnings ) console.warn( `[demo] ${w}` );

	for ( const s of shots ) if ( s.spinFrom ) s.spinRef = shots.find( ( x ) => x.id === s.spinFrom ) ?? null;
	const cards = [];
	for ( const [ kind, c ] of [ [ 'title', tl.title ], [ 'end', tl.end ] ] ) {

		if ( ! c ) continue;
		let from = c.from, to = c.to;
		if ( kind === 'end' ) {

			// the end card sits over the last shot (whatever was skipped before it)
			const last = shots[ shots.length - 1 ];
			from = last.at + ( c.delay ?? 0 ); // delay (beats) after the last shot's cut
			to = last.at + last.beats;

		}

		cards.push( { kind, slam: c.slam ?? kind === 'title', text: c.text, sub: c.sub, from, to, f0: beatFrame( grid, from, fps ), f1: beatFrame( grid, to, fps ), subF: beatFrame( grid, from + ( c.subDelay ?? 1 ), fps ), y: c.y ?? 0.5, keepLabel: !! c.keepLabel } );

	}

	return { shots, skipped, warnings, cards, frames: shots.length ? shots[ shots.length - 1 ].f1 : 0 };

}

/** Every on-beat event with its beat, exact beat time and the frame it lands on (QA: tools/render-demo.mjs). */
function eventList() {

	const { grid, fps } = reel;
	const ev = [];
	const add = ( kind, shot, beat, extra = {} ) => {

		const t = beatToTime( grid, beat );
		ev.push( { kind, shot: shot?.id ?? null, beat: + beat.toFixed( 4 ), time: + t.toFixed( 5 ), frame: Math.round( t * fps ), ...extra } );

	};

	for ( const s of reel.shots ) {

		add( 'shot', s, s.at, { asset: s.asset ?? s.kind } );
		if ( s.kind === 'grid' ) {

			const order = gridOrder( s );
			order.forEach( ( beat, i ) => {

				if ( beat > s.at + 1e-6 ) add( 'tile', s, beat, { tile: i, asset: s.tiles[ i ]?.asset } );

			} );
			for ( const w of s.waves ?? [] ) for ( let k = w.from; k < w.to - 1e-6; k += w.every ) add( 'wave', s, s.at + k, { every: w.every } );

		}

		if ( s.kind === 'scene' ) for ( const it of s.items ?? [] ) if ( it.at != null && it.at > 0 ) add( 'drop', s, s.at + it.at, { asset: it.asset } );
		if ( s.gymAt != null ) add( 'env-cut', s, s.at + s.gymAt, { to: 'gym' } );
		for ( const f of s.finishes ?? [] ) add( 'finish', s, s.at + f.at, { preset: f.preset } );
		for ( const p of s.plates ?? [] ) if ( p.at >= 0 ) add( 'plate-seat', s, s.at + p.at, { mount: p.mount, weights: p.weights } );
		for ( const m of s.motion ?? [] ) add( 'motion-hit', s, s.at + m.to, { key: m.key, v: m.v } );
		if ( s.label ) add( 'label', s, s.at + ( s.labelAt ?? 0 ), { text: s.label } );

	}

	for ( const c of reel.cards ) add( `${c.kind}-card`, null, c.from, { until: c.to } );
	return ev.sort( ( a, b ) => a.frame - b.frame );

}

// ---------------------------------------------------------------- shot build / teardown
function teardown() {

	if ( ! cur ) return;
	for ( const p of cur.plates ?? [] ) unloadPlates( p.mount );
	if ( cur.root ) {

		// multi-piece shot: its own root in the scene, its own pieces
		viewer.pivot.remove( cur.root );
		for ( const p of cur.pieces ) disposePiece( p );

	}

	// a scene may stretch the fog for a wide view: back to the env's own
	const fog = viewer.env?.preset?.fog;
	viewer.env?.stage.traverse( ( o ) => o.material?.name === 'gym-lamp' && ( o.visible = true ) );
	if ( fog && viewer.scene.fog ) [ viewer.scene.fog.near, viewer.scene.fog.far ] = fog;
	setContact( null );
	setRenderSize( W, H );
	if ( cur.shot.kind === 'grid' || cur.shot.kind === 'scene' ) freshEnvs(); // a scene weakens its env's shadow too (cardio -> every gym shot after it)
	cur = null;

}

/** Scale the floor's contact shadow, [ tight, wide, opacity ] as fractions of the env's own (null = back to it). Big
 * plates lying flat fill the wide layer, which then reads as a black slab round them (flat-lays).
 */
function setContact( k ) {

	const p = viewer.env?.preset?.contact;
	const m = viewer.env?.stage.getObjectByName( 'contact-shadow' )?.material;
	if ( ! p || ! m?.uniforms?.uAmount ) return;
	const [ a, b, c ] = k ?? [ 1, 1, 1 ];
	m.uniforms.uAmount.value.set( p.tight * a, p.wide * b, p.opacity * c );

}

async function buildShot( shot ) {

	if ( shot.kind === 'grid' ) return buildGrid( shot );
	if ( shot.kind === 'scene' ) return buildScene( shot );
	teardown();
	const set = shot.set ?? {};
	useEnv( shot.env ?? 'studio' );
	viewer.setAsset( shot.asset, { ...( shot.options ?? {} ), ...set } );
	viewer.setBar( shot.bar ?? null );
	viewer.pivot.rotation.y = 0;
	// live values in order, each after the state it requires (Smith barHeight needs barRotation 'free')
	const ctl = {};
	for ( const [ k, v ] of Object.entries( set ) ) {

		viewer.prepareControl( k );
		ctl[ k ] = viewer.setControl( k, v );

	}

	const driven = new Set( [ ...Object.keys( set ), ...( shot.motion ?? [] ).map( ( m ) => m.key ) ] );
	for ( const m of shot.motion ?? [] ) {

		const c = viewer.assetControls.find( ( x ) => x.key === m.key );
		if ( ! c?.live ) console.warn( `[demo] ${shot.id}: motion key "${m.key}" is not a live control (it would rebuild the asset)` );
		// a `requires` the timeline drives itself (leg press handles 'locked' -> 'released' on a beat) is left to it
		if ( ! Object.keys( c?.requires ?? {} ).some( ( k ) => driven.has( k ) ) ) viewer.prepareControl( m.key );

	}

	for ( const [ k, v ] of Object.entries( set ) ) ctl[ k ] = viewer.controlValues[ k ] ?? ctl[ k ] ?? v;

	// plates first, seated: the camera fit must include them (a 45 on a plate-tree top horn sticks out)
	const plates = makePlates( shot );
	const frame = frameShot( shot, motionPoints( shot ) );
	cur = { shot, plates, frame, ctl, finishKey: 'Default' };
	await viewer.compile();
	return cur;

}

// Camera fit over the angles the turntable actually visits during the shot: every mesh's bounds
// (8 corners, pivot space) are turned through the visited angles and projected; the camera backs
// off until all of them fit. Different sizes then fill the frame the same way. In the gym the camera
// orbits instead (applyFrame), through exactly the same RELATIVE angles (camera azimuth = lock - spin),
// so this sweep IS the orbit path: the fit holds for the turntable and the orbit alike (--qa-bounds
// projects the real orbiting camera to prove it).
/** Bounding-box corners of every visible mesh under the turntable pivot, in pivot space (or world space). */
function pivotPoints( space = 'pivot' ) {

	viewer.pivot.updateMatrixWorld( true );
	const inv = space === 'pivot' ? viewer.pivot.matrixWorld.clone().invert() : new THREE.Matrix4();
	const pts = [];
	const box = new THREE.Box3();
	const corner = new THREE.Vector3();
	viewer.pivot.traverseVisible( ( o ) => {

		if ( ! o.isMesh ) return;
		if ( o.isInstancedMesh ) {

			o.computeBoundingBox();
			box.copy( o.boundingBox );

		} else {

			if ( ! o.geometry.boundingBox ) o.geometry.computeBoundingBox();
			box.copy( o.geometry.boundingBox );

		}

		if ( box.isEmpty() ) return;
		const m = inv.clone().multiply( o.matrixWorld );
		for ( let i = 0; i < 8; i ++ ) pts.push( corner.set( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z ).clone().applyMatrix4( m ) );

	} );
	return pts;

}

/**
 * Extra fit points: the piece posed at every numeric value its live motion visits (arms up, sled out, handles
 * pulled), so a move never crops. Controls are put back to their build values afterwards.
 */
function motionPoints( shot ) {

	const pts = [];
	const snap = { ...viewer.controlValues };
	const touched = [];
	for ( const m of shot.motion ?? [] ) {

		const c = viewer.assetControls.find( ( x ) => x.key === m.key );
		if ( ! c?.live || typeof m.v !== 'number' ) continue;
		for ( const k of Object.keys( c.requires ?? {} ) ) touched.push( k );
		viewer.prepareControl( m.key );
		viewer.setControl( m.key, m.v );
		touched.push( m.key );
		pts.push( ...pivotPoints() );

	}

	for ( const k of [ ...new Set( touched ) ].reverse() ) if ( snap[ k ] !== undefined ) viewer.setControl( k, snap[ k ] );
	return pts;

}

function frameShot( shot, extra = [] ) {

	viewer.pivot.rotation.y = 0;
	const { a0, a1 } = spinRange( shot );
	return fitCamera( [ ...pivotPoints(), ...extra ], { ...( shot.frame ?? {} ), a0, a1, aspect: W / H } );

}

/**
 * Camera fit (single shots and multi-piece shots): the points (pivot / scene space) turned through the angles a0..a1 must
 * fit a frame of `aspect`. focus: [fx, fy, fz] = aim at that fraction of the points' box (macro details; margin < 1
 * then crops in on it). Returns the frame the per-frame camera placement (placeCamera) uses.
 */
function fitCamera( pts, o ) {

	const f = { elev: 13, margin: 1, lookY: 0.47, push: 0.05, shiftY: 0, ...o };
	const box = new THREE.Box3().setFromPoints( pts );
	if ( f.aimAt ) f.focus = [ 0, 0, 0 ]; // macro: turns with the piece like a focus point
	const target = f.aimAt ? new THREE.Vector3( ...f.aimAt ) : f.focus
		? new THREE.Vector3( ...f.focus.map( ( k, i ) => box.min.getComponent( i ) + ( box.max.getComponent( i ) - box.min.getComponent( i ) ) * k ) )
		: new THREE.Vector3( 0, box.min.y + ( box.max.y - box.min.y ) * f.lookY, 0 );
	const el = deg( f.elev );
	const dir = new THREE.Vector3( 0, Math.sin( el ), Math.cos( el ) );
	const right = new THREE.Vector3( 1, 0, 0 );
	const up = new THREE.Vector3().crossVectors( dir, right ).normalize();
	const cam = viewer.camera;
	const tv = Math.tan( deg( cam.fov ) / 2 ), th = tv * ( f.aspect ?? W / H );
	const a0 = f.a0 ?? 0, a1 = f.a1 ?? a0;
	let need = 0;
	const rel = new THREE.Vector3();
	// thin the point cloud for big multi-piece fits (the sweep is O(points x angles))
	const stride = f.thin ? Math.max( 1, Math.floor( pts.length / 6000 ) ) : 1; // single shots: every point
	if ( ! f.span ) for ( let a = a0; a <= a1 + 1e-6; a += Math.max( 1, ( a1 - a0 ) / 48 ) ) {

		const c = Math.cos( deg( a ) ), s = Math.sin( deg( a ) );
		const tc = new THREE.Vector3( target.x * c + target.z * s, target.y, - target.x * s + target.z * c );
		for ( let i = 0; i < pts.length; i += stride ) {

			const p = pts[ i ];
			// a focus point turns with the piece (pivot space); the camera aims at where it is at this angle
			rel.set( p.x * c + p.z * s, p.y, - p.x * s + p.z * c ).sub( f.focus ? tc : target );
			const depth = rel.dot( dir );
			need = Math.max( need, Math.abs( rel.dot( right ) ) / th + depth, Math.abs( rel.dot( up ) ) / tv + depth );

		}

	}

	// the fit holds at the END of the dolly-in too (the push never crops the piece). shiftY slides the piece down
	// the frame by that fraction of the half-height (room for an end card above): back off by 1 / (1 - shiftY),
	// then raise camera + aim point together by shiftY half-heights (measured at the end of the push)
	const dist = f.span ? f.span / 2 / th : need * f.margin / ( 1 - ( f.push ?? 0 ) ) / ( 1 - f.shiftY );
	return { ...f, target, dir, up, right, dist, off: f.shiftY * tv * dist * ( 1 - ( f.push ?? 0 ) ) };

}

/**
 * Put the camera on a fitted frame: dolly-in by u (0..1 of the shot), `orbit` (rad) about world Y (the gym orbit,
 * or a scene's view angle), `pan` (m) along the frame's right vector, `spinFocus` (deg) = the turntable angle a
 * focus point is turned to (macro shots aim at the detail as it turns).
 */
function placeCamera( fr, u, orbit = 0, pan = 0, spinFocus = null ) {

	const dist = fr.dist * ( 1 - ( fr.push ?? 0 ) * EASE.inOut( u ) );
	const aim = fr.target.clone();
	if ( fr.focus && spinFocus != null ) aim.applyAxisAngle( Y_AXIS, deg( spinFocus ) );
	aim.addScaledVector( fr.up, fr.off ?? 0 );
	if ( pan ) aim.addScaledVector( fr.right, pan );
	viewer.camera.position.copy( aim ).addScaledVector( fr.dir, dist );
	if ( orbit ) {

		viewer.camera.position.applyAxisAngle( Y_AXIS, - orbit );
		aim.applyAxisAngle( Y_AXIS, - orbit );

	}

	viewer.camera.lookAt( aim );
	viewer.camera.updateMatrixWorld();

}

/** Turntable angle (deg) at reel time t for a shot. A shot with spinFrom continues that shot's spin. */
function spinAngle( shot, t ) {

	const ref = shot.spinRef ?? shot;
	const sp = ref.spin ?? { angle: - 40, speed: 22 };
	if ( sp.start != null ) return sp.start + sp.speed * ( t - beatToTime( reel.grid, ref.at ) );
	// { angle, speed, atBeat }: the angle the piece shows at beat atBeat (default: the studio -> gym cut)
	return sp.angle + sp.speed * ( t - beatToTime( reel.grid, ref.at + ( sp.atBeat ?? ref.gymAt ?? 0 ) ) );

}

const Y_AXIS = new THREE.Vector3( 0, 1, 0 );

/**
 * Gym floor: the world angle the piece is locked at = the turntable angle on the studio -> gym cut frame (a shot
 * that opens in the gym: its first frame). The camera then orbits by (spin - lock), so the cut frame is the
 * turntable's view exactly and the spin carries on at the same speed and direction.
 */
function gymLock( shot ) {

	if ( shot._gymLock != null ) return shot._gymLock;
	const n = shot.gymAt != null ? beatFrame( reel.grid, shot.at + shot.gymAt, reel.fps ) : shot.f0;
	shot._gymLock = spinAngle( shot, n / reel.fps );
	return shot._gymLock;

}

function spinRange( shot ) {

	const t0 = beatToTime( reel.grid, shot.at ), t1 = beatToTime( reel.grid, shot.at + shot.beats );
	const a = spinAngle( shot, t0 ), b = spinAngle( shot, t1 );
	return { a0: Math.min( a, b ), a1: Math.max( a, b ) };

}

/**
 * The plate mounts of a host, each parented to the object that really carries its sleeve / horn.
 * mountsOf() alone is not enough: its horn adapter only follows `parent: 'sled'`, so the lever machines' arm horns
 * (`parent: 'arm-<side>'`, CONVENTIONS.md "Lever arms") come back with follow = the asset ROOT and the
 * horn's REST position, so their plates would hang where the horn was at rest while the arms rep. So:
 * the host's own userData.plateMounts() first (iso row / bench / shoulder: lever-arm.js armMounts, follow =
 * the arm group), then any horn whose anchor names a parent object (anchors[parent]) and has a `local` frame
 * is re-parented to that object, whatever adapter produced it.
 */
function demoMounts( host ) {

	if ( q.has( 'v2mounts' ) ) return mountsOf( host ); // QA only: reproduce the plain mountsOf() behaviour (proves --qa-cues catches it)
	const ms = host.userData.plateMounts?.() ?? mountsOf( host );
	const A = host.userData.anchors ?? {};
	return ms.map( ( m ) => {

		const h = m.anchor, g = h?.parent ? A[ h.parent ] : null;
		if ( m.follow !== host || ! g?.isObject3D || ! h.local ) return m;
		const start = h.local.start.clone(), end = h.local.end.clone();
		return { ...m, follow: g, start, end, axis: end.clone().sub( start ).normalize(), live: null };

	} );

}

/**
 * The mount's sleeve / horn axis in WORLD space, read from the host's own live anchors, NOT from the object the
 * plates are parented to (so a plate on the wrong parent shows up as an off-axis error): parent + local frame
 * asset-space start / end (arm + sled horns, smith sleeves, storage + plate-tree horns: updated live by the
 * setters), else parent + local frame, barbell sleeves from barSpec. Returns { a, b } (world points on the axis) and the source used.
 */
function mountAxisWorld( m ) {

	const h = m.anchor ?? {}, host = m.host;
	host.updateWorldMatrix( true, true );
	const A = host.userData.anchors ?? {};
	const g = h.parent ? A[ h.parent ] : null;
	// the asset's own live asset-space start / end first: the setters compute them analytically (sled rail maths,
	// lever rig), independent of the scene graph the plates hang on
	if ( h.start?.isVector3 && h.end?.isVector3 ) return { a: host.localToWorld( h.start.clone() ), b: host.localToWorld( h.end.clone() ), src: h.parent ? `asset (live ${h.parent})` : 'asset' };
	if ( g?.isObject3D && h.local ) return { a: g.localToWorld( h.local.start.clone() ), b: g.localToWorld( h.local.end.clone() ), src: `anchors.${h.parent}` };
	const bs = host.userData.barSpec;
	if ( bs && h.stop != null ) {

		const s = m.name.startsWith( 'left' ) ? - 1 : 1;
		return { a: host.localToWorld( new THREE.Vector3( s * h.stop, bs.axisY, 0 ) ), b: host.localToWorld( new THREE.Vector3( s * h.sleeveEnd, bs.axisY, 0 ) ), src: 'barSpec' };

	}

	return { a: m.follow.localToWorld( m.start.clone() ), b: m.follow.localToWorld( m.start.clone().add( m.axis ) ), src: 'follow (self-referential)' };

}

/** Radial (off-axis) and axial distance (m) of a plate's centre from its mount axis, in world space. */
function plateSeatError( p ) {

	const { a, b, src } = mountAxisWorld( p.base );
	p.pivot.updateWorldMatrix( true, false );
	const c = p.pivot.localToWorld( new THREE.Vector3( 0, 0, p.T / 2 ) );
	const d = b.clone().sub( a ).normalize();
	const along = c.clone().sub( a ).dot( d );
	const radial = c.clone().sub( a ).addScaledVector( d, - along ).length();
	return { radial, axial: along - ( p.offset + p.T / 2 ), src };

}

// Plates slide on one at a time. Each plate is loaded through plate-loading.js on its OWN mount (the
// real mount, its stop face moved out to where the plate seats in the full stack), so it gets the
// real spec, bore / size / length checks, instancing and host-finish following, and a pivot of its
// own that can travel along the sleeve axis. The pivot is a child of the mount's follow object (bar
// sleeve, smith carriage, sled, lever ARM), so the slide runs in the horn's local frame and rides the rep.
function makePlates( shot ) {

	const list = [];
	if ( ! shot.plates?.length ) return list;
	const hosts = [ viewer.bar, viewer.asset ].filter( Boolean );
	const mounts = hosts.flatMap( ( h ) => demoMounts( h ) );
	const byMount = {};
	for ( const cue of shot.plates ) {

		const names = cue.mount === 'both' ? [ 'left', 'right' ] : [].concat( cue.mount ); // one name or a list
		for ( const n of names ) for ( const w of cue.weights ) ( byMount[ n ] ??= [] ).push( { w, cue } );

	}

	for ( const [ name, items ] of Object.entries( byMount ) ) {

		const m = mounts.find( ( x ) => x.name === name );
		if ( ! m ) {

			console.warn( `[demo] ${shot.id}: no plate mount "${name}" (have ${mounts.map( ( x ) => x.name ).join( ', ' )})` );
			continue;

		}

		// the full stack once, for the seat offsets (and the overflow / bore checks), then off again
		const full = loadPlates( m, items.map( ( it ) => it.w ), { overflow: 'report' } );
		unloadPlates( m );
		if ( full.rejected.length ) console.warn( `[demo] ${shot.id}: mount ${name} rejected ${JSON.stringify( full.rejected )}` );
		full.plates.forEach( ( p, i ) => {

			const it = items[ i ];
			const start = m.start.clone().addScaledVector( m.axis, p.offset );
			const one = { ...m, name: `${m.name}#${i}`, start, length: m.length - p.offset };
			const r = loadPlates( one, [ it.w ], { spin: 'random' } );
			const travel = m.length - p.offset + 0.32; // from beyond the sleeve tip
			list.push( { mount: one, base: m, pivot: r.pivot, start, axis: m.axis.clone(), travel, land: shot.at + it.cue.at, slide: it.cue.slide ?? 0.5,
				offset: p.offset, T: r.plates[ 0 ]?.spec.T ?? p.spec.T, follow: m.follow === m.host ? 'root' : m.follow.name || m.follow.type } );

		} );

	}

	return list;

}

// ---------------------------------------------------------------- pieces outside the viewer (grids, scenes)
// The Viewer holds ONE asset. Grid walls and line-ups build their pieces here with the same steps the viewer takes
// (control values -> build() -> live setters, shadows on, finish locks), and drive them with the same live setters.

const hash = ( n, k = 0 ) => {

	const x = Math.sin( n * 12.9898 + k * 78.233 ) * 43758.5453;
	return x - Math.floor( x );

};

function buildPiece( id, options = {} ) {

	const entry = ASSETS[ id ];
	if ( ! entry ) return null;
	const controls = normalizeControls( entry.meta, id );
	const values = {};
	for ( const c of controls ) {

		const v = coerceControl( c, options[ c.key ] );
		values[ c.key ] = v !== undefined ? v : c.default;

	}

	const bo = { ...options, ...values };
	if ( bo.finish !== undefined ) bo.finish = lockFinishSpec( bo.finish, entry.meta );
	let obj;
	try {

		obj = entry.build( bo );

	} catch ( e ) {

		console.warn( `[demo] piece ${id} failed to build: ${e?.message ?? e}` );
		return null;

	}

	obj.traverse( ( o ) => {

		if ( o.isMesh ) {

			o.castShadow = o.userData.castShadow ?? true;
			o.receiveShadow = true;

		}

	} );
	const p = { id, meta: entry.meta, obj, controls, values, finishKey: 'Default' };
	for ( const c of controls ) if ( c.live ) setLive( p, c.key, values[ c.key ] );
	return p;

}

/** Viewer._applyLive for a free piece. */
function setLive( p, key, value ) {

	const c = p.controls.find( ( x ) => x.key === key );
	if ( ! c?.live ) return false;
	const v = coerceControl( c, value );
	if ( v === undefined ) return false;
	const ud = p.obj.userData;
	let fn = c.live.setter ? ud[ c.live.setter ] : null, arg = c.live.arg;
	if ( arg === 'auto' ) {

		fn = ud[ `set${key[ 0 ].toUpperCase()}${key.slice( 1 )}` ];
		arg = 'value';
		if ( typeof fn !== 'function' ) {

			fn = ud.setAdjust;
			arg = 'object';

		}

	}

	if ( typeof fn !== 'function' ) return false;
	fn( arg === 'object' ? { [ key ]: v } : v );
	p.values[ key ] = v;
	for ( const k of c.sets ?? [] ) p.values[ k ] = v;
	return true;

}

/** A 'loop' control's value at time t (s): min + span * frac(phase0 + t * rate * rateKey). Deterministic. */
function loopValue( c, values, t, phase0 = 0 ) {

	if ( ! c || c.animate !== 'loop' ) return null;
	const rk = c.rateKey ? Number( values[ c.rateKey ] ) : 1;
	const ph = phase0 + t * c.rate * ( Number.isFinite( rk ) ? rk : 1 );
	const f = ph - Math.floor( ph );
	return c.min + ( c.max - c.min ) * ( f < 1 ? f : 0 );

}

function setPieceFinish( p, fin ) {

	const fk = typeof fin === 'string' ? fin : JSON.stringify( fin );
	if ( fk === p.finishKey || ! hasFinish( p.obj ) ) return;
	if ( fin === 'Default' ) resetFinish( p.obj );
	else applyFinish( p.obj, lockFinishSpec( fin, p.meta ) );
	p.finishKey = fk;

}

function disposePiece( p ) {

	if ( hasFinish( p.obj ) ) disposeFinish( p.obj );
	p.obj.traverse( ( o ) => o.isMesh && o.geometry.dispose() );

}

/** Bounding-box corners of every visible mesh under root, in root's PARENT space (or world). */
function objPoints( root, space = 'parent' ) {

	root.updateWorldMatrix( true, true );
	const inv = space === 'parent' && root.parent ? root.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
	const pts = [];
	const box = new THREE.Box3();
	root.traverseVisible( ( o ) => {

		if ( ! o.isMesh ) return;
		if ( o.isInstancedMesh ) {

			o.computeBoundingBox();
			box.copy( o.boundingBox );

		} else {

			if ( ! o.geometry.boundingBox ) o.geometry.computeBoundingBox();
			box.copy( o.geometry.boundingBox );

		}

		if ( box.isEmpty() ) return;
		const m = inv.clone().multiply( o.matrixWorld );
		for ( let i = 0; i < 8; i ++ ) pts.push( new THREE.Vector3( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z ).applyMatrix4( m ) );

	} );
	return pts;

}

/** Turntable-invariant light sphere for a set of points (Viewer._fitEnv's maths). */
function lightSphere( pts ) {

	const box = new THREE.Box3().setFromPoints( pts );
	const cx = ( box.min.x + box.max.x ) / 2, cz = ( box.min.z + box.max.z ) / 2;
	const rx = Math.max( Math.abs( box.min.x ), Math.abs( box.max.x ) ), rz = Math.max( Math.abs( box.min.z ), Math.abs( box.max.z ) );
	const s = new THREE.Sphere( new THREE.Vector3( cx * 0, ( box.min.y + box.max.y ) / 2, cz * 0 ), Math.hypot( rx, rz, ( box.max.y - box.min.y ) / 2 ) );
	return s;

}

/** The viewer's own asset (and bar) off stage while a multi-piece shot runs; a cheap empty stand-in for _fitEnv. */
function clearViewerAsset() {

	viewer.setBar( null );
	const old = viewer.asset;
	if ( old ) {

		viewer.pivot.remove( old );
		old.traverse( ( o ) => o.isMesh && o.geometry.dispose() );
		if ( hasFinish( old ) ) disposeFinish( old );

	}

	viewer.asset = new THREE.Group();
	viewer.asset.name = 'demo-multi-standin';
	viewer.meta = null;
	viewer.assetControls = [];
	viewer.controlValues = {};
	viewer.pivot.rotation.y = 0;

}

let renderSize = [ W, H ];
function setRenderSize( w, h ) {

	if ( renderSize[ 0 ] === w && renderSize[ 1 ] === h ) return;
	renderSize = [ w, h ];
	viewer.renderer.setSize( w, h, false );
	viewer.camera.aspect = w / h;
	viewer.camera.updateProjectionMatrix();
	viewer.post.setSize( w, h, viewer.renderer.getPixelRatio() );

}

/** Values of keyed motions at beat b (shot-relative beats), the controlValue maths for any piece. */
function motionValue( motions, start, key, b, shotAt, n ) {

	let v = start;
	for ( const m of motions.filter( ( x ) => x.key === key ).sort( ( x, y ) => x.from - y.from ) ) {

		if ( m.ease === 'snap' ) {

			if ( n >= beatFrame( reel.grid, shotAt + m.from, reel.fps ) ) v = m.v;
			else break;
			continue;

		}

		if ( b >= shotAt + m.to ) v = m.v;
		else if ( b > shotAt + m.from ) {

			const u = ( b - shotAt - m.from ) / ( m.to - m.from );
			v = v + ( m.v - v ) * ( EASE[ m.ease ] ?? EASE.inOut )( clamp01( u ) );
			break;

		} else break;

	}

	return v;

}

/** Drive one free piece for frame n: held values, keyed motion, loops, finish swaps (all shot-relative beats). */
function drivePiece( p, spec, shot, t, b, n ) {

	const at = ( beat ) => n >= beatFrame( reel.grid, shot.at + beat, reel.fps );
	const keys = new Set( [ ...Object.keys( spec.set ?? {} ), ...( spec.motion ?? [] ).map( ( m ) => m.key ) ] );
	for ( const k of keys ) {

		const c = p.controls.find( ( x ) => x.key === k );
		const v = motionValue( spec.motion ?? [], spec.set?.[ k ] ?? c?.default ?? 0, k, b, shot.at, n );
		if ( p.values[ k ] !== v ) setLive( p, k, v );

	}

	for ( const k of spec.loop ?? [] ) {

		const v = loopValue( p.controls.find( ( x ) => x.key === k ), p.values, t, spec.loopPhase?.[ k ] ?? 0 );
		if ( v != null ) setLive( p, k, v );

	}

	let fin = spec.finish ?? 'Default';
	for ( const f of spec.finishes ?? [] ) if ( at( f.at ) ) fin = f.preset;
	setPieceFinish( p, fin );

}

// ---------------------------------------------------------------- GRID WALL (mosaic of turning tiles)
// Every tile is its own piece rendered at tile size with its own camera fit and light fit, then drawn into the
// mosaic canvas. STUDIO tiles turn on a turntable; GYM tiles hold still and their camera orbits (the single-shot rule).
// Shot fields: cols, rows, gap (px), tiles [{ asset, options, set, loop, label, finish, env }], spin { start,
// speed, spread }, frame (fit), env | envPattern 'checker', build { from, to, curve, order: 'scatter'|'raster' }
// (shot-relative beats each tile snaps in on, on the beat frame), waves [{ from, to, every, presets, lag }]
// (finish ripples: on every step each tile moves to the next preset, delayed by lag steps per diagonal).
const mosaic = document.createElement( 'canvas' );
mosaic.width = W;
mosaic.height = H;

/** Absolute beat each tile appears on (tile order: the shot's tile list). */
function gridOrder( s ) {

	const N = s.tiles?.length ?? 0;
	const bd = s.build;
	if ( ! bd ) return Array( N ).fill( s.at );
	const idx = [ ...Array( N ).keys() ];
	if ( bd.order !== 'raster' ) idx.sort( ( a, b ) => hash( a, 3 ) - hash( b, 3 ) );
	const out = Array( N );
	// slot j of N, eased by curve (< 1 = quick start, keeps building), snapped to the step grid if given
	idx.forEach( ( tile, j ) => {

		let beat = bd.from + ( bd.to - bd.from ) * ( N > 1 ? ( j / ( N - 1 ) ) ** ( bd.curve ?? 1 ) : 0 );
		if ( bd.step ) beat = bd.from + Math.round( ( beat - bd.from ) / bd.step ) * bd.step;
		out[ tile ] = s.at + beat;

	} );
	return out;

}

function gridGeom( shot ) {

	const cols = shot.cols, rows = shot.rows, gap = shot.gap ?? 6;
	const tw = Math.floor( ( W - gap * ( cols + 1 ) ) / cols ), th = Math.floor( ( H - gap * ( rows + 1 ) ) / rows );
	const ox = Math.round( ( W - ( cols * tw + ( cols - 1 ) * gap ) ) / 2 ), oy = Math.round( ( H - ( rows * th + ( rows - 1 ) * gap ) ) / 2 );
	return { cols, rows, gap, tw, th, ox, oy };

}

function tileSpin( shot, i, t ) {

	const sp = shot.spin ?? { start: - 40, speed: 30 };
	const spread = sp.spread ?? 70;
	return sp.start + spread * ( hash( i, 7 ) - 0.5 ) + ( sp.alternate && i % 2 ? - 1 : 1 ) * sp.speed * ( t - beatToTime( reel.grid, shot.at ) );

}

async function buildGrid( shot ) {

	teardown();
	clearViewerAsset();
	const g = gridGeom( shot );
	setRenderSize( g.tw, g.th );
	const root = new THREE.Group();
	root.name = `grid ${shot.id}`;
	viewer.pivot.add( root ); // under the pivot: the contact shadow is taken from its first child (not from the last piece, which would leave it stale)
	const order = gridOrder( shot );
	const t0 = beatToTime( reel.grid, shot.at ), t1 = beatToTime( reel.grid, shot.at + shot.beats );
	const tiles = [];
	const pieces = [];
	shot.tiles.forEach( ( spec, i ) => {

		const p = buildPiece( spec.asset, { ...( spec.options ?? {} ), ...( spec.set ?? {} ) } );
		if ( ! p ) return;
		pieces.push( p );
		const spinner = new THREE.Group();
		spinner.add( p.obj );
		root.add( spinner );
		const pts = objPoints( p.obj );
		const a = tileSpin( shot, i, t0 ), b = tileSpin( shot, i, t1 );
		const frame = fitCamera( pts, { ...( shot.frame ?? {} ), ...( spec.frame ?? {} ), a0: Math.min( a, b ), a1: Math.max( a, b ), aspect: g.tw / g.th, thin: true } );
		const col = i % g.cols, row = Math.floor( i / g.cols );
		const env = spec.env ?? ( shot.envPattern === 'checker' ? ( ( col + row ) % 2 ? 'gym' : 'studio' ) : shot.env ?? 'studio' );
		tiles.push( { i, spec, p, spinner, frame, sphere: lightSphere( pts ), env, col, row, x: g.ox + col * ( g.tw + g.gap ), y: g.oy + row * ( g.th + g.gap ),
			f: beatFrame( reel.grid, order[ i ], reel.fps ), lock: a } );
		spinner.visible = false;

	} );
	cur = { shot, plates: [], root, pieces, tiles, g, ctl: {}, finishKey: 'Default' };
	for ( const tl of tiles ) tl.spinner.visible = true;
	await viewer.compile();
	for ( const tl of tiles ) tl.spinner.visible = false;
	return cur;

}

/** Finish of grid tile tl at frame n: its own, then the waves (each step = next preset, diagonal lag). */
function tileFinish( shot, tl, b ) {

	let fin = tl.spec.finish ?? shot.finish ?? 'Default';
	for ( const w of shot.waves ?? [] ) {

		const rel = b - shot.at - w.from;
		if ( rel < 0 || b - shot.at >= w.to ) continue;
		// step k (every `every` beats), delayed by lag steps per diagonal; the preset moves on every `hold` steps, so
		// with every 1/8, lag 1, hold 8 each tile changes once a beat and the change sweeps the wall diagonally
		const k = Math.floor( rel / w.every + 1e-6 ) - Math.round( ( tl.col + tl.row ) * ( w.lag ?? 0 ) );
		if ( k < 0 ) continue;
		const P = w.presets;
		fin = P[ ( Math.floor( k / ( w.hold ?? 1 ) ) + ( w.offset ? tl.i : 0 ) ) % P.length ];

	}

	return fin;

}

function renderGrid( n ) {

	const { grid, fps } = reel;
	const t = n / fps, b = beatAtTime( t );
	const shot = cur.shot, g = cur.g;
	setRenderSize( g.tw, g.th );
	const m = mosaic.getContext( '2d' );
	m.fillStyle = '#0b0c0d';
	m.fillRect( 0, 0, W, H );
	const u = clamp01( ( t - beatToTime( grid, shot.at ) ) / Math.max( 1e-6, beatToTime( grid, shot.at + shot.beats ) - beatToTime( grid, shot.at ) ) );
	for ( const tl of cur.tiles ) {

		if ( n < tl.f ) {

			m.fillStyle = '#141517';
			m.fillRect( tl.x, tl.y, g.tw, g.th );
			continue;

		}

		for ( const o of cur.tiles ) o.spinner.visible = o === tl;
		useEnv( tl.env );
		viewer.env.fit( tl.sphere );
		const ang = tileSpin( shot, tl.i, t );
		const gym = tl.env === 'gym';
		tl.spinner.rotation.y = deg( gym ? tl.lock : ang );
		drivePiece( tl.p, { ...tl.spec, finish: tileFinish( shot, tl, b ), finishes: [] }, shot, t, b, n );
		placeCamera( tl.frame, u, gym ? deg( ang - tl.lock ) : 0, 0, ang );
		viewer.post.render();
		m.drawImage( viewer.renderer.domElement, tl.x, tl.y, g.tw, g.th );
		// snap-in accent: a lime frame for the first frames of the tile
		const k = n - tl.f;
		if ( k < 5 && tl.f > cur.shot.f0 ) {

			m.save();
			m.globalAlpha = 1 - k / 5;
			m.strokeStyle = ACCENT;
			m.lineWidth = 4;
			m.strokeRect( tl.x + 2, tl.y + 2, g.tw - 4, g.th - 4 );
			m.restore();

		}

		const name = tl.spec.label;
		if ( name && shot.tileLabels !== false ) {

			m.save();
			m.font = `700 15px ${FONT}`;
			m.textBaseline = 'alphabetic';
			const s = name.toUpperCase();
			let w = 0;
			for ( const ch of s ) w += m.measureText( ch ).width + 1.2;
			m.fillStyle = 'rgba(11, 12, 13, 0.72)';
			m.fillRect( tl.x + 8, tl.y + g.th - 30, w + 16, 22 );
			m.fillStyle = ACCENT;
			m.fillRect( tl.x + 8, tl.y + g.th - 30, 3, 22 );
			m.fillStyle = '#f4f3ef';
			let x = tl.x + 18;
			for ( const ch of s ) {

				m.fillText( ch, x, tl.y + g.th - 14 );
				x += m.measureText( ch ).width + 1.2;

			}

			m.restore();

		}

	}

	for ( const o of cur.tiles ) o.spinner.visible = false;
	return { t, b, shot };

}

/** The floor gap (m) between two scene items' turned footprints (separating axes; negative = overlap), start pose. */
function floorGap( a, b ) {

	const quad = ( it ) => {

		const o = it.p.obj, f = it.foot, c = Math.cos( o.rotation.y ), s = Math.sin( o.rotation.y ), k = o.scale.x;
		return [ [ f.min.x, f.min.z ], [ f.max.x, f.min.z ], [ f.max.x, f.max.z ], [ f.min.x, f.max.z ] ]
			.map( ( [ x, z ] ) => [ ( x * c + z * s ) * k + o.position.x + it.holder.position.x, ( - x * s + z * c ) * k + o.position.z + it.holder.position.z ] );

	};
	const A = quad( a ), B = quad( b );
	let gap = - Infinity;
	for ( const q of [ A, B ] ) for ( let e = 0; e < 2; e ++ ) {

		const ax = [ q[ e + 1 ][ 0 ] - q[ e ][ 0 ], q[ e + 1 ][ 1 ] - q[ e ][ 1 ] ], L = Math.hypot( ...ax );
		const pr = ( pts ) => pts.map( ( v ) => ( v[ 0 ] * ax[ 0 ] + v[ 1 ] * ax[ 1 ] ) / L );
		const pa = pr( A ), pb = pr( B );
		gap = Math.max( gap, Math.min( ...pb ) - Math.max( ...pa ), Math.min( ...pa ) - Math.max( ...pb ) );

	}

	return gap;

}

/** A loaded bar on a scene item's own bar rest. bar = { asset, plates (one side, inner first), units, collar, finish, rest }.
 * Called while the host still stands at its own origin: the bar becomes its child and turns / moves with it.
 */
function restBar( host, o ) {

	const b = buildPiece( o.asset, o.options ?? {} );
	if ( o.finish ) setPieceFinish( b, o.finish );
	const fit = checkFit( b.obj, host.obj, o.rest );
	if ( ! fit.pass ) console.warn( `[demo] ${o.asset} does not fit ${host.id}: ${fit.issues.join( '; ' )}` );
	if ( o.plates ) loadOnto( b.obj, { left: o.plates, right: o.plates }, { units: o.units ?? 'lb', collar: o.collar } );
	b.obj.traverse( ( m ) => m.isMesh && ( m.castShadow = m.userData.castShadow ?? true, m.receiveShadow = true ) );
	host.obj.add( b.obj );
	placeBar( b.obj, host.obj, o.rest );
	return b;

}

// ---------------------------------------------------------------- SCENE (line-ups, rows, flat-lays)
// Several pieces in ONE 3D scene. arrange 'row' = side by side along X (gap m between boxes), else each item's
// pos [x, z]. Items: { asset, options, rot [x, y, z] deg, pos, set, motion, loop, finish, finishes, at (drop-in
// beat) }. The pieces never spin: the camera has a view angle (view, deg), optional orbit (deg/s), dolly-in
// (frame.push) and a pan along the row (pan [m0, m1]), so the gym rule (camera moves, equipment still) holds.
async function buildScene( shot ) {

	teardown();
	clearViewerAsset();
	const root = new THREE.Group();
	root.name = `scene ${shot.id}`;
	viewer.pivot.add( root ); // under the pivot: the contact shadow is taken from its first child (not from the last piece, which would leave it stale)
	const items = [];
	const pieces = [];
	let cursor = 0;
	const gap = shot.gap ?? 0.4;
	for ( const spec of shot.items ) {

		const p = buildPiece( spec.asset, { ...( spec.options ?? {} ), ...( spec.set ?? {} ) } );
		if ( ! p ) continue;
		pieces.push( p );
		if ( spec.bar ) pieces.push( restBar( p, spec.bar ) );
		for ( const l of spec.load ?? [] ) for ( const m of demoMounts( p.obj ).filter( ( x ) => l.mount.includes( x.name ) ) ) loadPlates( m, l.weights, { units: l.units ?? 'lb' } );
		const foot = new THREE.Box3().setFromPoints( objPoints( p.obj ) ); // before the turn: the footprint for the spacing, over the whole rep
		if ( shot.pack != null ) for ( const m of spec.motion ?? [] ) {

			const v0 = p.values[ m.key ];
			for ( const k of [ 0.5, 1 ] ) {

				setLive( p, m.key, v0 + ( m.v - v0 ) * k );
				foot.union( new THREE.Box3().setFromPoints( objPoints( p.obj ) ) );

			}

			setLive( p, m.key, v0 );

		}

		const holder = new THREE.Group();
		holder.add( p.obj );
		root.add( holder );
		const r = spec.rot ?? [ 0, 0, 0 ];
		p.obj.rotation.set( deg( r[ 0 ] ), deg( r[ 1 ] ), deg( r[ 2 ] ), 'YXZ' );
		if ( spec.scale ) p.obj.scale.setScalar( spec.scale );
		// box in holder space, after the rotation: lift onto the floor, place
		const box = new THREE.Box3().setFromPoints( objPoints( p.obj ) );
		const c = box.getCenter( new THREE.Vector3() );
		if ( shot.arrange === 'row' ) {

			p.obj.position.set( cursor - box.min.x, - box.min.y, - c.z + ( spec.dz ?? 0 ) );
			cursor += box.max.x - box.min.x + ( spec.gap ?? gap );

		} else {

			const pos = spec.pos ?? [ 0, 0 ];
			p.obj.position.set( pos[ 0 ] - c.x, - box.min.y + ( spec.lift ?? 0 ), pos[ 1 ] - c.z );

		}

		const it = { spec, p, holder, foot };
		if ( shot.arrange === 'row' && shot.pack != null ) while ( items.some( ( o ) => floorGap( o, it ) < shot.pack ) ) {

			p.obj.position.x += 0.02;
			cursor += 0.02;

		}

		items.push( it );

	}

	if ( shot.pack != null ) console.warn( `[demo] floor gaps over the rep ${shot.id}: ${items.slice( 1 ).map( ( it, i ) => `${items[ i ].spec.asset} / ${it.spec.asset} ${floorGap( items[ i ], it ).toFixed( 2 )} m` ).join( ', ' )}` );
	if ( shot.arrange === 'row' ) for ( const it of items ) it.holder.position.x -= ( cursor - ( items.at( - 1 ).spec.gap ?? gap ) ) / 2;
	if ( shot.arrange === 'rows' ) {

		// rows of items (spec.row), each row side by side along X and centred; rows stacked front to back along Z
		const rowsOf = new Map();
		for ( const it of items ) {

			const r = it.spec.row ?? 0;
			if ( ! rowsOf.has( r ) ) rowsOf.set( r, [] );
			rowsOf.get( r ).push( it );

		}

		let z = 0;
		const rowGap = shot.rowGap ?? gap;
		const placed = [];
		for ( const r of [ ...rowsOf.keys() ].sort( ( a, b ) => a - b ) ) {

			let x = 0, d = 0;
			const list = rowsOf.get( r );
			for ( const it of list ) {

				const box = new THREE.Box3().setFromPoints( objPoints( it.p.obj ) );
				it.p.obj.position.x += x - box.min.x;
				it.p.obj.position.z += z - box.min.z;
				x += box.max.x - box.min.x + ( it.spec.gap ?? gap );
				d = Math.max( d, box.max.z - box.min.z );

			}

			for ( const it of list ) it.holder.position.x = - ( x - gap ) / 2;
			placed.push( ...list );
			z += d + rowGap;

		}

		for ( const it of placed ) it.holder.position.z = - ( z - rowGap ) / 2;

	}
	// fit over every item at its final place, through the view angles the camera visits
	const pts = objPoints( root );
	const v0 = shot.view ?? - 30, v1 = v0 + ( shot.orbit ?? 0 ) * ( beatToTime( reel.grid, shot.at + shot.beats ) - beatToTime( reel.grid, shot.at ) );
	const frame = fitCamera( pts, { ...( shot.frame ?? {} ), a0: Math.min( v0, v1 ), a1: Math.max( v0, v1 ), aspect: W / H, thin: true } );
	cur = { shot, plates: [], root, pieces, items, frame, sphere: lightSphere( pts ), ctl: {}, finishKey: 'Default' };
	useEnv( shot.env ?? 'studio' );
	viewer.env.fit( cur.sphere );
	await viewer.compile();
	return cur;

}

/** Crane: one camera move over a whole floor. Each of az / elev (deg), dist (m) and aim ([x, y, z]) runs [from, to]
 * on one ease over the shot. Equipment never moves, the camera does.
 */
function craneCamera( c, u ) {

	const k = EASE[ c.ease ?? 'inOut' ]( u );
	const mix = ( p ) => ( Array.isArray( p ) ? p[ 0 ] + ( p[ 1 ] - p[ 0 ] ) * k : p );
	const az = deg( mix( c.az ) ), el = deg( mix( c.elev ) ), d = mix( c.dist );
	const aim = new THREE.Vector3( ...c.aim[ 0 ] ).lerp( new THREE.Vector3( ...( c.aim[ 1 ] ?? c.aim[ 0 ] ) ), k );
	viewer.camera.position.set( Math.sin( az ) * Math.cos( el ), Math.sin( el ), Math.cos( az ) * Math.cos( el ) ).multiplyScalar( d ).add( aim );
	viewer.camera.lookAt( aim );
	viewer.camera.updateMatrixWorld();

}

/** Name tags: where each tagged item's name goes on screen (px), under the front of its footprint. */
function placeTags( shot ) {

	cur.tags = [];
	const v = new THREE.Vector3();
	for ( const it of cur.items ) {

		if ( ! it.spec.tag || ! it.holder.visible ) continue;
		it.box ??= new THREE.Box3().setFromPoints( objPoints( it.p.obj ) );
		const b = it.box, hp = it.holder.position;
		let x0 = Infinity, x1 = - Infinity, y1 = - Infinity;
		for ( let i = 0; i < 4; i ++ ) {

			v.set( ( i & 1 ? b.max.x : b.min.x ) + hp.x, 0, ( i & 2 ? b.max.z : b.min.z ) + hp.z ).project( viewer.camera );
			x0 = Math.min( x0, v.x ); x1 = Math.max( x1, v.x ); y1 = Math.max( y1, - v.y );

		}

		cur.tags.push( { text: it.spec.tag, x: ( ( x0 + x1 ) / 2 * 0.5 + 0.5 ) * W, y: ( y1 * 0.5 + 0.5 ) * H + ( shot.tagDy ?? 14 ) } );

	}
	if ( shot.tagRow ) for ( const g of cur.tags ) g.y = Math.max( ...cur.tags.map( ( o ) => o.y ) );

}

function applyScene( n ) {

	const { grid, fps } = reel;
	const t = n / fps, b = beatAtTime( t );
	const shot = cur.shot;
	useEnv( shot.env ?? 'studio' );
	viewer.env.fit( cur.sphere );
	setContact( shot.contact ?? null );
	for ( const it of cur.items ) {

		// drop-in: hidden until 0.25 beat before its beat, falls and lands ON the beat frame
		const sp = it.spec;
		if ( sp.at != null && sp.at > 0 ) {

			const tLand = beatFrame( grid, shot.at + sp.at, fps ) / fps;
			const tGo = Math.min( tLand - 1 / fps, beatToTime( grid, shot.at + sp.at - ( sp.drop ?? 0.25 ) ) );
			it.holder.visible = t >= tGo;
			const x = clamp01( ( t - tGo ) / ( tLand - tGo ) );
			it.holder.position.y = t < tLand ? ( sp.fall ?? 0.35 ) * ( 1 - x * x ) : 0;

		}

		drivePiece( it.p, sp, shot, t, b, n );

	}

	const t0 = beatToTime( grid, shot.at ), t1 = beatToTime( grid, shot.at + shot.beats );
	const u = clamp01( ( t - t0 ) / Math.max( 1e-6, t1 - t0 ) );
	const view = ( shot.view ?? - 30 ) + ( shot.orbit ?? 0 ) * ( t - t0 );
	const pan = shot.pan ? shot.pan[ 0 ] + ( shot.pan[ 1 ] - shot.pan[ 0 ] ) * ( shot.panEase ? EASE[ shot.panEase ]( u ) : u ) : 0;
	if ( shot.fog && viewer.scene.fog ) [ viewer.scene.fog.near, viewer.scene.fog.far ] = shot.fog;
	// a camera above the ceiling looks in through it: its lamps would hang in front of the floor as white bars
	viewer.env.stage.traverse( ( o ) => o.material?.name === 'gym-lamp' && ( o.visible = ! shot.crane && ! shot.hideLamps ) );
	if ( shot.crane ) craneCamera( shot.crane, u );
	else placeCamera( cur.frame, u, deg( view ), pan );
	placeTags( shot );
	return { t, b, env: shot.env ?? 'studio', shot };

}

// ---------------------------------------------------------------- per-frame state
function controlValue( shot, key, b, n ) {

	const c = viewer.assetControls.find( ( x ) => x.key === key );
	let v = shot.set?.[ key ] ?? c?.default ?? 0;
	for ( const m of ( shot.motion ?? [] ).filter( ( x ) => x.key === key ).sort( ( x, y ) => x.from - y.from ) ) {

		if ( m.ease === 'snap' ) {

			if ( n >= beatFrame( reel.grid, shot.at + m.from, reel.fps ) ) v = m.v;
			else break;
			continue;

		}

		if ( b >= shot.at + m.to ) v = m.v;
		else if ( b > shot.at + m.from ) {

			const u = ( b - shot.at - m.from ) / ( m.to - m.from );
			v = v + ( m.v - v ) * ( EASE[ m.ease ] ?? EASE.inOut )( clamp01( u ) );
			break;

		} else break;

	}

	return v;

}

function applyFrame( n, override = {} ) {

	const { grid, fps } = reel;
	const t = n / fps;
	const shot = cur.shot;
	const at = ( beat ) => n >= beatFrame( grid, beat, fps ); // on-beat switch: from the beat's frame on
	// continuous beat position from frame time (motion curves)
	const b = beatAtTime( t );

	// env: hard cut on the beat
	const env = override.env ?? ( shot.gymAt != null && at( shot.at + shot.gymAt ) ? 'gym' : shot.env ?? 'studio' );
	useEnv( env );

	// spin. STUDIO: a turntable (the piece turns, the camera holds). GYM FLOOR: the piece and the floor stay put
	// in world space and the CAMERA orbits the turntable axis at the same speed and direction. The
	// piece is locked at the angle it shows on the gym cut frame and the camera turns by -(spin - lock) about
	// world Y, so the camera's view of the piece is exactly the turntable's (cut continuous, same fit, same
	// framing) while the floor, room and lights turn with the view. Lights stay world-fixed: shadows stay put.
	const ang = override.angle ?? spinAngle( shot, t );
	const lock = env === 'gym' ? gymLock( shot ) : null;
	viewer.pivot.rotation.y = deg( lock ?? ang );
	const orbit = lock == null ? 0 : deg( ang - lock );

	// camera: fixed per shot (orbiting in the gym), slow dolly-in
	// (the whole camera, position AND aim point, turns about the pivot's axis in the gym: placeCamera)
	const t0 = beatToTime( grid, shot.at ), t1 = beatToTime( grid, shot.at + shot.beats );
	const u = clamp01( ( t - t0 ) / Math.max( 1e-6, t1 - t0 ) );
	placeCamera( cur.frame, u, orbit, 0, ang );

	// finish: the last swap at or before this frame
	let fin = shot.finish ?? 'Default';
	for ( const f of shot.finishes ?? [] ) if ( at( shot.at + f.at ) ) fin = f.preset;
	if ( override.finish ) fin = override.finish;
	const fk = typeof fin === 'string' ? fin : JSON.stringify( fin );
	if ( fk !== cur.finishKey && viewer.asset && hasFinish( viewer.asset ) ) {

		if ( fin === 'Default' ) resetFinish( viewer.asset );
		else applyFinish( viewer.asset, lockFinishSpec( fin, viewer.meta ) );
		cur.finishKey = fk;

	}

	// live controls
	const keys = new Set( [ ...Object.keys( shot.set ?? {} ), ...( shot.motion ?? [] ).map( ( m ) => m.key ) ] );
	for ( const k of keys ) {

		const v = controlValue( shot, k, b, n );
		if ( cur.ctl[ k ] !== v ) cur.ctl[ k ] = viewer.setControl( k, v ) ?? v;

	}

	// continuous loops (treadmill belt, fan crank, rower stroke, stairs) straight from the frame time
	for ( const k of shot.loop ?? [] ) {

		const c = viewer.assetControls.find( ( x ) => x.key === k );
		const v = loopValue( c, viewer.controlValues, t, shot.loopPhase?.[ k ] ?? 0 );
		if ( v != null ) cur.ctl[ k ] = viewer.setControl( k, v ) ?? v;

	}

	// plates: hidden until their slide starts, then accelerate onto the stack and seat ON the beat frame,
	// with a few millimetres of settle after the hit
	for ( const p of cur.plates ) {

		const tLand = beatFrame( grid, p.land, fps ) / fps;
		const tGo = Math.min( tLand - 1 / fps, beatToTime( grid, p.land - p.slide ) );
		let off, s = 1;
		if ( t < tGo ) {

			p.pivot.visible = false;
			continue;

		}

		p.pivot.visible = true;
		if ( t < tLand ) {

			const x = ( t - tGo ) / ( tLand - tGo );
			off = p.travel * ( 1 - x * x );
			s = 0.15 + 0.85 * EASE.out( clamp01( x / 0.45 ) ); // grows in as it flies (no hard pop into view)

		} else {

			const k = t - tLand;
			off = 0.006 * Math.exp( - k * 26 ) * Math.sin( k * 55 ); // tiny rebound off the collar
			off = Math.max( 0, off );

		}

		p.pivot.position.copy( p.start ).addScaledVector( p.axis, off );
		p.pivot.scale.setScalar( s );

	}

	return { t, b, env, shot };

}

function beatAtTime( t ) {

	// fractional beat from the grid (binary search in beats.js would do the same; inline for speed)
	const B = reel.grid.beats;
	if ( B.length < 2 ) return t * reel.grid.bpm / 60;
	let lo = 0, hi = B.length - 1;
	if ( t <= B[ 0 ] ) return ( t - B[ 0 ] ) / ( B[ 1 ] - B[ 0 ] );
	if ( t >= B[ hi ] ) return hi + ( t - B[ hi ] ) / ( B[ hi ] - B[ hi - 1 ] );
	while ( hi - lo > 1 ) {

		const m = ( lo + hi ) >> 1;
		if ( B[ m ] <= t ) lo = m;
		else hi = m;

	}

	return lo + ( t - B[ lo ] ) / ( B[ lo + 1 ] - B[ lo ] );

}

function shotAt( n ) {

	return reel.shots.find( ( s ) => n >= s.f0 && n < s.f1 ) ?? reel.shots[ reel.shots.length - 1 ];

}

// ---------------------------------------------------------------- API
async function load( o = {} ) {

	const tl = typeof o.timeline === 'object' ? o.timeline : TIMELINES[ o.timeline ?? 'test' ];
	if ( ! tl ) throw new Error( `unknown timeline "${o.timeline}" (have ${Object.keys( TIMELINES ).join( ', ' )})` );
	const fps = o.fps ?? 60;
	const grid = makeGrid( o.beats ?? constantGrid(), { startAt: o.startAt ?? 0 } );
	teardown();
	reel = { tl, grid, fps, burn: o.burn ?? null, format: o.format ?? 'jpeg', quality: o.quality ?? 0.95, ...layout( tl, grid, fps ) };
	await loadFonts();
	return info();

}

function info() {

	return {
		timeline: reel.tl.name, fps: reel.fps, frames: reel.frames, seconds: + ( reel.frames / reel.fps ).toFixed( 3 ),
		grid: { bpm: reel.grid.bpm, audioStart: reel.grid.audioStart, source: reel.grid.source, beats: reel.grid.beats.length },
		shots: reel.shots.map( ( s ) => ( { id: s.id, asset: s.asset ?? `${s.kind}:${( s.tiles ?? s.items ?? [] ).length}`, at: s.at, beats: s.beats, f0: s.f0, f1: s.f1 } ) ),
		skipped: reel.skipped, warnings: reel.warnings, cards: reel.cards, events: eventList(),
		gpu: ( () => {

			const gl = viewer.renderer.getContext();
			const ext = gl.getExtension( 'WEBGL_debug_renderer_info' );
			return ext ? gl.getParameter( ext.UNMASKED_RENDERER_WEBGL ) : gl.getParameter( gl.RENDERER );

		} )(),
	};

}

/**
 * Render frame n and return it as a data URL (jpeg / png per load()).
 * override (stills only): { env, angle (deg), finish }.
 */
async function renderFrame( n, override = {}, o = {} ) {

	if ( ! reel ) await load();
	const shot = override.shot ? reel.shots.find( ( s ) => s.id === override.shot ) : shotAt( n );
	if ( cur?.shot.id !== shot.id ) await buildShot( shot );
	let st, src = viewer.renderer.domElement;
	if ( shot.kind === 'grid' ) {

		st = renderGrid( n );
		src = mosaic;

	} else {

		st = shot.kind === 'scene' ? applyScene( n ) : applyFrame( n, override );
		viewer.post.render();

	}

	const ctx = out.getContext( '2d' );
	const type = reel.format === 'png' ? 'image/png' : 'image/jpeg';
	if ( o.both ) {

		// one render, two encodes: the clean frame (as it would ship), then the same frame with the burn-in
		composite( ctx, src, { reel, n, t: st.t, shot, cur, burn: null, W, H } );
		const clean = out.toDataURL( type, reel.quality );
		burnIn( ctx, `${shot.id} ${reel.burn ?? 'v1'}` );
		return { burned: out.toDataURL( type, reel.quality ), clean };

	}

	composite( ctx, src, { reel, n, t: st.t, shot, cur, burn: reel.burn, W, H } );
	return out.toDataURL( type, reel.quality );

}

/**
 * QA, no rendering: pose frame n and project the piece's mesh bounding-box corners (asset, bar, visible
 * plates) through the camera. Returns the NDC extents: |x|, |y| <= 1 means nothing leaves the frame (box
 * corners are conservative: they sit outside the real surface).
 */
async function qaBounds( n ) {

	if ( ! reel ) await load();
	const shot = shotAt( n );
	if ( shot.kind === 'grid' ) return { n, shot: shot.id, x0: 0, x1: 0, y0: 0, y1: 0, note: 'grid: per-tile fit' };
	if ( cur?.shot.id !== shot.id ) await buildShot( shot );
	if ( shot.kind === 'scene' ) applyScene( n );
	else applyFrame( n );
	const cam = viewer.camera;
	cam.updateMatrixWorld();
	let x0 = Infinity, x1 = - Infinity, y0 = Infinity, y1 = - Infinity;
	for ( const p of ( shot.kind === 'scene' ? objPoints( cur.root, 'world' ) : pivotPoints( 'world' ) ) ) {

		p.project( cam );
		x0 = Math.min( x0, p.x ); x1 = Math.max( x1, p.x ); y0 = Math.min( y0, p.y ); y1 = Math.max( y1, p.y );

	}

	return { n, shot: shot.id, x0, x1, y0, y1, crop: shot.crop ?? ( shot.frame?.span ? 'macro' : null ) };

}

/**
 * QA, no rendering: step every frame of every shot and find the frame each mechanism cue actually lands on
 * (plate fully seated, eased control reaching its value, snap switching), against the beat's frame.
 */
async function qaCues() {

	if ( ! reel ) await load();
	const { grid, fps } = reel;
	const rows = [];
	for ( const shot of reel.shots ) {

		if ( shot.kind === 'grid' ) continue;
		if ( shot.kind === 'scene' ) {

			// drop-ins must touch down ON their beat frame (above the floor the frame before)
			await buildShot( shot );
			for ( const it of cur.items ) {

				if ( ! ( it.spec.at > 0 ) ) continue;
				const want = beatFrame( grid, shot.at + it.spec.at, fps );
				let got = null;
				for ( let n = shot.f0; n < shot.f1 && got == null; n ++ ) {

					applyScene( n );
					if ( it.holder.visible && it.holder.position.y === 0 ) got = n;

				}

				rows.push( { shot: shot.id, cue: `drop ${it.spec.asset}`, beat: shot.at + it.spec.at, want, got, err: got == null ? null : got - want } );

			}

			continue;

		}

		await buildShot( shot );
		const trace = [];
		const keys = [ ...new Set( ( shot.motion ?? [] ).map( ( m ) => m.key ) ) ];
		// plate seat: every visible plate, every frame: its centre's distance from the LIVE mount axis (world)
		const seat = cur.plates.map( () => ( { radialSeated: 0, radialFlying: 0, axialSeated: 0, worstN: null, frames: 0, src: null } ) );
		for ( let n = shot.f0; n < shot.f1; n ++ ) {

			applyFrame( n );
			trace.push( { n, ctl: Object.fromEntries( keys.map( ( k ) => [ k, cur.ctl[ k ] ] ) ),
				plates: cur.plates.map( ( p ) => ( p.pivot.visible ? p.pivot.position.distanceTo( p.start ) : Infinity ) ) } );
			viewer.scene.updateMatrixWorld( true );
			cur.plates.forEach( ( p, i ) => {

				if ( ! p.pivot.visible ) return;
				const e = plateSeatError( p ), s = seat[ i ];
				s.src = e.src;
				if ( n >= beatFrame( grid, p.land, fps ) ) {

					s.frames ++;
					if ( e.radial > s.radialSeated ) {

						s.radialSeated = e.radial;
						s.worstN = n;

					}

					s.axialSeated = Math.max( s.axialSeated, Math.abs( e.axial ) );

				} else s.radialFlying = Math.max( s.radialFlying, e.radial );

			} );

		}

		cur.plates.forEach( ( p, i ) => {

			const want = beatFrame( grid, p.land, fps );
			const hit = trace.find( ( r ) => r.plates[ i ] < 1e-3 );
			const s = seat[ i ];
			rows.push( { shot: shot.id, cue: `plate ${p.mount.name}`, beat: p.land, want, got: hit?.n ?? null, err: hit ? hit.n - want : null,
				seat: { follow: p.follow, axisFrom: s.src, seatedFrames: s.frames, radialSeatedMm: + ( s.radialSeated * 1000 ).toFixed( 4 ), radialFlyingMm: + ( s.radialFlying * 1000 ).toFixed( 4 ),
					axialSeatedMm: + ( s.axialSeated * 1000 ).toFixed( 3 ), worstFrame: s.worstN } } );

		} );

		for ( const m of shot.motion ?? [] ) {

			const snap = m.ease === 'snap';
			const beat = shot.at + ( snap ? m.from : m.to );
			const want = beatFrame( grid, beat, fps );
			const num = typeof m.v === 'number';
			const dist = ( v ) => ( num ? Math.abs( v - m.v ) : v === m.v ? 0 : 1 );
			let hit = null;
			if ( snap ) {

				// the frame the value switches to v (the frame before still shows the old value)
				hit = trace.find( ( r, i ) => r.n >= want - 3 && dist( r.ctl[ m.key ] ) === 0 && i > 0 && dist( trace[ i - 1 ].ctl[ m.key ] ) !== 0 ) ?? null;

			} else {

				// eased moves: the frame where the control is CLOSEST to its target (the turning point of the rep),
				// searched +-3 frames around the beat. A move that ends on the next bar line ends on the cut.
				const win = trace.filter( ( r ) => r.n >= want - 3 && r.n <= want + 3 );
				if ( want >= shot.f1 ) {

					const last = trace[ trace.length - 1 ];
					const span = Math.abs( m.v - ( shot.set?.[ m.key ] ?? 0 ) ) || 1;
					rows.push( { shot: shot.id, cue: `${m.key}=${m.v}`, beat, want, got: 'cut', err: 0, note: `on the cut; last frame ${( 100 * dist( last.ctl[ m.key ] ) / span ).toFixed( 1 )}% short` } );
					continue;

				}

				hit = win.reduce( ( best, r ) => ( ! best || dist( r.ctl[ m.key ] ) < dist( best.ctl[ m.key ] ) ? r : best ), null );

			}

			rows.push( { shot: shot.id, cue: `${m.key}=${m.v}`, beat, want, got: hit?.n ?? null, err: hit ? hit.n - want : null } );

		}

	}

	return rows;

}

/**
 * QA, no rendering (camera orbit): pose every frame and report the env, the piece's WORLD yaw (pivot), the
 * camera's azimuth about the pivot axis and the piece's yaw as the camera sees it (pivot - camera azimuth). Studio:
 * camera still, piece turns. Gym: piece still, camera turns. The seen yaw must run on unbroken through each cut.
 */
async function qaSpin() {

	if ( ! reel ) await load();
	const rows = [];
	const v = new THREE.Vector3();
	const rad2deg = THREE.MathUtils.radToDeg;
	for ( const shot of reel.shots ) {

		if ( shot.kind ) continue; // grid / scene shots have their own camera rules

		await buildShot( shot );
		for ( let n = shot.f0; n < shot.f1; n ++ ) {

			const st = applyFrame( n );
			viewer.camera.getWorldDirection( v );
			const camAz = rad2deg( Math.atan2( - v.x, - v.z ) );
			const pivot = rad2deg( viewer.pivot.rotation.y );
			rows.push( { n, shot: shot.id, env: st.env, pivot, camAz, seen: pivot - camAz, spin: spinAngle( shot, st.t ) } );

		}

	}

	return rows;

}

window.__demo = { probePiece: ( id, o ) => buildPiece( id, o ), THREE, load, info: () => info(), grid: () => reel.grid, renderFrame, qaBounds, qaCues, qaSpin, viewer };
document.documentElement.dataset.ready = '1';

// standalone look: /demo.html?timeline=test&frame=120
if ( q.has( 'frame' ) ) {

	load( { timeline: q.get( 'timeline' ) ?? 'test', burn: q.get( 'burn' ) } ).then( () => renderFrame( Number( q.get( 'frame' ) ) ) );

}
