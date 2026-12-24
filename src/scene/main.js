// Warehouse scene page (scene.html): renderer + post chain, orbit and fly cameras, the flythrough, zones, named views
// and a scripting API (window.__scene) for tools/warehouse/render-warehouse.mjs.
// URL: ?ui=0 hides the UI, &shot=<name> starts on a named view, &tour=1 plays the flythrough,
//      &stats=1 shows frame rate and draw calls, &pr=<pixelRatio>, &hold=1 no live loop
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWarehouse, ZONES, SLOTS, SHOTS, BUILDING, WALKWAYS, PLINTHS } from './warehouse/index.js';
import { createWarehouseRenderer, createWarehousePost } from './warehouse/view.js';
import { FILM as TOUR } from './warehouse/route.js';
import { createCamera } from '../tour/camera.js';
import { ASSETS } from '../assets/index.js';

const q = new URLSearchParams( location.search );
if ( q.get( 'ui' ) === '0' ) document.body.classList.add( 'noui' );
const $ = ( id ) => document.getElementById( id );

// ---- loading message: building and compiling block the page, so each step is shown before it starts
const step = async ( text ) => {

	$( 'step' ).textContent = text;
	await new Promise( ( r ) => setTimeout( r, 50 ) );

};

const fail = ( e ) => ( $( 'step' ).textContent = `The gym could not start: ${e?.message ?? e}. It needs a browser with WebGL 2.` );
addEventListener( 'error', ( e ) => fail( e.error ?? e.message ) );
addEventListener( 'unhandledrejection', ( e ) => fail( e.reason ) );

await step( 'Building the gym' );
const app = $( 'app' );
const renderer = createWarehouseRenderer();
renderer.setPixelRatio( q.has( 'pr' ) ? Number( q.get( 'pr' ) ) : Math.min( window.devicePixelRatio || 1, 2 ) );
app.appendChild( renderer.domElement );

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera( 50, 1, 0.05, 3000 );
const post = createWarehousePost( renderer, scene, camera );
const wh = createWarehouse( renderer, scene, { bakeDirections: Number( q.get( 'bake' ) ?? 256 ) } );
let time = 0;

// ---- cameras --------------------------------------------------------------------------------
// mode 'orbit' | 'fly' | 'tour'
const orbit = new OrbitControls( camera, renderer.domElement );
orbit.enableDamping = true;
orbit.dampingFactor = 0.08;
orbit.maxDistance = 200;
let mode = 'orbit';

function setCam( pos, look, fov ) {

	camera.position.set( ...( pos.isVector3 ? pos.toArray() : pos ) );
	const t = look.isVector3 ? look : new THREE.Vector3( ...look );
	camera.lookAt( t );
	orbit.target.copy( t );
	if ( fov ) camera.fov = fov;
	camera.updateProjectionMatrix();
	syncFly();

}

const fly = { yaw: 0, pitch: 0, keys: new Set(), drag: null };
function syncFly() {

	const e = new THREE.Euler().setFromQuaternion( camera.quaternion, 'YXZ' );
	fly.yaw = e.y;
	fly.pitch = e.x;

}

renderer.domElement.addEventListener( 'pointerdown', ( e ) => {

	if ( mode !== 'fly' ) return;
	fly.drag = { x: e.clientX, y: e.clientY };
	renderer.domElement.setPointerCapture( e.pointerId );

} );
renderer.domElement.addEventListener( 'pointermove', ( e ) => {

	if ( mode !== 'fly' || ! fly.drag ) return;
	fly.yaw -= ( e.clientX - fly.drag.x ) * 0.004;
	fly.pitch = THREE.MathUtils.clamp( fly.pitch - ( e.clientY - fly.drag.y ) * 0.004, - 1.5, 1.5 );
	fly.drag = { x: e.clientX, y: e.clientY };

} );
renderer.domElement.addEventListener( 'pointerup', () => ( fly.drag = null ) );
addEventListener( 'keydown', ( e ) => {

	if ( e.target.tagName !== 'SELECT' ) fly.keys.add( e.code );

} );
addEventListener( 'keyup', ( e ) => fly.keys.delete( e.code ) );

function stepFly( dt ) {

	camera.quaternion.setFromEuler( new THREE.Euler( fly.pitch, fly.yaw, 0, 'YXZ' ) );
	const k = fly.keys;
	const v = new THREE.Vector3( ( k.has( 'KeyD' ) ? 1 : 0 ) - ( k.has( 'KeyA' ) ? 1 : 0 ), ( k.has( 'KeyE' ) ? 1 : 0 ) - ( k.has( 'KeyQ' ) ? 1 : 0 ), ( k.has( 'KeyS' ) ? 1 : 0 ) - ( k.has( 'KeyW' ) ? 1 : 0 ) );
	if ( ! v.lengthSq() ) return;
	const speed = ( k.has( 'ShiftLeft' ) || k.has( 'ShiftRight' ) ? 9 : 3 ) * dt;
	camera.position.addScaledVector( new THREE.Vector3( v.x, 0, v.z ).applyQuaternion( camera.quaternion ), speed );
	camera.position.y += v.y * speed;

}

// the flythrough: the camera of tour.html ( src/tour/camera.js ), here in real time
const tour = { cam: null, t: 0 };
function stepTour( dt ) {

	tour.t += dt;
	const c = tour.cam.sample( Math.min( tour.t, TOUR.duration ) );
	camera.position.set( ...c.pos );
	camera.quaternion.setFromEuler( new THREE.Euler( c.pitch, c.yaw, c.roll, 'YXZ' ) );
	camera.fov = c.fov;
	camera.updateProjectionMatrix();
	if ( tour.t >= TOUR.duration ) setMode( 'orbit' );

}

const HELP = {
	fly: 'Drag to look around. W A S D to move, Q and E for down and up, Shift for fast.',
	tour: 'Playing the flythrough. Press Esc or choose Orbit or Fly to stop.',
};

function setMode( m ) {

	mode = m;
	orbit.enabled = m === 'orbit';
	if ( m === 'orbit' ) orbit.target.copy( camera.position ).addScaledVector( new THREE.Vector3( 0, 0, - 1 ).applyQuaternion( camera.quaternion ), 6 );
	else syncFly();
	if ( m === 'tour' ) {

		tour.cam ??= createCamera( TOUR );
		tour.t = 0;

	}

	for ( const k of [ 'orbit', 'fly', 'tour' ] ) $( `mode-${k}` ).classList.toggle( 'on', k === m );
	$( 'help' ).hidden = ! HELP[ m ];
	$( 'help' ).textContent = HELP[ m ] ?? '';

}

addEventListener( 'keydown', ( e ) => {

	if ( e.code === 'Escape' && mode === 'tour' ) setMode( 'orbit' );

} );

// ---- UI -------------------------------------------------------------------------------------
$( 'mode-orbit' ).onclick = () => setMode( 'orbit' );
$( 'mode-fly' ).onclick = () => setMode( 'fly' );
$( 'mode-tour' ).onclick = () => setMode( mode === 'tour' ? 'orbit' : 'tour' );
const toggles = { roof: true, anim: true };
const applyToggles = () => {

	wh.setRoof( toggles.roof );
	for ( const k of Object.keys( toggles ) ) $( k ).classList.toggle( 'on', toggles[ k ] );

};

for ( const k of Object.keys( toggles ) ) $( k ).onclick = () => {

	toggles[ k ] = ! toggles[ k ];
	applyToggles();

};

/** A menu that jumps the camera and then shows its own name again. */
function jumpMenu( id, title, entries, go ) {

	const el = $( id );
	el.append( new Option( title, '' ), ...entries.map( ( [ value, label ] ) => new Option( label, value ) ) );
	el.onchange = () => {

		if ( mode === 'tour' ) setMode( 'orbit' );
		if ( el.value ) go( el.value );
		el.value = '';
		el.blur(); // the fly keys must not type into the menu

	};

}

jumpMenu( 'shot', 'Views', Object.entries( SHOTS ).filter( ( [ , s ] ) => ! s.ortho ).map( ( [ k, s ] ) => [ k, s.label ] ), goShot );
jumpMenu( 'zone', 'Zones', ZONES.map( ( z ) => [ z.id, z.name ] ), ( id ) => {

	const v = wh.zoneView( id );
	setCam( v.pos, v.look, 50 );

} );

function goShot( name ) {

	const s = typeof name === 'string' ? SHOTS[ name ] : name;
	if ( s && ! s.ortho ) setCam( s.pos, s.look, s.fov );

}

// ---- loop -----------------------------------------------------------------------------------
const stats = { frames: 0, acc: 0, fps: 0, calls: 0, tris: 0 };
function resize( w = app.clientWidth || innerWidth, h = app.clientHeight || innerHeight ) {

	renderer.setSize( w, h );
	camera.aspect = w / h;
	camera.updateProjectionMatrix();
	post.setSize( w, h, renderer.getPixelRatio() );

}

addEventListener( 'resize', () => resize() );
resize();

function frame( dt = 0 ) {

	if ( mode === 'fly' ) stepFly( dt );
	else if ( mode === 'tour' ) stepTour( dt );
	else if ( dt ) orbit.update( dt );
	camera.updateMatrixWorld();
	wh.setTime( time );
	renderer.info.reset();
	wh.prepareFrame( camera );
	post.render();
	stats.calls = renderer.info.render.calls;
	stats.tris = renderer.info.render.triangles;

}

const showStats = q.get( 'stats' ) === '1';
$( 'stats' ).hidden = ! showStats;
const timer = new THREE.Timer();
function loop() {

	requestAnimationFrame( loop );
	timer.update();
	const real = timer.getDelta(), dt = Math.min( real, 0.1 ); // a slow frame moves things by 0.1 s at most
	if ( toggles.anim ) time += dt;
	frame( dt );
	if ( ! showStats ) return;
	stats.frames ++;
	stats.acc += real;
	if ( stats.acc > 0.5 ) {

		stats.fps = stats.frames / stats.acc;
		stats.frames = stats.acc = 0;
		$( 'stats' ).textContent = `${stats.fps.toFixed( 1 )} fps   ${stats.calls} draw calls   ${( stats.tris / 1e6 ).toFixed( 2 )} M tris\n${SLOTS.length} pieces placed`;

	}

}

// ---- plan drawing (orthographic, roof off, zones + names + walkways on a 2D canvas) -----------
function planShot( { width = 2400, height = 1560 } = {} ) {

	const L2 = BUILDING.length / 2 + 1.2, W2 = BUILDING.span / 2 + 1.6;
	const sc = Math.min( width / ( 2 * L2 ), height / ( 2 * W2 ) ), hw = width / sc / 2, hh = height / sc / 2;
	const cam = new THREE.OrthographicCamera( - hw, hw, hh, - hh, 0.1, 100 );
	cam.position.set( 0, 40, 0 );
	cam.up.set( 0, 0, - 1 );
	cam.lookAt( 0, 0, 0 );
	wh.setRoof( false );
	const size = renderer.getSize( new THREE.Vector2() ), pr = renderer.getPixelRatio();
	renderer.setPixelRatio( 1 );
	renderer.setSize( width, height, false );
	renderer.shadowMap.needsUpdate = true;
	renderer.render( scene, cam );
	const c = document.createElement( 'canvas' );
	c.width = width;
	c.height = height;
	const g = c.getContext( '2d' );
	g.drawImage( renderer.domElement, 0, 0, width, height );
	renderer.setPixelRatio( pr );
	resize( size.x, size.y );
	wh.setRoof( toggles.roof );
	const px = ( x ) => ( x + hw ) * sc, pz = ( z ) => ( z + hh ) * sc;
	const font = ( w, s ) => ( g.font = `${w} ${s}px "Segoe UI", Arial, sans-serif` );
	for ( const w of WALKWAYS ) {

		const [ x0, x1, z0, z1 ] = w.rect;
		g.fillStyle = 'rgba(90, 200, 255, 0.13)';
		g.fillRect( px( x0 ), pz( z0 ), ( x1 - x0 ) * sc, ( z1 - z0 ) * sc );
		font( 600, 15 );
		g.fillStyle = 'rgba(120, 215, 255, 1)';
		const tall = z1 - z0 > x1 - x0;
		g.save();
		g.translate( px( ( x0 + x1 ) / 2 ), pz( ( z0 + z1 ) / 2 ) );
		if ( tall ) g.rotate( - Math.PI / 2 );
		g.textAlign = 'center';
		g.fillText( `${w.name} ${Math.min( x1 - x0, z1 - z0 ).toFixed( 2 )} m`, 0, 5 );
		g.restore();

	}

	for ( const z of ZONES ) {

		const [ x0, x1, z0, z1 ] = z.rect;
		g.strokeStyle = z.id === 'cardio' ? '#ffb13b' : 'rgba(255,255,255,0.75)';
		g.lineWidth = 2;
		g.setLineDash( z.id === 'cardio' ? [ 12, 7 ] : [] );
		g.strokeRect( px( x0 ), pz( z0 ), ( x1 - x0 ) * sc, ( z1 - z0 ) * sc );
		g.setLineDash( [] );
		font( 700, 16 );
		const label = z.name + ( z.id === 'cardio' ? ' (+3.6 m)' : '' ), tw = g.measureText( label ).width;
		g.fillStyle = 'rgba(170, 14, 22, 0.95)';
		g.fillRect( px( x0 ), pz( z0 ) - 10, tw + 12, 21 );
		g.fillStyle = '#fff';
		g.fillText( label, px( x0 ) + 6, pz( z0 ) + 6 );

	}

	g.textAlign = 'center';
	font( 600, 11 );
	for ( const s of SLOTS ) {

		if ( s.zone === 'overhead' ) continue;
		const name = ( ASSETS[ s.asset ].meta.name ?? s.asset ).split( /[,(]/ )[ 0 ].replace( /^(Plate-loaded|Selectorized|Olympic) /i, '' );
		const words = name.split( ' ' ).slice( 0, 4 ), lines = words.length > 2 ? [ words.slice( 0, 2 ).join( ' ' ), words.slice( 2 ).join( ' ' ) ] : [ words.join( ' ' ) ];
		lines.forEach( ( l, i ) => {

			const y = pz( s.pos[ 1 ] ) + ( i - ( lines.length - 1 ) / 2 ) * 13, tw = g.measureText( l ).width;
			g.fillStyle = 'rgba(8, 9, 11, 0.72)';
			g.fillRect( px( s.pos[ 0 ] ) - tw / 2 - 2, y - 7, tw + 4, 13 );
			g.fillStyle = '#f5f2ec';
			g.fillText( l, px( s.pos[ 0 ] ), y + 4 );

		} );

	}

	g.textAlign = 'left';
	g.fillStyle = 'rgba(8, 9, 11, 0.85)';
	g.fillRect( 14, height - 44, 5 * sc + 520, 32 );
	g.fillStyle = '#fff';
	g.fillRect( 24, height - 30, 5 * sc, 4 );
	font( 600, 15 );
	g.fillText( `5 m    building ${BUILDING.length} x ${BUILDING.span} m, north (-Z) is up, ${SLOTS.length} pieces, ${PLINTHS.length} display plinths`, 34 + 5 * sc, height - 23 );
	return c.toDataURL( 'image/png' );

}

// ---- scripting API ----------------------------------------------------------------------------
applyToggles();
goShot( q.get( 'shot' ) ?? 'hero' );
const gl = renderer.getContext(), px4 = new Uint8Array( 4 );
const sync = () => gl.readPixels( 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px4 );

window.__scene = {
	THREE, wh, scene, renderer, camera, post, frame, setCam, resize,
	shotDef: ( name ) => SHOTS[ name ],
	/** Render the current camera at time t; returns the canvas. */
	renderAt( t ) {

		time = t;
		frame();
		return renderer.domElement;

	},
	/** Render a named still (or { pos, look, fov }) at time t and return a data URL. */
	shot( name, { t = 6.3, type = 'image/png', quality, ...extra } = {} ) {

		if ( name === 'plan' ) return planShot( extra );
		goShot( name );
		time = t;
		frame();
		return renderer.domElement.toDataURL( type, quality );

	},
	/** GPU-synced ms per frame at a still's camera, with time running (movers and shadows update every frame). */
	perf( name, n = 8 ) {

		goShot( name );
		frame();
		sync();
		const t0 = performance.now();
		for ( let i = 0; i < n; i ++ ) {

			time += 1 / 60;
			frame();
			sync();

		}

		const ms = ( performance.now() - t0 ) / n;
		return { ms: + ms.toFixed( 1 ), calls: stats.calls, tris: stats.tris };

	},
	info() {

		const ext = gl.getExtension( 'WEBGL_debug_renderer_info' );
		return {
			renderer: ext ? gl.getParameter( ext.UNMASKED_RENDERER_WEBGL ) : gl.getParameter( gl.RENDERER ),
			size: [ renderer.domElement.width, renderer.domElement.height ], buildMs: wh.buildMs, timings: wh.timings, slots: SLOTS.length, issues: wh.equipment.issues,
			geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length,
		};

	},
	shots: Object.keys( SHOTS ).filter( ( k ) => ! SHOTS[ k ].ortho ),
};

const STEPS = { compile: 'Compiling the shaders', light: 'Working out the light' };
await wh.init( camera, { onStep: ( k ) => step( STEPS[ k ] ) } );
await step( 'Drawing the first picture' );
frame();
$( 'loading' ).classList.add( 'done' );
document.documentElement.dataset.ready = '1';
if ( q.get( 'tour' ) === '1' ) setMode( 'tour' );
if ( q.get( 'hold' ) !== '1' ) loop();
