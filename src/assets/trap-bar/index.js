// Trap / hex bar (modelled on a commercial design).
//
// Frame: the sleeves' common axis along X, centred; +Z front (the lifter stands inside the frame
// facing +Z, handles left and right of them). Unloaded, the bar lies on its sleeves (48.5 mm pipe,
// thicker than the 38 mm frame): axis at y = 24.25 mm.
//
// Parts: welded 1.5 in square-tube octagon frame (pointed ends at the sleeves, a shallow kink in the
// middle of each long side, reinforcement straps over the kinks), two in-frame knurled LOW handles
// and two raised knurled STIRRUP handles (34 mm), sleeve pipes running through the frame points to a
// cross plate with windowed top / bottom gussets, welded plate collars, plastic end plugs, weld beads.
//
// build( { handles = 'raised' | 'low', load, detail, finish, seed } )
//   handles  'low' flips the bar over (stirrups point down, the in-frame handles are used)
//   load     plates per side ('kg:20,10' | [45] lb): the bar then rests on its plates
// userData.barSpec      plates through plate-loading.js (stop face = the collar's outer face)
// userData.handles      { raised: { centre, axis }, low: {...} } handle centres in the root frame
// checkFits()           floor + plates fit report for tools/check-fit.mjs
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { createPlateGeometry, mergeAll } from '../../geometry/index.js';
import { createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { V3, lathe, mirrorX, addRod, mitredFrame, roundedRectSection, stats } from '../ez-curl-bar/bar-kit.js';
import { loadBar } from '../ez-curl-bar/stage.js';
import { plateSpec } from '../iron-plates/index.js';

const IN = 0.0254;

/** Dimensions (metres). SOURCE = published commercial dimensions; others ESTIMATED. */
export const DIM = {
	overall: 88.5 * IN, // 2.248 SOURCE
	width: 28.5 * IN, // 0.724 SOURCE (frame outer width)
	tube: 1.5 * IN, // 0.0381 SOURCE square tube
	tubeR: 0.0035, // outer corner radius
	sleeveD: 1.91 * IN, // 0.0485 SOURCE (1.5 in SCH 80 pipe)
	loadable: 16 * IN, // 0.4064 SOURCE
	handleD: 0.034, // SOURCE 1.34 in
	handleSpacing: 25 * IN, // 0.635 SOURCE, on centre
	handleRise: 8.25 * IN - 0.02425, // raised handle centre above the axis (unloaded: 210 mm above the floor) SOURCE
	tipX: 0.668, // frame point (centre line) at the sleeve
	cornerX: 0.42, cornerZ: 0.254, // frame corner where the diagonal meets the long side
	gripHalf: 0.19, // raised grip (polyline corner), half length
	collarD: 0.075, collarW: 0.0095,
	crossX: 0.52, // cross plate inside the frame point (sleeve pipe starts here)
};

const finishMeta = meta;

export function build( options = {} ) {

	const D = DIM;
	const seed = options.seed ?? 0;
	const low = options.handles === 'low';
	const detail = options.detail === 'low' ? 'low' : 'high';
	const Rs = D.sleeveD / 2, t = D.tube, h = t / 2;
	const xe = D.overall / 2, xcOut = xe - D.loadable, xcIn = xcOut - D.collarW;
	const sideZ = D.width / 2 - h; // long-side centre line at the middle kink

	const root = new THREE.Group();
	root.name = 'trap-bar';
	const body = new THREE.Group(); // everything; flipped about X for the low handles
	body.name = 'trap-bar body';
	body.position.y = Rs;
	if ( low ) body.rotation.x = Math.PI;
	root.add( body );
	const tag = ( mesh, slot, o, name ) => {

		finishTag( mesh, slot, o );
		mesh.name = name;
		return mesh;

	};

	// ---- frame: octagon of square tube, sharp mitred corners --------------------------------------
	const oct = [
		V3( D.tipX, 0, 0 ), V3( D.cornerX, 0, D.cornerZ ), V3( 0, 0, sideZ ), V3( - D.cornerX, 0, D.cornerZ ),
		V3( - D.tipX, 0, 0 ), V3( - D.cornerX, 0, - D.cornerZ ), V3( 0, 0, - sideZ ), V3( D.cornerX, 0, - D.cornerZ ),
	];
	const sq = roundedRectSection( t, t, D.tubeR, detail === 'high' ? 4 : 2 );
	const frameGeos = [ mitredFrame( oct, sq, { closed: true } ) ];

	// reinforcement straps over the corner and middle kinks (top and bottom), 5 mm plate
	const strap = ( p, a, b, len ) => {

		const tA = p.clone().sub( a ).normalize(), tB = b.clone().sub( p ).normalize();
		const left = ( tv ) => V3( tv.z, 0, - tv.x );
		const half = t / 2 - 0.0035;
		const meet = ( sgn ) => {

			// intersection of the two offset edge lines (2D in XZ)
			const A = p.clone().addScaledVector( left( tA ), sgn * half ), B = p.clone().addScaledVector( left( tB ), sgn * half );
			const den = tA.x * tB.z - tA.z * tB.x;
			if ( Math.abs( den ) < 1e-9 ) return A;
			const u = ( ( B.x - A.x ) * tB.z - ( B.z - A.z ) * tB.x ) / den;
			return A.addScaledVector( tA, u );

		};

		const ring = [];
		for ( const sgn of [ 1, - 1 ] ) {

			const A0 = p.clone().addScaledVector( left( tA ), sgn * half ).addScaledVector( tA, - len );
			const B1 = p.clone().addScaledVector( left( tB ), sgn * half ).addScaledVector( tB, len );
			if ( sgn > 0 ) ring.push( A0, meet( 1 ), B1 );
			else ring.push( B1, meet( - 1 ), A0 );

		}

		let pts = ring.map( ( v ) => new THREE.Vector2( v.x, - v.z ) );
		if ( THREE.ShapeUtils.isClockWise( pts ) ) pts = pts.reverse();
		const out = [];
		for ( const sg of [ 1, - 1 ] ) {

			const g = createPlateGeometry( new THREE.Shape( pts ), { thickness: 0.005, bevel: 0.0012, bevelSegments: 2, curveSegments: 4 } );
			g.rotateX( - Math.PI / 2 ); // plate normal Z -> Y, shape y -> -Z
			g.translate( 0, sg * ( h + 0.0025 ), 0 );
			out.push( g );

		}

		return out;

	};

	for ( let i = 0; i < oct.length; i ++ ) {

		if ( i % 4 === 0 ) continue; // the points carry the sleeve gussets instead
		frameGeos.push( ...strap( oct[ i ], oct[ ( i + oct.length - 1 ) % oct.length ], oct[ ( i + 1 ) % oct.length ], 0.075 ) );

	}

	// cross plates inside the frame points + windowed top / bottom gussets
	const diagZ = ( x ) => ( D.tipX - x ) / ( D.tipX - D.cornerX ) * D.cornerZ; // diagonal centre line z at x
	for ( const s of [ 1, - 1 ] ) {

		const x = s * D.crossX, zc = diagZ( D.crossX ) - h + 0.001;
		const cross = createPlateGeometry( roundedShape( 0.008, 2 * zc ), { thickness: t - 0.002, bevel: 0.001, bevelSegments: 1, curveSegments: 2 } );
		cross.rotateX( - Math.PI / 2 ).translate( x, 0, 0 );
		frameGeos.push( cross );
		for ( const zs of [ 1, - 1 ] ) {

			// gusset triangle: pipe side, diagonal inner face, cross plate; window inset 12 mm
			const xTip = D.tipX - 0.03, xBase = D.crossX;
			const tri = [ [ xTip, Rs * 0.55 ], [ xBase, diagZ( xBase ) - h ], [ xBase, Rs * 0.55 ] ];
			const pts = tri.map( ( [ px, pz ] ) => new THREE.Vector2( s * px, - zs * pz ) );
			const shape = new THREE.Shape( THREE.ShapeUtils.isClockWise( pts ) ? pts.reverse() : pts );
			const c = pts.reduce( ( a, p ) => a.add( p ), new THREE.Vector2() ).multiplyScalar( 1 / 3 );
			const win = pts.map( ( p ) => p.clone().lerp( c, 0.42 ) );
			shape.holes.push( new THREE.Path( THREE.ShapeUtils.isClockWise( win ) ? win : win.slice().reverse() ) );
			for ( const ys of [ 1, - 1 ] ) {

				const g = createPlateGeometry( shape, { thickness: 0.006, bevel: 0.001, bevelSegments: 1, curveSegments: 2 } );
				g.rotateX( - Math.PI / 2 ).translate( 0, ys * ( h - 0.003 ), 0 );
				frameGeos.push( g );

			}

		}

	}

	const frame = tag( new THREE.Mesh( mergeAll( frameGeos, 'frame' ) ), 'frame', { seed }, 'frame' );
	body.add( frame );

	// ---- handles --------------------------------------------------------------------------------
	const hx = D.handleSpacing / 2;
	const sideAt = ( x ) => sideZ - ( sideZ - D.cornerZ ) * Math.abs( x ) / D.cornerX; // long-side centre line z
	const zIn = sideAt( hx ) - h + 0.003; // low handle butts into the side tube's inner face
	const Rh = D.handleD / 2;
	const handleSeg = detail === 'high' ? 56 : 24;
	const knurlMid = ( half ) => ( s0, s1, p, all ) => {

		const a = all.length / 2 - half, b = all.length / 2 + half;
		return s1 > a && s0 < b ? [ [ Math.max( a, s0 - 0.03 ), Math.min( b, s1 + 0.03 ) ] ] : false;

	};

	const handles = {};
	for ( const s of [ 1, - 1 ] ) {

		const x = s * hx;
		addRod( body, [ V3( x, 0, - zIn ), V3( x, 0, zIn ) ], { R: Rh, bendR: 0.03, radial: handleSeg, up: V3( 1, 0, 0 ), name: `low handle ${s > 0 ? 'right' : 'left'}`, seed: seed + 10, knurl: knurlMid( 0.15 ), pitch: 0.001, flat: 0.9, merge: detail === 'low' } );
		// raised stirrup: legs land on the long sides' top faces
		const zFoot = sideAt( hx ), yFoot = h - 0.004, yg = D.handleRise, zg = D.gripHalf;
		addRod( body, [ V3( x, yFoot, - zFoot ), V3( x, yg, - zg ), V3( x, yg, zg ), V3( x, yFoot, zFoot ) ], { R: Rh, bendR: 0.04, step: 8, radial: handleSeg, up: V3( 1, 0, 0 ), name: `raised handle ${s > 0 ? 'right' : 'left'}`, seed: seed + 12, knurl: knurlMid( 0.14 ), pitch: 0.001, flat: 0.9, merge: detail === 'low' } );
		handles[ s > 0 ? 'right' : 'left' ] = { x };

	}

	// ---- sleeves (fixed pipes, coated), collars, plugs, welds -------------------------------------
	const segs = detail === 'high' ? 96 : 40;
	const pipe = lathe( [ [ 0, D.crossX - 0.002 ], [ Rs, D.crossX - 0.002 ], [ Rs, xe - 0.002 ], [ Rs - 0.002, xe ], [ Rs - 0.0045, xe ], [ Rs - 0.0045, xe - 0.004 ] ], { segments: segs } );
	const collar = lathe( [ [ Rs, xcIn ], [ D.collarD / 2 - 0.0015, xcIn ], [ D.collarD / 2, xcIn + 0.0015 ], [ D.collarD / 2, xcOut - 0.0015 ], [ D.collarD / 2 - 0.0015, xcOut ], [ Rs, xcOut ] ], { segments: segs } );
	const plug = lathe( [ [ Rs - 0.0045, xe - 0.004 ], [ Rs - 0.0045, xe - 0.0015 ], [ Rs - 0.0065, xe - 0.0008 ], [ 0, xe - 0.0008 ] ], { segments: segs } );
	const ring = ( x, r ) => Array.from( { length: 48 }, ( _, i ) => V3( x, Math.cos( i / 48 * Math.PI * 2 ) * r, Math.sin( i / 48 * Math.PI * 2 ) * r ) );
	const welds = mergeAll( [
		createWeldBeadGeometry( ring( xcIn - 0.0015, Rs + 0.0012 ), { radius: 0.0028 } ),
		createWeldBeadGeometry( ring( xcOut + 0.0015, Rs + 0.0012 ), { radius: 0.0022 } ),
		createWeldBeadGeometry( ring( D.tipX + 0.012, Rs + 0.0006 ), { radius: 0.0035 } ),
	], 'welds' );
	for ( const side of [ 'right', 'left' ] ) {

		const k = side === 'right' ? ( g ) => g.clone() : mirrorX;
		const g = new THREE.Group();
		g.name = `sleeve-${side}`;
		body.add( g );
		const TURNED = { axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ] };
		g.add( tag( new THREE.Mesh( k( pipe ) ), 'sleeves', { family: 'turned', seed: seed + 2, params: TURNED }, `sleeve-${side} pipe` ) );
		g.add( tag( new THREE.Mesh( k( collar ) ), 'frame', { seed: seed + 3 }, `sleeve-${side} collar` ) );
		g.add( tag( new THREE.Mesh( k( welds ) ), 'frame', { seed: seed + 4 }, `sleeve-${side} welds` ) );
		g.add( tag( new THREE.Mesh( k( plug ) ), 'plastic', { seed: seed + 5 }, `sleeve-${side} end plug` ) );

	}

	// ---- specs -------------------------------------------------------------------------------------
	const axisY = Rs;
	root.userData.barSpec = {
		variant: 'trap-bar',
		length: D.overall,
		shaftRadius: Rs,
		collarRadius: D.collarD / 2,
		sleeveRadius: Rs,
		collarInnerSpan: 2 * xcIn,
		collarOuterSpan: 2 * xcOut,
		hubProud: 0,
		sleeveStart: xcOut,
		sleeveEnd: xe,
		axisY,
		sections: [
			[ 0, xcIn, Rs, 'shaft' ],
			[ xcIn, xcOut, D.collarD / 2, 'collar' ],
			[ xcOut, xe, Rs, 'sleeve' ],
		],
	};
	const up = low ? - 1 : 1;
	root.userData.handles = {
		raised: { left: V3( - hx, axisY + up * D.handleRise, 0 ), right: V3( hx, axisY + up * D.handleRise, 0 ), axis: V3( 0, 0, 1 ), length: 2 * D.gripHalf },
		low: { left: V3( - hx, axisY, 0 ), right: V3( hx, axisY, 0 ), axis: V3( 0, 0, 1 ), length: 2 * zIn },
		inUse: low ? 'low' : 'raised',
	};
	root.userData.dims = { ...D };
	initFinish( root, finishMeta, options.finish );
	if ( options.load ) {

		loadBar( root, options.load, { detail: options.plateDetail } );
		const lift = root.userData.barSpec.axisY - axisY;
		for ( const k of [ 'raised', 'low' ] ) for ( const s of [ 'left', 'right' ] ) root.userData.handles[ k ][ s ].y += lift;

	} else {

		// unloaded the bar rests on its collars (raised) or on its stirrups (flipped): lowest point on y = 0
		root.updateMatrixWorld( true );
		const box = new THREE.Box3().setFromObject( root );
		for ( const c of root.children ) c.position.y -= box.min.y;
		root.userData.barSpec = { ...root.userData.barSpec, axisY: axisY - box.min.y };
		for ( const k of [ 'raised', 'low' ] ) for ( const s of [ 'left', 'right' ] ) root.userData.handles[ k ][ s ].y -= box.min.y;

	}

	root.userData.stats = stats( root );
	return root;

}

function roundedShape( w, h ) {

	const s = new THREE.Shape();
	s.moveTo( - w / 2, - h / 2 );
	s.lineTo( w / 2, - h / 2 );
	s.lineTo( w / 2, h / 2 );
	s.lineTo( - w / 2, h / 2 );
	s.closePath();
	return s;

}

/**
 * Fit report (tools/check-fit.mjs): loaded with 20 kg plates (raised and flipped), the plates carry
 * the bar on the floor, the frame and handles clear the floor and the plates, the first plate sits
 * on the collar; handle heights against the spec.
 */
export async function checkFits() {

	const out = [];
	for ( const handles of [ 'raised', 'low' ] ) {

		const bar = build( { handles, load: 'kg:20' } );
		bar.updateMatrixWorld( true );
		const R20 = plateSpec( 20, 'kg' ).R;
		const plateMinY = bar.userData.barSpec.axisY - R20; // plates are on the axis (plate-loading)
		const plateInnerX = bar.userData.barSpec.sleeveStart; // first plate face on the collar's outer face
		let frameMinY = Infinity, frameMaxX = 0;
		const box = new THREE.Box3();
		bar.traverse( ( o ) => {

			if ( ! o.isMesh || o.isInstancedMesh ) return;
			box.setFromObject( o );
			frameMinY = Math.min( frameMinY, box.min.y );
			if ( ! /sleeve-/.test( o.name ) ) frameMaxX = Math.max( frameMaxX, Math.abs( box.min.x ), Math.abs( box.max.x ) );

		} );
		const ld = bar.userData.load.results;
		const hz = bar.userData.handles[ handles ].left.y;
		const mm = ( v ) => ( v * 1000 ).toFixed( 1 );
		const pass = Math.abs( plateMinY ) < 0.0005 && frameMinY > 0.005 && frameMaxX < plateInnerX - 0.005 && ld.every( ( r ) => r.ok );
		out.push( { name: `on the floor, 20 kg plates, ${handles} handles`, pass, detail: `plates on y=${mm( plateMinY )} mm, frame/handles >= ${mm( frameMinY )} mm off the floor, frame ends ${mm( frameMaxX )} mm vs first plate ${mm( plateInnerX )} mm, handle centre ${mm( hz )} mm` } );

	}

	return out;

}
