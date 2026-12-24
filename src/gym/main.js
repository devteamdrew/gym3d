// The page of gym.html?gym=<name>: loads src/gyms/<name>.js, builds the room and the equipment, and lets you look around.
//   ?gym=<name>   which gym; without it the page lists them        ?shot=<name>   start at a named camera shot
//   ?ui=0         no interface        ?pr=1   pixel ratio           ?hold=1        no live loop (tools/render-gym.mjs)
import * as THREE from 'three';
import { ASSETS } from '../assets/index.js';
import { createWarehousePost, createWarehouseRenderer } from '../scene/warehouse/view.js';
import { buildEquipment } from './build.js';
import { createCameras } from './cameras.js';
import { createEditor } from './edit.js';
import { createLight } from './light.js';
import { closest, createPlan } from './plan.js';
import { createRoom } from './room.js';

const GYMS = Object.fromEntries( Object.entries( import.meta.glob( '../gyms/*.js' ) ).map( ( [ k, load ] ) => [ k.slice( 8, - 3 ), load ] ) );
const q = new URLSearchParams( location.search ), $ = ( id ) => document.getElementById( id );
const esc = ( s ) => String( s ).replace( /[&<>]/g, ( c ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;' } )[ c ] );
if ( q.get( 'ui' ) === '0' ) document.body.classList.add( 'noui' );

/** Show a message over the page, and let it be painted before the next long step. */
function say( html ) {

	$( 'message' ).innerHTML = html;
	$( 'message' ).hidden = ! html;
	return new Promise( ( r ) => requestAnimationFrame( () => setTimeout( r ) ) );

}

const problemList = ( list ) => `<ul>${list.map( ( p ) => `<li class="${p.level}"><b>${esc( p.where )}</b> ${esc( p.text )}</li>` ).join( '' )}</ul>`;

async function open( name ) {

	const t0 = performance.now(), timings = { filesMs: Math.round( t0 ) }; // t0 = the page's own files have arrived
	const lap = ( k, from ) => ( timings[ k ] = Math.round( performance.now() - from ) );
	await say( '<h1>Building the gym</h1><p>Shaping the equipment...</p>' );
	const data = ( await GYMS[ name ]() ).default;
	const plan = createPlan( data, ASSETS );
	document.title = `${plan.name} - GYM3D`;

	const renderer = createWarehouseRenderer();
	renderer.setPixelRatio( q.has( 'pr' ) ? Number( q.get( 'pr' ) ) : Math.min( window.devicePixelRatio || 1, 1.5 ) );
	$( 'app' ).appendChild( renderer.domElement );
	const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera( 55, 1, 0.05, 400 );
	const post = createWarehousePost( renderer, scene, camera );

	let t = performance.now();
	const equipment = buildEquipment( plan );
	for ( const text of equipment.issues ) plan.problems.push( { level: 'error', where: 'load', text } );
	const room = createRoom( plan );
	scene.add( room.group, equipment.group );
	lap( 'buildMs', t );
	for ( const p of plan.problems ) console[ p.level === 'error' ? 'error' : 'info' ]( `[gym] ${p.where}: ${p.text}` );

	const light = createLight( renderer, scene, plan, room, equipment );
	const cams = createCameras( camera, renderer.domElement );
	cams.set( plan.shots[ q.get( 'shot' ) ] ?? Object.values( plan.shots )[ 0 ] );
	const resize = () => {

		const w = $( 'app' ).clientWidth, h = $( 'app' ).clientHeight;
		renderer.setSize( w, h );
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		post.setSize( w, h, renderer.getPixelRatio() );

	};

	resize();

	// everything is drawn into render targets: compile for those, in parallel
	await say( `<h1>${esc( plan.name )}</h1><p>Preparing the materials. The first visit takes longest.</p>` );
	t = performance.now();
	const rt = new THREE.WebGLRenderTarget( 4, 4, { type: THREE.HalfFloatType } );
	renderer.setRenderTarget( rt );
	const compiled = renderer.compileAsync( scene, camera );
	renderer.setRenderTarget( null );
	await compiled;
	lap( 'compileMs', t );

	await say( `<h1>${esc( plan.name )}</h1><p>Switching on the lights...</p>` );
	t = performance.now();
	light.bake();
	lap( 'bakeMs', t );

	let time = 0, shadowTime = null, stale = true;
	function frame() {

		camera.updateMatrixWorld();
		equipment.setTime( time );
		if ( light.sun && time !== shadowTime ) renderer.shadowMap.needsUpdate = true;
		shadowTime = time;
		renderer.info.reset();
		post.render();

	}

	frame();
	lap( 'totalMs', t0 );
	await say( '' );

	const editor = createEditor( {
		data, plan, equipment, camera, scene, dom: renderer.domElement,
		onMove( kind, i ) {

			kind.place( i, time );
			shadowTime = null;
			stale = true;
			clearTimeout( rebake );
			rebake = setTimeout( () => {

				light.bake( 64 );
				stale = true;

			}, 900 );

		},
		onSelect( s ) {

			stale = true;
			$( 'picked' ).textContent = s ? `${s.asset}   x ${s.pos[ 0 ]}   z ${s.pos[ 1 ]}   rot ${s.rot}` : 'Click a piece';

		},
	} );
	let rebake = 0;
	const state = { motion: plan.slots.some( ( s ) => s.anim ), edit: false };
	bindUi();

	function bindUi() {

		$( 'name' ).textContent = plan.name;
		$( 'shot' ).innerHTML = Object.entries( plan.shots ).map( ( [ k, s ] ) => `<option value="${esc( k )}">${esc( s.label )}</option>` ).join( '' );
		$( 'shot' ).onchange = () => cams.set( plan.shots[ $( 'shot' ).value ] );
		const show = () => {

			for ( const m of [ 'orbit', 'fly' ] ) $( m ).classList.toggle( 'on', cams.mode === m );
			for ( const k of [ 'motion', 'edit' ] ) $( k ).classList.toggle( 'on', state[ k ] );
			$( 'motion' ).hidden = ! plan.slots.some( ( s ) => s.anim );
			$( 'editor' ).hidden = ! state.edit;
			$( 'help' ).textContent = state.edit ? 'Click a piece. Arrow keys move it 5 cm, R turns it 15 degrees, Shift for bigger steps and the other way round.' : cams.mode === 'fly' ? 'Drag to look. WASD to move, Q and E down and up, Shift fast.' : '';

		};

		for ( const m of [ 'orbit', 'fly' ] ) $( m ).onclick = () => ( cams.setMode( m ), show() );
		for ( const k of [ 'motion', 'edit' ] ) $( k ).onclick = () => {

			state[ k ] = ! state[ k ];
			if ( k === 'edit' ) editor.setOn( state.edit );
			show();

		};

		$( 'copy' ).onclick = async () => {

			const text = editor.layout();
			$( 'layout' ).value = text;
			$( 'layout' ).hidden = false;
			$( 'copy' ).textContent = await navigator.clipboard?.writeText( text ).then( () => 'Copied' ).catch( () => 'Copy it from below' ) ?? 'Copy it from below';
			setTimeout( () => ( $( 'copy' ).textContent = 'Copy layout' ), 2500 );

		};

		const errors = plan.problems.filter( ( p ) => p.level === 'error' );
		$( 'problems' ).hidden = ! errors.length;
		$( 'problems' ).innerHTML = `<b>${errors.length} problem${errors.length > 1 ? 's' : ''} in src/gyms/${esc( name )}.js</b>${problemList( errors )}`;
		editor.setOn( false );
		show();

	}

	addEventListener( 'resize', () => {

		resize();
		stale = true;

	} );
	const timer = new THREE.Timer();
	function loop() {

		requestAnimationFrame( loop );
		timer.update();
		const dt = Math.min( timer.getDelta(), 0.1 );
		if ( state.motion ) time += dt;
		const moved = cams.update( dt );
		if ( ! moved && ! stale && ! state.motion ) return; // nothing changed: leave the GPU alone
		stale = false;
		frame();

	}

	// ---- scripting (tools/render-gym.mjs)
	window.__gym = {
		plan, scene, renderer, camera, equipment, room, light, editor,
		shots: Object.keys( plan.shots ),
		shot( shotName, t1 = 2.4, type = 'image/jpeg', quality = 0.92 ) {

			cams.set( plan.shots[ shotName ] );
			time = t1;
			frame();
			return renderer.domElement.toDataURL( type, quality );

		},
		drawPlan: () => drawPlan( { renderer, scene, room, plan, equipment, resize } ),
		perf( n = 6 ) {

			const gl = renderer.getContext(), px = new Uint8Array( 4 ), sync = () => gl.readPixels( 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px );
			frame();
			sync();
			const s = performance.now();
			for ( let i = 0; i < n; i ++ ) {

				time += 1 / 60;
				frame();
				sync();

			}

			return Math.round( ( performance.now() - s ) / n );

		},
		info() {

			return { name: plan.name, pieces: plan.slots.length, timings, programs: renderer.info.programs.length, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, problems: plan.problems };

		},
	};
	document.documentElement.dataset.ready = '1';
	if ( q.get( 'hold' ) !== '1' ) loop();

}

/** The gym from above, ceiling off, every piece with its number and name: returns a PNG data URL. */
function drawPlan( { renderer, scene, room, plan, equipment, resize } ) {

	const { length, width, height } = plan.room, m = 0.5, S = Math.min( 130, 1800 / ( length + 2 * m ) ), w = Math.round( ( length + 2 * m ) * S ), h = Math.round( ( width + 2 * m ) * S );
	const cam = new THREE.OrthographicCamera( - w / S / 2, w / S / 2, h / S / 2, - h / S / 2, 0.1, 60 ), pr = renderer.getPixelRatio(), hide = [ ...room.shell.children.filter( ( o ) => /^(ceiling|joists|beams|duct|light)/.test( o.name ) ), ...room.mirrors ];
	cam.position.set( 0, height + 10, 0 );
	cam.up.set( 0, 0, - 1 );
	cam.lookAt( 0, 0, 0 );
	hide.forEach( ( o ) => ( o.visible = false ) );
	renderer.setPixelRatio( 1 );
	renderer.setSize( w, h, false );
	renderer.render( scene, cam );
	const c = Object.assign( document.createElement( 'canvas' ), { width: w, height: h } ), g = c.getContext( '2d' );
	g.drawImage( renderer.domElement, 0, 0 );
	hide.forEach( ( o ) => ( o.visible = true ) );
	renderer.setPixelRatio( pr );
	resize();
	const px = ( x, z ) => [ ( x + length / 2 + m ) * S, ( z + width / 2 + m ) * S ];
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.font = '600 13px system-ui, sans-serif';
	for ( const k of equipment.kinds ) k.slots.forEach( ( s, i ) => {

		const b = k.rest.clone().applyMatrix4( k.mats[ i ] ), [ x0, y0 ] = px( b.min.x, b.min.z ), [ x1, y1 ] = px( b.max.x, b.max.z ), [ x, y ] = px( ...s.pos ), text = `${s.index + 1} ${s.asset}`;
		g.strokeStyle = '#ffa22e';
		g.strokeRect( x0, y0, x1 - x0, y1 - y0 );
		const a = s.rot * Math.PI / 180; // a tick on the side the piece faces
		g.beginPath();
		g.moveTo( x, y );
		g.lineTo( x + Math.sin( a ) * 0.45 * S, y + Math.cos( a ) * 0.45 * S );
		g.stroke();
		g.fillStyle = 'rgba( 10, 11, 12, 0.78 )';
		const tw = g.measureText( text ).width;
		g.fillRect( x - tw / 2 - 4, y - 9, tw + 8, 18 );
		g.fillStyle = '#fff';
		g.fillText( text, x, y + 1 );

	} );
	g.fillStyle = '#fff';
	g.fillText( `${plan.name}: ${length} x ${width} m, north is up. x runs right, z runs down, 0, 0 is the middle.`, w / 2, 16 );
	return c.toDataURL( 'image/png' );

}

// ---------------------------------------------------------------------------------------------- start
const want = q.get( 'gym' ), names = Object.keys( GYMS ).sort();
if ( want in GYMS ) open( want ).catch( ( e ) => {

	console.error( e );
	say( `<h1>This gym could not be built</h1><p>${esc( e.message )}</p><p>Run <code>npm run check:gym -- ${esc( want )}</code> for the full list.</p>` );

} );
else say( `<h1>${want ? `There is no gym "${esc( want )}"` : 'Choose a gym'}</h1>${want && names.length ? `<p>Did you mean ${esc( closest( want, names ) )}?</p>` : ''}<ul class="gyms">${names.map( ( n ) => `<li><a href="?gym=${esc( n )}">${esc( n )}</a></li>` ).join( '' )}</ul><p>Make your own with <code>npm run new-gym -- my-gym</code></p>` );
