// Multi-grip (Swiss / football) bar (modelled on a commercial design).
//
// Frame: bar axis = the sleeve axis along X, centred, +Y up. The ladder frame lies in the bar's
// local XZ plane (two square rails along X; a flat end plate at each end, 2 in wide at its tips and
// 3.5 in at the stub; an inner flat bar with a round 3 in boss seat, the stub tube running to it) and carries six 1.25 in knurled handles:
// four neutral (28.5 in and 20 in pairs) and two angled 15 deg (10 in apart at mid-depth, an A).
// A 48.5 mm stub runs from each end plate through the collar into the 14 in loadable sleeve.
//
// build( { tilt, load, stage, detail = 'high' | 'low', finish, seed } )
//   tilt   frame roll about the bar axis, deg. Default 0 (lying flat, on its end plates) or 90 when
//          staged (frame upright between the rack's uprights)
//   load   plates per side, e.g. 'kg:20' (raised onto its plates)
//   stage  'rack': power-rack J-cups under the stubs (barSpec). Not bench-rackable: the bench hook
//          notches (~34.5 mm) are narrower than the 48.5 mm stubs
//
// userData.barSpec   sleeve axis: stub (shaft), collar, sleeve (plate-loading.js, fit.js, storage)
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { createPlateGeometry, createBevelBoxGeometry, mergeAll } from '../../geometry/index.js';
import { V3, lathe, mirrorX, sleeveGeometry, addSleeves, addRod, stats } from '../ez-curl-bar/bar-kit.js';
import { stageBar, loadBar } from '../ez-curl-bar/stage.js';

const IN = 0.0254;
const D2R = Math.PI / 180;

/** Dimensions (m). SOURCE = published commercial dimensions; others ESTIMATED. */
export const DIM = {
	overall: 82 * IN, // 2.083 SOURCE
	frameL: 41 * IN, // 1.041 SOURCE (end plate outer faces)
	collarSpan: 52.75 * IN, // 1.340 SOURCE (between the collars)
	loadable: 14 * IN, // 0.356 SOURCE (est. here as end - collar outer face)
	handleD: 1.25 * IN, // SOURCE
	sleeveD: 1.91 * IN, // 0.0485 SOURCE
	pairs: [ 28.5 * IN, 20 * IN ], // neutral handle pair spacing, centre to centre, SOURCE
	angled: { spacing: 10 * IN, lean: 15 }, // SOURCE spacing; lean ESTIMATED (web4)
	// MEASURED (web3, web4, web5, scaled on the 48.5 mm sleeve / 31.75 mm handle / 41 in frame)
	rail: { w: 0.0381, h: 0.0381, gap: 0.1778, r: 0.0045 }, // 1.5 in square, 7 in between (10 in over the rails)
	plate: { t: 0.0095, half: 0.13335, wEnd: 0.0508, wMid: 0.0889, flat: 0.03 }, // end plate: X thickness, Z half span, Y widths
	bulk: { t: 0.0095, inset: 0.062, w: 0.0508, disc: 0.0762, hole: 0.006, holeZ: 0.056 }, // inner flat bar, centre inside the plate's outer face
	bossR: 0.02425, // the sleeve tube carries on through the end plate
	collarW: 0.0095, collarD: 0.0762,
	weld: 0.0048, // fillet leg
};

export function stations( D = DIM ) {

	const xo = D.frameL / 2, xi = xo - D.plate.t; // end plate outer / inner face
	const xb = xo - D.bulk.inset; // bulkhead centre
	const xc = D.collarSpan / 2, xf = xc + D.collarW, xe = D.overall / 2;
	const zi = D.rail.gap / 2, zc = zi + D.rail.w / 2, zo = zi + D.rail.w;
	return { xo, xi, xb, xc, xf, xe, zi, zc, zo, loadable: xe - xf };

}

export function build( options = {} ) {

	const D = DIM, S = stations( D );
	const detail = options.detail === 'low' ? 'low' : 'high';
	const seed = options.seed ?? 0;
	const seg = detail === 'high' ? 1 : 0.5;
	const tilt = ( options.tilt === undefined || options.tilt === '' ? ( options.stage ? 90 : 0 ) : + options.tilt ) * D2R;
	const Rs = D.sleeveD / 2, Rc = D.collarD / 2, rh = D.handleD / 2;

	const root = new THREE.Group();
	root.name = 'multi-grip-bar';
	const body = new THREE.Group(); // origin on the sleeve axis
	body.name = 'multi-grip body';
	root.add( body );
	const add = ( geo, slot, o, name ) => {

		const m = finishTag( new THREE.Mesh( geo ), slot, { seed, ...o } );
		m.name = name;
		body.add( m );
		return m;

	};

	// ---- ladder frame: rails, end plates, bulkheads, bosses, stubs (one mesh) ----
	const frame = [];
	const xr = S.xi + 0.0005; // rails run into the end plates
	for ( const s of [ - 1, 1 ] ) {

		frame.push( createBevelBoxGeometry( { width: 2 * xr, height: D.rail.h, depth: D.rail.w, radius: D.rail.r, segments: 4 } ).translate( 0, 0, s * S.zc ) );

	}

	// flat plates across the bar: outline in (z, y), thickness along X
	const P = D.plate, B = D.bulk;
	const across = ( shape, t, x ) => createPlateGeometry( shape, { thickness: t, bevel: 0.0008, bevelSegments: 1, curveSegments: detail === 'high' ? 14 : 6, creaseAngle: 35 } ).rotateY( Math.PI / 2 ).translate( x, 0, 0 );
	const ends = new THREE.Shape();
	const c0 = 0.003; // tips: corners knocked off
	[ [ P.flat, P.wMid / 2 ], [ P.half - c0, P.wEnd / 2 ], [ P.half, P.wEnd / 2 - c0 ], [ P.half, - P.wEnd / 2 + c0 ], [ P.half - c0, - P.wEnd / 2 ], [ P.flat, - P.wMid / 2 ],
		[ - P.flat, - P.wMid / 2 ], [ - P.half + c0, - P.wEnd / 2 ], [ - P.half, - P.wEnd / 2 + c0 ], [ - P.half, P.wEnd / 2 - c0 ], [ - P.half + c0, P.wEnd / 2 ], [ - P.flat, P.wMid / 2 ] ]
		.forEach( ( [ z, y ], i ) => i ? ends.lineTo( z, y ) : ends.moveTo( z, y ) );
	ends.closePath();
	const plate = across( ends, P.t, S.xo - P.t / 2 );
	frame.push( plate, mirrorX( plate.clone() ) );
	// inner bar: 2 in flat with a 3 in round seat at the boss and two small holes (hero, web3)
	const bar = new THREE.Shape(), hw = B.w / 2, Rd = B.disc / 2, ad = Math.asin( hw / Rd ), zl = S.zi + 0.001;
	bar.moveTo( zl, - hw ).lineTo( zl, hw ).lineTo( Rd * Math.cos( ad ), hw );
	bar.absarc( 0, 0, Rd, ad, Math.PI - ad, false );
	bar.lineTo( - zl, hw ).lineTo( - zl, - hw ).lineTo( - Rd * Math.cos( ad ), - hw );
	bar.absarc( 0, 0, Rd, Math.PI + ad, Math.PI * 2 - ad, false );
	bar.closePath();
	if ( detail === 'high' ) for ( const k of [ - 1, 1 ] ) bar.holes.push( new THREE.Path().absarc( k * B.holeZ, 0, B.hole / 2, 0, Math.PI * 2, true ) );
	const bulk = across( bar, B.t, S.xb );
	frame.push( bulk, mirrorX( bulk.clone() ) );
	const lseg = Math.round( 72 * seg );
	const boss = lathe( [ [ D.bossR, S.xb + B.t / 2 - 0.0005 ], [ D.bossR, S.xi + 0.0005 ] ], { segments: lseg } );
	const stub = lathe( [ [ Rs, S.xo - 0.0005 ], [ Rs, S.xc + 0.0005 ] ], { segments: lseg } );
	frame.push( boss, mirrorX( boss.clone() ), stub, mirrorX( stub.clone() ) );

	// ---- handles: 1.25 in knurled bars between the rails ----
	const hz = S.zi + 0.004; // into the rails
	const handles = [];
	for ( const s of [ - 1, 1 ] ) {

		for ( const sp of D.pairs ) handles.push( { a: V3( s * sp / 2, 0, - hz ), b: V3( s * sp / 2, 0, hz ), name: `handle neutral ${sp > 0.6 ? 'outer' : 'inner'} ${s < 0 ? 'L' : 'R'}` } );
		const k = Math.tan( D.angled.lean * D2R ), x0 = D.angled.spacing / 2;
		handles.push( { a: V3( s * ( x0 - k * hz ), 0, - hz ), b: V3( s * ( x0 + k * hz ), 0, hz ), name: `handle angled ${s < 0 ? 'L' : 'R'}` } );

	}

	if ( detail === 'low' ) {

		// low detail (storage, crowds): the six handles as one smooth mesh
		const geos = handles.map( ( h ) => lathe( [ [ rh, 0 ], [ rh, h.a.distanceTo( h.b ) ] ], { segments: Math.round( 64 * seg ) } )
			.applyMatrix4( new THREE.Matrix4().makeBasis( h.b.clone().sub( h.a ).normalize(), V3( 0, 1, 0 ), h.b.clone().sub( h.a ).normalize().cross( V3( 0, 1, 0 ) ) ).setPosition( h.a ) ) );
		add( mergeAll( geos, 'handles' ), 'handles', {}, 'handles' );

	} else handles.forEach( ( h, i ) => {

		const len = h.a.distanceTo( h.b );
		addRod( body, [ h.a, h.b ], {
			R: rh, bendR: 0.01, up: V3( 0, 1, 0 ), radial: Math.round( 64 * seg ), slot: 'handles', seed: seed + 3 * i, name: h.name,
			knurl: ( s0, s1 ) => [ [ Math.max( s0, 0.006 ), Math.min( s1, len - 0.006 ) ] ],
			pitch: 0.0011,
		} );

	} );

	// ---- welds: smooth fillets with a blob where each run stops (web3, web5) ----
	const welds = [], Y = V3( 0, 1, 0 ), leg = D.weld;
	const ns = ( n ) => Math.max( 4, Math.round( n * seg ) );
	// rail surface depth past its inner face at height y (the corners are round)
	const railDip = ( y ) => {

		const q = Math.abs( y ) - ( D.rail.h / 2 - D.rail.r );
		return q <= 0 ? 0 : D.rail.r - Math.sqrt( Math.max( 0, D.rail.r ** 2 - Math.min( q, D.rail.r * 0.98 ) ** 2 ) );

	};

	// handle feet: two runs each, stopping at the top and bottom of the bar
	handles.forEach( ( h, k ) => {

		const d = h.b.clone().sub( h.a ).normalize(), v = d.clone().cross( Y ).normalize();
		for ( const zs of [ - 1, 1 ] ) {

			const n = ns( 44 ), rows = [];
			for ( let i = 0; i < n; i ++ ) {

				const a = i / n * Math.PI * 2;
				const o = Y.clone().multiplyScalar( rh * Math.cos( a ) ).addScaledVector( v, rh * Math.sin( a ) );
				const t = ( zs * ( S.zi + railDip( o.y ) ) - h.a.z - o.z ) / d.z;
				const p = h.a.clone().add( o ).addScaledVector( d, t ), out = V3( o.x, o.y, 0 ).normalize();
				const toe = p.clone().addScaledVector( out, leg );
				toe.y = THREE.MathUtils.clamp( toe.y, - D.rail.h / 2 + 0.0001, D.rail.h / 2 - 0.0001 );
				toe.z = zs * ( S.zi + railDip( toe.y ) );
				rows.push( { p, up: V3( 0, 0, - zs ).multiplyScalar( 0.5 ).addScaledVector( d, - zs * 0.5 ).normalize(), out, toe } );

			}

			const off = 0.35 + 0.2 * Math.sin( k * 2.4 + zs );
			welds.push( fillet( rows, { leg, closed: true, seed: k * 2 + zs, stops: [ off, Math.PI + off * 0.8 ].map( ( a ) => a / ( Math.PI * 2 ) ) } ) );

		}

	} );

	// round joints: stub and boss to the end plate, boss to the inner bar, collar. One run over the top, one under.
	const roundWeld = ( x, nx, R, l, seedW ) => {

		for ( const [ a0, a1 ] of [ [ - 0.3, 3.35 ], [ 3.7, 5.6 ] ] ) {

			const n = ns( ( a1 - a0 ) * 9 ), rows = [];
			for ( let i = 0; i <= n; i ++ ) {

				const a = a0 + ( a1 - a0 ) * i / n, out = V3( 0, Math.cos( a ), Math.sin( a ) );
				rows.push( { p: out.clone().multiplyScalar( R ).setX( x ), up: V3( nx, 0, 0 ), out } );

			}

			welds.push( fillet( rows, { leg: l, seed: seedW + a0, stops: [ 0.04, 0.96 ] } ) );

		}

	};

	for ( const s of [ - 1, 1 ] ) {

		roundWeld( s * S.xo, s, Rs, leg, s );
		roundWeld( s * S.xi, - s, D.bossR, leg, 2 + s );
		roundWeld( s * ( S.xb + B.t / 2 ), s, D.bossR, leg, 4 + s );
		roundWeld( s * S.xc, - s, Rs, 0.0028, 6 + s );
		for ( const zs of [ - 1, 1 ] ) {

			// rail to end plate: all round the rail section
			const w = D.rail.w / 2, hh = D.rail.h / 2, rr = D.rail.r, rows = [], n = ns( 5 );
			for ( const [ qz, qy, a0 ] of [ [ 1, 1, 0 ], [ - 1, 1, 1 ], [ - 1, - 1, 2 ], [ 1, - 1, 3 ] ] ) {

				for ( let i = 0; i < n; i ++ ) {

					const a = ( a0 + i / ( n - 1 ) ) * Math.PI / 2, out = V3( 0, Math.sin( a ), Math.cos( a ) );
					rows.push( { p: V3( s * S.xi, qy * ( hh - rr ) + out.y * rr, zs * S.zc + qz * ( w - rr ) + out.z * rr ), up: V3( - s, 0, 0 ), out } );

				}

				// a few points along the flat that follows
				const l = rows[ rows.length - 1 ], len = 2 * ( w - rr ), dir = V3( 0, l.out.z, - l.out.y );
				for ( let i = 1; i < n; i ++ ) rows.push( { ...l, p: l.p.clone().addScaledVector( dir, len * i / n ) } );

			}

			welds.push( fillet( rows, { leg: 0.0042, closed: true, seed: 8 + s + zs * 2, stops: zs > 0 ? [ 0.36, 0.64 ] : [ 0.14, 0.87 ] } ) );

			// inner bar to rail: one fillet down each face, stopping on the rail's rounded edges
			for ( const f of [ - 1, 1 ] ) {

				const m = ns( 16 ), side = [], ye = D.rail.h / 2 - 0.0006;
				for ( let i = 0; i <= m; i ++ ) {

					const y = - ye + 2 * ye * i / m, dip = railDip( y );
					side.push( { p: V3( s * S.xb + f * B.t / 2, y, zs * ( S.zi + dip ) ), up: V3( 0, 0, - zs ), out: V3( f, 0, 0 ) } );

				}

				welds.push( fillet( side, { leg: 0.0045, seed: 20 + f + s * 2 + zs, stops: [ 0.07, 0.93 ] } ) );

			}

		}

	}

	// low detail: frame and welds in one draw
	if ( detail === 'low' ) frame.push( ...welds );
	else add( mergeAll( welds, 'welds' ), 'frame', { params: TEXTURED }, 'welds' );
	add( mergeAll( frame, 'frame' ), 'frame', { params: TEXTURED }, 'frame' );

	// ---- sleeves: collar flange + 14 in loadable sleeve (welded; powder coated) ----
	const sg = sleeveGeometry( { xi: S.xc, collarW: D.collarW, xe: S.xe, shaftR: Rs - 0.0005, Rc, Rs, hubR: Rs + 0.001, hubProud: 0.0006, bushing: false, bore: 0, ring: false, segments: Math.round( 96 * seg ) } );
	addSleeves( root, sg, { axisY: 0, seed, parent: body } );

	// ---- pose ----
	// lowest point (body frame rolled by t about X)
	const lowAt = ( t, filter = () => true ) => {

		body.rotation.x = t;
		body.position.y = 0;
		root.updateMatrixWorld( true );
		let low = Infinity;
		body.traverse( ( o ) => {

			if ( ! o.isMesh || ! filter( o ) ) return;
			const p = o.geometry.attributes.position, v = V3();
			for ( let i = 0; i < p.count; i ++ ) low = Math.min( low, v.fromBufferAttribute( p, i ).applyMatrix4( o.matrixWorld ).y );

		} );
		return low;

	};

	let roll = tilt;
	const auto = options.tilt === undefined || options.tilt === '';
	if ( auto && ! options.stage && ! options.load ) {

		// on the floor: lies flat on its end plates (wider than the collars); if a collar were lower, rolled until a plate touches too
		const f = ( t ) => lowAt( t, ( o ) => o.name === 'frame' ) - lowAt( t, ( o ) => /sleeve-/.test( o.name ) );
		let a = 0, b = 0.2;
		if ( f( a ) < 0 ) b = a; // the plates reach below the collars already: flat
		else for ( let i = 0; i < 30; i ++ ) {

			const m = ( a + b ) / 2;
			if ( f( m ) > 0 ) a = m; else b = m;

		}

		roll = b;

	}

	body.position.y = - lowAt( roll );
	body.rotation.x = roll;

	root.userData.pose = { tilt: roll / D2R };
	root.userData.barSpec = {
		variant: 'multi-grip',
		length: D.overall,
		shaftRadius: Rs,
		collarRadius: Rc,
		sleeveRadius: Rs,
		collarInnerSpan: 2 * S.xc,
		collarOuterSpan: 2 * S.xf,
		hubProud: 0,
		sleeveStart: S.xf,
		sleeveEnd: S.xe,
		axisY: body.position.y,
		sections: [
			[ S.xo, S.xc, Rs, 'shaft' ],
			[ S.xc, S.xf + 0.0005, Rc, 'collar' ],
			[ S.xf + 0.0005, S.xe, Rs, 'sleeve' ],
		],
	};
	root.userData.frameBox = { x: S.xo, y: P.wMid / 2, z: P.half }; // bar-local half extents of the frame (axis frame, before tilt)
	root.userData.dims = { ...D, ...S };
	initFinish( root, meta, options.finish );
	if ( options.load ) loadBar( root, options.load, { detail: options.plateDetail } );
	if ( options.stage ) stageBar( root, options.stage, { spec: 'barSpec' } );
	root.userData.stats = stats( root );
	return root;

}

const TEXTURED = { peel: 2.2, peelScale: 600, sheen: 0.12, wear: 0 };

/**
 * Weld fillet: a strip from the toe on one part (p + up * leg) to the toe on the other (`toe`, or
 * p + out * leg), slightly hollow, gently uneven, with a blob at each stop.
 * @param {{ p, up, out, toe? }[]} rows  points along the joint's root line, unit vectors
 * @param {object} o { leg, closed, seed, stops: positions 0..1 along the run,
 *   wave = 1 unevenness, run = 0.003 end taper length, blob = 0.003 stop size }
 */
export function fillet( rows, o ) {

	const K = 4, n = rows.length, L = o.leg, sd = ( o.seed ?? 0 ) * 1.7;
	const s = [ 0 ];
	for ( let i = 1; i < n; i ++ ) s.push( s[ i - 1 ] + rows[ i ].p.distanceTo( rows[ i - 1 ].p ) );
	const total = s[ n - 1 ] + ( o.closed ? rows[ 0 ].p.distanceTo( rows[ n - 1 ].p ) : 0 );
	const pos = [], idx = [];
	rows.forEach( ( r, i ) => {

		const u = s[ i ] / total, w = u * Math.PI * 2;
		let blob = 0;
		for ( const st of o.stops ?? [] ) {

			let d = Math.abs( u - st );
			if ( o.closed ) d = Math.min( d, 1 - d );
			blob += Math.exp( - ( ( d * total / ( o.blob ?? 0.003 ) ) ** 2 ) );

		}

		const end = o.closed ? 1 : Math.min( 1, Math.min( s[ i ], total - s[ i ] ) / ( o.run ?? 0.003 ) ); // runs out to nothing
		const k = end * ( 1 + ( o.wave ?? 1 ) * ( 0.1 * Math.sin( 3 * w + sd ) + 0.07 * Math.sin( 7 * w + 2 * sd ) ) + 0.18 * blob );
		const A = r.p.clone().addScaledVector( r.up, L * k ).addScaledVector( r.out, - 0.0003 );
		const C = ( r.toe ? r.p.clone().lerp( r.toe, Math.min( k, 1.15 ) ) : r.p.clone().addScaledVector( r.out, L * k ) ).addScaledVector( r.up, - 0.0003 );
		const bow = ( 0.36 + 0.5 * blob ) * L * end;
		const M = r.p.clone().addScaledVector( r.up, bow ).addScaledVector( r.out, bow );
		for ( let j = 0; j <= K; j ++ ) {

			const t = j / K, a = ( 1 - t ) ** 2, b = 2 * t * ( 1 - t ), c = t * t;
			pos.push( a * A.x + b * M.x + c * C.x, a * A.y + b * M.y + c * C.y, a * A.z + b * M.z + c * C.z );

		}

	} );
	// wind outwards: towards up + out
	const at = ( i, j ) => i * ( K + 1 ) + j, P3 = ( q ) => V3( pos[ q * 3 ], pos[ q * 3 + 1 ], pos[ q * 3 + 2 ] );
	const m = Math.floor( n / 2 ) - 1, e1 = P3( at( m + 1, 0 ) ).sub( P3( at( m, 0 ) ) ), e2 = P3( at( m, K ) ).sub( P3( at( m, 0 ) ) );
	const flip = e1.cross( e2 ).dot( rows[ m ].up.clone().add( rows[ m ].out ) ) < 0;
	for ( let i = 0; i < ( o.closed ? n : n - 1 ); i ++ ) for ( let j = 0; j < K; j ++ ) {

		const a = at( i, j ), b = at( ( i + 1 ) % n, j ), c = at( ( i + 1 ) % n, j + 1 ), d = at( i, j + 1 );
		if ( flip ) idx.push( a, c, b, a, d, c );
		else idx.push( a, b, c, a, c, d );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( pos.length / 3 * 2 ), 2 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	return g;

}

/**
 * Frame vs host: every host vertex inside the frame's box (bar-local, tilt applied) is a clash.
 * Conservative (the box includes the open ladder), so a pass means nothing of the host is near.
 */
export function frameClear( bar, host ) {

	bar.updateMatrixWorld( true );
	host.updateMatrixWorld( true );
	const body = bar.children[ 0 ];
	const inv = body.matrixWorld.clone().invert();
	const B = bar.userData.frameBox, m = 0.002;
	let clash = 0, near = Infinity;
	const v = V3();
	host.traverse( ( o ) => {

		if ( ! o.isMesh || o.visible === false ) return;
		for ( let p = o; p; p = p.parent ) if ( p === bar ) return;
		const pos = o.geometry.attributes.position;
		const K = inv.clone().multiply( o.matrixWorld );
		const inst = o.isInstancedMesh ? o.count : 0;
		const mats = inst ? Array.from( { length: inst }, ( _, i ) => {

			const mi = new THREE.Matrix4();
			o.getMatrixAt( i, mi );
			return K.clone().multiply( mi );

		} ) : [ K ];
		for ( const M of mats ) {

			for ( let i = 0; i < pos.count; i ++ ) {

				v.fromBufferAttribute( pos, i ).applyMatrix4( M );
				const dx = Math.abs( v.x ) - B.x, dy = Math.abs( v.y ) - B.y, dz = Math.abs( v.z ) - B.z;
				const d = Math.max( dx, dy, dz );
				if ( d < - m ) clash ++;
				near = Math.min( near, Math.max( d, 0 ) );

			}

		}

	} );
	return { clash, near };

}

/** tools/check-fit.mjs hook: floor pose, loaded, frame clear of the rack / benches. */
export async function checkFits() {

	const out = [];
	const mm = ( v ) => ( v * 1000 ).toFixed( 2 );
	const lowest = ( root, filter = () => true ) => {

		root.updateMatrixWorld( true );
		let y = Infinity;
		root.traverse( ( o ) => {

			if ( ! o.isMesh || o.isInstancedMesh || ! filter( o ) ) return;
			const p = o.geometry.attributes.position, v = V3();
			for ( let i = 0; i < p.count; i ++ ) y = Math.min( y, v.fromBufferAttribute( p, i ).applyMatrix4( o.matrixWorld ).y );

		} );
		return y;

	};

	{

		const b = build( {} );
		const all = lowest( b ), plates = lowest( b, ( o ) => o.name === 'frame' ), sleeves = lowest( b, ( o ) => /sleeve-/.test( o.name ) );
		const pass = Math.abs( all ) < 0.0003 && Math.abs( plates ) < 0.0003 && sleeves > - 0.0003;
		out.push( { name: 'floor pose: flat on its end plates, collars clear', pass, detail: `lowest ${mm( all )} mm, end plates ${mm( plates )} mm, collars ${mm( sleeves )} mm, frame roll ${b.userData.pose.tilt.toFixed( 2 )} deg` } );

	}

	for ( const load of [ 'kg:20', 'lb:45,45' ] ) {

		for ( const tilt of [ 0, 90 ] ) {

			const b = build( { load, tilt } );
			const steel = lowest( b );
			const ok = b.userData.load.results.every( ( r ) => r.ok );
			out.push( { name: `loaded ${load} tilt ${tilt} on the floor`, pass: ok && steel > 0.005, detail: `sleeve axis ${mm( b.userData.barSpec.axisY )} mm, lowest bar part ${mm( steel )} mm above the floor${ok ? '' : ', plates rejected'}` } );

		}

	}

	// frame between the rack uprights at four rolls
	const { placeBar } = await import( '../../core/fit.js' );
	// (bench hooks: not rackable, their ~34.5 mm notch is narrower than the 48.5 mm stub)
	const hosts = [ [ 'power-rack', [ 'jcup-1', 'jcup-6', 'jcup-12' ] ] ];
	for ( const [ id, rests ] of hosts ) {

		const mod = await import( `../${id}/index.js` );
		const base = mod.build( {} );
		for ( const rest of rests ) {

			const r = ( base.userData.anchors?.barRests ?? [] ).find( ( q ) => q.name === rest );
			if ( ! r ) {

				out.push( { name: `${id} ${rest} frame`, pass: false, detail: 'rest not found' } );
				continue;

			}

			for ( const tilt of [ 0, 45, 90, 135 ] ) {

				const host = r.hostOptions ? mod.build( r.hostOptions ) : base;
				const bar = build( { tilt } );
				placeBar( bar, host, rest );
				const c = frameClear( bar, host );
				out.push( { name: `${id} ${rest} frame tilt ${tilt}`, pass: c.clash === 0, detail: `${c.clash} host vertices inside the frame box (nearest ${mm( c.near )} mm)` } );

			}

		}

	}

	return out;

}
