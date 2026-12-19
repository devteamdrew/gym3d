// Stretch mats on a mobile mat rack (`mats`). Square upright on an H base with four braked casters, a short cross
// bar with two pegs on each side, and six foam mats a side hanging by their eyelets.
//
// build( { layout = 'rack' | 'flat', contents = true, detail = 'high', finish } )
//   layout    'flat' = one mat lying on the floor, no rack
//   contents  false = empty rack
// userData.anchors.pegs: the four pegs (root point, direction, radius).
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { createTubeGeometry, createPlateGeometry, createBevelBoxGeometry, polygonShape, circlePath, revolveProfile, INCH } from '../../geometry/index.js';
import { createHexBoltHeadGeometry, createEndCapGeometry, mergeAll } from '../../geometry/hardware.js';
import { createSweptTubeGeometry, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { bentSheet, sheetPath } from '../foam-rollers/bent-sheet.js';
import { MAT, matGeometry } from './mat-geometry.js';

const MM = 0.001, rad = THREE.MathUtils.degToRad, V = ( x, y, z ) => new THREE.Vector3( x, y, z );

export { MAT };
export const RACK = Object.freeze( {
	width: 32 * INCH, depth: 28 * INCH, height: 75 * INCH,
	up: 45 * MM, rail: 50 * MM, wall: 2 * MM, corner: 5 * MM,
	plateY: 72 * MM, plateT: 4 * MM, railY: 74 * MM, cut: 60, footFlat: 64 * MM, caster: 38 * MM,
	bar: 560 * MM, pegPitch: 495 * MM, pegR: 5 * MM, pegSlope: 8, pegOut: 196 * MM, tip: 34 * MM, tipSlope: 38,
} );
const DETAIL = { high: { rows: 15, cols: 6, corner: 6, edge: 3, eye: 20, seg: 24, tube: 3 }, low: { rows: 10, cols: 3, corner: 4, edge: 2, eye: 12, seg: 12, tube: 2 } };

// peg: y of the rod's axis at a distance z from the rack's middle
const R = RACK, slope = Math.tan( rad( R.pegSlope ) );
const PEG_Y0 = R.height - R.pegOut * slope - R.tip * Math.sin( rad( R.tipSlope ) ) - R.pegR * Math.cos( rad( R.tipSlope ) );
const pegTop = ( z ) => PEG_Y0 + z * slope + R.pegR / Math.cos( rad( R.pegSlope ) );

const ease = ( x ) => { const c = Math.min( 1, Math.max( 0, x ) ); return c * c * ( 3 - 2 * c ); };
const noise = ( n ) => { const x = Math.sin( n ) * 43758.5453; return x - Math.floor( x ); };

/** Middle surface of mat k (0 = next to the upright) hanging on the +z side. */
function hanging( k ) {

	const M = MAT;
	let open = 0;
	for ( let i = 1; i <= k; i ++ ) open += ( 1 + 2.4 * noise( i * 12.9898 ) ) * MM;
	const z0 = M.first + M.t / 2 + k * M.pitch, zOut = z0 + M.t / 2 + M.flange;
	const yTop = pegTop( zOut ) - M.eyeHole + M.eyeY, sag = ( 5 + 3 * noise( k * 37.719 + 1 ) ) * MM;
	return ( x, h ) => {

		const u = x / M.eyeX, dip = Math.abs( u ) < 1 ? ( 1 - u * u ) ** 2 : 0;
		const y = yTop - h - sag * dip * Math.exp( - h / 0.22 );
		const z = z0 + 9 * MM * dip * Math.exp( - ( ( h / 0.5 ) ** 2 ) ) + 45 * MM * ease( ( h - 1.05 ) / 1.15 ) + 7 * MM * u * u * ease( ( h - 0.7 ) / 1.1 ) + open * ease( ( h - 0.1 ) / 1.5 );
		return V( x, y, z );

	};

}

const lying = ( x, h ) => V( h - MAT.length / 2, MAT.t / 2 + 10 * MM * Math.max( 0, 1 - h / 0.28 ) ** 2, x );

// ------------------------------------------------------------------ rack
const lathe = ( p, seg, closed = false ) => revolveProfile( p, { segments: seg, closed } );
const washer = ( ro, ri, t, seg ) => lathe( [ [ ri, 0 ], [ ro, 0 ], [ ro, t * 0.7 ], [ ro - t * 0.3, t ], [ ri, t ] ], seg, true );
function hexNut( af, h, bore ) {

	const s = polygonShape( 6, af / Math.sqrt( 3 ), false );
	s.holes.push( circlePath( bore ) );
	return createPlateGeometry( s, { thickness: h, bevel: 0.5 * MM, bevelSegments: 1, curveSegments: 5, creaseAngle: 40 } ).rotateX( - Math.PI / 2 ).translate( 0, h / 2, 0 );

}

const box = ( x, y, z, w, h, d, r = 0.8 * MM ) => createBevelBoxGeometry( { width: w, height: h, depth: d, radius: r, segments: 1 } ).translate( x, y, z );

/** Rounded rectangle from u = 0 to w, centred in v. */
function slab( w, h, r ) {

	const s = new THREE.Shape(), b = h / 2;
	s.moveTo( r, - b ); s.lineTo( w - r, - b ); s.quadraticCurveTo( w, - b, w, - b + r ); s.lineTo( w, b - r ); s.quadraticCurveTo( w, b, w - r, b );
	s.lineTo( r, b ); s.quadraticCurveTo( 0, b, 0, b - r ); s.lineTo( 0, - b + r ); s.quadraticCurveTo( 0, - b, r, - b );
	return s;

}

/** Swivel caster; origin on the underside of the foot plate, brake pedal towards +x. */
function casterGeometry( det ) {

	const metal = [], tyre = [], hub = [], hard = [], ax = - 13 * MM, ay = - 47 * MM, n = det.seg;
	metal.push( lathe( [ [ 0, - 13 * MM ], [ 19 * MM, - 13 * MM ], [ 21 * MM, - 11 * MM ], [ 21 * MM, - 7 * MM ], [ 17 * MM, - 6 * MM ], [ 17 * MM, - 4.5 * MM ], [ 20 * MM, - 4 * MM ], [ 20 * MM, 0 ], [ 0, 0 ] ], n ) );
	const leg = new THREE.Shape();
	leg.moveTo( - 19 * MM, - 12 * MM ); leg.lineTo( ax - 8 * MM, ay ); leg.absarc( ax, ay, 8 * MM, Math.PI, Math.PI * 2, false ); leg.quadraticCurveTo( 8 * MM, - 25 * MM, 33 * MM, - 22 * MM ); leg.lineTo( 33 * MM, - 12 * MM ); leg.closePath();
	for ( const s of [ - 1, 1 ] ) metal.push( createPlateGeometry( leg, { thickness: 2.2 * MM, bevel: 0.4 * MM, bevelSegments: 1, curveSegments: 6 } ).translate( 0, 0, s * 13 * MM ) );
	metal.push( box( 7 * MM, - 13 * MM, 0, 52 * MM, 2.4 * MM, 28 * MM ) );
	metal.push( bentSheet( slab( 44 * MM, 25 * MM, 6 * MM ), { t: 2.6 * MM, bends: [ { at: 20 * MM, angle: 22, r: 5 * MM } ], steps: 2, curveSegments: 3 } ).rotateX( Math.PI / 2 ).translate( 26 * MM, - 15 * MM, 0 ) );
	const along = ( g, z ) => g.rotateX( Math.PI / 2 ).translate( ax, ay, z );
	const w = 9.5 * MM, r = 25 * MM, s1 = 17 * MM;
	tyre.push( along( lathe( [ [ s1, - w ], [ r - 4 * MM, - w ], [ r - 1.2 * MM, - w + 1.6 * MM ], [ r, - w + 4.5 * MM ], [ r, w - 4.5 * MM ], [ r - 1.2 * MM, w - 1.6 * MM ], [ r - 4 * MM, w ], [ s1, w ] ], n + 16, true ), 0 ) );
	hub.push( along( lathe( [ [ 0, - 10.5 * MM ], [ 7 * MM, - 10.5 * MM ], [ 7.5 * MM, - 6 * MM ], [ 14.5 * MM, - 6 * MM ], [ 15.5 * MM, - 9 * MM ], [ s1, - 9 * MM ], [ s1, 9 * MM ], [ 15.5 * MM, 9 * MM ], [ 14.5 * MM, 6 * MM ], [ 7.5 * MM, 6 * MM ], [ 7 * MM, 10.5 * MM ], [ 0, 10.5 * MM ] ], n + 16 ), 0 ) );
	hard.push( along( hexNut( 10 * MM, 5 * MM, 2.6 * MM ), 14.1 * MM ) );
	hard.push( along( lathe( [ [ 0, - 16.5 * MM ], [ 4 * MM, - 16.5 * MM ], [ 5 * MM, - 14.1 * MM ], [ 2.6 * MM, - 14.1 * MM ], [ 2.6 * MM, 20 * MM ], [ 0, 20 * MM ] ], 10 ), 0 ) );
	for ( const s of [ - 1, 1 ] ) for ( const x of [ 14, 26 ] ) hard.push( lathe( [ [ 0, 0 ], [ 2.8 * MM, 0 ], [ 2.4 * MM, 1.1 * MM ], [ 0, 1.6 * MM ] ], 10 ).rotateX( s * Math.PI / 2 ).translate( x * MM, - 17.5 * MM, s * 14.1 * MM ) );
	const y = R.plateT;
	hard.push( washer( 10 * MM, 4.6 * MM, 1.5 * MM, 16 ).translate( 0, y, 0 ) );
	hard.push( hexNut( 16 * MM, 8 * MM, 4.6 * MM ).translate( 0, y + 1.5 * MM, 0 ) );
	hard.push( hexNut( 16 * MM, 7 * MM, 4.6 * MM ).rotateY( 0.4 ).translate( 0, y + 9.5 * MM, 0 ) );
	hard.push( lathe( [ [ 0, 0 ], [ 4.8 * MM, 0 ], [ 4.8 * MM, y + 18.5 * MM ], [ 4 * MM, y + 19.5 * MM ], [ 0, y + 19.5 * MM ] ], 12 ) );
	return { metal: mergeAll( metal, 'caster-forks' ), tyre: mergeAll( tyre, 'caster-tyres' ), hub: mergeAll( hub, 'caster-hubs' ), hard: mergeAll( hard, 'caster-bolts' ) };

}

/** a -> b -> c with the corner at b rounded. */
function arcPath( a, b, c, r, n ) {

	const u = b.clone().sub( a ).normalize(), w = c.clone().sub( b ).normalize(), l = r * Math.tan( u.angleTo( w ) / 2 );
	const p = b.clone().addScaledVector( u, - l ), q = b.clone().addScaledVector( w, l ), out = [ a ];
	for ( let i = 0; i <= n; i ++ ) { const t = i / n; out.push( p.clone().multiplyScalar( ( 1 - t ) ** 2 ).addScaledVector( b, 2 * t * ( 1 - t ) ).addScaledVector( q, t * t ) ); }
	out.push( c );
	return out;

}

function rackParts( det ) {

	const F = [], H = [], C = [], W = [], T = R.up, top = R.railY + R.rail, railC = R.railY + R.rail / 2, barC = PEG_Y0, weld = det.seg > 16;
	const tube = ( w, d, l ) => createTubeGeometry( { width: w, depth: d, length: l, wall: R.wall, radius: R.corner, cornerSegments: det.tube } );
	const bead = ( o ) => weld && W.push( createWeldBeadGeometry( sectionRing( { radius: R.corner, cornerSegments: 2, depth: R.rail, ...o } ), { radius: 2 * MM, pitch: 0.011, segments: 4 } ) );
	const xr = R.width / 2 - R.rail / 2, end = R.depth / 2;

	// foot plates: flat under the rail end, then bent up the rail's angled cut
	const bends = [ { at: R.footFlat, angle: R.cut, r: 4 * MM } ], path = sheetPath( bends, R.plateT );
	const total = R.footFlat + ( R.rail + 5 * MM ) / Math.sin( rad( R.cut ) ), yM = R.plateY + R.plateT / 2;
	const far = path( total - 5 * MM ), nz = Math.sin( far.a ), ny = Math.cos( far.a );
	const face = { y: yM + far.z - ny * R.plateT / 2, z: end - far.x - nz * R.plateT / 2 }; // a point of the plate's rail side, +z end
	const cuts = [ 1, - 1 ].map( ( s ) => ( { point: V( 0, face.y, s * face.z ), normal: V( 0, ny, s * nz ) } ) );
	for ( const x of [ - xr, xr ] ) {

		F.push( createSweptTubeGeometry( { points: [ V( x, railC, - end + 0.09 ), V( x, railC, end - 0.09 ) ], width: R.rail, depth: R.rail, radius: R.corner, cornerSegments: det.tube, side: V( 1, 0, 0 ), cutStart: cuts[ 1 ], cutEnd: cuts[ 0 ] } ) );
		for ( const s of [ 1, - 1 ] ) {

			const g = bentSheet( slab( total, R.rail + 4 * MM, 6 * MM ), { t: R.plateT, bends, steps: det.tube + 1, curveSegments: 3 } ), p = g.attributes.position, n = g.attributes.normal;
			for ( let i = 0; i < p.count; i ++ ) { p.setXYZ( i, - p.getY( i ), yM + p.getZ( i ), end - p.getX( i ) ); n.setXYZ( i, - n.getY( i ), n.getZ( i ), - n.getX( i ) ); }
			if ( s < 0 ) g.rotateY( Math.PI );
			F.push( g.translate( x, 0, 0 ) );
			bead( { origin: V( x, railC, s * ( end - 0.09 ) ), dir: V( 0, 0, 1 ), side: V( 1, 0, 0 ), width: R.rail, plane: cuts[ s > 0 ? 0 : 1 ] } );

		}

	}

	// cross beam, welded between the rails
	const inner = xr - R.rail / 2;
	F.push( tube( R.rail, T, 2 * inner ).rotateZ( - Math.PI / 2 ).translate( - inner, railC, 0 ) );
	for ( const s of [ - 1, 1 ] ) bead( { origin: V( s * inner, railC, 0 ), dir: V( 1, 0, 0 ), side: V( 0, 0, 1 ), width: T } );

	// upright in two lengths over an inner sleeve, and the cross bar with its end caps
	const under = barC - T / 2, joint = ( top + under ) / 2, gap = 0.8 * MM;
	F.push( tube( T, T, joint - gap - top ).translate( 0, top, 0 ), tube( T, T, under - joint - gap ).translate( 0, joint + gap, 0 ) );
	F.push( tube( T - 4 * MM, T - 4 * MM, 0.2 ).translate( 0, joint - 0.1, 0 ) );
	F.push( tube( T, T, R.bar ).rotateZ( - Math.PI / 2 ).translate( - R.bar / 2, barC, 0 ) );
	for ( const s of [ - 1, 1 ] ) C.push( createEndCapGeometry( { width: T, depth: T, radius: R.corner, thickness: 3 * MM, wall: R.wall, plug: 8 * MM } ).rotateZ( - s * Math.PI / 2 ).translate( s * R.bar / 2, barC, 0 ) );

	// saddle plates with bolts; up = which way the upright goes from the tube
	const bolt = ( x, y, z, s ) => { for ( const g of [ washer( 8 * MM, 3.5 * MM, 1.2 * MM, 14 ), createHexBoltHeadGeometry( { acrossFlats: 12 * MM, height: 4.5 * MM } ).translate( 0, 1.2 * MM, 0 ) ] ) H.push( g.rotateX( s * Math.PI / 2 ).translate( x, y, s * z ) ); };
	const saddle = ( yc, h, up ) => {

		const a = 55 * MM, b = T / 2 - 1 * MM, e = h / 2 - 3 * MM, l = 48 * MM;
		const pts = [ [ - a, - e ], [ a, - e ], [ a, e * 0.6 ], [ b, e + l * 0.5 ], [ b, e + l ], [ - b, e + l ], [ - b, e + l * 0.5 ], [ - a, e * 0.6 ] ].map( ( [ x, y ] ) => new THREE.Vector2( x, y * up ) );
		const shape = new THREE.Shape( up > 0 ? pts : pts.reverse() );
		for ( const s of [ - 1, 1 ] ) {

			F.push( createPlateGeometry( shape, { thickness: 3 * MM, bevel: 0.5 * MM, bevelSegments: 1 } ).translate( 0, yc, s * ( T / 2 + 1.5 * MM ) ) );
			for ( const x of [ - 38 * MM, 38 * MM ] ) bolt( x, yc, T / 2 + 3 * MM, s );
			bolt( 0, yc + up * ( e + l * 0.6 ), T / 2 + 3 * MM, s );

		}

	};

	saddle( railC, R.rail, 1 );
	saddle( barC, T, - 1 );
	for ( const s of [ - 1, 1 ] ) for ( const dy of [ - 45 * MM, 45 * MM ] ) bolt( 0, joint + dy, T / 2, s );

	// pegs: rods with a kicked-up tip and a welded collar at the bar
	const pegs = [], anchors = [];
	for ( const sz of [ - 1, 1 ] ) for ( const sx of [ - 1, 1 ] ) {

		const x = sx * R.pegPitch / 2, a = V( x, PEG_Y0 + slope * 0.012, sz * 0.012 ), b = V( x, PEG_Y0 + slope * R.pegOut, sz * R.pegOut );
		const c = b.clone().add( V( 0, Math.sin( rad( R.tipSlope ) ) * R.tip, sz * Math.cos( rad( R.tipSlope ) ) * R.tip ) );
		pegs.push( createSweptTubeGeometry( { points: arcPath( a, b, c, 14 * MM, 5 ), width: 2 * R.pegR, depth: 2 * R.pegR, radius: R.pegR * 0.95, cornerSegments: det.tube + 1, side: V( 1, 0, 0 ), capStart: true, capEnd: true } ) );
		pegs.push( washer( 10 * MM, 4.2 * MM, 3 * MM, 18 ).rotateX( sz * Math.PI / 2 ).translate( x, PEG_Y0 + slope * T / 2, sz * T / 2 ) );
		anchors.push( { point: V( x, PEG_Y0, 0 ), direction: V( 0, slope, sz ).normalize(), radius: R.pegR } );

	}

	return { frame: mergeAll( F, 'rack-frame' ), welds: W.length ? mergeAll( W, 'welds' ) : null, bolts: mergeAll( H, 'rack-bolts' ), caps: mergeAll( C, 'end-caps' ), pegs: mergeAll( pegs, 'pegs' ), anchors };

}

// closed-cell foam with a fine pressed grain
const FOAM = { grainScale: 430, grain: 1.5, crease: 0, sheen: 0.06, roughness: 0.78, wear: 0.15 };

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high, flat = options.layout === 'flat';
	const contents = flat || ( options.contents !== false && options.contents !== 'false' );
	const root = new THREE.Group();
	root.name = 'mats';
	const add = ( geo, slot, name, o = {}, at = null ) => {

		const m = at ? new THREE.InstancedMesh( geo, undefined, at.length ) : new THREE.Mesh( geo, undefined );
		at?.forEach( ( M, i ) => m.setMatrixAt( i, M ) );
		m.name = name;
		finishTag( m, slot, o );
		root.add( m );
		return m;

	};

	if ( ! flat ) {

		const P = rackParts( det );
		add( P.frame, 'frame', 'rack-frame' );
		if ( P.welds ) add( P.welds, 'frame', 'welds' );
		add( P.bolts, 'hardware', 'rack-bolts' );
		add( P.caps, 'plastic', 'end-caps', { family: 'rubber' } );
		add( P.pegs, 'metal', 'pegs' );
		// brake pedals turned inwards, opposite corners alike
		const c = casterGeometry( det ), x = R.width / 2 - R.rail / 2, z = R.depth / 2 - R.caster;
		const at = [ [ x, z, 2.09 ], [ - x, - z, 2.09 - Math.PI ], [ x, - z, - 2.2 ], [ - x, z, - 2.2 + Math.PI ] ].map( ( [ px, pz, a ] ) => new THREE.Matrix4().makeRotationY( a ).setPosition( px, R.plateY, pz ) );
		add( c.metal, 'casters', 'caster-forks', {}, at );
		add( c.tyre, 'rubber', 'caster-tyres', {}, at );
		add( c.hub, 'hubs', 'caster-hubs', {}, at );
		add( c.hard, 'hardware', 'caster-bolts', {}, at );
		root.userData.anchors = { pegs: P.anchors };

	}

	if ( contents ) {

		const foam = [], eyes = [];
		for ( const side of flat ? [ 0 ] : [ 0, 1 ] ) for ( let k = 0; k < ( flat ? 1 : MAT.perSide ); k ++ ) {

			const m = matGeometry( flat ? lying : hanging( k ), det );
			if ( side ) for ( const g of [ m.foam, ...m.eyes ] ) g.rotateY( Math.PI );
			foam.push( m.foam );
			eyes.push( ...m.eyes );

		}

		add( mergeAll( foam, 'mats' ), 'mat', 'mats', { params: FOAM } );
		add( mergeAll( eyes, 'eyelets' ), 'eyelet', 'eyelets' );

	}

	root.userData.dims = flat ? { width: MAT.length, depth: MAT.width, height: MAT.t } : { width: R.width, depth: R.depth, height: R.height };
	return initFinish( root, meta, options.finish );

}
