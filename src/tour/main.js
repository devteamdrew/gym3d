// Tour render page (tour.html). No UI and no clock: tools/render-tour.mjs asks for frames by number.
//   await window.__tour.load( { width, height, samples, msaa, ao, burn } )  -> info
//   await window.__tour.send( n )      render frame n and POST its raw RGBA to /__frame
//   window.__tour.*                    used by tools/tour-*.mjs
import * as THREE from 'three';
import { createWarehouse } from '../scene/warehouse/index.js';
import { createWarehouseRenderer, createWarehousePost } from '../scene/warehouse/view.js';
import { SLOTS } from '../scene/warehouse/layout.js';
import { FILM } from '../scene/warehouse/route.js';
import { ASSETS } from '../assets/index.js';
import { createCamera } from './camera.js';
import { createEngine, FPS } from './engine.js';
import { drawOverlay } from './titles.js';
import { walk } from './coverage.js';
import { createSweep } from './sweep.js';

const renderer = createWarehouseRenderer();
document.body.appendChild( renderer.domElement );
const scene = new THREE.Scene();
// near plane 0.12 m: the path keeps 0.35 m clear, and a farther near plane means less depth fighting far away
const camera = new THREE.PerspectiveCamera( 50, 16 / 9, 0.12, 3000 );
camera.rotation.order = 'YXZ';

let wh = null, eng = null, cam = null, opt = {}, over = null, sweep = null;
const poseMachines = ( t ) => { wh.setTime( t ); sweep?.setTime( t ); };

function poseCamera( t ) {

	const c = cam.sample( t );
	camera.position.set( ...c.pos );
	camera.rotation.set( c.pitch, c.yaw, c.roll );
	if ( camera.fov !== c.fov ) { camera.fov = c.fov; camera.updateProjectionMatrix(); }
	camera.updateMatrixWorld();

}

/** One sub-frame: camera and machines at t. Shadow maps are redrawn once per frame, with the first (mid-shutter) sub-frame. */
let shadowsOn = true;
function pose( t, i ) {

	poseMachines( t );
	poseCamera( t );
	wh.applyExposure();
	renderer.shadowMap.needsUpdate = i === 0 && shadowsOn;
	// mirror and floor reflections: drawn for every sub-frame ( reflect: 'sub' ) or once per frame ( 'frame' )
	if ( i === 0 || opt.reflect === 'sub' ) wh.prepareFrame( camera );

}

function overlayFor( n ) {

	const o = over, r = drawOverlay( o.ctx, n / FPS, { items: opt.titles === false ? [] : FILM.titles( info() ), burn: opt.burn, frame: n, W: eng.width, H: eng.height } );
	if ( r.empty ) return null;
	if ( r.key !== o.key ) { r.draw(); o.tex.needsUpdate = true; o.key = r.key; }
	return o.tex;

}

function render( n ) {

	renderer.info.reset();
	eng.frame( n, pose, overlayFor( n ) );

}

const info = () => ( {
	frames: Math.round( FILM.duration * FPS ), fps: FPS, seconds: FILM.duration, pieces: Object.keys( ASSETS ).filter( ( k ) => ! k.startsWith( '_' ) ).length, slots: SLOTS.length,
	size: eng ? [ eng.width, eng.height ] : null, samples: eng?.samples, issues: wh?.equipment?.issues ?? [], buildMs: wh?.buildMs, timings: wh?.timings,
} );

/** Share of dead black pixels in frame n: near 0 in this gym, more than half when a bad value got into the baked light. */
function deadShare( n ) {

	render( n );
	const px = eng.read();
	let k = 0;
	for ( let i = 0; i < px.length; i += 4 ) if ( px[ i ] < 3 && px[ i + 1 ] < 3 && px[ i + 2 ] < 3 ) k ++;
	return k * 4 / px.length;

}

window.__tour = {
	THREE, renderer, scene, camera, FILM, SLOTS, FPS,
	get wh() { return wh; }, get eng() { return eng; }, get cam() { return cam; },
	info,
	assets: Object.keys( ASSETS ).filter( ( k ) => ! k.startsWith( '_' ) ),
	async load( o = {} ) {

		document.getElementById( 'note' )?.remove();
		opt = { width: 1920, height: 1080, samples: 8, msaa: 4, ao: true, reflect: 'frame', ...o };
		const say = ( m ) => console.log( `[tour] ${m}` );
		say( 'building the scene' );
		wh = createWarehouse( renderer, scene );
		if ( FILM.sweep ) {

			sweep = createSweep( wh, FILM.sweep );
			for ( const i of sweep.issues ) console.error( `[sweep] ${i}` );
			say( `colour change on ${sweep.materials} materials` );

		}

		cam = createCamera( FILM );
		if ( opt.probe ) { poseCamera( 0 ); poseMachines( 0 ); return info(); } // coverage only: flat colours, so no light bake and no compile
		eng = createEngine( { renderer, scene, camera, makePost: createWarehousePost, ...opt } );
		const c = document.createElement( 'canvas' );
		c.width = opt.width;
		c.height = opt.height;
		const tex = new THREE.CanvasTexture( c );
		tex.premultiplyAlpha = true;
		tex.generateMipmaps = false;
		tex.minFilter = THREE.LinearFilter;
		over = { ctx: c.getContext( '2d' ), tex, key: null };
		poseCamera( 0 );
		poseMachines( 0 );
		say( `built in ${wh.buildMs} ms; compiling` );
		await wh.init( camera );
		say( `init ${JSON.stringify( wh.timings )}; first frames` );
		render( 0 );
		eng.read();
		render( 0 );
		eng.read();
		say( `${renderer.info.programs.length} programs` );
		for ( const n of [ 240, 2520 ] ) { const k = deadShare( n ); if ( k > 0.05 ) throw new Error( `frame ${n} is ${( k * 100 ).toFixed( 0 )} % black: the light bake is broken, not rendering` ); }
		return info();

	},
	render,
	setReflect( m ) { opt.reflect = m; },
	poseAt( t ) { poseMachines( t ); poseCamera( t ); scene.updateMatrixWorld(); },
	coverage( o ) { return walk( this, { ...o, say: ( m ) => console.log( `[tour] ${m}` ) } ); },
	setSamples( k ) { eng.setSamples( k ); },
	setShadows( on ) { shadowsOn = on; },
	async send( n ) {

		render( n );
		const px = await eng.readAsync();
		const r = await fetch( `/__frame?n=${n}`, { method: 'POST', body: px } );
		if ( ! r.ok ) throw new Error( `frame ${n}: ${await r.text()}` );

	},
	/** PNG data URL of frame n (stills and checks). */
	still( n ) {

		render( n );
		const { width: w, height: h } = eng, px = eng.read(), c = document.createElement( 'canvas' );
		c.width = w;
		c.height = h;
		const g = c.getContext( '2d' ), im = g.createImageData( w, h );
		for ( let y = 0; y < h; y ++ ) im.data.set( px.subarray( ( h - 1 - y ) * w * 4, ( h - y ) * w * 4 ), y * w * 4 );
		g.putImageData( im, 0, 0 );
		return c.toDataURL( 'image/png' );

	},
	/** ms per frame, GPU-synced by the read-back. */
	time( frames ) {

		const t0 = performance.now();
		for ( const n of frames ) { render( n ); eng.read(); }
		const ms = ( performance.now() - t0 ) / frames.length;
		return { ms: Math.round( ms ), calls: renderer.info.render.calls, tris: renderer.info.render.triangles };

	},
};
document.documentElement.dataset.ready = '1';
