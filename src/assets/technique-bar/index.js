// Technique bar, aluminium 15 lb (modelled on a commercial design).
//
// Frame: bar axis along X, centred; the bar lies on its collar flanges (axis at the flange radius).
// Parts: 28 mm aluminium shaft (ray-marched knurl, family 'shaft', with dual IWF / IPF mark rings
// and a smooth centre), bright zinc collar + 8 in sleeve groups (the shaft enters a dark counterbore
// in the collar) and an end cap: colour-coded disc (slot endcap) on a black ring under a black
// circlip (slot endring). The brand text on the cap and collar is not modelled.
// The shaft is anodised aluminium: the `shaft` slot uses the metal shaft material with the anodising
// colour (default blue anodised; Raw Steel = natural aluminium, the stock look).
//
// build( { load, stage, detail = 'high' | 'low', finish, seed } )
//   load   plates per side, e.g. 'kg:10' (raised onto its plates; max 20 kg total, SOURCE)
//   stage  'rack' | 'bench': power-rack J-cups / flat-bench hooks (barSpec)
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { mergeAll } from '../../geometry/index.js';
import { lathe, snapRingGeometry, addSleeves, mirrorX, stats } from '../ez-curl-bar/bar-kit.js';
import { stageBar, loadBar } from '../ez-curl-bar/stage.js';

const IN = 0.0254;

/** Dimensions (m). SOURCE = published commercial dimensions; STANDARD = IWF / IPF; others ESTIMATED. */
export const DIM = {
	overall: 69.5 * IN, // 1.7653 SOURCE
	shaftD: 0.028, // SOURCE
	innerCollars: 51.5 * IN, // 1.3081 SOURCE (between the collar flanges)
	loadable: 8 * IN, // 0.2032 SOURCE
	sleeveD: 0.05, // STANDARD
	collarD: 0.0625, collarW: 0.0185, // ESTIMATED (web4)
	boreD: 0.035, boreDepth: 0.008, // counterbore round the shaft in the collar's inner face: dia MEASURED (web3), depth ESTIMATED
	knurlInner: 0.21, // smooth centre +-210 (MEASURED, web3, scaled on the mark rings)
	knurlCollarGap: 0.006, // MEASURED (web4)
	marks: [ 0.405, 0.455 ], markWidth: 0.005, // IPF / IWF mark centres (STANDARD)
	bore: 0.042, capRecess: 0.005, capDisc: 0.028, // MEASURED (web5): 42 bore, 28 colour disc; recess ESTIMATED (hero)
};

export function stations( D = DIM ) {

	const xi = D.innerCollars / 2, xf = xi + D.collarW, xe = D.overall / 2;
	return { xi, xf, xe, loadable: xe - xf };

}

export function build( options = {} ) {

	const D = DIM, S = stations( D );
	const detail = options.detail === 'low' ? 'low' : 'high';
	const seed = options.seed ?? 0;
	const seg = detail === 'high' ? 1 : 0.5;
	const R = D.shaftD / 2, Rc = D.collarD / 2, Rs = D.sleeveD / 2;

	const root = new THREE.Group();
	root.name = 'technique-bar';

	// ---- knurl layout (right half, mirrored) ----
	let outer = [ [ D.knurlInner, S.xi - D.knurlCollarGap ] ];
	for ( const c of D.marks ) {

		const m0 = c - D.markWidth / 2, m1 = c + D.markWidth / 2;
		outer = outer.flatMap( ( [ a, b ] ) => ( m1 <= a || m0 >= b ? [ [ a, b ] ] : [ [ a, m0 ], [ m1, b ] ].filter( ( [ p, q ] ) => q - p > 1e-4 ) ) );

	}

	const knurl = [ ...outer.map( ( [ a, b ] ) => [ - b, - a ] ).reverse(), ...outer ];
	const shaftEnd = S.xi + D.boreDepth + 0.001; // runs into the collar's counterbore
	const smooth = [];
	let cur = - shaftEnd;
	for ( const [ a, b ] of knurl ) {

		if ( a - cur > 1e-5 ) smooth.push( [ cur, a ] );
		cur = b;

	}

	smooth.push( [ cur, shaftEnd ] );

	const shaft = new THREE.Group();
	shaft.name = 'shaft';
	shaft.position.y = Rc;
	root.add( shaft );
	const tube = ( r, a, b, n ) => lathe( [ [ r, a ], [ r, b ] ], { segments: n } );
	const kn = finishTag( new THREE.Mesh( mergeAll( knurl.map( ( [ a, b ] ) => tube( R, a, b, Math.round( 160 * seg ) ) ), 'shaft-knurl' ) ), 'shaft', {
		family: 'shaft', seed, params: detail === 'high' ? { radius: R, pitch: 0.0012, depth: 0.3 * 0.0012, flat: 0.8, segments: knurl } : { knurl: false, radius: R },
	} );
	kn.name = 'shaft-knurl';
	const sm = finishTag( new THREE.Mesh( mergeAll( smooth.map( ( [ a, b ] ) => tube( R, a, b, Math.round( 96 * seg ) ) ), 'shaft-smooth' ) ), 'shaft', { family: 'shaft', seed: seed + 1, params: { knurl: false, radius: R } } );
	sm.name = 'shaft-smooth';
	if ( detail === 'low' ) {

		// low detail: one smooth shaft mesh
		const one = finishTag( new THREE.Mesh( mergeAll( [ kn.geometry, sm.geometry ], 'shaft' ) ), 'shaft', { family: 'shaft', seed: seed + 1, params: { knurl: false, radius: R } } );
		one.name = 'shaft';
		shaft.add( one );

	} else shaft.add( kn, sm );

	// ---- sleeves: zinc collar + 8 in sleeve, colour disc, black cap ring + circlip + counterbore ----
	const n = Math.round( 128 * seg ), rb = D.boreD / 2, rB = D.bore / 2, xc = S.xe - D.capRecess, xb = S.xi + D.boreDepth, c = 0.0016;
	const body = mergeAll( [
		lathe( [
			[ rb, xb ], [ rb, S.xi + 0.0004 ], [ rb + 0.0004, S.xi ],
			[ Rc - c, S.xi ], [ Rc, S.xi + c ], [ Rc, S.xf - c ], [ Rc - c, S.xf ], [ Rs - 0.0002, S.xf ],
		], { segments: n } ),
		lathe( [
			[ Rs, S.xf - 0.0002 ], [ Rs, S.xe - 0.0016 ], [ Rs - 0.0016, S.xe ], [ rB + 0.0003, S.xe ], [ rB, S.xe - 0.0003 ], [ rB, xc ],
		], { segments: n, crease: 25 } ),
	], 'sleeve' );
	const cap = lathe( [ [ D.capDisc / 2, xc ], [ 0, xc ] ], { segments: n } );
	const black = [ lathe( [ [ rB, xc ], [ D.capDisc / 2, xc ] ], { segments: n } ), lathe( [ [ rb, xb ], [ R - 0.0002, xb ] ], { segments: n } ).scale( - 1, 1, 1 ).translate( 2 * xb, 0, 0 ) ];
	if ( detail === 'high' ) black.push( snapRingGeometry( rB, rB - 0.0024, rB - 0.0062, 0.0012 ).translate( xc + 0.0007, 0, 0 ) );
	const sg = { body, cap, bushing: null, ring: mergeAll( black, 'cap ring' ) };
	if ( detail === 'low' ) {

		// low detail: both sleeves share their meshes
		for ( const [ geo, slot, name ] of [ [ sg.body, 'sleeves', 'sleeve-both' ], [ sg.cap, 'endcap', 'caps' ], [ sg.ring, 'endring', 'cap rings' ] ] ) {

			const m = finishTag( new THREE.Mesh( mergeAll( [ geo, mirrorX( geo ) ], name ) ), slot, { family: 'turned', seed: seed + 2, params: { axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ] } } );
			m.name = name;
			m.position.y = Rc;
			root.add( m );

		}

	} else addSleeves( root, sg, { axisY: Rc, seed, slots: { cap: 'endcap', ring: 'endring' } } );

	root.userData.barSpec = {
		variant: 'technique15',
		length: D.overall,
		shaftRadius: R,
		collarRadius: Rc,
		sleeveRadius: Rs,
		collarInnerSpan: D.innerCollars,
		collarOuterSpan: D.innerCollars + 2 * D.collarW,
		hubProud: 0,
		sleeveStart: S.xf,
		sleeveEnd: S.xe,
		axisY: Rc,
		sections: [
			[ 0, S.xi, R, 'shaft' ],
			[ S.xi, S.xf + 0.001, Rc, 'collar' ],
			[ S.xf + 0.001, S.xe, Rs, 'sleeve' ],
		],
	};
	root.userData.dims = { ...D, ...S, knurl };
	initFinish( root, meta, options.finish );
	if ( options.load ) loadBar( root, options.load, { detail: options.plateDetail } );
	if ( options.stage ) stageBar( root, options.stage, { spec: 'barSpec' } );
	root.userData.stats = stats( root );
	return root;

}

/** tools/check-fit.mjs hook: on the floor (collars), loaded to its 20 kg limit. */
export async function checkFits() {

	const out = [];
	const mm = ( v ) => ( v * 1000 ).toFixed( 2 );
	const lowest = ( root, filter = () => true ) => {

		root.updateMatrixWorld( true );
		let y = Infinity;
		const v = new THREE.Vector3();
		root.traverse( ( o ) => {

			if ( ! o.isMesh || o.isInstancedMesh || ! filter( o ) ) return;
			const p = o.geometry.attributes.position;
			for ( let i = 0; i < p.count; i ++ ) y = Math.min( y, v.fromBufferAttribute( p, i ).applyMatrix4( o.matrixWorld ).y );

		} );
		return y;

	};

	{

		const b = build( {} );
		const all = lowest( b ), collars = lowest( b, ( o ) => /sleeve-/.test( o.name ) ), shaft = lowest( b, ( o ) => /shaft/.test( o.name ) );
		out.push( { name: 'floor: lies on its collar flanges', pass: Math.abs( all ) < 0.0003 && Math.abs( collars ) < 0.0003 && shaft > 0.01, detail: `lowest ${mm( all )} mm, collars ${mm( collars )} mm, shaft ${mm( shaft )} mm` } );

	}

	// 8 in sleeves, 20 kg max (SOURCE): 10 kg a side and 2 x 5 kg a side
	for ( const load of [ 'kg:10', 'kg:5,5', 'lb:10,10' ] ) {

		const b = build( { load } );
		const ok = b.userData.load.results.every( ( r ) => r.ok );
		const steel = lowest( b );
		out.push( { name: `loaded ${load}`, pass: ok && steel > 0.005, detail: `sleeve axis ${mm( b.userData.barSpec.axisY )} mm, lowest bar part ${mm( steel )} mm${ok ? '' : ', plates rejected: ' + JSON.stringify( b.userData.load.results.map( ( r ) => r.rejected ) )}` } );

	}

	return out;

}
