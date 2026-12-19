// Foam rollers on a wall rack (`foam-rollers`). Two pairs of folded steel brackets: the rollers stand in a
// stack between the back and front flanges, and the lowest one lies in the open lip, where it is taken out.
// Left bay: 24 and 26 in rollers; right bay: 12 and 13 in. Hollow grid-pattern rollers and smooth solid ones.
//
// build( { contents = true, panel = false, detail = 'high', finish } )
//   contents  false = empty rack
//   panel     true = with a plain wall section from the floor up, rack at its mounting height
// userData.mount: wall piece; userData.anchors.rollers: every roller's centre, axis (+X), radius, length.
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { MeshBuilder, revolveProfile, roundedRectShape, circlePath, createBevelBoxGeometry, INCH, GAUGE } from '../../geometry/index.js';
import { createHexBoltHeadGeometry, mergeAll } from '../../geometry/hardware.js';
import { bentSheet, sheetPath, mirrorX } from './bent-sheet.js';

const MM = 0.001, rad = THREE.MathUtils.degToRad;

export const RACK = Object.freeze( {
	t: GAUGE[ 11 ], rIn: 3 * MM,
	height: 52.5 * INCH, depth: 6.75 * INCH, back: 4 * INCH, front: 63 * MM,
	flangeEnd: 280 * MM, kick: 150 * MM, kickAngle: 35, lip: 80 * MM,
	holePitch: 36 * INCH, hole: 0.4375 * INCH, holeY: 0.305,
	bays: [ { clear: 670 * MM, rollers: [ 's24', 'g26', 's24', 'g26', 's24', 's24', 'g26', 's24', 's24' ] }, { clear: 340 * MM, rollers: [ 'g13', 's12', 'g13', 's12', 'g13', 'g13', 's12', 's12', 's12' ] } ],
	between: 130 * MM, mountHeight: 0.6,
} );

const GR = 2.75 * INCH, SR = 3 * INCH;
export const ROLLERS = Object.freeze( {
	g26: { r: GR, length: 26 * INCH, grid: 2 }, g13: { r: GR, length: 13 * INCH, grid: 1 },
	s24: { r: SR, length: 24 * INCH }, s12: { r: SR, length: 12 * INCH },
} );
const GROOVE = 3.4 * MM;
const CORE = { ro: 55 * MM, ri: 51 * MM, inset: 2 * MM };

const DETAIL = { high: { sub: 1, ring: 40, steps: 3, curve: 4 }, low: { sub: 0, ring: 24, steps: 2, curve: 2 } };

// ------------------------------------------------------------------ the grid roller's foam
// The surface is a grid of raised blocks. Each block is sampled at its groove line, its shoulders and across
// its top, so the relief is real geometry with analytic normals.
function stations( sizes, scale, wide, sub ) {

	const G = 2.3 * MM, out = []; // half groove width
	let at = 0;
	for ( const w0 of sizes ) {

		const w = w0 * scale, broad = w > wide;
		out.push( { s: at, h: 0, n: 0 } );
		out.push( { s: at + G, h: 0.68, n: - 1 } );
		if ( broad ) { out.push( { s: at + G * 2.4, h: 1, n: - 0.16 } ); const k = sub; for ( let i = 1; i <= k; i ++ ) out.push( { s: at + G * 2.4 + ( w - G * 4.8 ) * i / ( k + 1 ), h: 1, n: 0 } ); out.push( { s: at + w - G * 2.4, h: 1, n: 0.16 } ); } else out.push( { s: at + w / 2, h: 1, n: 0 } );
		out.push( { s: at + w - G, h: 0.68, n: 1 } );
		at += w;

	}

	out.push( { s: at, h: 0, n: 0 } );
	return out;

}

const around = ( r, det ) => stations( [ 60, 60, 20, 20, 20, 60, 60, 20, 20, 20 ], ( 2 * Math.PI * r ) / 360, 40 * MM, 1 + det.sub );

/** Spin (radians) that puts a raised block under every contact direction, searched from a start angle. */
function seatedSpin( r, det, contacts, start ) {

	const ph = around( r, det ).map( ( P ) => ( { a: P.s / r, r: r - GROOVE * ( 1 - P.h ) } ) ), TAU = Math.PI * 2;
	const radius = ( a ) => {

		a = ( ( a % TAU ) + TAU ) % TAU;
		const i = Math.max( 1, ph.findIndex( ( p ) => p.a >= a ) ), p = ph[ i - 1 ], q = ph[ i ];
		return ( p.r * q.r * Math.sin( q.a - p.a ) ) / ( p.r * Math.sin( a - p.a ) + q.r * Math.sin( q.a - a ) ); // chord of the facet

	};
	let best = null;
	for ( let k = 0; k < 360; k ++ ) { const s = start + ( k * TAU ) / 360, m = Math.min( ...contacts.map( ( c ) => radius( c - s ) ) ); if ( ! best || m > best.m + 1e-5 ) best = { s, m }; }
	return best.s;

}

function gridFoam( spec, det ) {

	const L = spec.length, r = spec.r, groove = GROOVE;
	const unit = [ 19.6, 19.8, 82, 19.5, 19.5, 19.5, 19.5, 82, 19.8, 19.6 ];
	const along = Array.from( { length: spec.grid }, () => unit ).flat();
	const ax = stations( along, L / along.reduce( ( a, b ) => a + b, 0 ), 40 * MM, 0 );
	const ph = around( r, det );
	const b = new MeshBuilder();
	const end = ( i ) => i === 0 || i === ax.length - 1;
	const rows = ax.map( ( A, i ) => ph.map( ( P ) => {

		// the block corners drop with both profiles; the end rings round over to the flat ends
		const h = Math.min( A.h, P.h ), rr = r - groove * ( 1 - h ), a = P.s / r;
		const slope = 0.85, na = A.h <= P.h ? A.n * slope : 0, np = P.h <= A.h ? P.n * slope : 0;
		const c = Math.cos( a ), s = Math.sin( a ), x = A.s - L / 2;
		return b.vertex( [ x, rr * c, rr * s ], [ end( i ) ? Math.sign( x ) * 0.9 : na, c - np * s, s + np * c ], A.s, P.s );

	} ) );
	for ( let i = 0; i < rows.length - 1; i ++ ) b.strip( rows[ i ], rows[ i + 1 ] );
	// flat annulus at both ends, down to the core
	for ( const i of [ 0, rows.length - 1 ] ) {

		const n = [ i ? 1 : - 1, 0, 0 ], x = i ? L / 2 : - L / 2;
		const o = [], q = [];
		for ( const P of ph ) { const a = P.s / r, rr = r - groove; o.push( b.vertex( [ x, rr * Math.cos( a ), rr * Math.sin( a ) ], n, rr * a, 0 ) ); q.push( b.vertex( [ x, CORE.ro * Math.cos( a ), CORE.ro * Math.sin( a ) ], n, rr * a, rr - CORE.ro ) ); }
		b.strip( o, q );
		const inner = ph.map( ( P ) => { const a = P.s / r; return b.vertex( [ x, CORE.ro * Math.cos( a ), CORE.ro * Math.sin( a ) ], [ 0, - Math.cos( a ), - Math.sin( a ) ], 0, 0 ); } );
		const deep = ph.map( ( P ) => { const a = P.s / r; return b.vertex( [ x * ( 1 - 0.012 / ( L / 2 ) ), CORE.ro * Math.cos( a ), CORE.ro * Math.sin( a ) ], [ 0, - Math.cos( a ), - Math.sin( a ) ], 0, 0 ); } );
		b.strip( inner, deep );

	}

	return b.build( 'grid-foam' );

}

const alongX = ( g ) => g.rotateZ( - Math.PI / 2 );

function coreTube( spec, det ) {

	const h = spec.length / 2 - CORE.inset, c = 0.8 * MM, { ro, ri } = CORE;
	return alongX( revolveProfile( [ [ ri + c, - h ], [ ro, - h ], [ ro, h ], [ ri + c, h ], [ ri, h - c ], [ ri, - h + c ] ], { segments: det.ring, closed: true } ) );

}

function smoothFoam( spec, det ) {

	const h = spec.length / 2, r = spec.r, e = 5 * MM, p = [ [ 0, - h ] ], k = 3;
	for ( let i = 0; i <= k; i ++ ) { const a = ( i / k ) * Math.PI / 2; p.push( [ r - e + e * Math.sin( a ), - h + e - e * Math.cos( a ) ] ); }
	for ( let i = 0; i <= k; i ++ ) { const a = ( i / k ) * Math.PI / 2; p.push( [ r - e + e * Math.cos( a ), h - e + e * Math.sin( a ) ] ); }
	p.push( [ 0, h ] );
	return alongX( revolveProfile( p, { segments: det.ring, creaseAngle: 50 } ) );

}

// ------------------------------------------------------------------ the bracket
// Two sheets: the channel (back flange, side, front flange) and the kicked-out lip that carries on from the back
// flange. Local frame: the side plate's outer face at x = 0, the channel opens towards +x, the wall is z = 0.
function rackFrame() {

	const R = RACK, t = R.t, bendL = ( a ) => ( R.rIn + t / 2 ) * Math.abs( rad( a ) );
	// lip profile in (z, y): down the wall, forward by kickAngle, then up by 90 degrees
	const k1 = 0.02, slant = ( R.kick - R.rIn ) / Math.cos( rad( R.kickAngle ) );
	const b1 = k1 + bendL( R.kickAngle ) / 2, b2 = b1 + slant, len = b2 + R.lip;
	const bends = [ { at: b1, angle: - R.kickAngle, r: R.rIn }, { at: b2, angle: - 90, r: R.rIn } ];
	const at = sheetPath( bends, t );
	let low = Infinity;
	for ( let i = 0; i <= 400; i ++ ) { const p = at( len * i / 400 ); low = Math.min( low, - p.x - ( t / 2 ) * Math.abs( Math.sin( p.a ) ) ); }
	return { bends, at, len, yTop: - low, k1 };

}

const LIP = rackFrame();
/** Point of the lip's neutral line at u, in (z, y) with the lowest point of the steel on y = 0. */
const lipPoint = ( u ) => { const p = LIP.at( u ); return { z: RACK.t / 2 - p.z, y: LIP.yTop - p.x, a: p.a }; };

function bracketGeometry( det ) {

	const R = RACK, t = R.t, rn = R.rIn + t / 2, L = rn * Math.PI / 2, D = R.depth;
	const side = D - 2 * ( R.rIn + t ), backW = R.back - R.rIn - t, frontW = R.front - R.rIn - t;
	// flat pattern, u across: back flange | bend | side | bend | front flange
	const u1 = backW, u2 = u1 + L, u3 = u2 + side, u4 = u3 + L, u5 = u4 + frontW;
	const top = R.height, kick = LIP.yTop, c = 6 * MM;
	const s = new THREE.Shape();
	s.moveTo( 0, kick );
	s.lineTo( u2, kick );
	s.lineTo( u3 - 2 * MM, R.flangeEnd ); // the side plate's slanted lower edge, so the lowest roller is free
	s.lineTo( u5 - c, R.flangeEnd );
	s.quadraticCurveTo( u5, R.flangeEnd, u5, R.flangeEnd + c );
	s.lineTo( u5, top - c );
	s.quadraticCurveTo( u5, top, u5 - c, top );
	s.lineTo( c, top );
	s.quadraticCurveTo( 0, top, 0, top - c );
	s.closePath();
	for ( const y of [ R.holeY, R.holeY + R.holePitch ] ) s.holes.push( circlePath( R.hole / 2, backW - ( R.back / 2 - R.rIn - t ), y ) );
	// folded so that u runs +x -> towards the wall side: start on the back flange's free edge
	const g = bentSheet( s, { t, bends: [ { at: u1 + L / 2, angle: 90, r: R.rIn }, { at: u3 + L / 2, angle: 90, r: R.rIn } ], steps: det.steps, curveSegments: det.curve } );
	g.translate( 0, 0, t / 2 );
	// the sheet now runs +x on the wall, +z along the side, then back: mirror it so the side plate is at x = 0
	mirrorX( g ).translate( R.back, 0, 0 );

	// lip: pattern u down the profile, v across the bracket's width
	const W = R.back - R.rIn - t, sh = new THREE.Shape(), q = 12 * MM;
	sh.moveTo( 0, 0 ); sh.lineTo( LIP.len - q, 0 ); sh.quadraticCurveTo( LIP.len, 0, LIP.len, q ); sh.lineTo( LIP.len, W - q ); sh.quadraticCurveTo( LIP.len, W, LIP.len - q, W ); sh.lineTo( 0, W ); sh.closePath();
	const lip = bentSheet( sh, { t, bends: LIP.bends, steps: det.steps, curveSegments: det.curve } );
	// (u, v, w) came out as (x, y = v, z): x runs down, -z runs out from the wall
	const p = lip.attributes.position, n = lip.attributes.normal;
	for ( let i = 0; i < p.count; i ++ ) {

		const [ x, y, z, nx, ny, nz ] = [ p.getX( i ), p.getY( i ), p.getZ( i ), n.getX( i ), n.getY( i ), n.getZ( i ) ];
		p.setXYZ( i, y + R.rIn + t, LIP.yTop - x, t / 2 - z );
		n.setXYZ( i, ny, - nx, - nz );

	}

	// that mapping is a mirror image, so turn the faces round again
	for ( let k = 0, I = lip.index; k < I.count; k += 3 ) { const a = I.getX( k + 1 ); I.setX( k + 1, I.getX( k + 2 ) ); I.setX( k + 2, a ); }

	return { channel: g, lip };

}

/** Roller centres (z, y) from the lowest up: cradled in the lip, then each on the one below, leaning back and forward by turns. */
export function stack( ids ) {

	const R = RACK, t = R.t, out = [];
	// inner faces of the kicked sheet and of the lip
	const A = lipPoint( LIP.bends[ 0 ].at + 0.05 ), B = lipPoint( LIP.len - 0.01 );
	const dir = ( p ) => [ - Math.sin( p.a ), - Math.cos( p.a ) ], nrm = ( p ) => { const d = dir( p ); return [ - d[ 1 ], d[ 0 ] ]; };
	const nA = nrm( A ), nB = nrm( B );
	ids.forEach( ( id, i ) => {

		const r = ROLLERS[ id ].r;
		if ( i === 0 ) {

			// distance r + t/2 from both neutral planes
			const cA = nA[ 0 ] * A.z + nA[ 1 ] * A.y + r + t / 2, cB = nB[ 0 ] * B.z + nB[ 1 ] * B.y + r + t / 2, det = nA[ 0 ] * nB[ 1 ] - nA[ 1 ] * nB[ 0 ];
			out.push( { id, r, z: ( cA * nB[ 1 ] - cB * nA[ 1 ] ) / det, y: ( nA[ 0 ] * cB - nB[ 0 ] * cA ) / det } );
			return;

		}

		const q = out[ i - 1 ], back = i % 2 === 1, z = back ? t + r : R.depth - t - r;
		out.push( { id, r, z, y: q.y + Math.sqrt( ( q.r + r ) ** 2 - ( z - q.z ) ** 2 ) } );

	} );
	// directions (angle from +y towards +z) in which each roller is touched
	out.forEach( ( p, i ) => {

		const to = ( q ) => Math.atan2( q.z - p.z, q.y - p.y );
		p.contacts = i === 0 ? [ nA, nB ].map( ( n ) => Math.atan2( - n[ 0 ], - n[ 1 ] ) ) : [ to( out[ i - 1 ] ), i % 2 ? - Math.PI / 2 : Math.PI / 2 ];
		if ( out[ i + 1 ] ) p.contacts.push( to( out[ i + 1 ] ) );

	} );
	return out;

}

/** Plain turned washer, bearing face on y = 0. */
const washer = ( ro, ri, t ) => revolveProfile( [ [ ri, 0 ], [ ro, 0 ], [ ro, t * 0.7 ], [ ro - t * 0.3, t ], [ ri, t ] ], { segments: 20, closed: true } );

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high;
	const contents = options.contents !== false && options.contents !== 'false';
	const panel = options.panel === true || options.panel === 'true';
	const R = RACK, t = R.t;
	const root = new THREE.Group(), body = new THREE.Group();
	root.name = 'foam-rollers';
	body.name = 'rack';
	root.add( body );
	const add = ( geo, slot, name, o = {}, mats = null ) => {

		const m = mats ? new THREE.InstancedMesh( geo, undefined, mats.length ) : new THREE.Mesh( geo, undefined );
		mats?.forEach( ( M, i ) => m.setMatrixAt( i, M ) );
		m.name = name;
		finishTag( m, slot, o );
		body.add( m );
		return m;

	};

	// bays, left to right; x0 = outer face of the bay's left bracket
	const steel = [], bolts = [], anchors = [], put = { g26: [], g13: [], s24: [], s12: [] };
	const total = R.bays.reduce( ( s, b ) => s + b.clear + 2 * t, 0 ) + R.between * ( R.bays.length - 1 );
	let x0 = - total / 2;
	R.bays.forEach( ( bay, bi ) => {

		const w = bay.clear + 2 * t;
		for ( const right of [ false, true ] ) {

			const { channel, lip } = bracketGeometry( det );
			for ( const g of [ channel, lip ] ) { if ( right ) mirrorX( g ).translate( x0 + w, 0, 0 ); else g.translate( x0, 0, 0 ); steel.push( g ); }
			const hx = right ? x0 + w - R.back / 2 : x0 + R.back / 2;
			for ( const y of [ R.holeY, R.holeY + R.holePitch ] ) {

				const head = createHexBoltHeadGeometry( { acrossFlats: 14.3 * MM, height: 6 * MM } ).translate( 0, 1.6 * MM, 0 );
				for ( const g of [ washer( 12.5 * MM, 5 * MM, 1.6 * MM ), head ] ) bolts.push( g.rotateX( Math.PI / 2 ).translate( hx, y, t ) );

			}

		}

		if ( contents ) stack( bay.rollers ).forEach( ( p, i ) => {

			const spec = ROLLERS[ p.id ], slack = ( bay.clear - spec.length ) / 2;
			const x = x0 + w / 2 + slack * 0.55 * Math.sin( i * 2.4 + bi * 1.7 ), spin = spec.grid ? seatedSpin( spec.r, det, p.contacts, i * 2.1 + bi ) : i * 2.1 + bi;
			put[ p.id ].push( new THREE.Matrix4().makeRotationX( spin ).setPosition( x, p.y, p.z ) );
			anchors.push( { name: `bay${bi + 1}-${i + 1}`, type: p.id, centre: new THREE.Vector3( x, p.y, p.z ), axis: new THREE.Vector3( 1, 0, 0 ), radius: p.r, length: spec.length } );

		} );
		x0 += w + R.between;

	} );

	add( mergeAll( steel, 'brackets' ), 'frame', 'brackets' );
	add( mergeAll( bolts, 'bolts' ), 'hardware', 'bolts' );
	for ( const id of [ 'g26', 'g13' ] ) if ( put[ id ].length ) {

		add( gridFoam( ROLLERS[ id ], det ), 'foam', `foam-${id}`, {}, put[ id ] );
		add( coreTube( ROLLERS[ id ], det ), 'core', `core-${id}`, {}, put[ id ] );

	}

	for ( const id of [ 's24', 's12' ] ) if ( put[ id ].length ) add( smoothFoam( ROLLERS[ id ], det ), 'smooth', `foam-${id}`, { params: { flecks: 0.16, fleckColor: 0x6d7175 } }, put[ id ] );

	// centre the footprint; with the wall section the rack goes up to its mounting height
	const front = contents ? Math.max( R.depth, ...anchors.map( ( a ) => a.centre.z + a.radius ) ) : lipFront();
	const wall = 12 * MM, lift = panel ? R.mountHeight : 0, back = panel ? - wall : 0, dz = - ( front + back ) / 2;
	body.position.set( 0, lift, dz );
	if ( panel ) {

		const h = 2.15, g = createBevelBoxGeometry( { width: total + 0.5, height: h, depth: wall, radius: 1.5 * MM, segments: 2 } ).translate( 0, h / 2, - wall / 2 + dz );
		const m = new THREE.Mesh( g, undefined );
		m.name = 'wall-section';
		root.add( finishTag( m, 'panel' ) );

	}

	for ( const a of anchors ) a.centre.add( body.position );
	root.userData.anchors = { rollers: anchors };
	root.userData.mount = { kind: 'wall', height_m: R.mountHeight, backZ: dz, holes: 'two per bracket, 914 mm apart' };
	root.userData.dims = { width: total, depth: front, height: R.height, bays: R.bays.map( ( b ) => b.clear ), count: anchors.length };
	return initFinish( root, meta, options.finish );

}

/** Furthest point of the empty rack from the wall: the lip's tip or the front flange. */
function lipFront() {

	const p = lipPoint( LIP.len );
	return Math.max( RACK.depth, p.z + ( RACK.t / 2 ) * Math.abs( Math.cos( p.a ) ) );

}
