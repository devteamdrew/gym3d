// Render environments: "studio" (pale infinity cove for catalogue shots) and
// "gym" (rubber tile floor, dim room with wall and overhead lights).
// Both ground the asset with a contact shadow (see createContactShadow).
// Each preset = a stage (meshes + key/fill/rim lights) + a PMREM environment
// built from an emissive light-box scene, so reflections show real softboxes.
import * as THREE from 'three';
import { revolveProfile } from '../geometry/lathe.js';
import { createGymFloorMaterial } from '../materials/floor.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

const deg = THREE.MathUtils.degToRad;
const dirFrom = ( azimuthDeg, elevationDeg ) => {

	// azimuth 0 = from the front (+Z), positive toward +X (camera-right)
	const a = deg( azimuthDeg ), e = deg( elevationDeg );
	return new THREE.Vector3( Math.sin( a ) * Math.cos( e ), Math.sin( e ), Math.cos( a ) * Math.cos( e ) );

};

export const ENV_PRESETS = {
	studio: {
		label: 'Studio',
		exposure: 1.0,
		envIntensity: 1.0,
		stageEnv: 0.22,
		background: 0x8f9193,
		cove: 0x9a9c9e,
		coveGlow: 0x1c1d1e, // emissive floor so the cyc stays a clean pale grey away from the key
		// large soft key from high front-left; its shadow is kept light (the contact shadow grounds the asset)
		key: { color: 0xfff6ec, intensity: 2.6, az: - 38, el: 62, softness: 0.05, spread: 1.5, penumbra: 0.95, shadowIntensity: 0.7 },
		fill: { color: 0xe6edff, intensity: 0.35, az: 70, el: 20 },
		rim: { color: 0xffffff, intensity: 2.4, az: 150, el: 28 },
		kicker: { color: 0xffffff, intensity: 1.8, az: - 150, el: 24 }, // second rim from behind-left
		contact: { opacity: 0.95, height: 0.4, blur: 0.05, core: 0.02, tight: 0.95, wide: 2.8 },
		ao: { radius: 0.35, distanceExponent: 1.4, thickness: 0.25, scale: 1.0, blend: 1.0 },
	},
	gym: {
		label: 'Gym floor',
		exposure: 1.0,
		envIntensity: 1.0,
		stageEnv: 0.3,
		background: 0x15171a,
		fog: [ 12, 30 ],
		room: { radius: 8.5, height: 4.6, wall: 0x4c5056, lights: true },
		key: { color: 0xfff3e2, intensity: 3.2, az: - 12, el: 72, softness: 0.04, spread: 1.6, penumbra: 0.9, shadowIntensity: 0.6 },
		fill: { color: 0xc9d6ff, intensity: 0.3, az: 80, el: 15 },
		rim: { color: 0xd7e4ff, intensity: 2.8, az: 160, el: 26 },
		kicker: { color: 0xfff1e0, intensity: 1.6, az: - 140, el: 20 },
		contact: { opacity: 0.92, height: 0.4, blur: 0.05, core: 0.02, tight: 0.95, wide: 2.6 },
		ao: { radius: 0.35, distanceExponent: 1.4, thickness: 0.25, scale: 1.1, blend: 1.0 },
	},
};

// ---------------------------------------------------------------------------
// PMREM light-box scenes (radiance values are linear; > 1 = emitter)

function emitter( w, h, intensity, color = 0xffffff ) {

	const m = new THREE.MeshBasicMaterial( { color: new THREE.Color( color ).multiplyScalar( intensity ), side: THREE.DoubleSide } );
	return new THREE.Mesh( new THREE.PlaneGeometry( w, h ), m );

}

function place( mesh, pos, target = [ 0, 1, 0 ] ) {

	mesh.position.set( ...pos );
	mesh.lookAt( ...target );
	return mesh;

}

function room( size, wall, floor, ceiling ) {

	const g = new THREE.BoxGeometry( ...size );
	const mats = [ wall, wall, ceiling, floor, wall, wall ].map( ( c ) => new THREE.MeshBasicMaterial( { color: new THREE.Color().setScalar( c ), side: THREE.BackSide } ) );
	const m = new THREE.Mesh( g, mats );
	m.position.y = size[ 1 ] / 2;
	return m;

}

function studioEnvScene() {

	const s = new THREE.Scene();
	s.add( room( [ 24, 12, 24 ], 0.45, 0.2, 0.45 ) );
	s.add( place( emitter( 5, 3.5, 9 ), [ - 5.5, 6.5, 6 ] ) ); // key softbox
	s.add( place( emitter( 7, 4, 2.6 ), [ 2.5, 2.6, 10 ] ) ); // big frontal scrim: sheen on faces toward camera
	s.add( place( emitter( 1.2, 7, 6 ), [ - 9, 3.5, 2 ] ) ); // left strip: edge highlights
	s.add( place( emitter( 1.2, 7, 6 ), [ 9, 3.5, - 1 ] ) ); // right strip
	s.add( place( emitter( 7, 7, 3.5 ), [ 0, 11.5, 0 ], [ 0, 0, 0 ] ) ); // overhead scrim
	s.add( place( emitter( 3, 5, 2.2, 0xe8efff ), [ 8, 3.5, 4 ] ) ); // fill
	s.add( place( emitter( 0.8, 6, 10 ), [ - 6, 4, - 7 ] ) ); // rim strips
	s.add( place( emitter( 0.8, 6, 10 ), [ 6, 4, - 7 ] ) );
	s.add( place( emitter( 0.6, 7, 9 ), [ - 8, 3.8, 6.5 ] ) ); // front-side strips: a long vertical line down every upright
	s.add( place( emitter( 0.6, 7, 7 ), [ 8.5, 3.8, 5 ] ) );
	s.add( place( emitter( 10, 1.2, 1.2 ), [ 0, 0.8, 9 ] ) ); // low bounce card
	return s;

}

function gymEnvScene() {

	const s = new THREE.Scene();
	s.add( room( [ 32, 6, 32 ], 0.2, 0.05, 0.12 ) ); // floor 0.05: the rubber tiles as metals see them
	// soft light bands high on all four walls (bounce off pale upper walls)
	for ( let k = 0; k < 4; k ++ ) {

		const band = emitter( 30, 2.4, 2.2, 0xf2ece4 );
		const a = ( k * Math.PI ) / 2;
		band.position.set( Math.sin( a ) * 15.9, 3.3, Math.cos( a ) * 15.9 );
		band.lookAt( 0, 3.3, 0 );
		s.add( band );

	}

	for ( let x = - 9; x <= 9; x += 3 ) for ( const z of [ - 6, - 1, 4 ] ) {

		const strip = emitter( 0.22, 3.6, 14, 0xfff4e6 );
		strip.rotation.x = Math.PI / 2;
		strip.position.set( x, 5.95, z );
		s.add( strip );

	}

	s.add( place( emitter( 12, 2.5, 0.6, 0xbfd0ff ), [ 0, 2.5, - 15.5 ], [ 0, 2.5, 0 ] ) ); // far window glow
	return s;

}

// ---------------------------------------------------------------------------
// stages

function studioStage( p ) {

	const g = new THREE.Group();
	g.name = 'studio-stage';
	// infinity cove all round: floor radius 10 m, 4 m fillet, walls to 14 m
	const prof = [ [ 0, 0 ] ];
	const R0 = 10, F = 4;
	for ( let i = 0; i <= 16; i ++ ) {

		const a = ( i / 16 ) * Math.PI / 2;
		prof.push( [ R0 + F * Math.sin( a ), F - F * Math.cos( a ) ] );

	}

	prof.push( [ R0 + F, 14 ] );
	const geo = revolveProfile( prof, { segments: 96, flip: true, creaseAngle: 80 } );
	const mat = new THREE.MeshStandardMaterial( { color: p.cove ?? 0x8e8f91, emissive: p.coveGlow ?? 0x000000, roughness: 0.92, metalness: 0, name: 'studio-cove' } );
	const cove = new THREE.Mesh( geo, mat );
	cove.name = 'cove';
	cove.receiveShadow = true;
	g.add( cove );
	return g;

}

function gymStage( p ) {

	const g = new THREE.Group();
	g.name = 'gym-stage';
	const geo = new THREE.PlaneGeometry( 60, 60, 1, 1 );
	geo.rotateX( - Math.PI / 2 ); // bake so object-space XZ = floor plane (tile shader reads it)
	geo.translate( 0.5, 0, 0.5 ); // asset origin lands mid-tile, not on a seam
	const floor = new THREE.Mesh( geo, createGymFloorMaterial( { tileSize: 1.0 } ) );
	floor.name = 'gym-floor';
	floor.position.set( - 0.5, 0, - 0.5 );
	floor.receiveShadow = true;
	g.add( floor );
	if ( p.room ) g.add( gymRoom( p.room ) );
	return g;

}

// A dim room around the gym floor: walls with a soft vertical light gradient,
// a skirting band, wall-light panels and overhead strip lights, all unlit
// (MeshBasic + fog), so the background reads as a gym, not a void.
function gymRoom( r ) {

	const g = new THREE.Group();
	g.name = 'gym-room';
	// rectangular room (a cylinder read as an arena): half-size R across, 1.25 R deep
	const R = r.radius, H = r.height, RX = R, RZ = R * 1.25;
	const wallGeo = new THREE.BoxGeometry( 2 * RX, H, 2 * RZ, 24, 10, 24 );
	wallGeo.translate( 0, H / 2, 0 );
	const base = new THREE.Color( r.wall );
	const colors = [];
	const pos = wallGeo.attributes.position;
	for ( let i = 0; i < pos.count; i ++ ) {

		const y = pos.getY( i ) / H;
		// dark rubber skirting band at the floor, brightest around 2/3 height where the lights wash the wall,
		// ceiling dim; corners a little darker
		let k = 0.32 + 0.85 * Math.exp( - Math.pow( ( y - 0.6 ) / 0.28, 2 ) );
		if ( y < 0.035 ) k = 0.18;
		if ( y > 0.999 ) k = 0.22;
		const cx = Math.abs( pos.getX( i ) ) / RX, cz = Math.abs( pos.getZ( i ) ) / RZ;
		k *= 1 - 0.25 * Math.pow( Math.min( cx, cz ), 6 );
		colors.push( base.r * k, base.g * k, base.b * k );

	}

	wallGeo.setAttribute( 'color', new THREE.Float32BufferAttribute( colors, 3 ) );
	// no floor face (the real floor is the tile plane)
	wallGeo.clearGroups();
	const idx = wallGeo.index.array;
	const keep = [];
	for ( let t = 0; t < idx.length; t += 3 ) {

		const ys = [ 0, 1, 2 ].map( ( q ) => pos.getY( idx[ t + q ] ) );
		if ( ys.every( ( y ) => y < 1e-4 ) ) continue;
		keep.push( idx[ t ], idx[ t + 1 ], idx[ t + 2 ] );

	}

	wallGeo.setIndex( keep );
	const wall = new THREE.Mesh( wallGeo, new THREE.MeshBasicMaterial( { vertexColors: true, side: THREE.BackSide, fog: true, name: 'gym-wall' } ) );
	wall.name = 'gym-wall';
	wall.userData.castShadow = false;
	g.add( wall );
	if ( r.lights ) {

		const lampMat = new THREE.MeshBasicMaterial( { color: new THREE.Color( 0xfff4e6 ).multiplyScalar( 2.2 ), fog: true, name: 'gym-lamp' } );
		const panelMat = new THREE.MeshBasicMaterial( { color: new THREE.Color( 0xe8eef8 ).multiplyScalar( 0.3 ), fog: true, name: 'gym-panel' } );
		// overhead linear lights
		for ( const x of [ - 3, 0, 3 ] ) for ( const z of [ - 5.5, - 1.5, 2.5, 6.5 ] ) {

			const l = new THREE.Mesh( new THREE.BoxGeometry( 0.12, 0.05, 2.4 ), lampMat );
			l.position.set( x, H - 0.05, z );
			g.add( l );

		}

		// thin LED wash strips along each wall just under the ceiling
		for ( const [ x, z, ry, len ] of [ [ 0, - RZ + 0.03, 0, 2 * RX - 1 ], [ 0, RZ - 0.03, Math.PI, 2 * RX - 1 ], [ - RX + 0.03, 0, Math.PI / 2, 2 * RZ - 1 ], [ RX - 0.03, 0, - Math.PI / 2, 2 * RZ - 1 ] ] ) {

			const strip = new THREE.Mesh( new THREE.PlaneGeometry( len, 0.06 ), panelMat );
			strip.position.set( x, H - 0.35, z );
			strip.rotation.y = ry;
			g.add( strip );

		}

	}

	g.traverse( ( o ) => {

		if ( o.isMesh ) {

			o.castShadow = false;
			o.receiveShadow = false;
			o.userData.noEnv = true;

		}

	} );
	return g;

}

// ---------------------------------------------------------------------------
// Contact shadow: an orthographic depth render of the asset from below, turned
// into darkness that falls off with height above the floor, blurred, and laid
// on the floor as a transparent plane. It grounds every foot and rail with a
// strong, soft, short shadow (the key light's own shadow stays light).
// Recomputed only when the asset (or its turntable angle) changes.

function createContactShadow( p ) {

	const RES = 1024;
	const opts = { type: THREE.HalfFloatType };
	const RES_W = 256; // the wide layer is blurred at low resolution (smooth, no tap banding)
	const mk = ( res = RES ) => {

		const rt = new THREE.WebGLRenderTarget( res, res, opts );
		rt.texture.generateMipmaps = false;
		return rt;

	};

	const rtRaw = mk(), rtTight = mk(), rtTmp = mk(), rtWide = mk( RES_W ), rtTmpW = mk( RES_W );
	const height = p.height ?? 0.45;
	const cam = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, height );
	cam.rotation.x = Math.PI / 2; // look straight up from the floor

	// darkness in .r: 1 at the floor, 0 at 'height' (squared for a tight core)
	const depthMat = new THREE.MeshDepthMaterial( { side: THREE.DoubleSide } );
	depthMat.onBeforeCompile = ( shader ) => {

		shader.fragmentShader = shader.fragmentShader.replace(
			'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
			'float gymC = 1.0 - fragCoordZ; gl_FragColor = vec4( vec3( gymC * gymC ), 1.0 );',
		);

	};

	const blurMat = ( sh ) => new THREE.ShaderMaterial( { ...sh, uniforms: THREE.UniformsUtils.clone( sh.uniforms ) } );
	const blurH = new FullScreenQuad( blurMat( HorizontalBlurShader ) );
	const blurV = new FullScreenQuad( blurMat( VerticalBlurShader ) );

	// separable 9-tap blur; step in texels of dst. src may be larger than dst (downsample).
	function blur( renderer, src, dst, tmp, step, passes ) {

		const res = dst.width;
		blurH.material.uniforms.h.value = step / res;
		blurV.material.uniforms.v.value = step / res;
		let from = src;
		for ( let i = 0; i < passes; i ++ ) {

			blurH.material.uniforms.tDiffuse.value = from.texture;
			renderer.setRenderTarget( tmp );
			blurH.render( renderer );
			blurV.material.uniforms.tDiffuse.value = tmp.texture;
			renderer.setRenderTarget( dst );
			blurV.render( renderer );
			from = dst;

		}

	}

	const geo = new THREE.PlaneGeometry( 2, 2 );
	geo.rotateX( Math.PI / 2 ); // uv v+ -> world +z, matching the up-looking camera's image
	// two layers: a tight dark core right at the contact + a wide soft falloff.
	// Multiplies the floor (dst * shade), no alpha involved.
	const mat = new THREE.ShaderMaterial( {
		name: 'contact-shadow',
		uniforms: {
			tTight: { value: rtTight.texture },
			tWide: { value: rtWide.texture },
			uAmount: { value: new THREE.Vector3( p.tight ?? 0.85, p.wide ?? 0.55, p.opacity ?? 0.92 ) },
		},
		vertexShader: /* glsl */ `
			varying vec2 vUv;
			void main() {
				vUv = uv;
				gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
			}`,
		fragmentShader: /* glsl */ `
			uniform sampler2D tTight;
			uniform sampler2D tWide;
			uniform vec3 uAmount;
			varying vec2 vUv;
			void main() {
				float t = texture2D( tTight, vUv ).r;
				float w = texture2D( tWide, vUv ).r;
				// soft edge so the plane's border never shows
				vec2 e = smoothstep( 0.0, 0.08, vUv ) * smoothstep( 0.0, 0.08, 1.0 - vUv );
				// wide: gain > 1 lifts thin parts (rails, tubes) that the wide blur dilutes
				float dark = clamp( 1.0 - ( 1.0 - clamp( t * uAmount.x, 0.0, 1.0 ) ) * ( 1.0 - clamp( w * uAmount.y, 0.0, 1.0 ) ), 0.0, 1.0 ) * uAmount.z * e.x * e.y;
				gl_FragColor = vec4( vec3( 1.0 - dark ), 1.0 );
			}`,
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
		blending: THREE.CustomBlending,
		blendEquation: THREE.AddEquation,
		blendSrc: THREE.ZeroFactor,
		blendDst: THREE.SrcColorFactor,
		blendSrcAlpha: THREE.ZeroFactor,
		blendDstAlpha: THREE.OneFactor,
	} );
	const plane = new THREE.Mesh( geo, mat );
	plane.name = 'contact-shadow';
	plane.position.y = 0.0008;
	plane.renderOrder = 1;
	plane.castShadow = false;
	plane.receiveShadow = false;
	plane.userData.noEnv = true;
	plane.userData.contactTarget = rtWide;

	let sig = '';
	let half = 1;
	const clear = new THREE.Color();

	function setExtent( center, h ) {

		half = h;
		cam.left = cam.bottom = - h;
		cam.right = cam.top = h;
		cam.updateProjectionMatrix();
		cam.position.set( center.x, 0, center.z );
		plane.position.set( center.x, 0.0008, center.z );
		plane.scale.set( h, 1, h );
		sig = '';

	}

	// Called from scene.onBeforeRender (before three builds its render lists), so the
	// nested renders cannot disturb the frame being drawn.
	function update( renderer, scene ) {

		const pivot = scene.getObjectByName( 'asset-pivot' );
		if ( ! pivot || ! pivot.children.length ) return;
		const a = pivot.children[ 0 ];
		const s = `${a.uuid}:${pivot.rotation.y.toFixed( 5 )}:${half}`;
		if ( s === sig ) return;
		sig = s;

		const prevTarget = renderer.getRenderTarget();
		const prevAuto = renderer.shadowMap.autoUpdate;
		const prevAlpha = renderer.getClearAlpha();
		renderer.getClearColor( clear );
		const prevXR = renderer.xr.enabled;
		renderer.xr.enabled = false;
		renderer.shadowMap.autoUpdate = false;

		const saved = [];
		pivot.traverse( ( o ) => {

			if ( o.isMesh ) {

				saved.push( [ o, o.material ] );
				o.material = depthMat;

			}

		} );
		renderer.setClearColor( 0x000000, 0 );
		renderer.setRenderTarget( rtRaw );
		renderer.state.buffers.depth.setMask( true );
		renderer.clear();
		renderer.render( pivot, cam );
		for ( const [ o, m ] of saved ) o.material = m;

		const texel = ( 2 * half ) / RES; // metres per texel
		const texelW = ( 2 * half ) / RES_W;
		blur( renderer, rtRaw, rtTight, rtTmp, Math.max( 0.6, ( p.core ?? 0.004 ) / texel ), 2 ); // short dark core just past the contact
		// wide falloff: keep each tap <= ~1.5 texels (no banding), more passes for more spread
		const sW = ( p.blur ?? 0.035 ) / texelW;
		const passes = Math.min( 12, Math.max( 3, Math.ceil( 3 * ( sW / 1.5 ) ** 2 ) ) );
		blur( renderer, rtRaw, rtWide, rtTmpW, Math.min( 1.5, Math.max( 0.5, sW ) ), passes );

		renderer.setRenderTarget( prevTarget );
		renderer.setClearColor( clear, prevAlpha );
		renderer.shadowMap.autoUpdate = prevAuto;
		renderer.xr.enabled = prevXR;

	}

	function dispose() {

		for ( const rt of [ rtRaw, rtTight, rtWide, rtTmp, rtTmpW ] ) rt.dispose();
		blurH.dispose();
		blurV.dispose();
		blurH.material.dispose();
		blurV.material.dispose();
		depthMat.dispose();

	}

	return { plane, setExtent, update, dispose };

}

function makeLight( spec, castShadow ) {

	const l = castShadow
		? new THREE.SpotLight( spec.color, spec.intensity, 0, Math.PI / 8, spec.penumbra ?? 0.75, 0 )
		: new THREE.DirectionalLight( spec.color, spec.intensity );
	l.userData.dir = dirFrom( spec.az, spec.el );
	if ( castShadow ) {

		l.castShadow = true;
		l.shadow.mapSize.set( 4096, 4096 );
		l.shadow.bias = - 0.00008;
		l.shadow.normalBias = 0.004;
		l.shadow.intensity = spec.shadowIntensity ?? 1;

	}

	return l;

}

/**
 * Build a preset. Returns { name, stage, lights, envMap, fit(sphere), apply(scene, renderer), dispose() }.
 */
export function createEnvironment( renderer, name = 'studio' ) {

	const p = ENV_PRESETS[ name ] ?? ENV_PRESETS.studio;
	const pmrem = new THREE.PMREMGenerator( renderer );
	const envScene = name === 'gym' ? gymEnvScene() : studioEnvScene();
	// capture from 1 m up: at the origin the camera sits exactly on the env room's floor
	// plane and the whole lower hemisphere comes out black (black lower half on every metal)
	const envRT = pmrem.fromScene( envScene, 0.02, 0.1, 100, { position: new THREE.Vector3( 0, 1.0, 0 ) } );
	envScene.traverse( ( o ) => {

		if ( o.isMesh ) {

			o.geometry.dispose();
			( Array.isArray( o.material ) ? o.material : [ o.material ] ).forEach( ( m ) => m.dispose() );

		}

	} );
	pmrem.dispose();

	const stage = name === 'gym' ? gymStage( p ) : studioStage( p );
	const contact = p.contact ? createContactShadow( p.contact ) : null;
	if ( contact ) stage.add( contact.plane );
	// The surround is bright so dark equipment has something to reflect; the stage
	// itself (floor / cove) keeps its own, lower environment level so it does not wash out.
	stage.traverse( ( m ) => {

		if ( m.isMesh && p.stageEnv !== undefined && ! m.userData.noEnv ) {

			m.material.envMap = envRT.texture;
			m.material.envMapIntensity = p.stageEnv;

		}

	} );
	const key = makeLight( p.key, true );
	const fill = makeLight( p.fill, false );
	const rim = makeLight( p.rim, false );
	// optional low kicker (gym): a second edge light from the other side, so dark
	// frames keep a lit silhouette against a dark room
	const kicker = p.kicker ? makeLight( p.kicker, false ) : null;
	const dirLights = [ fill, rim, kicker ].filter( Boolean );
	const lights = new THREE.Group();
	lights.name = 'lights';
	for ( const l of [ key, ...dirLights ] ) {

		lights.add( l );
		lights.add( l.target );

	}

	stage.add( lights );

	/** Aim lights and fit the shadow frustum to the asset's bounding sphere (world). */
	function fit( sphere ) {

		const c = sphere.center, r = Math.max( sphere.radius, 0.3 );
		for ( const l of [ key, ...dirLights ] ) {

			l.target.position.copy( c );
			l.position.copy( c ).addScaledVector( l.userData.dir, r * 4 + 2 );

		}

		// key = spotlight: its cone covers the asset and falls off across the floor,
		// giving the pooled, graduated light of a product shot
		const dist = l0dist( r );
		key.position.copy( c ).addScaledVector( key.userData.dir, dist );
		key.angle = Math.atan( ( r * ( p.key.spread ?? 1.9 ) ) / dist );
		key.shadow.camera.near = Math.max( 0.1, dist - r * 2.5 );
		key.shadow.camera.far = dist + r * 3 + 4;
		key.shadow.camera.updateProjectionMatrix();
		// shadow blur radius in texels for a ~p.key.softness metre penumbra at the asset
		const texel = ( 2 * dist * Math.tan( key.angle ) ) / key.shadow.mapSize.x;
		key.shadow.radius = Math.min( 28, ( p.key.softness ?? 0.012 ) / texel );
		if ( contact ) contact.setExtent( c, r * 0.95 + 0.25 );

	}

	const l0dist = ( r ) => r * 3.2 + 2.5;

	let appliedScene = null;
	function apply( scene, rendererRef ) {

		appliedScene = scene;
		scene.onBeforeRender = contact ? ( r, sc ) => contact.update( r, sc ) : () => {};
		scene.environment = envRT.texture;
		scene.environmentIntensity = p.envIntensity;
		scene.background = new THREE.Color( p.background );
		scene.fog = p.fog ? new THREE.Fog( p.background, p.fog[ 0 ], p.fog[ 1 ] ) : null;
		rendererRef.toneMappingExposure = p.exposure;

	}

	function dispose() {

		envRT.dispose();
		contact?.dispose();
		if ( appliedScene ) appliedScene.onBeforeRender = () => {};
		stage.traverse( ( o ) => {

			if ( o.isMesh ) {

				o.geometry.dispose();
				o.material.dispose();

			}

			if ( o.isLight && o.shadow?.map ) o.shadow.map.dispose();

		} );

	}

	return { name, preset: p, stage, lights: { key, fill, rim, kicker }, envMap: envRT.texture, fit, apply, dispose };

}
