// Warehouse materials: custom GLSL injected into three's PBR materials through the project's
// extendMaterial() (src/shaders/inject.js), each with a plain MeshStandard twin for GLB export
// (getFallback / setFallbackMode). Floors and walls are built with their geometry in world
// coordinates, so vGymObjPos == world position and patterns line up across meshes.
import * as THREE from 'three';
import { extendMaterial } from '../../shaders/inject.js';
import { createGymFloorMaterial } from '../../materials/floor.js';
import { createPaintedSteelMaterial } from '../../materials/paintedSteel.js';
import { createZincMaterial } from '../../materials/metal.js';
import { createRubberMaterial } from '../../materials/rubber.js';

const col = ( c ) => new THREE.Color( c );
const plain = ( base, name ) => new THREE.MeshStandardMaterial( { ...base, name: `${name} (fallback)` } );

function custom( name, base, spec ) {

	const m = new THREE.MeshStandardMaterial( { ...base, name } );
	return extendMaterial( m, { name, fallback: plain( base, name ), ...spec } );

}

// ---------------------------------------------------------------------------------------------
// Polished concrete: cloudy trowel mottling, exposed aggregate (salt and pepper polish), 6 m
// saw-cut joints on the column grid, rubber scuffs along the walkways, gloss variation.
export function createConcreteMaterial( p = {} ) {

	const base = { color: p.color ?? 0x8b8984, roughness: p.roughness ?? 0.3, metalness: 0 };
	return custom( 'wh-concrete', base, {
		uniforms: {
			uJoint: { value: new THREE.Vector4( p.joint ?? 6.0, 0.0045, p.jointOffset?.[ 0 ] ?? 0, p.jointOffset?.[ 1 ] ?? 0 ) },
			uAggA: { value: col( 0x3e3c39 ) },
			uAggB: { value: col( 0xb9b2a5 ) },
			uScuff: { value: p.scuff ?? 1.0 },
		},
		fragmentPars: /* glsl */ `
			uniform vec4 uJoint;
			uniform vec3 uAggA;
			uniform vec3 uAggB;
			uniform float uScuff;
		`,
		fragmentSurface: /* glsl */ `
			vec2 cp = vGymObjPos.xz;
			// cloudy mottling (two scales) and a warm/cool drift
			float m1 = gymFbm( vec3( cp * 0.22, 1.3 ), 4 );
			float m2 = gymFbm( vec3( cp * 1.7, 7.1 ), 3 );
			diffuseColor.rgb *= 1.0 + 0.16 * m1 + 0.05 * m2;
			diffuseColor.rgb *= mix( vec3( 1.02, 1.0, 0.97 ), vec3( 0.97, 0.99, 1.02 ), 0.5 + 0.5 * gymFbm( vec3( cp * 0.05, 4.0 ), 2 ) );
			// exposed aggregate
			{
				vec3 w = gymWorley2( cp * 38.0 );
				float fade = gymDetailFade2( cp * 38.0 );
				float a = ( 1.0 - smoothstep( 0.16, 0.30, w.x ) ) * step( 0.45, w.y );
				vec3 ac = mix( uAggA, uAggB, fract( w.y * 7.31 ) );
				diffuseColor.rgb = mix( diffuseColor.rgb, ac * ( 0.8 + 0.4 * diffuseColor.rgb / 0.25 ), a * 0.55 * fade );
				diffuseColor.rgb *= 1.0 - 0.03 * ( 1.0 - fade );
				vec3 w2 = gymWorley2( cp * 150.0 + 3.1 );
				float f2 = gymDetailFade2( cp * 150.0 );
				float b = ( 1.0 - smoothstep( 0.12, 0.28, w2.x ) ) * step( 0.6, w2.y );
				diffuseColor.rgb *= 1.0 + ( fract( w2.y * 5.7 ) - 0.5 ) * 0.5 * b * f2;
			}
			// gloss: polished but uneven
			roughnessFactor += 0.10 * gymFbm( vec3( cp * 0.6, 2.2 ), 3 ) + 0.05 * m2;
			// rubber scuffs: short streaks along the main walking axis
			{
				float n = gymNoise( vec3( cp.x * 0.9, cp.y * 9.0, 5.0 ) );
				float zone = smoothstep( 0.15, 0.55, gymNoise( vec3( cp * 0.25, 9.0 ) ) );
				float mark = smoothstep( 0.45, 0.75, n ) * zone * uScuff;
				diffuseColor.rgb *= 1.0 - 0.16 * mark;
				roughnessFactor += 0.22 * mark;
			}
			// saw-cut joints on the grid
			{
				vec2 jp = ( cp - uJoint.zw ) / uJoint.x;
				vec2 d = abs( fract( jp + 0.5 ) - 0.5 ) * uJoint.x;
				float dist = min( d.x, d.y );
				float aa = max( fwidth( dist ), 1e-5 );
				float j = 1.0 - smoothstep( uJoint.y - aa, uJoint.y + aa, dist );
				diffuseColor.rgb *= mix( 1.0, 0.35, j );
				roughnessFactor = mix( roughnessFactor, 0.9, j );
			}
			// micro relief (catches grazing highlights)
			{
				float fade = gymDetailFade( vGymObjPos, 160.0 );
				if ( fade > 0.0 ) {
					vec4 n1 = gymNoised( vGymObjPos * 160.0 );
					normal = gymPerturb( normal, vec3( n1.y, 0.0, n1.w ) * 0.012 * fade, normalMatrix );
				}
			}
		`,
	} );

}

// ---------------------------------------------------------------------------------------------
// Cladding (liner or outer skin): sheet joints every `sheet` m along `axis`, per-sheet tint,
// optional micro-rib profile, rain streaks running down from `top`, grime near the ground.
export function createCladdingMaterial( p = {} ) {

	const base = { color: p.color ?? 0xdde0e0, roughness: p.roughness ?? 0.5, metalness: p.metalness ?? 0.0, side: p.side ?? THREE.FrontSide };
	return custom( `wh-cladding-${p.name ?? 'x'}`, base, {
		uniforms: {
			uClAxis: { value: new THREE.Vector3( ...( p.axis ?? [ 1, 0, 0 ] ) ).normalize() },
			uClUp: { value: new THREE.Vector3( ...( p.up ?? [ 0, 1, 0 ] ) ).normalize() },
			uClSheet: { value: new THREE.Vector4( p.sheet ?? 1.0, p.joint ?? 0.6, p.micro ?? 0.0, p.microDepth ?? 0.0 ) },
			uClDirt: { value: new THREE.Vector4( p.streaks ?? 0.0, p.top ?? 8.6, p.grime ?? 0.0, p.seed ?? 0 ) },
		},
		fragmentPars: /* glsl */ `
			uniform vec3 uClAxis;
			uniform vec3 uClUp;
			uniform vec4 uClSheet;
			uniform vec4 uClDirt;
		`,
		fragmentSurface: /* glsl */ `
			float s = dot( vGymObjPos, uClAxis );
			float v = dot( vGymObjPos, uClUp );
			float sheet = uClSheet.x;
			float sid = floor( s / sheet );
			diffuseColor.rgb *= 1.0 + ( gymHash12( vec2( sid, 3.1 + uClDirt.w ) ) - 0.5 ) * 0.045;
			roughnessFactor += ( gymHash12( vec2( sid, 8.3 ) ) - 0.5 ) * 0.08;
			{
				float d = abs( fract( s / sheet + 0.5 ) - 0.5 ) * sheet;
				float aa = max( fwidth( s ), 1e-5 );
				float j = 1.0 - smoothstep( 0.0035 - aa, 0.0035 + aa, d );
				diffuseColor.rgb *= mix( 1.0, 1.0 - uClSheet.y, j );
				// slight lip at the joint
				float lip = ( 1.0 - smoothstep( 0.004, 0.012, d ) ) * gymDetailFade2( vec2( s * 60.0 ) );
				float sg = sign( fract( s / sheet + 0.5 ) - 0.5 );
				normal = gymPerturb( normal, uClAxis * sg * lip * 0.25, normalMatrix );
			}
			if ( uClSheet.z > 0.0 ) {
				float ph = s / uClSheet.z * 6.28318;
				float fade = gymDetailFade2( vec2( s / uClSheet.z ) );
				float prof = cos( ph );
				normal = gymPerturb( normal, uClAxis * sign( prof ) * pow( abs( prof ), 6.0 ) * uClSheet.w * fade, normalMatrix );
				diffuseColor.rgb *= 1.0 - 0.04 * fade * smoothstep( 0.6, 1.0, abs( sin( ph ) ) );
			}
			if ( uClDirt.x > 0.0 ) {
				float st = gymFbm( vec3( s * 3.0, v * 0.12, uClDirt.w ), 4 );
				float fromTop = smoothstep( uClDirt.y - 4.5, uClDirt.y - 0.2, v );
				float mask = smoothstep( 0.0, 0.55, st ) * fromTop * uClDirt.x;
				diffuseColor.rgb *= 1.0 - 0.28 * mask;
				roughnessFactor += 0.2 * mask;
			}
			if ( uClDirt.z > 0.0 ) {
				float g = ( 1.0 - smoothstep( 0.0, 1.1, v ) ) * ( 0.7 + 0.6 * gymFbm( vec3( s * 1.5, v * 3.0, 2.0 ), 3 ) );
				diffuseColor.rgb *= 1.0 - 0.3 * g * uClDirt.z;
			}
			roughnessFactor += 0.06 * gymFbm( vec3( s * 0.7, v * 0.7, 1.7 ), 3 );
		`,
	} );

}

// ---------------------------------------------------------------------------------------------
// Painted blockwork (running bond 440 x 215 mm): recessed mortar joints, per-block tone, rough
// paint texture. `axis` = the wall's horizontal direction.
export function createBlockworkMaterial( p = {} ) {

	const base = { color: p.color ?? 0x3a3c3f, roughness: 0.78, metalness: 0 };
	return custom( 'wh-blockwork', base, {
		uniforms: {
			uBkAxis: { value: new THREE.Vector3( ...( p.axis ?? [ 1, 0, 0 ] ) ).normalize() },
			uBk: { value: new THREE.Vector4( 0.44, 0.215, 0.01, p.variation ?? 0.06 ) },
		},
		fragmentPars: /* glsl */ `
			uniform vec3 uBkAxis;
			uniform vec4 uBk;
		`,
		fragmentSurface: /* glsl */ `
			float s = dot( vGymObjPos, uBkAxis );
			float v = vGymObjPos.y;
			float row = floor( v / uBk.y );
			float u = s / uBk.x + 0.5 * mod( row, 2.0 );
			vec2 id = vec2( floor( u ), row );
			vec2 f = vec2( fract( u ) * uBk.x, fract( v / uBk.y ) * uBk.y );
			vec2 de = min( f, vec2( uBk.x, uBk.y ) - f );
			float dist = min( de.x, de.y );
			float aa = max( fwidth( dist ), 1e-5 );
			float mortar = 1.0 - smoothstep( uBk.z * 0.5 - aa, uBk.z * 0.5 + aa, dist );
			float fadeJ = gymDetailFade2( vec2( s, v ) * 40.0 );
			diffuseColor.rgb *= 1.0 + ( gymHash12( id + 1.7 ) - 0.5 ) * uBk.w;
			diffuseColor.rgb *= mix( 1.0, 0.72, mortar * fadeJ );
			float bev = 1.0 - clamp( ( dist - uBk.z * 0.5 ) / 0.006, 0.0, 1.0 );
			vec3 dir = ( de.x < de.y ) ? uBkAxis * ( f.x < uBk.x * 0.5 ? -1.0 : 1.0 ) : vec3( 0.0, f.y < uBk.y * 0.5 ? -1.0 : 1.0, 0.0 );
			normal = gymPerturb( normal, -dir * bev * 0.6 * fadeJ * ( 1.0 - mortar ), normalMatrix );
			float fade = gymDetailFade( vGymObjPos, 220.0 );
			if ( fade > 0.0 ) {
				vec4 n1 = gymNoised( vGymObjPos * 220.0 );
				normal = gymPerturb( normal, n1.yzw * 0.06 * fade, normalMatrix );
			}
			roughnessFactor += 0.05 * gymFbm( vGymObjPos * 3.0, 2 );
		`,
	} );

}

// ---------------------------------------------------------------------------------------------
// Sled turf: blade noise, nap sheen, white lane lines along X at uLanes.xyz (z) and 5 m ticks,
// two worn runner tracks per lane.
export function createTurfMaterial( p = {} ) {

	const base = { color: p.color ?? 0x2b5226, roughness: 0.92, metalness: 0 };
	return custom( 'wh-turf', base, {
		uniforms: {
			uLanes: { value: new THREE.Vector4( ...( p.lanes ?? [ 10.45, 12.55, 14.65 ] ), p.lineWidth ?? 0.05 ) },
			uTicks: { value: new THREE.Vector2( p.tickFrom ?? - 26.8, p.tickStep ?? 5.0 ) },
		},
		fragmentPars: /* glsl */ `
			uniform vec4 uLanes;
			uniform vec2 uTicks;
			float whLine( float d, float w ) { float aa = max( fwidth( d ), 1e-5 ); return 1.0 - smoothstep( w * 0.5 - aa, w * 0.5 + aa, abs( d ) ); }
		`,
		fragmentSurface: /* glsl */ `
			vec2 tp = vGymObjPos.xz;
			float fade = gymDetailFade2( tp * 220.0 );
			float blades = gymNoise( vec3( tp * vec2( 220.0, 260.0 ), 1.0 ) );
			float tuft = gymFbm( vec3( tp * 6.0, 3.0 ), 3 );
			diffuseColor.rgb *= 1.0 + ( blades * 0.35 * fade ) + tuft * 0.12;
			diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 1.08, 0.9 ), 0.5 + 0.5 * gymFbm( vec3( tp * 0.3, 6.0 ), 2 ) );
			if ( fade > 0.0 ) {
				vec4 n1 = gymNoised( vec3( tp * 180.0, 2.0 ) );
				normal = gymPerturb( normal, vec3( n1.y, 0.0, n1.w ) * 0.25 * fade, normalMatrix );
			}
			// runner tracks: two per lane, lighter, flattened (lower roughness)
			float l1 = ( uLanes.x + uLanes.y ) * 0.5, l2 = ( uLanes.y + uLanes.z ) * 0.5;
			float tr = 0.0;
			for ( int i = 0; i < 2; i ++ ) {
				float c = i == 0 ? l1 : l2;
				tr += smoothstep( 0.22, 0.0, abs( abs( tp.y - c ) - 0.3 ) ) * ( 0.6 + 0.4 * gymNoise( vec3( tp * 2.0, 4.0 ) ) );
			}
			tr *= smoothstep( uTicks.x, uTicks.x + 3.0, tp.x );
			diffuseColor.rgb *= 1.0 + 0.22 * tr;
			roughnessFactor -= 0.12 * tr;
			// lane lines
			float ln = max( max( whLine( tp.y - uLanes.x, uLanes.w ), whLine( tp.y - uLanes.y, uLanes.w ) ), whLine( tp.y - uLanes.z, uLanes.w ) );
			float tk = whLine( mod( tp.x - uTicks.x + uTicks.y * 0.5, uTicks.y ) - uTicks.y * 0.5, 0.06 ) * step( uTicks.x + 1.0, tp.x );
			float nearLine = min( min( abs( tp.y - uLanes.x ), abs( tp.y - uLanes.z ) ), abs( tp.y - uLanes.y ) );
			float edgeTick = tk * ( 1.0 - step( 0.3, nearLine ) );
			float paint = max( ln, edgeTick ) * ( 0.85 + 0.15 * blades );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.78, 0.78, 0.74 ), paint );
		`,
	} );

}

// ---------------------------------------------------------------------------------------------
// Platform timber (oak-faced ply), grain along Z, board seams every 0.6 m in X.
export function createTimberMaterial( p = {} ) {

	const base = { color: p.color ?? 0x9a6f45, roughness: 0.55, metalness: 0 };
	return custom( 'wh-timber', base, {
		uniforms: { uBoard: { value: p.board ?? 0.6 } },
		fragmentPars: 'uniform float uBoard;',
		fragmentSurface: /* glsl */ `
			vec2 tp = vGymObjPos.xz;
			float bid = floor( tp.x / uBoard );
			float g = gymFbm( vec3( tp.x * 60.0 + bid * 13.0, tp.y * 2.5, bid ), 4 );
			float rings = sin( ( tp.x * 90.0 + g * 6.0 ) ) * 0.5 + 0.5;
			diffuseColor.rgb *= 0.86 + 0.18 * rings * gymDetailFade2( tp * 90.0 ) + 0.1 * g;
			diffuseColor.rgb *= 1.0 + ( gymHash12( vec2( bid, 1.0 ) ) - 0.5 ) * 0.12;
			float d = abs( fract( tp.x / uBoard + 0.5 ) - 0.5 ) * uBoard;
			float aa = max( fwidth( d ), 1e-5 );
			diffuseColor.rgb *= mix( 1.0, 0.45, 1.0 - smoothstep( 0.0015 - aa, 0.0015 + aa, d ) );
			// chalk dust + scuffs in the middle
			float dust = smoothstep( 0.3, 0.8, gymFbm( vec3( tp * 1.4, 2.0 ), 4 ) );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8, 0.79, 0.76 ), dust * 0.25 );
			roughnessFactor += 0.25 * dust;
		`,
	} );

}

// ---------------------------------------------------------------------------------------------
// Asphalt yard.
export function createAsphaltMaterial( p = {} ) {

	const base = { color: p.color ?? 0x232220, roughness: 0.9, metalness: 0 };
	return custom( 'wh-asphalt', base, {
		fragmentSurface: /* glsl */ `
			vec2 tp = vGymObjPos.xz;
			diffuseColor.rgb *= 1.0 + 0.18 * gymFbm( vec3( tp * 0.08, 1.0 ), 4 ) + 0.08 * gymFbm( vec3( tp * 0.9, 3.0 ), 3 );
			vec3 w = gymWorley2( tp * 70.0 );
			float fade = gymDetailFade2( tp * 70.0 );
			float a = ( 1.0 - smoothstep( 0.15, 0.35, w.x ) ) * step( 0.4, w.y );
			diffuseColor.rgb *= 1.0 + ( fract( w.y * 9.1 ) - 0.3 ) * 0.6 * a * fade;
			float pth = smoothstep( 0.35, 0.4, gymFbm( vec3( tp * 0.05, 7.0 ), 3 ) );
			diffuseColor.rgb *= 1.0 - 0.15 * pth;
			roughnessFactor += 0.06 * gymFbm( vec3( tp * 0.5, 4.0 ), 2 );
		`,
	} );

}

// ---------------------------------------------------------------------------------------------
// Galvanised spiral duct: helical lock seam (pitch uSeam.x) around the duct axis X.
export function createDuctMaterial( p = {} ) {

	const base = { color: p.color ?? 0x9fa5aa, roughness: 0.5, metalness: 1.0 };
	return custom( 'wh-duct', base, {
		uniforms: { uSeam: { value: new THREE.Vector4( p.pitch ?? 0.3, p.radius ?? 0.35, 0, 0 ) } },
		fragmentPars: 'uniform vec4 uSeam;',
		fragmentSurface: /* glsl */ `
			vec3 op = vGymObjPos;
			float ang = atan( op.z, op.y );
			float s = op.x / uSeam.x + ang / 6.28318;
			float sd = abs( fract( s + 0.5 ) - 0.5 ) * uSeam.x;
			float sm = 1.0 - smoothstep( 0.004, 0.012, sd );
			float fade = gymDetailFade2( vec2( s * 30.0 ) );
			normal = gymPerturb( normal, vec3( 1.0, 0.0, 0.0 ) * sign( fract( s + 0.5 ) - 0.5 ) * sm * 0.5 * fade, normalMatrix );
			diffuseColor.rgb *= mix( 1.0, 0.8, sm * fade );
			// spangle + streaks
			vec3 w = gymWorley2( vec2( op.x, ang * uSeam.y ) * 45.0 );
			diffuseColor.rgb *= 1.0 + ( w.y - 0.5 ) * 0.04 * gymDetailFade2( vec2( op.x, ang * uSeam.y ) * 45.0 );
			roughnessFactor += ( w.y - 0.5 ) * 0.06 + 0.08 * gymFbm( op * 2.0, 2 );
		`,
	} );

}

// ---------------------------------------------------------------------------------------------
// Mirror with box-projected (parallax-corrected) environment: reflections of the room line up
// with the room. `envMap` = cube capture from `probe`; `box` = the room's world bounds.
export function createMirrorMaterial( { envMap, probe, box } ) {

	const base = { color: 0xffffff, roughness: 0.02, metalness: 1.0, envMap, envMapIntensity: 1.0 };
	const uniforms = {
		uProbe: { value: probe.clone() },
		uBoxMin: { value: box.min.clone() },
		uBoxMax: { value: box.max.clone() },
	};
	const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
		'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );',
		/* glsl */ `reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
			{
				vec3 rbMax = ( uBoxMax - vGymWorldPos ) / reflectVec;
				vec3 rbMin = ( uBoxMin - vGymWorldPos ) / reflectVec;
				vec3 rbMinMax = max( rbMax, rbMin );
				float fa = min( min( rbMinMax.x, rbMinMax.y ), rbMinMax.z );
				vec3 hit = vGymWorldPos + reflectVec * fa;
				reflectVec = normalize( hit - uProbe );
			}`,
	);
	const m = new THREE.MeshStandardMaterial( { ...base, name: 'wh-mirror' } );
	return extendMaterial( m, {
		name: 'wh-mirror',
		uniforms,
		fragmentPars: 'uniform vec3 uProbe; uniform vec3 uBoxMin; uniform vec3 uBoxMax;',
		fragmentReplace: { '#include <envmap_physical_pars_fragment>': chunk },
		fallback: plain( { color: 0xdfe3e6, roughness: 0.03, metalness: 1.0 }, 'wh-mirror' ),
	} );

}

// ---------------------------------------------------------------------------------------------
export function createWarehouseMaterials() {

	const m = {
		// structure: dark charcoal painted steel (low gloss), galvanised purlins/rails
		steel: createPaintedSteelMaterial( { color: 0x26282b, roughness: 0.55, wear: 0.04, seed: 3 } ),
		steelLight: createPaintedSteelMaterial( { color: 0x5b5f64, roughness: 0.5, wear: 0.03, seed: 5 } ),
		galv: createZincMaterial( { roughness: 0.42, seed: 7 } ),
		// interior liner (white micro-rib) on walls and roof
		linerWall: createCladdingMaterial( { name: 'liner-wall', color: 0xd6d8d6, roughness: 0.55, axis: [ 1, 0, 0 ], sheet: 1.0, joint: 0.35, micro: 0.05, microDepth: 0.15 } ),
		linerWallZ: createCladdingMaterial( { name: 'liner-wall-z', color: 0xd6d8d6, roughness: 0.55, axis: [ 0, 0, 1 ], sheet: 1.0, joint: 0.35, micro: 0.05, microDepth: 0.15 } ),
		linerRoof: createCladdingMaterial( { name: 'liner-roof', color: 0xd9dbd9, roughness: 0.6, axis: [ 1, 0, 0 ], sheet: 1.0, joint: 0.3, micro: 0.05, microDepth: 0.12, side: THREE.DoubleSide } ),
		// exterior skin (anthracite) - profile is real geometry; shader adds joints + weathering
		skinWall: createCladdingMaterial( { name: 'skin-wall', color: 0x34383c, roughness: 0.48, metalness: 0.15, axis: [ 1, 0, 0 ], sheet: 1.0, joint: 0.15, streaks: 0.8, top: 8.6, grime: 0.6, seed: 1 } ),
		skinWallZ: createCladdingMaterial( { name: 'skin-wall-z', color: 0x34383c, roughness: 0.48, metalness: 0.15, axis: [ 0, 0, 1 ], sheet: 1.0, joint: 0.15, streaks: 0.8, top: 9.6, grime: 0.6, seed: 2 } ),
		skinRoof: createCladdingMaterial( { name: 'skin-roof', color: 0x55595d, roughness: 0.55, metalness: 0.2, axis: [ 1, 0, 0 ], up: [ 0, 0, 1 ], sheet: 1.0, joint: 0.1, streaks: 0.4, seed: 4 } ),
		plinth: createBlockworkMaterial( { color: 0x55575a, axis: [ 1, 0, 0 ], variation: 0.1 } ),
		plinthZ: createBlockworkMaterial( { color: 0x55575a, axis: [ 0, 0, 1 ], variation: 0.1 } ),
		blockX: createBlockworkMaterial( { color: 0x3b3d40, axis: [ 1, 0, 0 ] } ),
		blockZ: createBlockworkMaterial( { color: 0x3b3d40, axis: [ 0, 0, 1 ] } ),
		blockWhiteZ: createBlockworkMaterial( { color: 0xc9c9c4, axis: [ 0, 0, 1 ], variation: 0.03 } ),
		blockWhiteX: createBlockworkMaterial( { color: 0xc9c9c4, axis: [ 1, 0, 0 ], variation: 0.03 } ),
		concrete: createConcreteMaterial(),
		concreteYard: createConcreteMaterial( { color: 0x9a9893, roughness: 0.75, scuff: 0.3 } ),
		rubber: createGymFloorMaterial( { tileSize: 1.0 } ),
		rubberDeck: createGymFloorMaterial( { tileSize: 1.0, color: 0x202224, seed: 4 } ),
		rubberPlatform: createGymFloorMaterial( { tileSize: 1.0, color: 0x151617, flecks: 0.12, seed: 9 } ),
		turf: createTurfMaterial(),
		timber: createTimberMaterial(),
		asphalt: createAsphaltMaterial(),
		duct: createDuctMaterial(),
		rubberTrim: createRubberMaterial( { color: 0x121314, roughness: 0.7 } ),
		paintWhite: new THREE.MeshStandardMaterial( { color: 0xe8e6df, roughness: 0.6, name: 'wh-line-paint' } ),
		aluminium: new THREE.MeshStandardMaterial( { color: 0x3a3d41, roughness: 0.35, metalness: 0.8, name: 'wh-alu-frame' } ),
		stainless: new THREE.MeshStandardMaterial( { color: 0xc8ccd0, roughness: 0.22, metalness: 1.0, name: 'wh-stainless' } ),
		glass: new THREE.MeshStandardMaterial( { color: 0x9fb8bd, roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.16, depthWrite: false, name: 'wh-glass', side: THREE.DoubleSide } ),
		glassExt: new THREE.MeshStandardMaterial( { color: 0x6f8a92, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.45, depthWrite: false, name: 'wh-glass-ext' } ),
		// translucent polycarbonate rooflight / clerestory sheet, glowing with sky light
		rooflight: new THREE.MeshStandardMaterial( { color: 0xf2f4f2, emissive: new THREE.Color( 0xeef3f6 ), emissiveIntensity: 2.2, roughness: 0.6, transparent: true, opacity: 0.92, side: THREE.DoubleSide, name: 'wh-rooflight' } ),
		rooflightExt: new THREE.MeshStandardMaterial( { color: 0xc9cfd2, roughness: 0.3, metalness: 0.0, transparent: true, opacity: 0.85, name: 'wh-rooflight-ext' } ),
		lampHousing: new THREE.MeshStandardMaterial( { color: 0x2c2e31, roughness: 0.45, metalness: 0.7, name: 'wh-highbay-housing' } ),
		lamp: new THREE.MeshBasicMaterial( { color: new THREE.Color( 0xfff1de ).multiplyScalar( 18 ), name: 'wh-highbay-emitter' } ),
		downlight: new THREE.MeshBasicMaterial( { color: new THREE.Color( 0xfff0dc ).multiplyScalar( 8 ), name: 'wh-downlight' } ),
		ceiling: new THREE.MeshStandardMaterial( { color: 0x2b2d30, roughness: 0.8, name: 'wh-ceiling-black' } ),
		grass: new THREE.MeshStandardMaterial( { color: 0x48582f, roughness: 0.95, name: 'wh-grass' } ),
		fence: new THREE.MeshStandardMaterial( { color: 0x2c3a33, roughness: 0.5, metalness: 0.3, name: 'wh-fence' } ),
		bark: new THREE.MeshStandardMaterial( { color: 0x3b3128, roughness: 0.9, name: 'wh-bark' } ),
		foliage: new THREE.MeshStandardMaterial( { color: 0x3f5a2a, roughness: 0.85, flatShading: true, name: 'wh-foliage' } ),
	};
	for ( const k of [ 'skinWall', 'skinWallZ', 'skinRoof', 'linerWall', 'linerWallZ', 'linerRoof' ] ) m[ k ].shadowSide = THREE.DoubleSide;
	return m;

}
