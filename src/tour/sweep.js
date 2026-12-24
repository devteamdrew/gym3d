// The live colour change: a finish runs along a row of machines as a soft front in world space, then runs back.
// The machines keep their own materials (paint texture, stitching, wear, light); only the base colour and metalness of
// the slots named by the preset are blended, per pixel, by world x. Pure function of tour time: two uniforms.
import * as THREE from 'three';
import { findPreset } from '../core/finish-presets.js';

const SLOTS = [ 'frame', 'arm', 'cover', 'upholstery', 'accent' ];

/**
 * @param wh      the warehouse
 * @param o { ids: slot ids of the row, preset, out: { t0, t1, x0, x1 }, back: { t0, t1, x0, x1 }, soft (m) }
 *          out runs from x0 to x1 and leaves the preset behind it; back runs over it and restores the gym's finish.
 */
export function createSweep( wh, o ) {

	const preset = findPreset( o.preset ), row = new Set( o.ids ), kinds = wh.equipment.kinds.filter( ( k ) => k.slots.some( ( s ) => row.has( s.id ) ) );
	const u = { uSwOut: { value: new THREE.Vector2( 1e6, 1 ) }, uSwBack: { value: new THREE.Vector2( 1e6, 1 ) }, uSwSoft: { value: o.soft ?? 0.3 } }; // ( front x, direction )
	const done = new Map(), issues = [];
	for ( const k of kinds ) {

		if ( k.slots.length > 1 ) issues.push( `${k.slots[ 0 ].id}: shares its materials with ${k.slots.length - 1} more` );
		for ( const p of k.parts ) {

			const slot = p.src.userData.finishSlot, mesh = p.im ?? p.copies[ 0 ], m = mesh.material;
			if ( ! SLOTS.includes( slot ) || done.has( m ) || ! m.isMeshStandardMaterial ) continue;
			const v = preset.slots[ slot ] ?? ( slot === 'arm' || slot === 'cover' ? preset.slots.frame : null );
			if ( ! v ) continue;
			const own = { uSwColor: { value: new THREE.Color( v.color ) }, uSwMetal: { value: v.metalness ?? 0 } };
			const prev = m.onBeforeCompile, key = `${m.customProgramCacheKey()}|sweep`;
			m.onBeforeCompile = function ( shader, r ) {

				prev.call( this, shader, r );
				Object.assign( shader.uniforms, u, own );
				const a = 'vec4 diffuseColor = vec4( diffuse, opacity );', b = '#include <metalnessmap_fragment>';
				if ( ! shader.fragmentShader.includes( a ) || ! shader.fragmentShader.includes( b ) || ! shader.fragmentShader.includes( 'vGymWorldPos' ) ) throw new Error( 'sweep: material has no world position or colour anchor' );
				shader.fragmentShader = shader.fragmentShader
					.replace( 'void main() {', `uniform vec2 uSwOut, uSwBack; uniform float uSwSoft, uSwMetal; uniform vec3 uSwColor;
						float swPassed( vec2 f, float x ) { return smoothstep( - uSwSoft, uSwSoft, ( f.x - x ) * f.y ); }
						void main() {
							float swK = swPassed( uSwOut, vGymWorldPos.x ) * ( 1.0 - swPassed( uSwBack, vGymWorldPos.x ) );` )
					.replace( a, 'vec4 diffuseColor = vec4( mix( diffuse, uSwColor, swK ), opacity );' )
					.replace( b, `${b}\n	metalnessFactor = mix( metalnessFactor, uSwMetal, swK );` );

			};
			m.customProgramCacheKey = () => key;
			m.needsUpdate = true;
			done.set( m, slot );

		}

	}

	// the same material must not be on a machine outside the row
	for ( const k of wh.equipment.kinds ) if ( ! kinds.includes( k ) ) for ( const p of k.parts ) if ( done.has( ( p.im ?? p.copies[ 0 ] ).material ) ) issues.push( `${k.slots[ 0 ].id} shares a material with the row` );

	const run = ( v, f, t ) => {

		const dir = Math.sign( f.x1 - f.x0 ), s = THREE.MathUtils.clamp( ( t - f.t0 ) / ( f.t1 - f.t0 ), 0, 1 ), e = s * s * ( 3 - 2 * s ), pad = 2 * u.uSwSoft.value * dir;
		// ( front - x ) * dir > 0 where the front has passed; the pads keep both ends fully clear of the row
		v.set( THREE.MathUtils.lerp( f.x0 - pad, f.x1 + pad, e ), dir );

	};

	return { issues, materials: done.size, setTime( t ) { run( u.uSwOut.value, o.out, t ); run( u.uSwBack.value, o.back, t ); } };

}
