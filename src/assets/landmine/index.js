// Post landmine (`landmine`), commercial post-landmine style: a solid 1.875 in post dropped through the
// bores of two black 25 kg bumpers lying flat (the plate stack is the base), a U yoke welded on the
// post top, and a 10 in sleeve tube (2 in bore) welded to a pivot block that turns on a 5/8 in bolt
// through the yoke. Two real joints: yaw (the post turns in the plate bores, 360 deg) and pitch (the
// sleeve about the bolt). An Olympic bar's sleeve end goes into the tube and follows both. No brand decal.
//
// build( { yaw = 25, pitch = 30, barbell = 'mens20', load = 'none', detail = 'high', finish } )
//   yaw   deg about the post (live: setYaw), any value (wrapped to -180..180)
//   pitch deg of the sleeve above horizontal (live: setPitch), clamped to [pitchMin, 90]; pitchMin is
//         where the tube, the bar's far end or its plates meet the plate stack / floor (per build)
//   barbell 'mens20' | 'womens15' | 'none'
//   load  'none' | '20' (one 20 kg colour bumper + spring clip on the free sleeve) | '2x25' (two 25 kg)
// Hierarchy: root > base-plates (bumper instances), swivel (yaw: post, yoke, bolt) > sleeve (pitch:
// pivot block + tube) > bar. userData.anchors.landmine = { pivot, sleeve: { start, end, axis, bore } }
// (in the sleeve group's frame), userData.state = { yaw, pitch, pitchMin, pitchMax }.
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, followHostFinish, applyFinish, resetFinish } from '../../core/finish.js';
import { revolveProfile, orientAxis, createPlateGeometry, createBevelBoxGeometry, INCH } from '../../geometry/index.js';
import { createHexBoltHeadGeometry, createHexNutGeometry, createWasherGeometry, mergeAll } from '../../geometry/hardware.js';
import { createBumperInstances, bumperFrame } from '../bumper-plates/plates.js';
import { bumperSpec } from '../bumper-plates/sizes.js';
import { build as buildBarbell } from '../olympic-barbell/index.js';
import { getMount, loadPlates, lowestPlatePoint } from '../_shared/plate-loading.js';

const MM = 0.001, D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/** Every dimension (m). SOURCE = published commercial dimensions, else ESTIMATED. */
export const LM = Object.freeze( ( () => {

	const base = bumperSpec( 25, 'kg', 'bumper-black' );
	const stack = 2 * base.T; // two 25 kg black bumpers
	const post = { r: 1.875 * INCH / 2, len: 7.25 * INCH }; // SOURCE 47.6 x 184
	const yoke = { t: 6 * MM, baseT: 6 * MM, gap: 65 * MM, depth: 64 * MM, head: 34 * MM };
	const block = { w: 63 * MM, h: 2.5 * INCH, back: 25 * MM, front: 25 * MM, r: 4 * MM };
	const tube = { len: 10 * INCH, ri: 2 * INCH / 2, ro: 2.5 * INCH / 2 }; // SOURCE 254 long, 50.8 bore; OD est.
	const baseTop = post.len + yoke.baseT;
	// bolt height: the block's corners (block.back behind the bolt) clear the yoke base at every pitch
	const pivotY = baseTop + Math.hypot( block.back, block.h / 2 ) + 2.5 * MM;
	return { base, stack, post, yoke, block, tube, baseTop, pivotY, bolt: { d: 5 / 8 * INCH }, tipGap: 1 * MM, pitchMax: 90 };

} )() );

const DETAIL = { high: { seg: 48, small: 24 }, low: { seg: 24, small: 12 }, far: { seg: 12, small: 8 } };
const lathe = ( prof, seg, axis = 'y', closed = true ) => orientAxis( revolveProfile( prof, { segments: seg, closed, creaseAngle: 35 } ), axis );

/** Plate in the YZ plane (shape x = z, shape y = y), thickness t along X centred on x. */
function yzPlate( shape, t, x, bevel = 0.8 * MM ) {

	const g = createPlateGeometry( shape, { thickness: t, bevel, bevelSegments: 2, curveSegments: 16, creaseAngle: 50 } );
	g.computeBoundingBox();
	const zc = ( g.boundingBox.min.z + g.boundingBox.max.z ) / 2;
	return g.translate( 0, 0, - zc ).rotateY( - Math.PI / 2 ).translate( x, 0, 0 ); // extrusion -> X, shape x -> Z

}

/** Swivel parts (yaw frame: post axis = Y, origin on the floor): post, yoke, bolt. */
function swivelParts( det ) {

	const K = LM, Y = K.yoke, frame = [], hardware = [];
	const c = 1.2 * MM;
	frame.push( lathe( [ [ 0, 0 ], [ K.post.r - c, 0 ], [ K.post.r, c ], [ K.post.r, K.post.len + 0.5 * MM ], [ 0, K.post.len + 0.5 * MM ] ], det.seg ) );
	// yoke base plate on the post top
	frame.push( createBevelBoxGeometry( { width: Y.gap + 2 * Y.t, height: Y.baseT, depth: Y.depth, radius: 1.2 * MM, segments: 2 } ).translate( 0, K.post.len + Y.baseT / 2, 0 ) );
	// side plates: rectangle from the base up to the bolt, rounded top round the bolt, bolt hole
	const s = new THREE.Shape(), hd = Y.depth / 2, top = K.pivotY;
	s.moveTo( - hd, K.post.len + 0.5 * MM );
	s.lineTo( hd, K.post.len + 0.5 * MM );
	s.lineTo( hd, top );
	s.absarc( 0, top, hd, 0, Math.PI, false );
	s.lineTo( - hd, K.post.len + 0.5 * MM );
	const hole = new THREE.Path();
	hole.absarc( 0, top, K.bolt.d / 2 + 0.6 * MM, 0, Math.PI * 2, true );
	s.holes.push( hole );
	for ( const sx of [ - 1, 1 ] ) frame.push( yzPlate( s, Y.t, sx * ( Y.gap / 2 + Y.t / 2 ) ) );
	// 5/8 in bolt along X: head + washer on +X, washer + nut + thread end on -X
	const xo = Y.gap / 2 + Y.t;
	const shank = lathe( [ [ 0, - xo - 22 * MM ], [ K.bolt.d / 2, - xo - 22 * MM ], [ K.bolt.d / 2, xo + 2 * MM ], [ 0, xo + 2 * MM ] ], det.small, 'x' );
	hardware.push( shank.translate( 0, top, 0 ) );
	const wP = createWasherGeometry( { outerDiameter: 34 * MM, innerDiameter: 17 * MM, thickness: 3 * MM } ).rotateZ( - Math.PI / 2 ).translate( xo, top, 0 );
	const head = createHexBoltHeadGeometry( { acrossFlats: 24 * MM, height: 10 * MM } ).rotateZ( - Math.PI / 2 ).translate( xo + 3 * MM, top, 0 );
	const wN = createWasherGeometry( { outerDiameter: 34 * MM, innerDiameter: 17 * MM, thickness: 3 * MM } ).rotateZ( Math.PI / 2 ).translate( - xo, top, 0 );
	const nut = createHexNutGeometry( { acrossFlats: 24 * MM, height: 14 * MM, boreRadius: 8 * MM } ).rotateZ( Math.PI / 2 ).translate( - xo - 3 * MM, top, 0 );
	hardware.push( wP, head, wN, nut );
	return { frame: mergeAll( frame, 'swivel-frame' ), hardware: mergeAll( hardware, 'swivel-bolt' ) };

}

function flipWinding( g ) {

	const ix = g.index.array;
	for ( let i = 0; i < ix.length; i += 3 ) [ ix[ i + 1 ], ix[ i + 2 ] ] = [ ix[ i + 2 ], ix[ i + 1 ] ];
	return g;

}

/** Sleeve parts (pitch frame: origin on the bolt axis, tube axis +Z): pivot block + tube with a mouth chamfer. */
function sleeveGeometry( det ) {

	const K = LM, B = K.block, T = K.tube, z0 = B.front;
	const block = createBevelBoxGeometry( { width: B.w, height: B.h, depth: B.back + B.front, radius: B.r, segments: 3 } ).translate( 0, 0, ( B.front - B.back ) / 2 );
	const c = 1.5 * MM;
	// tube wall (closed (r, y) loop, solid on the left): weld end at y = 0, mouth at y = len
	const tube = lathe( [
		[ T.ri, - 1 * MM ], [ T.ro - 2 * MM, - 1 * MM ], [ T.ro, 1 * MM ], [ T.ro, T.len - c ], [ T.ro - c, T.len ], [ T.ri + c, T.len ], [ T.ri, T.len - c ],
	], det.seg, 'z' ).translate( 0, 0, z0 );
	// the bore floor is the block face (a disc so the bore does not show the block's bevel)
	const floor = new THREE.CircleGeometry( T.ri + 0.2 * MM, det.seg ).translate( 0, 0, z0 + 0.05 * MM );
	floor.setIndex( floor.index ?? [ ...Array( floor.attributes.position.count ).keys() ] );
	return mergeAll( [ block, tube, floor ], 'landmine-sleeve' );

}

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high;
	const detail = DETAIL[ options.detail ] ? options.detail : 'high';
	const K = LM;
	const root = new THREE.Group();
	root.name = 'landmine';
	const swivel = new THREE.Group();
	swivel.name = 'swivel';
	root.add( swivel );
	const sleeve = new THREE.Group();
	sleeve.name = 'sleeve';
	sleeve.position.set( 0, K.pivotY, 0 );
	swivel.add( sleeve );
	const add = ( parent, geo, slot, name, o = {} ) => {

		const m = new THREE.Mesh( geo, undefined );
		m.name = name;
		finishTag( m, slot, o );
		parent.add( m );
		return m;

	};
	const S = swivelParts( det );
	add( swivel, S.frame, 'frame', 'post-yoke' );
	add( swivel, S.hardware, 'hardware', 'pivot-bolt' );
	add( sleeve, sleeveGeometry( det ), 'frame', 'sleeve-tube' );

	root.userData.dims = { width: 0.45, depth: 0.45, stack: + K.stack.toFixed( 4 ), postTop: + K.post.len.toFixed( 4 ), pivotY: + K.pivotY.toFixed( 4 ), sleeveLength: K.tube.len, bore: 2 * K.tube.ri };
	const zMouth = K.block.front + K.tube.len;
	root.userData.anchors = {
		landmine: {
			pivot: V( 0, K.pivotY, 0 ), // in the swivel (yaw) frame
			sleeve: { frame: 'sleeve', start: V( 0, 0, zMouth ), end: V( 0, 0, K.block.front ), axis: V( 0, 0, 1 ), bore: 2 * K.tube.ri, depth: K.tube.len },
			post: { axis: V( 0, 1, 0 ), radius: K.post.r, length: K.post.len },
		},
	};
	root.userData.parts = { swivel, sleeve };
	root.userData.detail = detail;
	initFinish( root, meta, options.finish );

	// base: two black 25 kg bumpers lying flat round the post
	let y = 0;
	const mats = [ 0, 1 ].map( ( i ) => {

		const m = bumperFrame( V( 0, y + K.base.h, 0 ), V( 0, 1, 0 ), 0.7 + 1.9 * i );
		y += K.base.T;
		return m;

	} );
	const plates = createBumperInstances( [ 25, 25 ], mats, { material: 'bumper-black', detail } );
	plates.name = 'base-plates';
	root.add( plates );
	followHostFinish( root, plates );
	root.userData.parts.plates = plates;

	// the bar: its +X sleeve end in the tube, 1 mm off the bore floor, coaxial
	const barVariant = [ 'mens20', 'womens15' ].includes( options.barbell ?? 'mens20' ) ? ( options.barbell ?? 'mens20' ) : null;
	if ( barVariant ) {

		const bar = buildBarbell( { variant: barVariant } );
		const bs = bar.userData.barSpec;
		bar.name = 'bar';
		bar.rotation.y = Math.PI / 2; // bar +X -> sleeve -Z (into the tube)
		bar.position.set( 0, - bs.axisY, K.block.front + K.tipGap + bs.length / 2 );
		sleeve.add( bar );
		bar.userData.finishFollow = ( preset ) => ( preset ? applyFinish( bar, preset ) : resetFinish( bar ) );
		followHostFinish( root, bar );
		const load = { '20': [ 20 ], '2x25': [ 25, 25 ] }[ options.load ];
		if ( load ) loadPlates( getMount( bar, 'left' ), load, { units: 'kg', material: 'bumper', detail, collar: 'spring' } );
		root.userData.parts.bar = bar;
		root.userData.barTip = { local: V( 0, 0, K.block.front + K.tipGap ) };

	}

	// pitch limits for this build
	const state = { yaw: 0, pitch: 0, pitchMin: - 10, pitchMax: K.pitchMax };
	root.userData.state = state;
	const pose = () => {

		swivel.rotation.y = state.yaw * D2R;
		sleeve.rotation.x = - state.pitch * D2R; // +pitch lifts the mouth (+Z) up
		root.updateMatrixWorld( true );

	};
	state.pitchMin = pitchFloor( root, state, pose );
	root.userData.setYaw = ( deg ) => {

		const d = Number( deg ) || 0;
		state.yaw = ( ( ( d + 180 ) % 360 ) + 360 ) % 360 - 180;
		pose();
		return state.yaw;

	};
	root.userData.setPitch = ( deg ) => {

		state.pitch = THREE.MathUtils.clamp( Number( deg ) || 0, state.pitchMin, state.pitchMax );
		pose();
		return state.pitch;

	};
	root.userData.setSwivel = ( o = {} ) => {

		if ( o.yaw != null ) root.userData.setYaw( o.yaw );
		if ( o.pitch != null ) root.userData.setPitch( o.pitch );
		return { ...state };

	};
	root.userData.setYaw( options.yaw ?? 25 );
	root.userData.setPitch( options.pitch ?? 30 );
	return root;

}

/**
 * Lowest pitch (deg, 0.05 deg steps): the tube's underside clears the top plate, and the bar, its
 * plates and collars stay above the floor. Measured on the meshes at each trial pitch (yaw 0).
 */
function pitchFloor( root, state, pose ) {

	const K = LM;
	const bar = root.userData.parts.bar;
	const p = V();
	const clear = ( deg ) => {

		state.pitch = deg;
		pose();
		// tube over the plate stack: its lowest generator (0, -ro, z) and the block's bottom edge, every 2 mm
		const sm = root.userData.parts.sleeve.matrixWorld;
		for ( let z = - K.block.back; z <= K.block.front + K.tube.len; z += 0.002 ) {

			p.set( 0, z < K.block.front ? - K.block.h / 2 : - K.tube.ro, z ).applyMatrix4( sm );
			if ( Math.hypot( p.x, p.z ) <= K.base.R + 1 * MM && p.y < K.stack + 0.5 * MM ) return false;
			if ( p.y < K.baseTop + 0.5 * MM && Math.abs( z ) < K.block.back + 1e-9 && z < K.block.front ) return false;

		}

		if ( ! bar ) return true;
		if ( lowestPlatePoint( bar ) < 0.5 * MM ) return false;
		let low = Infinity;
		bar.traverse( ( m ) => {

			if ( ! m.isMesh || m.isInstancedMesh ) return;
			const a = m.geometry.attributes.position;
			for ( let i = 0; i < a.count; i += 3 ) low = Math.min( low, p.fromBufferAttribute( a, i ).applyMatrix4( m.matrixWorld ).y );

		} );
		return low >= 0.5 * MM;

	};
	let lo = - 12, hi = 20;
	if ( clear( lo ) ) return lo;
	while ( hi - lo > 0.05 ) {

		const mid = ( lo + hi ) / 2;
		if ( clear( mid ) ) hi = mid; else lo = mid;

	}

	return Math.ceil( hi * 20 ) / 20;

}
