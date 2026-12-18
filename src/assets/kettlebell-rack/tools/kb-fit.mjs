// Kettlebells-on-rack fit, measured on the real triangles (check-fit.mjs BELLS block).
// checkRack( label, rack ) -> { lines: [{ ok, msg }] }
//   per bell: base pad sits on the tray (raycasts down onto the rack's own meshes at the pad centre
//   and 8 points on the pad rim: every hit within 0.5 mm of the base), pad wholly on the flat (inside
//   the bends and lips), clear of the uprights and its neighbours, under the tier above; no rack
//   vertex inside the bell (sphere / handle envelope).
import * as THREE from 'three';
import { KB, yCentre, hornX, barY } from '../../kettlebells/sizes.js';
import { RACK } from '../index.js';

const TOL = 0.0005;
const mm = ( v ) => ( v * 1000 ).toFixed( 2 );

export function bellFrames( rack ) {

	const bells = rack.userData.parts?.bells;
	if ( ! bells ) return [];
	rack.updateMatrixWorld( true );
	const body = bells.children.find( ( m ) => m.userData.kbPart === 'body' );
	const out = [], m = new THREE.Matrix4();
	for ( let k = 0; k < body.count; k ++ ) {

		body.getMatrixAt( k, m );
		const w = m.clone().premultiply( body.matrixWorld );
		out.push( { weight: body.userData.specs[ k ].weight, matrix: w, pos: new THREE.Vector3().setFromMatrixPosition( w ) } );

	}

	return out;

}

export function checkRack( label, rack, o = {} ) {

	const lines = [], K = RACK;
	const ok = ( c, msg ) => lines.push( { ok: !! c, msg: `${label}: ${msg}` } );
	rack.updateMatrixWorld( true );
	const meshes = [];
	rack.traverse( ( m ) => {

		if ( m.isMesh && ! m.isInstancedMesh ) meshes.push( m );

	} );
	const ray = new THREE.Raycaster();
	const bells = bellFrames( rack );
	const flatZ = K.tray.depth / 2 - K.tray.t - K.tray.rIn, flatX = K.tray.len / 2;
	let worstGap = 0, worstPad = Infinity, worstUp = Infinity, worstNb = Infinity, worstHead = Infinity, inside = 0;
	const pts = [ [ 0, 0 ], ...Array.from( { length: 8 }, ( _, i ) => [ Math.cos( i * Math.PI / 4 ) * ( KB.baseR - 0.004 ), Math.sin( i * Math.PI / 4 ) * ( KB.baseR - 0.004 ) ] ) ];
	for ( const b of bells ) {

		for ( const [ dx, dz ] of pts ) {

			ray.set( new THREE.Vector3( b.pos.x + dx, b.pos.y + 0.05, b.pos.z + dz ), new THREE.Vector3( 0, - 1, 0 ) );
			const hit = ray.intersectObjects( meshes, false )[ 0 ];
			const gap = hit ? b.pos.y - hit.point.y : Infinity;
			if ( Math.abs( gap ) > Math.abs( worstGap ) ) worstGap = gap;

		}

		// pad on the flat: margins to the tray end and to the start of the bends (front / back)
		worstPad = Math.min( worstPad, flatX - ( Math.abs( b.pos.x ) + KB.baseR ), flatZ - ( Math.abs( b.pos.z ) + KB.baseR ) );
		worstUp = Math.min( worstUp, K.xIn - ( Math.abs( b.pos.x ) + KB.R ) );
		for ( const c of bells ) if ( c !== b && Math.abs( c.pos.y - b.pos.y ) < 0.01 ) worstNb = Math.min( worstNb, c.pos.distanceTo( b.pos ) - 2 * KB.R );
		// headroom under the tier above (bottom tier only)
		if ( Math.abs( b.pos.y - K.tops.bottom ) < 1e-6 ) worstHead = Math.min( worstHead, ( K.tops.top - K.tray.t - K.bracket.leg ) - ( b.pos.y + KB.height ) );
		// rack vertices inside the bell envelope (sphere, horn + handle box), in the bell's frame
		const inv = b.matrix.clone().invert(), p = new THREE.Vector3();
		for ( const m of meshes ) {

			const pos = m.geometry.attributes.position;
			for ( let i = 0; i < pos.count; i ++ ) {

				p.fromBufferAttribute( pos, i ).applyMatrix4( m.matrixWorld ).applyMatrix4( inv );
				if ( p.y < 0.001 ) continue; // the tray under the pad
				const inS = p.distanceTo( new THREE.Vector3( 0, yCentre(), 0 ) ) < KB.R - TOL;
				const inH = Math.abs( p.x ) < hornX() + KB.barR - TOL && p.y < barY() + KB.barR - TOL && p.y > yCentre() && Math.abs( p.z ) < KB.barR - TOL;
				if ( inS || inH ) inside ++;

			}

		}

	}

	ok( bells.length === ( o.count ?? bells.length ) && bells.length > 0, `${bells.length} kettlebells on the trays` );
	ok( Math.abs( worstGap ) <= TOL, `base pads on the tray: worst gap ${mm( worstGap )} mm over ${bells.length * pts.length} raycasts (centre + 8 rim points each)` );
	ok( worstPad >= 0.002, `pads wholly on the flat, >= ${mm( worstPad )} mm from the tray ends / bends` );
	ok( worstUp >= 0.005, `clear of the uprights by >= ${mm( worstUp )} mm` );
	ok( bells.length < 2 || worstNb >= 0.005, `neighbours apart by >= ${mm( worstNb )} mm (body to body)` );
	ok( worstHead === Infinity || worstHead >= 0.1, `headroom under the top tray >= ${worstHead === Infinity ? 'n/a' : mm( worstHead )} mm (hand in to lift)` );
	ok( inside === 0, `no rack vertex inside any bell (${inside})` );
	return { lines };

}
