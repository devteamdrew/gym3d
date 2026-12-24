// Soft light for the gym, baked at start-up on the GPU (a few seconds), so it has no noise and never moves:
//   - an irradiance volume (0.4 m cells): how much soft light reaches every point from every side, with the
//     equipment and the deck blocking it. Everything in the room takes its ambient light from it.
//   - a floor map (2.5 cm texels) for the ground floor and the deck: soft area shadows under every machine.
// The light itself = the empty, sunlit room (a cube capture, so white walls, red turf and sun patches bounce) plus
// the LED lines. For each of N directions the blockers are drawn once from that side (depth only), then every cell
// adds the light it sees along that direction.
// Also here: the shader patch that makes all materials use it, with reflections that follow the room's box
// (LED lines slide along steel as the camera moves), occluded where the piece sees less of the room, and a smooth
// fixed-pattern shadow filter in place of three's per-pixel dithered one.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VOL = { x0: - 21, y0: 0, z0: - 13, cell: 0.4, nx: 105, ny: 24, nz: 65 };
const FLOOR = { x0: - 21, z0: - 13, texel: 0.025, w: 1680, h: 1040, deckW: 320, deckX0: 13 }; // deck map sits to the right of the floor map
const ATLAS = { cols: 6, rows: 4 };
export const BAKE_LAYER = 2;

// Skylight is balanced to white, as a camera set for the room would see it; every other colour stays.
const WHITE_SKY = /* glsl */`
	vec3 whiteSky( vec3 c ) { return mix( c, vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), smoothstep( 0.0, 0.25, ( c.b - c.r ) / max( c.b, 1e-4 ) ) ); }
`;

const LIGHT_GLSL = /* glsl */`
	${WHITE_SKY}
	uniform samplerCube tRoom;
	uniform vec3 uProbe, uBoxMin, uBoxMax;
	uniform vec4 uLampA[ N_LAMPS ];  // x0 z0 x1 z1
	uniform vec4 uLampB[ N_LAMPS ];  // y, spread, gain, -
	uniform vec3 uLampColor;
	uniform float uLod, uRoomGain;
	uniform mat4 uShadow;
	uniform vec3 uDir;
	uniform highp sampler2DShadow tDepth;

	vec3 roomLight( vec3 p, vec3 d ) {

		p = clamp( p, uBoxMin + 0.05, uBoxMax - 0.05 );
		vec3 a = ( uBoxMax - p ) / d, b = ( uBoxMin - p ) / d, m = max( a, b );
		vec3 q = p + d * min( min( m.x, m.y ), m.z ) - uProbe;
		vec3 c = textureLod( tRoom, vec3( - q.x, q.yz ), uLod ).rgb * uRoomGain;
		c = whiteSky( c );
		if ( d.y > 0.02 ) for ( int i = 0; i < N_LAMPS; i ++ ) {

			float t = ( uLampB[ i ].x - p.y ) / d.y;
			if ( t <= 0.0 ) continue;
			vec2 h = p.xz + d.xz * t, s = uLampA[ i ].xy, e = uLampA[ i ].zw - s;
			float r = length( h - s - e * clamp( dot( h - s, e ) / dot( e, e ), 0.0, 1.0 ) ) / uLampB[ i ].y;
			c += uLampColor * uLampB[ i ].z * exp( - r * r );

		}

		return c;

	}

	float seen( vec3 p ) { vec4 s = uShadow * vec4( p, 1.0 ); return texture( tDepth, vec3( s.xy, s.z - 0.0006 ) ); }

	// the reception under the deck has its own downlights
	vec3 receptionLight( vec3 p, vec3 d ) {

		float w = smoothstep( 12.9, 14.6, p.x ) * smoothstep( 3.5, 3.2, p.y ) * smoothstep( 1.9, 2.1, p.z );
		return w * mix( vec3( 0.36, 0.34, 0.32 ), vec3( 1.5, 1.42, 1.32 ), smoothstep( -0.2, 0.75, d.y ) );

	}
`;

export function createGI( renderer, { lamps, lampColor = new THREE.Color( 1, 0.96, 0.9 ), probe, box } ) {

	const dataTex = ( data ) => {

		const t = new THREE.Data3DTexture( data, VOL.nx, VOL.nz, VOL.ny );
		t.format = THREE.RGBAFormat;
		t.type = THREE.HalfFloatType;
		t.minFilter = t.magFilter = THREE.LinearFilter;
		t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
		t.unpackAlignment = 8;
		t.needsUpdate = true;
		return t;

	};

	const count = VOL.nx * VOL.ny * VOL.nz;
	const constant = ( r, g, b, a ) => {

		const d = new Uint16Array( count * 4 ), v = [ r, g, b, a ].map( THREE.DataUtils.toHalfFloat );
		for ( let i = 0; i < count; i ++ ) d.set( v, i * 4 );
		return d;

	};

	const floorOut = new THREE.WebGLRenderTarget( FLOOR.w + FLOOR.deckW, FLOOR.h, { type: THREE.HalfFloatType, depthBuffer: false } );
	renderer.setRenderTarget( floorOut );
	const cc = renderer.getClearColor( new THREE.Color() ), ca = renderer.getClearAlpha();
	renderer.setClearColor( 0x999999, 1 );
	renderer.clear();
	renderer.setClearColor( cc, ca );
	renderer.setRenderTarget( null );

	/** Shared by reference with every patched material. */
	const uniforms = {
		whVolA: { value: dataTex( constant( 0.6, 0.6, 0.6, 1 ) ) }, // mean light rgb, share of the lower half space seen
		whVolB: { value: dataTex( constant( 0, 0.2, 0, 1 ) ) }, // direction the light comes from (x mean), share of the upper half space seen
		whFloor: { value: floorOut.texture },
		whProbe: { value: probe.clone() },
		whBoxMin: { value: box.min.clone() },
		whBoxMax: { value: box.max.clone() },
		whAmbient: { value: 1 },
		whPlanar: { value: null },
		whPlanarOn: { value: 0 },
		whPlanarSize: { value: new THREE.Vector4( 1, 1, 1, 1 ) }, // drawing buffer size, planar texture size
	};

	// ------------------------------------------------------------------------------------ bake
	const D = 2048;
	const depthRT = new THREE.WebGLRenderTarget( D, D, { depthBuffer: true, type: THREE.UnsignedByteType, format: THREE.RedFormat } );
	depthRT.depthTexture = new THREE.DepthTexture( D, D, THREE.UnsignedIntType );
	depthRT.depthTexture.compareFunction = THREE.LessEqualCompare;
	depthRT.depthTexture.minFilter = depthRT.depthTexture.magFilter = THREE.LinearFilter;
	const cam = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
	cam.layers.set( BAKE_LAYER );
	const depthMat = new THREE.MeshBasicMaterial( { colorWrite: false, side: THREE.DoubleSide } );
	const room = new THREE.Box3( new THREE.Vector3( - 21, - 0.1, - 13 ), new THREE.Vector3( 21, 7, 13 ) );

	const common = {
		tRoom: { value: null }, uProbe: { value: probe.clone() }, uBoxMin: { value: box.min.clone() }, uBoxMax: { value: box.max.clone() },
		uLampA: { value: lamps.map( ( l ) => new THREE.Vector4( l.a[ 0 ], l.a[ 1 ], l.b[ 0 ], l.b[ 1 ] ) ) },
		uLampB: { value: lamps.map( ( l ) => new THREE.Vector4( l.y, l.spread, l.gain, 0 ) ) },
		uLampColor: { value: lampColor }, uLod: { value: 4.2 }, uRoomGain: { value: 1 },
		uShadow: { value: new THREE.Matrix4() }, uDir: { value: new THREE.Vector3() }, tDepth: { value: depthRT.depthTexture }, uWeight: { value: 1 },
	};
	const add = { uniforms: common, defines: { N_LAMPS: lamps.length }, glslVersion: THREE.GLSL3, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }' };
	const volMat = new THREE.ShaderMaterial( { ...add, fragmentShader: /* glsl */`
		precision highp sampler2DShadow;
		${LIGHT_GLSL}
		uniform float uWeight;
		layout( location = 0 ) out vec4 oA;
		layout( location = 1 ) out vec4 oB;
		void main() {

			ivec2 f = ivec2( gl_FragCoord.xy ), n = ivec2( ${VOL.nx}, ${VOL.nz} ), tile = f / n, c = f - tile * n;
			vec3 p = vec3( ${VOL.x0.toFixed( 1 )}, ${VOL.y0.toFixed( 1 )}, ${VOL.z0.toFixed( 1 )} ) + ( vec3( float( c.x ), float( tile.x + tile.y * ${ATLAS.cols} ), float( c.y ) ) + 0.5 ) * ${VOL.cell};
			vec3 u = normalize( cross( uDir, abs( uDir.y ) < 0.9 ? vec3( 0, 1, 0 ) : vec3( 1, 0, 0 ) ) ), v = cross( uDir, u );
			float s = 0.0;
			for ( int i = 0; i < 9; i ++ ) s += seen( p + ( u * float( i % 3 - 1 ) + v * float( i / 3 - 1 ) ) * 0.14 );
			s /= 9.0;
			vec3 L = roomLight( p, uDir ) * s + receptionLight( p, uDir );
			float up = uDir.y > 0.0 ? 1.0 : 0.0, r = smoothstep( 13.0, 14.0, p.x ) * step( p.y, 3.4 ) * 0.6;
			s = max( s, r );
			oA = vec4( L, 2.0 * s * ( 1.0 - up ) ) * uWeight;
			oB = vec4( uDir * dot( L, vec3( 0.2126, 0.7152, 0.0722 ) ), 2.0 * s * up ) * uWeight;

		}` } );
	const floorMat = new THREE.ShaderMaterial( { ...add, fragmentShader: /* glsl */`
		precision highp sampler2DShadow;
		${LIGHT_GLSL}
		uniform float uWeight;
		out vec4 o;
		void main() {

			vec2 f = gl_FragCoord.xy * ${FLOOR.texel};
			bool deck = gl_FragCoord.x > ${FLOOR.w}.0;
			vec3 p = vec3( deck ? ${FLOOR.deckX0}.0 + f.x - ${( FLOOR.w * FLOOR.texel ).toFixed( 1 )} : ${FLOOR.x0}.0 + f.x, deck ? 3.66 : 0.03, ${FLOOR.z0}.0 + f.y );
			vec3 L = roomLight( p, uDir ) * seen( p );
			if ( ! deck ) L += receptionLight( p, uDir );
			o = vec4( L * uDir.y * 4.0 * uWeight, uWeight );

		}` } );
	// 9 x 9 Gaussian (sigma 2 texels = 5 cm): removes the steps between the N shadow edges
	const blurMat = new THREE.ShaderMaterial( { uniforms: { t: { value: null } }, glslVersion: THREE.GLSL3, depthTest: false, vertexShader: add.vertexShader, fragmentShader: /* glsl */`
		uniform sampler2D t;
		out vec4 o;
		void main() {

			ivec2 c = ivec2( gl_FragCoord.xy );
			int split = ${FLOOR.w};
			bool deck = c.x >= split;
			vec4 s = vec4( 0.0 );
			for ( int y = -4; y <= 4; y ++ ) for ( int x = -4; x <= 4; x ++ ) {

				ivec2 q = clamp( c + ivec2( x, y ), ivec2( deck ? split : 0, 0 ), ivec2( deck ? ${FLOOR.w + FLOOR.deckW - 1} : split - 1, ${FLOOR.h - 1} ) );
				s += vec4( texelFetch( t, q, 0 ).rgb, 1.0 ) * exp( - float( x * x + y * y ) / 8.0 );

			}

			o = vec4( s.rgb / s.a, 1.0 );

		}` } );

	/** @param {THREE.Texture} cube  mip-mapped capture of the empty room   @param {number} n  directions */
	function bake( scene, cube, n ) {

		const quad = new FullScreenQuad( volMat ), W = VOL.nx * ATLAS.cols, H = VOL.nz * ATLAS.rows;
		const volRT = new THREE.WebGLRenderTarget( W, H, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false } );
		const floorRT = new THREE.WebGLRenderTarget( FLOOR.w + FLOOR.deckW, FLOOR.h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false } );
		const keep = { auto: renderer.autoClear, shadow: renderer.shadowMap.autoUpdate, need: renderer.shadowMap.needsUpdate, over: scene.overrideMaterial, bg: scene.background, env: scene.environment };
		renderer.shadowMap.needsUpdate = false;
		renderer.setClearColor( 0x000000, 0 );
		for ( const rt of [ volRT, floorRT ] ) {

			renderer.setRenderTarget( rt );
			renderer.clear();

		}

		common.tRoom.value = cube;
		common.uWeight.value = 1 / n;
		const ctr = room.getCenter( new THREE.Vector3() ), v = new THREE.Vector3(), d = common.uDir.value;
		for ( let i = 0; i < n; i ++ ) {

			// even spiral over the sphere
			const y = 1 - ( 2 * i + 1 ) / n, r = Math.sqrt( 1 - y * y ), a = i * 2.399963229728653 + 0.7;
			d.set( Math.cos( a ) * r, y, Math.sin( a ) * r );
			cam.up.set( 0, Math.abs( y ) > 0.95 ? 0 : 1, Math.abs( y ) > 0.95 ? 1 : 0 );
			cam.position.copy( ctr ).addScaledVector( d, 60 );
			cam.lookAt( ctr );
			cam.updateMatrixWorld();
			const b = new THREE.Box3();
			for ( let k = 0; k < 8; k ++ ) b.expandByPoint( v.set( k & 1 ? room.max.x : room.min.x, k & 2 ? room.max.y : room.min.y, k & 4 ? room.max.z : room.min.z ).applyMatrix4( cam.matrixWorldInverse ) );
			Object.assign( cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: - b.max.z - 1, far: - b.min.z + 1 } );
			cam.updateProjectionMatrix();
			scene.overrideMaterial = depthMat;
			scene.background = null;
			renderer.autoClear = true;
			renderer.setRenderTarget( depthRT );
			renderer.render( scene, cam );
			scene.overrideMaterial = keep.over;
			common.uShadow.value.set( 0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1 ).multiply( cam.projectionMatrix ).multiply( cam.matrixWorldInverse );
			renderer.autoClear = false;
			quad.material = volMat;
			renderer.setRenderTarget( volRT );
			quad.render( renderer );
			if ( y > 0 ) {

				quad.material = floorMat;
				renderer.setRenderTarget( floorRT );
				quad.render( renderer );

			}

		}

		blurMat.uniforms.t.value = floorRT.texture;
		quad.material = blurMat;
		renderer.setRenderTarget( floorOut );
		quad.render( renderer );
		renderer.setRenderTarget( null );
		renderer.autoClear = keep.auto;
		renderer.shadowMap.needsUpdate = keep.need;
		scene.background = keep.bg;

		// volume: atlas -> 3D, cells buried in solid parts take their neighbours' light, then a light blur
		const read = ( k ) => {

			const buf = new Float32Array( W * H * 4 );
			renderer.readRenderTargetPixels( volRT, 0, 0, W, H, buf, undefined, k );
			const out = new Float32Array( count * 4 );
			for ( let y = 0; y < VOL.ny; y ++ ) for ( let z = 0; z < VOL.nz; z ++ ) {

				const src = ( ( Math.floor( y / ATLAS.cols ) * VOL.nz + z ) * W + ( y % ATLAS.cols ) * VOL.nx ) * 4;
				out.set( buf.subarray( src, src + VOL.nx * 4 ), ( y * VOL.nz + z ) * VOL.nx * 4 );

			}

			return out;

		};

		const A = read( 0 ), B = read( 1 ), idx = ( x, y, z ) => ( ( y * VOL.nz + z ) * VOL.nx + x ) * 4;
		const w = new Float32Array( count );
		for ( let i = 0; i < count; i ++ ) w[ i ] = 0.02 + Math.min( 1, ( A[ i * 4 + 3 ] + B[ i * 4 + 3 ] ) * 1.2 ); // little seen = little say
		const smooth = ( S ) => {

			const out = new Uint16Array( count * 4 );
			for ( let y = 0; y < VOL.ny; y ++ ) for ( let z = 0; z < VOL.nz; z ++ ) for ( let x = 0; x < VOL.nx; x ++ ) {

				let s0 = 0, s1 = 0, s2 = 0, s3 = 0, sw = 0;
				for ( let dy = - 1; dy <= 1; dy ++ ) for ( let dz = - 1; dz <= 1; dz ++ ) for ( let dx = - 1; dx <= 1; dx ++ ) {

					const X = x + dx, Y = y + dy, Z = z + dz;
					if ( X < 0 || Y < 0 || Z < 0 || X >= VOL.nx || Y >= VOL.ny || Z >= VOL.nz ) continue;
					const j = idx( X, Y, Z ), k = w[ j / 4 ] * ( dx ? 0.35 : 1 ) * ( dy ? 0.35 : 1 ) * ( dz ? 0.35 : 1 );
					s0 += S[ j ] * k; s1 += S[ j + 1 ] * k; s2 += S[ j + 2 ] * k; s3 += S[ j + 3 ] * k; sw += k;

				}

				const i = idx( x, y, z );
				out[ i ] = THREE.DataUtils.toHalfFloat( s0 / sw );
				out[ i + 1 ] = THREE.DataUtils.toHalfFloat( s1 / sw );
				out[ i + 2 ] = THREE.DataUtils.toHalfFloat( s2 / sw );
				out[ i + 3 ] = THREE.DataUtils.toHalfFloat( s3 / sw );

			}

			return out;

		};

		for ( const [ u, S ] of [ [ uniforms.whVolA, A ], [ uniforms.whVolB, B ] ] ) {

			u.value.image.data = smooth( S );
			u.value.needsUpdate = true;

		}

		volRT.dispose();
		floorRT.dispose();
		quad.dispose();

	}

	return { uniforms, bake, dispose: () => depthRT.dispose() };

}

// ---------------------------------------------------------------------------------------------- material patch

const PARS = /* glsl */`
	${WHITE_SKY}
	uniform mediump sampler3D whVolA;
	uniform mediump sampler3D whVolB;
	uniform vec3 whProbe, whBoxMin, whBoxMax;
	uniform float whAmbient;
	#ifdef WH_FLOOR
		uniform sampler2D whFloor;
	#endif
	#ifdef WH_PLANAR
		uniform sampler2D whPlanar;
		uniform float whPlanarOn;
		uniform vec4 whPlanarSize;
	#endif

	vec3 whWorld() { return ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz; }
	vec3 whCell( vec3 p ) { return ( p.xzy - vec3( ${VOL.x0.toFixed( 1 )}, ${VOL.z0.toFixed( 1 )}, ${VOL.y0.toFixed( 1 )} ) ) / vec3( ${( VOL.nx * VOL.cell ).toFixed( 3 )}, ${( VOL.nz * VOL.cell ).toFixed( 3 )}, ${( VOL.ny * VOL.cell ).toFixed( 3 )} ); }

	// light arriving on a surface facing n, from mean + dominant direction (non-negative reconstruction)
	vec3 whSoft( vec4 A, vec4 B, vec3 n ) {

		float R0 = max( dot( A.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 );
		vec3 R1 = 1.5 * B.xyz;
		float l = min( length( R1 ), R0 * 0.98 ), q = 0.5 + 0.5 * dot( n, R1 ) / max( length( R1 ), 1e-5 ), k = l / R0;
		float p = 1.0 + 2.0 * k, a = ( 1.0 - k ) / ( 1.0 + k );
		return A.rgb * ( a + ( 1.0 - a ) * ( p + 1.0 ) * pow( max( q, 0.0 ), p ) );

	}

	vec3 whIrradiance( vec3 n ) {

		vec3 p = whWorld();
		vec3 c = whCell( p + n * 0.28 );
		vec3 e = whSoft( texture( whVolA, c ), texture( whVolB, c ), n );
		#ifdef WH_FLOOR
			float up = smoothstep( 0.85, 0.97, n.y );
			bool deck = p.y > 3.0;
			vec2 uv = vec2( deck ? ${( FLOOR.w * FLOOR.texel ).toFixed( 1 )} + p.x - ${FLOOR.deckX0}.0 : p.x - ( ${FLOOR.x0}.0 ), p.z - ( ${FLOOR.z0}.0 ) ) / vec2( ${( ( FLOOR.w + FLOOR.deckW ) * FLOOR.texel ).toFixed( 1 )}, ${( FLOOR.h * FLOOR.texel ).toFixed( 1 )} );
			e = mix( e, texture2D( whFloor, uv ).rgb, up );
		#endif
		return e * whAmbient;

	}

	vec3 whRadiance( vec3 r, float rough ) {

		vec3 p = whWorld(), c = whCell( p + r * 0.3 );
		vec4 A = texture( whVolA, c ), B = texture( whVolB, c );
		float see = clamp( mix( A.a, B.a, smoothstep( -0.35, 0.35, r.y ) ) * 1.15, 0.0, 1.0 );
		vec3 q = clamp( p, whBoxMin + 0.05, whBoxMax - 0.05 ), m = max( ( whBoxMax - q ) / r, ( whBoxMin - q ) / r );
		vec3 d = q + r * min( min( m.x, m.y ), m.z ) - whProbe;
		vec3 sharp = textureLod( envMap, envMapRotation * d, roughnessToMip( rough ) ).rgb * envMapIntensity * mix( 0.22, 1.0, see * see );
		sharp = whiteSky( sharp );
		vec3 soft = whSoft( A, B, r );
		#ifdef WH_GLOSS
			// satin coats and vinyl of the machines: a stronger coat than the plain 4 % one, so black tubes and red pads
			// carry broad highlights from the light lines, windows and walls and keep their shape
			return mix( sharp, soft, smoothstep( 0.55, 1.0, rough ) ) * whAmbient * WH_GLOSS;
		#endif
		return mix( sharp, soft, smoothstep( 0.45, 0.95, rough ) ) * whAmbient;

	}

	#ifdef WH_PLANAR
		// the room mirrored in the floor, already spread by the polish (reflect.js)
		vec3 whFloorMirror() {

			vec2 uv = gl_FragCoord.xy / whPlanarSize.xy;
			return texture2D( whPlanar, vec2( 1.0 - uv.x, uv.y ) ).rgb;

		}
	#endif
`;

const ENV = THREE.ShaderChunk.envmap_physical_pars_fragment
	.replace( /vec4 envMapColor = textureLod\( envMap, envMapRotation \* worldNormal, ENVMAP_MAX_LOD \);\s*return PI \* envMapColor\.rgb \* envMapIntensity;/, 'return PI * whIrradiance( worldNormal );' )
	.replace( /vec4 envMapColor = textureLod\( envMap, envMapRotation \* reflectVec, roughnessToMip\( roughness \) \);\s*return envMapColor\.rgb \* envMapIntensity;/, `
			#ifdef WH_PLANAR
				if ( whPlanarOn > 0.5 ) return whiteSky( whFloorMirror() ) * whAmbient;
			#endif
			return whRadiance( reflectVec, roughness );` )
	.replace( 'vec3 getIBLIrradiance(', `${PARS}\n\tvec3 getIBLIrradiance(` );

// 7 x 7 Gaussian of hardware-filtered taps in place of 5 dithered ones: smooth and the same in every frame
const SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace( /vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;[\s\S]*?\) \* 0\.2;/, /* glsl */`
				vec2 st = shadowRadius * 0.5 / shadowMapSize;
				float s = 0.0, w = 0.0;
				for ( int y = -3; y <= 3; y ++ ) for ( int x = -3; x <= 3; x ++ ) {

					float k = exp( - float( x * x + y * y ) * 0.2 );
					s += texture( shadowMap, vec3( shadowCoord.xy + vec2( float( x ), float( y ) ) * st, shadowCoord.z ) ) * k;
					w += k;

				}

				shadow = s / w;` );

for ( const [ name, out, mark ] of [ [ 'envmap', ENV, 'return whRadiance(' ], [ 'irradiance', ENV, 'whIrradiance( worldNormal )' ], [ 'shadow', SHADOW, 'shadow = s / w;' ] ] ) if ( ! out.includes( mark ) ) throw new Error( `gi.js: three changed its ${name} shader, the patch no longer fits` );

/** Make a material use the baked light. flags: { floor: use the floor map, planar: mirror the room (polished floor), gloss: gain of the coat's reflection } */
export function patchMaterial( m, uniforms, flags = {} ) {

	if ( ! m?.isMeshStandardMaterial || m.userData.whPatched ) return;
	const prev = m.onBeforeCompile, key = m.customProgramCacheKey() + `|wh${flags.floor ? 'F' : ''}${flags.planar ? 'P' : ''}${flags.gloss ? `G${flags.gloss}` : ''}`;
	const defs = `${flags.gloss ? `#define WH_GLOSS ${flags.gloss.toFixed( 2 )}\n` : ''}${flags.floor ? '#define WH_FLOOR\n' : ''}${flags.planar ? '#define WH_PLANAR\n' : ''}`;
	m.onBeforeCompile = function ( shader, r ) {

		prev.call( this, shader, r );
		Object.assign( shader.uniforms, uniforms );
		shader.fragmentShader = defs + shader.fragmentShader
			.replace( '#include <envmap_physical_pars_fragment>', ENV )
			.replace( '#include <shadowmap_pars_fragment>', SHADOW );

	};

	m.customProgramCacheKey = () => key;
	Object.defineProperty( m.userData, 'whPatched', { value: true, enumerable: false } );
	m.needsUpdate = true;

}
