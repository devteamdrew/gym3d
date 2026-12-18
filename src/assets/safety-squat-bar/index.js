// Safety squat bar (modelled on a commercial design).
//
// Frame: bar axis = the SLEEVE axis along X, centred; +Z = front (where the handles point), +Y up.
// The 38 mm shaft runs 140 mm above the sleeve axis and drops to the sleeves through a Z bend (72 deg) at each end; the padded yoke sits on the shaft centre, two padded handle arms leave the
// shaft just outside the yoke and run forward and down (53 deg, sleeves straight down) to 1 in
// steel handles. Angles and stations: camera solve of two reference views.
//
// build( { pose = 'floor' | 'upright', load, stage, detail = 'high' | 'low', finish, seed } )
//   pose   floor: lies on its collars and handle tips (rolled back about 37 deg);
//          upright: sleeves straight below the shaft (the pose on racks and in storage)
//   load   plates per side, e.g. 'kg:20' (stands on its plates, rolled until the handle tips touch)
//   stage  'rack': power-rack J-cups under the SHAFT (rackSpec)
//
// userData.barSpec   the SLEEVE axis (plate-loading.js, barbell storage): sections cover the
//                    coaxial parts only (elbow stub, collar, sleeve)
// userData.rackSpec  the SHAFT axis (src/core/fit.js on J-cups): shaft + yoke; the Z bend counts as
//                    the "collar" (it must clear the cradle's outer face); valid in pose upright
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { revolveProfile, mergeAll, MeshBuilder } from '../../geometry/index.js';
import { V3, sleeveGeometry, addSleeves, addRod, sweepRound, stats } from '../ez-curl-bar/bar-kit.js';
import { stageBar, loadBar } from '../ez-curl-bar/stage.js';

const IN = 0.0254;
const D2R = Math.PI / 180;

/** Dimensions (m). SOURCE = published commercial dimensions; others ESTIMATED. */
export const DIM = {
	overall: 93 * IN, // 2.362 SOURCE
	shaftD: 1.5 * IN, // 0.0381 SOURCE
	handleD: 1 * IN, // 0.0254 SOURCE
	drop: 5.5 * IN, // 0.1397 SOURCE (shaft axis above the sleeve axis)
	straight: 0.644, // shaft straight to here (clears rack J-cups by >= 10 mm)
	slope: 72, // Z-bend slope, deg from horizontal (web4)
	bendR: 0.055, // centre-line bend radius (web4)
	stub: 0.002, // straight run into the collar after the lower bend
	collarD: 0.075, collarW: 0.028,
	sleeveD: 0.05,
	yoke: { R: 0.052, L: 0.304, lap: 0.0022 },
	arm: { x: 0.1645, beta: 53, padR: 0.039, pad0: 0.04, pad1: 0.296, tip: 0.49, lap: 0.0016 },
	washer: { D: 0.0635, t: 0.0035 }, // 1 in flat washer
	ferrule: { D: 0.0445, w: 0.0145, hole: 0.0082 }, // 1 in shaft collar with a set screw
};

/** Derived x stations (right half, sleeve-axis frame). */
export function stations( D = DIM ) {

	const a = D.slope * D2R, t = D.bendR * Math.tan( a / 2 );
	const xA = D.straight + t, xB = xA + D.drop / Math.tan( a );
	const xLow = xB + t, xi = xLow + D.stub, xf = xi + D.collarW, xe = D.overall / 2;
	return { xA, xB, xLow, xi, xf, xe, loadable: xe - xf };

}

export function build( options = {} ) {

	const D = DIM, S = stations( D );
	const detail = options.detail === 'low' ? 'low' : 'high';
	const seed = options.seed ?? 0;
	const upright = options.pose === 'upright' || !! options.load || !! options.stage;
	const R = D.shaftD / 2, Rc = D.collarD / 2, Rs = D.sleeveD / 2, rh = D.handleD / 2;
	const A = D.arm, beta = A.beta * D2R;
	const dir = V3( 0, - Math.sin( beta ), Math.cos( beta ) ); // arm direction
	const seg = detail === 'high' ? 1 : 0.5;

	const root = new THREE.Group();
	root.name = 'safety-squat-bar';
	const body = new THREE.Group(); // origin on the sleeve axis
	body.name = 'ssb body';
	root.add( body );
	const add = ( geo, slot, o, name, parent = body ) => {

		const m = finishTag( new THREE.Mesh( geo ), slot, o );
		m.name = name;
		parent.add( m );
		return m;

	};

	// ---- shaft with the two Z bends (one smooth swept mesh) ----------------------------------------
	const xr = S.xi + 0.004;
	addRod( body, [
		V3( - xr, 0, 0 ), V3( - S.xB, 0, 0 ), V3( - S.xA, D.drop, 0 ), V3( S.xA, D.drop, 0 ), V3( S.xB, 0, 0 ), V3( xr, 0, 0 ),
	], { R, bendR: D.bendR, step: 5, radial: Math.round( 56 * seg ), name: 'shaft', seed } );

	// ---- yoke pad (on the shaft) + handle arms -----------------------------------------------------
	const N = ( n ) => Math.round( n * seg );
	const Y = D.yoke, W = D.washer, F = D.ferrule;
	// the cover laps over itself: along the top of the yoke, down the outer side of each arm (web4, hero)
	const yoke = rollPad( { R: Y.R, L: Y.L, boreR: R + 0.0005, e: 0.015, start: 'frill', end: 'frill', radial: N( 108 ), folds: 17, lap: { at: Math.PI + 0.63, h: Y.lap }, cord: detail === 'high' ? Math.PI * 1.08 : null } );
	yoke.rotateZ( - Math.PI / 2 ).translate( - Y.L / 2, D.drop, 0 );
	const shaftPt = V3( 0, D.drop, 0 );
	const q = new THREE.Quaternion().setFromUnitVectors( V3( 0, 1, 0 ), dir );
	const along = ( g, x, s0 ) => g.applyQuaternion( q ).translate( x + dir.x * s0, shaftPt.y + dir.y * s0, dir.z * s0 );
	const pads = [ yoke ], steel = [], zinc = [];
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * A.x;
		// 1 in steel arm from inside the shaft to a sawn tip
		const tc = 0.0008;
		steel.push( along( revolveProfile( [ [ 0, 0 ], [ rh, 0 ], [ rh, A.tip - tc ], [ rh - tc, A.tip ], [ 0, A.tip ] ], { segments: N( 40 ) } ), x, 0 ) );
		pads.push( along( rollPad( { R: A.padR, L: A.pad1 - A.pad0, boreR: rh + 0.0005, e: 0.013, start: 'frill', end: 'gathered', radial: N( 84 ), folds: 12, lap: { at: sx > 0 ? 0 : Math.PI, h: A.lap }, seed: 3 + sx } ), x, A.pad0 ) );
		// 1 in flat washer, then a set-screw shaft collar (the screw faces back)
		zinc.push( along( revolveProfile( [ [ rh + 0.0004, 0 ], [ W.D / 2 - 0.0006, 0 ], [ W.D / 2, 0.0006 ], [ W.D / 2, W.t - 0.0005 ], [ W.D / 2 - 0.0005, W.t ], [ rh + 0.0004, W.t ] ], { segments: N( 48 ), closed: true } ), x, A.pad1 - 0.0006 ) );
		zinc.push( along( shaftCollar( { R: F.D / 2, bore: rh + 0.0005, w: F.w, hole: F.hole, segments: N( 48 ) } ), x, A.pad1 - 0.0006 + W.t ) );

	}

	add( mergeAll( steel, 'handles' ), 'shaft', { seed: seed + 6 }, 'handle arms (1 in steel)' );
	add( mergeAll( pads, 'pads' ), 'upholstery', { seed: seed + 7, params: { grainScale: 400, grain: 1.1, crease: 0.8, sheen: 0.18, roughness: 0.56, stitch: false } }, 'yoke + arm pads (vinyl)' );
	add( mergeAll( zinc, 'washers' ), 'hardware', { seed: seed + 8 }, 'pad washers + ferrules' );

	// ---- sleeves (rotate about the sleeve axis) ---------------------------------------------------
	const hubR = R + 0.0015, hubProud = 0.001;
	const sg = sleeveGeometry( { xi: S.xi, collarW: D.collarW, xe: S.xe, shaftR: R, Rc, Rs, hubR, hubProud, bushing: false, bore: 0, segments: Math.round( 112 * seg ) } );
	addSleeves( root, sg, { axisY: 0, seed, parent: body } );

	// ---- pose (measured on the built vertices) -------------------------------------------------------
	const lowAt = ( t, filter = () => true ) => {

		// lowest point (body frame rotated by t about X) over the body's meshes
		let lo = Infinity;
		const c = Math.cos( t ), sn = Math.sin( t ), v = V3();
		body.updateMatrixWorld( true );
		const inv = body.matrixWorld.clone().invert();
		body.traverse( ( o ) => {

			if ( ! o.isMesh || ! filter( o ) ) return;
			const M = inv.clone().multiply( o.matrixWorld ), p = o.geometry.attributes.position;
			for ( let i = 0; i < p.count; i ++ ) {

				v.fromBufferAttribute( p, i ).applyMatrix4( M );
				lo = Math.min( lo, v.y * c - v.z * sn );

			}

		} );
		return lo;

	};
	// roll about the sleeve axis that puts the handle tips `h` below it (they start lower and swing up)
	const rollToFloor = ( h ) => {

		const arms = ( o ) => /handle arms/.test( o.name );
		let lo = - 80 * D2R, hi = 0; // tips above / below the target
		for ( let i = 0; i < 24; i ++ ) {

			const t = ( lo + hi ) / 2;
			if ( lowAt( t, arms ) > - h ) lo = t;
			else hi = t;

		}

		return ( lo + hi ) / 2;

	};
	if ( upright ) body.position.y = - lowAt( 0 );
	else {

		// collars and handle tips both on the floor
		body.rotation.x = rollToFloor( Rc );
		body.position.y = - lowAt( body.rotation.x );

	}

	const axisY = body.position.y;
	root.userData.pose = upright ? 'upright' : 'floor';
	root.userData.barSpec = {
		variant: 'safety-squat',
		length: D.overall,
		shaftRadius: R,
		collarRadius: Rc,
		sleeveRadius: Rs,
		collarInnerSpan: 2 * S.xi,
		collarOuterSpan: 2 * S.xf,
		hubProud,
		sleeveStart: S.xf,
		sleeveEnd: S.xe,
		axisY,
		sections: [
			[ S.xLow, S.xi - hubProud, R, 'shaft' ],
			[ S.xi - hubProud, S.xi, hubR, 'hub' ],
			[ S.xi, S.xf + 0.001, Rc, 'collar' ],
			[ S.xf + 0.001, S.xe, Rs, 'sleeve' ],
		],
	};
	root.userData.rackSpec = {
		variant: 'safety-squat (shaft)',
		length: 2 * S.xA,
		shaftRadius: R,
		collarRadius: R,
		sleeveRadius: R,
		collarInnerSpan: 2 * D.straight,
		collarOuterSpan: 2 * D.straight + 0.02,
		hubProud: 0,
		sleeveStart: D.straight + 0.01,
		sleeveEnd: D.straight + 0.01,
		axisY: axisY + D.drop,
		sections: [
			[ 0, D.yoke.L / 2, D.yoke.R, 'shaft' ],
			[ D.yoke.L / 2, D.straight, R, 'shaft' ],
			[ D.straight, D.straight + 0.01, R, 'collar' ],
		],
	};
	root.userData.dims = { ...D, ...S };
	initFinish( root, meta, options.finish );
	if ( options.load ) {

		const res = loadBar( root, options.load, { detail: options.plateDetail } );
		if ( res && ! options.stage ) {

			// on the floor the sleeves turn freely and the bar rolls until the handle tips touch
			const h = Math.max( ...res.flatMap( ( l ) => l.plates.map( ( p ) => p.spec.R ?? p.spec.D / 2 ) ) );
			const t = rollToFloor( h );
			body.rotation.x = t;
			for ( const c of body.children ) if ( /^sleeve-/.test( c.name ) ) c.rotation.x = - t;
			root.userData.barSpec = { ...root.userData.barSpec, axisY: h };
			body.position.y = h;

		}

	}

	if ( options.stage ) stageBar( root, options.stage, { spec: 'rackSpec' } );
	root.userData.stats = stats( root );
	return root;

}

/**
 * Upholstered roll pad along +Y (0..L): a vinyl cover drawn in over the ends in irregular folds.
 * End kinds: 'gathered' = the folds run in under a washer; 'frill' = drawn in by a cord, the ruched
 * edge standing proud round an open mouth (web4 / hero); 'none' = open.
 * @param {object} o { R, L, boreR, e (shoulder radius), start, end, folds, radial, seed,
 *                     lap: { at (angle), h } the cover's overlapped edge, cord: angle of the cord's bow | null }
 */
export function rollPad( o ) {

	const R = o.R, L = o.L, rb = o.boreR, e = o.e ?? 0.015, n = o.folds ?? 14, sd = o.seed ?? 1;
	const rm = rb + ( R - rb ) * 0.4; // mouth of a 'frill' end
	// one end, from the bore out to the tube: [r, depth below the end plane, fold 0..1, frill 0..1]
	const endRows = ( kind ) => {

		if ( kind === 'none' ) return [ [ R, 0, 0, 0 ] ];
		const rows = kind === 'frill'
			? [ [ rb, 0.012, 0, 0 ], [ rm - 0.002, 0.0115, 0, 0 ], [ rm - 0.0015, 0.004, 0.25, 0.5 ], [ rm, - 0.0005, 0.35, 1 ], [ rm + 0.0028, 0.0002, 0.7, 0.75 ], [ ( rm + R - e ) / 2 + 0.002, 0.0012, 1, 0.2 ] ]
			: [ [ rb, 0.001, 0.5, 0 ], [ rb + ( R - e - rb ) * 0.5, 0.0005, 0.8, 0 ] ];
		for ( let k = 0; k <= 6; k ++ ) {

			const a = k / 6 * Math.PI / 2, u = k / 6;
			rows.push( [ R - e + e * Math.sin( a ), e * ( 1 - Math.cos( a ) ), 1 - u * u * ( 3 - 2 * u ), 0 ] );

		}

		rows.push( [ R, e * 1.7, 0, 0 ] );
		return rows;

	};

	const rows = [
		...endRows( o.start ).map( ( [ r, d, g, f ] ) => [ r, d, g, f, - 1 ] ),
		...endRows( o.end ).reverse().map( ( [ r, d, g, f ] ) => [ r, L - d, g, f, 1 ] ),
	];

	// columns: even, plus a tight group at the lap edge so the step stays crisp
	const TAU = Math.PI * 2, wrap = ( a ) => ( ( a % TAU ) + TAU ) % TAU;
	const M = o.radial ?? 84;
	let cols = Array.from( { length: M }, ( _, j ) => j / M * TAU );
	if ( o.lap ) {

		const at = wrap( o.lap.at ), off = ( a ) => Math.abs( wrap( a - at + Math.PI ) - Math.PI );
		cols = cols.filter( ( a ) => off( a ) > 0.035 ).concat( [ - 0.03, - 0.006, 0.006, 0.03 ].map( ( d ) => wrap( at + d ) ) ).sort( ( a, b ) => a - b );

	}

	const N = cols.length;
	const lapAt = ( a ) => {

		if ( ! o.lap ) return 0;
		const d = wrap( o.lap.at - a ); // angle back from the edge, under the flap
		return d < 1.2 ? o.lap.h * ( 1 - THREE.MathUtils.smoothstep( d, 0.35, 1.2 ) ) : 0;

	};

	// fold pattern: rounded ridges, sharp valleys, uneven spacing and depth
	const hash = ( k ) => { const v = Math.sin( ( k + 1 ) * 127.1 + sd * 311.7 ) * 43758.5453; return v - Math.floor( v ); };
	const fold = ( a, end ) => {

		const w = a + 0.5 / n * Math.sin( 3 * a + sd + end ) + 0.45 / n * Math.sin( 5 * a + 2.1 * sd - end );
		const x = wrap( w ) / TAU * n, k = Math.floor( x ) % n, f = x - Math.floor( x );
		const ridge = Math.pow( Math.sin( Math.PI * f ), 0.65 ); // 0 in the valley, 1 on the ridge
		return { ridge, amp: 0.7 + 0.6 * hash( k + ( end > 0 ? 50 : 0 ) ) };

	};

	const pos = [], uv = [], idx = [];
	let s = 0;
	rows.forEach( ( [ r, y, g, f, end ], i ) => {

		if ( i ) s += Math.hypot( r - rows[ i - 1 ][ 0 ], y - rows[ i - 1 ][ 1 ] );
		for ( const a of cols ) {

			const { ridge, amp } = fold( a, end );
			const dip = g * amp * ( 1 - ridge ) * Math.min( 0.0075, R * 0.16 );
			const puff = f * amp * ( ridge - 0.35 ) * 0.005;
			const rr = r - dip * 0.75 + f * ( ridge - 0.5 ) * 0.0025 + ( r > R - e ? lapAt( a ) * ( 1 - g ) : 0 );
			const yy = y - end * dip + end * puff;
			pos.push( Math.cos( a ) * rr, yy, Math.sin( a ) * rr );
			uv.push( s, a * R );

		}

	} );
	for ( let i = 0; i < rows.length - 1; i ++ ) for ( let j = 0; j < N; j ++ ) {

		const a = i * N + j, b = i * N + ( j + 1 ) % N, c = ( i + 1 ) * N + ( j + 1 ) % N, d = ( i + 1 ) * N + j;
		idx.push( a, d, b, b, d, c );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	if ( o.cord == null ) return g;

	// drawcord: tied off in a small bow at each end (web4)
	const parts = [ g ];
	for ( const end of [ - 1, 1 ] ) {

		const y0 = end < 0 ? 0 : L;
		const P = ( r, da, out ) => V3( Math.cos( o.cord + da ) * r, y0 + end * out, Math.sin( o.cord + da ) * r );
		for ( const pts of [
			[ P( rm - 0.001, 0.12, - 0.001 ), P( rm + 0.004, 0.06, 0.007 ), P( rm + 0.004, - 0.1, 0.02 ), P( rm - 0.008, - 0.25, 0.026 ), P( rm - 0.009, 0.05, 0.019 ), P( rm + 0.002, 0.02, 0.0075 ) ],
			[ P( rm + 0.003, 0.02, 0.007 ), P( rm + 0.004, 0.3, 0.013 ), P( rm - 0.004, 0.55, 0.02 ) ],
		] ) parts.push( sweepRound( new THREE.CatmullRomCurve3( pts ).getPoints( 12 ), 0.0013, { radial: 6 } ) );
		const knot = new THREE.IcosahedronGeometry( 0.0036, 1 ).translate( ...P( rm + 0.003, 0.03, 0.0075 ).toArray() );
		parts.push( indexed( knot ) );

	}

	return mergeAll( parts.map( plain ), 'roll pad' );

}

const indexed = ( g ) => { if ( ! g.index ) g.setIndex( [ ...Array( g.attributes.position.count ).keys() ] ); return g; };
const plain = ( g ) => { for ( const k of Object.keys( g.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) g.deleteAttribute( k ); return g; };

/**
 * Set-screw shaft collar along +Y (0..w): turned ring with a seam line near its washer side and a
 * real socket hole (diameter `hole`, 4 mm deep) in its wall at the angle `face`.
 */
function shaftCollar( { R, bore, w, hole, segments = 48, face = Math.PI / 2 } ) {

	const c = 0.0007, g0 = 0.0036;
	const rh = hole / 2, half = rh * 1.35, ym = ( g0 + w ) / 2 + 0.0004, da = half / R;
	const y0 = ym - half, y1 = ym + half;
	const ring = ( prof, phiStart, phiLength, seg ) => revolveProfile( prof, { segments: seg, phiStart, phiLength } );
	const parts = [
		// wall below the hole band (with the seam groove), wall above it, both full turns
		revolveProfile( [ [ bore, 0 ], [ R, 0 ], [ R, g0 ], [ R - 0.0005, g0 + 0.0003 ], [ R, g0 + 0.0006 ], [ R, y0 ] ], { segments } ),
		revolveProfile( [ [ R, y1 ], [ R, w - c ], [ R - c, w ], [ bore, w ], [ bore, w - 0.004 ] ], { segments } ),
		ring( [ [ R, y0 ], [ R, y1 ] ], face + da, Math.PI * 2 - 2 * da, segments ),
	];
	// the patch round the hole: square (unrolled) to circle, on the cylinder
	const K = 32, b = new MeshBuilder(), outer = [], inner = [], lip = [], floor = [];
	const at = ( u, v, r = R ) => { const a = face + u / R; return [ Math.cos( a ) * r, ym + v, Math.sin( a ) * r ]; };
	const ax = [ Math.cos( face ), 0, Math.sin( face ) ];
	for ( let i = 0; i < K; i ++ ) {

		const t = i / K * Math.PI * 2, cu = Math.cos( t ), cv = Math.sin( t ), m = half / Math.max( Math.abs( cu ), Math.abs( cv ) );
		const nOut = ( u ) => [ Math.cos( face + u / R ), 0, Math.sin( face + u / R ) ];
		outer.push( b.vertex( at( cu * m, cv * m ), nOut( cu * m ), 0, 0 ) );
		inner.push( b.vertex( at( cu * rh, cv * rh ), nOut( cu * rh ), 0, 0 ) );
		const side = [ Math.sin( face ) * cu, - cv, - Math.cos( face ) * cu ]; // towards the hole's axis
		lip.push( b.vertex( at( cu * rh, cv * rh ), side, 0, 0 ) );
		floor.push( b.vertex( at( cu * rh, cv * rh, R - 0.004 ), side, 0, 0 ) );

	}

	b.strip( inner, outer, true );
	b.strip( floor, lip, true );
	parts.push( b.build() );
	const disc = new THREE.CircleGeometry( rh * 1.02, 16 ).applyQuaternion( new THREE.Quaternion().setFromUnitVectors( V3( 0, 0, 1 ), V3( ...ax ) ) ).translate( ax[ 0 ] * ( R - 0.0038 ), ym, ax[ 2 ] * ( R - 0.0038 ) );
	parts.push( disc );
	return mergeAll( parts.map( plain ), 'shaft collar' );

}

/** tools/check-fit.mjs hook: floor pose, loaded on the floor, the rack showcase. */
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

	// floor pose: collars and handle tips on y = 0, nothing below
	{

		const b = build( {} );
		const all = lowest( b ), sleeves = lowest( b, ( o ) => /sleeve-/.test( o.name ) ), arms = lowest( b, ( o ) => /handle arms/.test( o.name ) );
		const pass = Math.abs( all ) < 0.0003 && Math.abs( sleeves ) < 0.0003 && Math.abs( arms ) < 0.0003;
		out.push( { name: 'floor pose: collars + handle tips on the floor', pass, detail: `lowest ${mm( all )} mm, collars ${mm( sleeves )} mm, handle tips ${mm( arms )} mm, tilt ${( b.children[ 0 ].rotation.x / D2R ).toFixed( 2 )} deg` } );

	}

	// loaded: plates carry it, the handle tips touch the floor, every other part is above it
	for ( const load of [ 'kg:20', 'lb:45,45' ] ) {

		const b = build( { load } );
		const spec = b.userData.barSpec;
		const tips = lowest( b, ( o ) => /handle arms/.test( o.name ) ), rest = lowest( b, ( o ) => ! /handle arms/.test( o.name ) );
		const ok = b.userData.load.results.every( ( r ) => r.ok );
		const pass = ok && Math.abs( tips ) < 0.0003 && rest > 0.005;
		out.push( { name: `loaded ${load} on the floor`, pass, detail: `sleeve axis ${mm( spec.axisY )} mm, handle tips ${mm( tips )} mm, lowest other part ${mm( rest )} mm above the floor${ok ? '' : ', plates rejected'}` } );

	}

	return out;

}
