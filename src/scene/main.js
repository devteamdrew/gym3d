// Warehouse scene page (scene.html): renderer + post chain (reused from src/core/post.js, set up
// like src/core/viewer.js), orbit and fly cameras, zone jumps, placeholder / label / roof toggles,
// the route player and a scripting API (window.__scene).
// URL: ?ui=0 hides the UI, &shot=<name> starts on a named still, &pr=<pixelRatio>
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createPost } from '../core/post.js';
import { createWarehouse, ZONES, SHOTS, ROUTE, createRoutePlayer, BUILDING } from './warehouse/index.js';
import { SLOTS } from './warehouse/layout.js';
import { CATALOGUE_BY_ID } from './warehouse/catalogue.js';

const q = new URLSearchParams( location.search );
if ( q.get( 'ui' ) === '0' ) document.body.classList.add( 'noui' );

const app = document.getElementById( 'app' );
const renderer = new THREE.WebGLRenderer( { antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false } );
renderer.setPixelRatio( q.has( 'pr' ) ? Number( q.get( 'pr' ) ) : Math.min( window.devicePixelRatio || 1, 2 ) );
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // static scene: shadows refresh on demand
renderer.info.autoReset = false;
app.appendChild( renderer.domElement );

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2( 0xb9c4cc, 0.0016 );
const camera = new THREE.PerspectiveCamera( 50, 1, 0.05, 3000 );
const post = createPost( renderer, scene, camera );
post.setAO( { radius: 0.55, distanceExponent: 1.6, thickness: 1.4, scale: 1.15, samples: 16, distanceFallOff: 1.0 } );

const wh = createWarehouse( renderer, scene );
const route = createRoutePlayer( ROUTE );

// GTAO renders its own depth/normal pass of the whole scene: transparent volumes, glass, lines and
// sprites (whose override-material quads are not billboarded) must not occlude in it.
{

	const gtao = post.passes.gtao;
	const aoSkip = [];
	scene.traverse( ( o ) => {

		const m = o.material;
		if ( o.isSprite || o.isLine || o.isPoints || ( m && ! Array.isArray( m ) && m.transparent ) ) aoSkip.push( o );

	} );
	const render = gtao.render.bind( gtao );
	gtao.render = ( ...args ) => {

		const was = aoSkip.map( ( o ) => o.visible );
		for ( const o of aoSkip ) o.visible = false;
		render( ...args );
		aoSkip.forEach( ( o, i ) => ( o.visible = was[ i ] ) );

	};

}

// exposure: interior preset, eased down outdoors (daylight is ~1.5 stops brighter than inside)
let exposureMul = 1;
function autoExposure() {

	const p = camera.position, L2 = BUILDING.length / 2, W2 = BUILDING.span / 2;
	const out = Math.max( THREE.MathUtils.smoothstep( Math.abs( p.z ), W2 - 0.3, W2 + 4 ), THREE.MathUtils.smoothstep( Math.abs( p.x ), L2 - 0.3, L2 + 4 ) );
	renderer.toneMappingExposure = wh.lighting.preset.exposure * THREE.MathUtils.lerp( 1, 0.42, out ) * exposureMul;

}

// ---- cameras --------------------------------------------------------------------------------
const orbit = new OrbitControls( camera, renderer.domElement );
orbit.enableDamping = true;
orbit.dampingFactor = 0.08;
orbit.maxDistance = 200;
let mode = 'orbit';
let playing = null; // { t }

function setCam( pos, look, fov ) {

	camera.position.set( ...( pos.isVector3 ? pos.toArray() : pos ) );
	const t = look.isVector3 ? look : new THREE.Vector3( ...look );
	camera.lookAt( t );
	orbit.target.copy( t );
	if ( fov ) camera.fov = fov;
	camera.updateProjectionMatrix();
	syncFly();

}

// fly: yaw/pitch from the current camera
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

	if ( e.target.tagName === 'SELECT' ) return;
	fly.keys.add( e.code );

} );
addEventListener( 'keyup', ( e ) => fly.keys.delete( e.code ) );

function stepFly( dt ) {

	camera.quaternion.setFromEuler( new THREE.Euler( fly.pitch, fly.yaw, 0, 'YXZ' ) );
	const k = fly.keys;
	const v = new THREE.Vector3( ( k.has( 'KeyD' ) ? 1 : 0 ) - ( k.has( 'KeyA' ) ? 1 : 0 ), ( k.has( 'KeyE' ) ? 1 : 0 ) - ( k.has( 'KeyQ' ) ? 1 : 0 ), ( k.has( 'KeyS' ) ? 1 : 0 ) - ( k.has( 'KeyW' ) ? 1 : 0 ) );
	if ( v.lengthSq() ) {

		const speed = ( k.has( 'ShiftLeft' ) || k.has( 'ShiftRight' ) ? 9 : 3 ) * dt;
		const fwd = new THREE.Vector3( 0, 0, v.z ).applyQuaternion( camera.quaternion );
		const right = new THREE.Vector3( v.x, 0, 0 ).applyQuaternion( camera.quaternion );
		camera.position.addScaledVector( fwd, speed ).addScaledVector( right, speed );
		camera.position.y += v.y * speed;

	}

}

function setMode( m ) {

	mode = m;
	orbit.enabled = m === 'orbit';
	if ( m === 'orbit' ) {

		const d = new THREE.Vector3( 0, 0, - 1 ).applyQuaternion( camera.quaternion );
		orbit.target.copy( camera.position ).addScaledVector( d, 6 );

	} else syncFly();
	document.getElementById( 'mode-orbit' ).classList.toggle( 'on', m === 'orbit' );
	document.getElementById( 'mode-fly' ).classList.toggle( 'on', m === 'fly' );

}

// ---- UI -------------------------------------------------------------------------------------
const $ = ( id ) => document.getElementById( id );
$( 'mode-orbit' ).onclick = () => setMode( 'orbit' );
$( 'mode-fly' ).onclick = () => setMode( 'fly' );
$( 'route' ).onclick = () => {

	playing = playing ? null : { t: 0 };
	$( 'route' ).classList.toggle( 'on', !! playing );
	$( 'route' ).textContent = playing ? 'Stop route' : 'Play draft route';
	if ( ! playing ) setMode( mode );

};

const toggles = { ph: true, labels: true, roof: true, anim: true };
const applyToggles = () => {

	wh.setPlaceholders( toggles.ph );
	wh.setLabels( toggles.labels );
	wh.setRoof( toggles.roof );
	wh.setAnimate( toggles.anim );
	for ( const k of Object.keys( toggles ) ) $( k ).classList.toggle( 'on', toggles[ k ] );

};

for ( const k of Object.keys( toggles ) ) $( k ).onclick = () => {

	toggles[ k ] = ! toggles[ k ];
	applyToggles();

};

const shotSel = $( 'shot' );
shotSel.innerHTML = '<option value="">Stills...</option>' + Object.entries( SHOTS ).filter( ( [ , s ] ) => ! s.ortho ).map( ( [ k, s ] ) => `<option value="${k}">${s.label}</option>` ).join( '' );
shotSel.onchange = () => {

	if ( shotSel.value ) goShot( shotSel.value );
	shotSel.value = '';

};

for ( const z of ZONES ) {

	const b = document.createElement( 'button' );
	b.textContent = z.name;
	b.onclick = () => {

		const v = wh.zoneView( z.id );
		playing = null;
		setCam( v.pos, v.look, 50 );

	};

	$( 'zones' ).appendChild( b );

}

function goShot( name ) {

	const s = SHOTS[ name ];
	if ( ! s || s.ortho ) return;
	playing = null;
	setCam( s.pos, s.look, s.fov );
	exposureMul = s.exposure ?? 1;
	if ( s.pull !== undefined ) {

		toggles.anim = false;
		applyToggles();
		wh.setPose( 'pull', s.pull );

	}

}

// ---- stats ----------------------------------------------------------------------------------
const stats = { frames: 0, acc: 0, fps: 0, calls: 0, tris: 0 };
function showStats() {

	$( 'stats' ).textContent = `${stats.fps.toFixed( 0 )} fps   ${stats.calls} draw calls   ${( stats.tris / 1e6 ).toFixed( 2 )} M tris\nplaced ${wh.equipment.report.reduce( ( a, r ) => a + ( r.count ?? 0 ), 0 )} real, ${wh.equipment.missing.length} placeholders`;

}

// ---- loop -----------------------------------------------------------------------------------
function resize() {

	const w = app.clientWidth || innerWidth, h = app.clientHeight || innerHeight;
	renderer.setSize( w, h );
	camera.aspect = w / h;
	camera.updateProjectionMatrix();
	post.setSize( w, h, renderer.getPixelRatio() );

}

addEventListener( 'resize', resize );
resize();

const timer = new THREE.Timer();
const tmpP = new THREE.Vector3(), tmpL = new THREE.Vector3();
function frame( dt ) {

	if ( playing ) {

		playing.t += dt;
		if ( playing.t > route.duration ) playing.t = 0;
		route.sample( playing.t, tmpP, tmpL );
		camera.position.copy( tmpP );
		camera.lookAt( tmpL );

	} else if ( mode === 'fly' ) stepFly( dt );
	else orbit.update( dt );
	wh.update( dt );
	autoExposure();
	renderer.info.reset();
	post.render();
	stats.calls = renderer.info.render.calls;
	stats.tris = renderer.info.render.triangles;

}

function loop() {

	requestAnimationFrame( loop );
	timer.update();
	const dt = Math.min( timer.getDelta(), 0.1 );
	frame( dt );
	stats.frames ++;
	stats.acc += dt;
	if ( stats.acc > 0.5 ) {

		stats.fps = stats.frames / stats.acc;
		stats.frames = 0;
		stats.acc = 0;
		showStats();

	}

}

// ---- plan drawing (orthographic, roof off, labels + zones on a 2D canvas) ---------------------
function planShot( { width = 2400, height = 1500 } = {} ) {

	const L2 = BUILDING.length / 2 + 2, W2 = BUILDING.span / 2 + 2;
	const ar = width / height;
	let hw = L2, hh = L2 / ar;
	if ( hh < W2 ) {

		hh = W2;
		hw = W2 * ar;

	}

	const cam = new THREE.OrthographicCamera( - hw, hw, hh, - hh, 0.1, 100 );
	cam.position.set( 0, 40, 0 );
	cam.up.set( 0, 0, - 1 );
	cam.lookAt( 0, 0, 0 );
	const prev = { ph: toggles.ph, labels: toggles.labels, roof: toggles.roof };
	wh.setRoof( false );
	wh.setLabels( false );
	wh.setPlaceholders( true );
	const size = renderer.getSize( new THREE.Vector2() );
	const pr = renderer.getPixelRatio();
	renderer.setPixelRatio( 1 );
	renderer.setSize( width * 2, height * 2, false );
	renderer.shadowMap.needsUpdate = true;
	const exp = renderer.toneMappingExposure;
	renderer.toneMappingExposure = exp * 1.1;
	renderer.render( scene, cam );
	renderer.toneMappingExposure = exp;
	const c = document.createElement( 'canvas' );
	c.width = width;
	c.height = height;
	const g = c.getContext( '2d' );
	g.imageSmoothingQuality = 'high';
	g.drawImage( renderer.domElement, 0, 0, width, height );
	renderer.setPixelRatio( pr );
	renderer.setSize( size.x, size.y, false );
	resize();
	wh.setRoof( prev.roof );
	wh.setLabels( prev.labels );
	wh.setPlaceholders( prev.ph );
	renderer.shadowMap.needsUpdate = true;
	// world -> canvas
	const px = ( x ) => ( ( x + hw ) / ( 2 * hw ) ) * width, pz = ( z ) => ( ( z + hh ) / ( 2 * hh ) ) * height;
	const sc = width / ( 2 * hw );
	g.lineJoin = 'round';
	const COLORS = { functional: '#e3a16b', turf: '#7fc36b', 'rack-row': '#e8e4da', cable: '#8fb8e8', benches: '#d9cfb8', 'plate-loaded': '#e6c27a', selectorized: '#8fb8e8', 'free-weights': '#cfd3d8', legs: '#e6c27a', 'selectorized-legs': '#8fb8e8', conditioning: '#e3a16b', stretch: '#b9a6d9', cardio: '#86d3b0', reception: '#a9a9a9' };
	for ( const z of ZONES ) {

		const [ x0, x1, z0, z1 ] = z.rect;
		g.strokeStyle = COLORS[ z.id ] ?? '#fff';
		g.lineWidth = 3;
		g.setLineDash( z.id === 'cardio' ? [ 14, 8 ] : [] );
		g.strokeRect( px( x0 ), pz( z0 ), ( x1 - x0 ) * sc, ( z1 - z0 ) * sc );
		g.setLineDash( [] );
		const label = z.name + ( z.id === 'cardio' ? ' (+3.6 m)' : '' );
		g.font = '700 20px ui-sans-serif, system-ui, "Segoe UI", Arial, sans-serif';
		const tw = g.measureText( label ).width;
		g.fillStyle = 'rgba(12,13,15,0.82)';
		g.fillRect( px( x0 ) + 4, pz( z0 ) + 4, tw + 16, 30 );
		g.fillStyle = COLORS[ z.id ] ?? '#fff';
		g.fillText( label, px( x0 ) + 12, pz( z0 ) + 26 );

	}

	// slot numbers on placeholders and real assets
	g.font = '600 12px ui-sans-serif, system-ui, sans-serif';
	g.textAlign = 'center';
	for ( const s of SLOTS ) {

		if ( s.zone === 'overhead' ) continue;
		const e = CATALOGUE_BY_ID[ s.asset ];
		const short = ( e?.name ?? s.asset ).replace( /^(Selectorized|Plate-loaded|Iso-lateral) /i, '' ).split( ' ' ).slice( 0, 3 ).join( ' ' );
		g.fillStyle = 'rgba(10,10,12,0.7)';
		const tw = g.measureText( short ).width;
		g.fillRect( px( s.pos[ 0 ] ) - tw / 2 - 3, pz( s.pos[ 1 ] ) - 8, tw + 6, 15 );
		g.fillStyle = '#f2efe8';
		g.fillText( short, px( s.pos[ 0 ] ), pz( s.pos[ 1 ] ) + 4 );

	}

	g.textAlign = 'left';
	// route
	g.strokeStyle = 'rgba(255, 90, 70, 0.9)';
	g.lineWidth = 3;
	g.setLineDash( [ 10, 7 ] );
	g.beginPath();
	route.points( 300 ).forEach( ( p, i ) => ( i ? g.lineTo( px( p.x ), pz( p.z ) ) : g.moveTo( px( p.x ), pz( p.z ) ) ) );
	g.stroke();
	g.setLineDash( [] );
	g.fillStyle = 'rgba(255, 90, 70, 1)';
	for ( const k of ROUTE ) {

		g.beginPath();
		g.arc( px( k.pos[ 0 ] ), pz( k.pos[ 2 ] ), 5, 0, Math.PI * 2 );
		g.fill();

	}

	// scale bar + north
	g.fillStyle = 'rgba(12,13,15,0.85)';
	g.fillRect( 16, height - 58, 10 * sc + 360, 42 );
	g.strokeStyle = '#eee';
	g.lineWidth = 3;
	g.beginPath();
	g.moveTo( 28, height - 30 );
	g.lineTo( 28 + 10 * sc, height - 30 );
	g.stroke();
	g.fillStyle = '#eee';
	g.font = '600 15px ui-sans-serif, system-ui, sans-serif';
	g.fillText( `10 m    building ${BUILDING.length} x ${BUILDING.span} m    N up`, 36 + 10 * sc, height - 25 );
	return c.toDataURL( 'image/png' );

}

// ---- scripting API ----------------------------------------------------------------------------
applyToggles();
setCam( SHOTS.hero.pos, SHOTS.hero.look, SHOTS.hero.fov );
if ( q.get( 'shot' ) ) goShot( q.get( 'shot' ) );

async function compile() {

	renderer.shadowMap.needsUpdate = true;
	await renderer.compileAsync( scene, camera );

}

window.__scene = {
	wh, scene, renderer, camera, post, route,
	async setup( { placeholders = true, labels = true, roof = true, anim = false } = {} ) {

		Object.assign( toggles, { ph: placeholders, labels, roof, anim } );
		applyToggles();
		await compile();
		return this.info();

	},
	/** Render a named still (or { pos, look, fov }) and return a PNG data URL. */
	shot( name, extra = {} ) {

		if ( name === 'plan' ) return planShot( extra );
		const s = typeof name === 'string' ? SHOTS[ name ] : name;
		playing = null;
		setCam( s.pos, s.look, s.fov );
		exposureMul = s.exposure ?? 1;
		if ( s.pull !== undefined ) wh.setPose( 'pull', s.pull );
		renderer.shadowMap.needsUpdate = true;
		frame( 0 );
		frame( 0 );
		return renderer.domElement.toDataURL( 'image/png' );

	},
	routeFrame( t ) {

		route.sample( t, tmpP, tmpL );
		setCam( tmpP, tmpL, 50 );
		frame( 0 );
		return renderer.domElement.toDataURL( 'image/jpeg', 0.9 );

	},
	/** Time n frames of the full post chain (GPU-synced); returns ms / frame, fps, draw calls, triangles. */
	perf( n = 60, shotName = 'hero' ) {

		const s = SHOTS[ shotName ];
		setCam( s.pos, s.look, s.fov );
		frame( 0 );
		const gl = renderer.getContext();
		const px = new Uint8Array( 4 );
		gl.readPixels( 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px );
		const t0 = performance.now();
		for ( let i = 0; i < n; i ++ ) frame( 1 / 60 );
		gl.readPixels( 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px );
		const ms = ( performance.now() - t0 ) / n;
		// scene-only draw calls (one forward pass, no post)
		renderer.info.reset();
		renderer.render( scene, camera );
		const sceneCalls = renderer.info.render.calls, sceneTris = renderer.info.render.triangles;
		frame( 0 );
		return { ms: + ms.toFixed( 2 ), fps: + ( 1000 / ms ).toFixed( 1 ), calls: stats.calls, tris: stats.tris, sceneCalls, sceneTris, shadowUpdates: 'static (on demand)' };

	},
	info() {

		const gl = renderer.getContext();
		const ext = gl.getExtension( 'WEBGL_debug_renderer_info' );
		return {
			renderer: ext ? gl.getParameter( ext.UNMASKED_RENDERER_WEBGL ) : gl.getParameter( gl.RENDERER ),
			size: [ renderer.domElement.width, renderer.domElement.height ],
			buildMs: wh.buildMs, timings: wh.timings, equipment: wh.equipment.report, placeholders: wh.equipment.missing.length,
			geometries: renderer.info.memory.geometries, programs: renderer.info.programs?.length,
		};

	},
	shots: Object.keys( SHOTS ),
};

( async () => {

	await wh.init( camera );
	await compile();
	frame( 0 );
	frame( 0 );
	document.documentElement.dataset.ready = '1';
	loop();

} )();
