// Shared selectorized weight stack: plates, guide rods, selector stem + pin, coiled lanyard, drop-down
// add-on weights, shroud panel. First used by shoulder-press; written for biceps curl, triceps extension
// and ab crunch too. (lat-pulldown and cable-crossover keep their own older stacks.)
//
// LOCAL FRAME: the selector stem is the Y axis, y = 0 is the floor, the pin face looks towards +X and the
// guide rods stand at z = +-rodSpacing / 2. Put `stack.group` where you need it (yaw it, never scale it).
//
//   const stack = createWeightStack( {
//     plates: [ { lb: 10, kg: 5, length: 0.255 }, ... ],   TOP plate first. lb / kg = weight OF THE PLATE
//                                                          (labels print the running total)
//     depth: 0.1, pitch: 0.0254,        plate size along X, plate spacing (m)
//     bottom: 0.138,                    underside of the lowest plate (m above the floor)
//     rodSpacing: 0.156, rodDiameter: 0.019, rodSpan: [ y0, y1 ],
//     fitting: 0.16,                    stack top -> cable termination (m)
//     units: 'lb' | 'kg',
//     labels: { z: 0.027, width: 0.032, height: 0.0155, both: false },
//     lanyard: { z: -0.075 },           tab position on the top plate; false = none
//     addOns: { count: 2, lb: 5, kg: 2.5, height: 0.05, park: 1.31 },   park = underside of the lowest one
//     slots: { stack, label, rod, chrome, zinc, poly, knob, red, rubber },   finish slot per part (optional)
//   } );
//   host.add( stack.group );
//
//   stack.setSelected( n )  pin in plate n (1 = top). Only plates 1..n ride.
//   stack.setLift( m )      lift in metres: feed it the cable rig's solved lift, nothing else
//   stack.setAddOn( k )     k add-on weights dropped onto the top plate (they ride too)
//   stack.state             { selected, lift, addOn }
//   stack.load( units? )    running total on the pin, add-ons included
//   stack.anchor            cable termination at rest (local Vector3). Use it, in host space, as the
//                           'stack' node of createRouteRig()
//   stack.top, .maxLift     rest height of the stack top; free travel under the parked add-ons / rod tops
//   stack.envelope( lift )  Box3 (local) the moving stack sweeps: size your shroud and frame with it
//
//   createStackShroud( { width, y: [ y0, y1 ], x, thickness, clipYs, clipReach, side } ) -> Group
//     flat panel across the tower with bolted corner clips; `side` -1 = clips on the -X face.
//   checkWeightStack( stack, { lifts, selected } ) -> { ok, lines }   run it from the asset's check.mjs
//
// Finish slots used: stack, labels (asset slots, declare both in meta.finishSlots), metal, hardware,
// plastic, accent, rubber; createStackShroud uses shroud, plastic, hardware.
// Every mesh carries userData.cableIgnore (the cable runs through the stem).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';
import { CableMesh } from './cable-system.js';
import { PartBin, alongAxis } from './lever-arm.js';

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
const at = ( x, y, z ) => new THREE.Matrix4().makeTranslation( x, y, z );
// shape x -> -Z, shape y -> +Y, thickness -> +X (reads left to right seen from +X)
const facing = ( p ) => new THREE.Matrix4().makeBasis( V( 0, 0, - 1 ), Y, X ).setPosition( p );
const rev = ( pts, seg = 32, crease = 40, closed = false ) => G.revolveProfile( pts, { segments: seg, creaseAngle: crease, closed } );

const FACE = 0.012; // front strip of each plate that carries the pin hole
const PIN_R = 0.0055, HOLE_R = 0.0062;

const DEFAULT_SLOTS = {
	stack: 'stack', label: 'labels', rod: 'metal', chrome: 'metal', zinc: 'hardware',
	poly: 'plastic', knob: 'plastic', red: 'accent', rubber: 'rubber',
};

const tagsFor = ( slots, seed ) => ( {
	stack: [ slots.stack, { seed: seed + 13, params: { roughness: 0.55, peel: 2.2, peelScale: 600, wear: 0.05 } } ],
	digit: [ slots.stack, { seed: seed + 15, params: { roughness: 0.5, peel: 0, wear: 0 } } ],
	addon: [ slots.stack, { seed: seed + 17, params: { roughness: 0.62, peel: 1.4, peelScale: 900, wear: 0.03 } } ],
	label: [ slots.label, { seed: seed + 14, params: { roughness: 0.4 } } ],
	rod: [ slots.rod, { seed: seed + 3 } ],
	chrome: [ slots.chrome, { seed: seed + 2 } ],
	zinc: [ slots.zinc, { seed: seed + 4 } ],
	poly: [ slots.poly, { seed: seed + 7, params: { roughness: 0.62 } } ],
	knob: [ slots.knob, { seed: seed + 10, params: { roughness: 0.35 } } ],
	red: [ slots.red, { seed: seed + 11, params: { roughness: 0.45 } } ],
	rubber: [ slots.rubber, { seed: seed + 5 } ],
} );

/** PartBin that remembers which plate every vertex range belongs to (plates ride by rewriting Y in place). */
class PlateBin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, plate, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( { geo, plate } );

	}

	meshes( tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list.map( ( e ) => e.geo ), false );
			const ranges = [];
			let o = 0;
			for ( const e of list ) {

				const n = e.geo.attributes.position.count;
				const last = ranges[ ranges.length - 1 ];
				if ( last && last.plate === e.plate ) last.end = o + n;
				else ranges.push( { start: o, end: o + n, plate: e.plate } );
				o += n;
				e.geo.dispose();

			}

			merged.attributes.position.setUsage( THREE.DynamicDrawUsage );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			finishTag( mesh, ...tags[ key ] );
			mesh.name = `stack plates (${key})`;
			mesh.castShadow = mesh.receiveShadow = true;
			Object.assign( mesh.userData, { cableIgnore: true, stackRanges: ranges, baseY: Float32Array.from( { length: o }, ( _, i ) => merged.attributes.position.getY( i ) ), restBox: merged.boundingBox.clone() } );
			out.push( mesh );

		}

		return out;

	}

}

const textGeos = ( txt, h, depth ) => G.stencilTextShapes( txt, h, { weight: 1.25, spacing: 0.16 } )
	.map( ( s ) => new THREE.ShapeGeometry( new THREE.Shape( s.outer ), 3 ).translate( 0, 0, depth / 2 ) ); // printed: front face only

export function createWeightStack( o = {} ) {

	const plates = o.plates;
	const N = plates.length;
	const depth = o.depth ?? 0.1, pitch = o.pitch ?? 0.0254;
	const th = pitch - 0.0005; // hairline between plates
	const bottom = o.bottom ?? 0.14;
	const top = bottom + N * pitch;
	const rod = ( o.rodSpacing ?? 0.156 ) / 2, rodR = ( o.rodDiameter ?? 0.019 ) / 2;
	const fitting = o.fitting ?? 0.16;
	const units0 = o.units === 'kg' ? 'kg' : 'lb';
	const lab = { z: 0.027, width: 0.032, height: 0.0155, both: false, ...( o.labels ?? {} ) };
	const lan = o.lanyard === false ? null : { z: - 0.075, ...( o.lanyard ?? {} ) };
	const add = o.addOns ? { count: 2, lb: 5, kg: 2.5, height: 0.05, park: top + 0.7, ...o.addOns } : null;
	const rodSpan = o.rodSpan ?? [ bottom - 0.035, top + 0.8 ];
	const tags = tagsFor( { ...DEFAULT_SLOTS, ...( o.slots ?? {} ) }, o.seed ?? 0 );
	const midY = ( n ) => top - ( n - 0.5 ) * pitch;
	const total = ( n, u ) => plates.slice( 0, n ).reduce( ( a, p ) => a + p[ u ], 0 );

	const group = new THREE.Group();
	group.name = 'weight stack';
	const ignore = ( root ) => {

		root.traverse( ( m ) => m.isMesh && ( m.userData.cableIgnore = true ) );
		return root;

	};

	// ---- guide rods, base collars, rubber stack bumpers (fixed) -----------------------------------
	{

		const b = new PartBin();
		for ( const s of [ - 1, 1 ] ) {

			b.add( 'rod', G.createChamferedCylinderGeometry( { radius: rodR, length: rodSpan[ 1 ] - rodSpan[ 0 ], chamfer: 0.001, center: false, segments: 32 } ), at( 0, rodSpan[ 0 ], s * rod ) );
			// bumper: a stepped rubber ring whose top carries the lowest plate
			const h = bottom - rodSpan[ 0 ] - 0.0004;
			if ( h > 0.006 ) b.add( 'rubber', rev( [ [ rodR + 0.0004, 0 ], [ 0.029, 0 ], [ 0.03, 0.002 ], [ 0.03, h * 0.45 ], [ 0.0265, h * 0.55 ], [ 0.0265, h - 0.002 ], [ 0.0245, h ], [ rodR + 0.0004, h ] ], 36, 40, true ), at( 0, rodSpan[ 0 ], s * rod ) );

		}

		group.add( ...b.meshes( 'guide rods', tags ) );

	}

	// ---- plates -----------------------------------------------------------------------------------
	const pb = new PlateBin();
	{

		const holeR = rodR + 0.0048;
		const bodies = new Map(); // one geometry pair per plate length
		const bodyFor = ( L ) => {

			if ( bodies.has( L ) ) return bodies.get( L );
			const x0 = - depth / 2, x1 = depth / 2 - FACE, r = 0.004;
			const sh = new THREE.Shape();
			sh.moveTo( x0 + r, - L / 2 );
			sh.lineTo( x1, - L / 2 );
			sh.lineTo( x1, L / 2 );
			sh.lineTo( x0 + r, L / 2 );
			sh.quadraticCurveTo( x0, L / 2, x0, L / 2 - r );
			sh.lineTo( x0, - L / 2 + r );
			sh.quadraticCurveTo( x0, - L / 2, x0 + r, - L / 2 );
			for ( const s of [ - 1, 1 ] ) sh.holes.push( G.circlePath( holeR, 0, s * rod ) );
			sh.holes.push( G.circlePath( 0.0142 ) );
			const body = G.createPlateGeometry( sh, { thickness: th, bevel: 0.0015, bevelSegments: 1, curveSegments: 12 } ).rotateX( Math.PI / 2 );
			const st = new THREE.Shape();
			st.moveTo( - L / 2, - th / 2 ); st.lineTo( L / 2, - th / 2 ); st.lineTo( L / 2, th / 2 ); st.lineTo( - L / 2, th / 2 ); st.closePath();
			st.holes.push( G.circlePath( HOLE_R ) );
			const strip = G.createPlateGeometry( st, { thickness: FACE, bevel: 0.0015, bevelSegments: 1, curveSegments: 16 } ).applyMatrix4( facing( V( depth / 2 - FACE / 2, 0, 0 ) ) );
			const rec = { body, strip };
			bodies.set( L, rec );
			return rec;

		};

		const bush = rev( [ [ rodR + 0.0012, - 0.004 ], [ rodR + 0.0062, - 0.004 ], [ rodR + 0.0062, 0.0001 ], [ rodR + 0.0056, 0.0002 ], [ rodR + 0.0012, 0.0002 ] ], 12, 40, true );
		const tag = G.createPlateGeometry( G.roundedRectShape( lab.width, lab.height, 0.0022, 4 ), { thickness: 0.0004, bevel: 0, curveSegments: 3 } );
		for ( let i = 1; i <= N; i ++ ) {

			const p = plates[ i - 1 ], ym = midY( i );
			const { body, strip } = bodyFor( p.length ?? 0.34 );
			pb.add( 'stack', body.clone(), i, at( 0, ym, 0 ) );
			pb.add( 'stack', strip.clone(), i, at( 0, ym, 0 ) );
			if ( i > 1 ) for ( const s of [ - 1, 1 ] ) pb.add( 'poly', bush.clone(), i, at( 0, ym + th / 2, s * rod ) );
			const txt = String( total( i, units0 ) );
			for ( const lz of lab.both ? [ lab.z, - lab.z ] : [ lab.z ] ) {

				pb.add( 'label', tag.clone(), i, facing( V( depth / 2 + 0.0002, ym, lz ) ) );
				for ( const g of textGeos( txt, 0.0094, 0.00025 ) ) pb.add( 'digit', g, i, facing( V( depth / 2 + 0.0004 + 0.000125, ym, lz ) ) );

			}

		}

		for ( const r of bodies.values() ) { r.body.dispose(); r.strip.dispose(); }
		bush.dispose();
		tag.dispose();

	}

	const plateMeshes = pb.meshes( tags );
	group.add( ...plateMeshes );

	// ---- always-lifted set: stem, top bushings, lanyard tab, cable fitting -------------------------
	const lifted = new THREE.Group();
	lifted.name = 'stack lifted set';
	{

		const b = new PartBin();
		const redB = rev( [ [ rodR + 0.0012, - 0.004 ], [ rodR + 0.0095, - 0.004 ], [ rodR + 0.0095, 0.003 ], [ rodR + 0.0082, 0.0042 ], [ rodR + 0.0012, 0.0042 ] ], 36, 40, true );
		for ( const s of [ - 1, 1 ] ) b.add( 'red', redB.clone(), at( 0, top, s * rod ) );
		redB.dispose();
		const y0 = midY( N ) - 0.0115, stemTop = top + 0.014;
		b.add( 'chrome', G.createSleeveGeometry( { radius: 0.0127, innerRadius: 0.0092, length: stemTop - y0, chamfer: 0.0008, segments: 32, center: false } ), at( 0, y0, 0 ) );
		const dark = rev( [ [ 0, 0 ], [ HOLE_R, 0 ], [ HOLE_R, 0.0003 ], [ 0, 0.0003 ] ], 10 );
		for ( let i = 1; i <= N; i ++ ) for ( const s of [ - 1, 1 ] ) b.add( 'poly', dark.clone(), alongAxis( V( s * 0.0125, midY( i ), 0 ), V( s, 0, 0 ) ) );
		dark.dispose();
		// jam nut, hex coupling, swaged cable shank up to the anchor
		b.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.03, height: 0.011, boreRadius: 0.006 } ), at( 0, stemTop, 0 ) );
		const h0 = stemTop + 0.011, hF = fitting - 0.025;
		b.add( 'chrome', rev( [ [ 0, 0 ], [ 0.0108, 0 ], [ 0.0118, 0.001 ], [ 0.0118, hF * 0.42 ], [ 0.0108, hF * 0.42 + 0.001 ], [ 0.0082, hF * 0.42 + 0.001 ], [ 0.0082, hF * 0.5 ], [ 0.0058, hF * 0.5 + 0.0015 ], [ 0.0058, hF - 0.002 ], [ 0.0048, hF ], [ 0, hF ] ], 28 ), at( 0, h0, 0 ) );
		if ( lan ) b.add( 'zinc', rev( [ [ 0, 0 ], [ 0.006, 0 ], [ 0.006, 0.002 ], [ 0.003, 0.0028 ], [ 0.003, 0.006 ], [ 0.0055, 0.007 ], [ 0.005, 0.0095 ], [ 0, 0.0105 ] ], 20 ), alongAxis( V( depth / 2, midY( 1 ), lan.z ), X ) );
		lifted.add( ...b.meshes( 'stack stem', tags ) );

	}

	// ---- selector pin + lanyard --------------------------------------------------------------------
	const pin = new THREE.Group();
	pin.name = 'selector pin';
	{

		const b = new PartBin();
		const reach = depth / 2 + 0.014;
		const m = () => alongAxis( V(), X );
		b.add( 'chrome', rev( [ [ 0, - reach ], [ PIN_R - 0.001, - reach ], [ PIN_R, - reach + 0.003 ], [ PIN_R, 0.004 ], [ 0, 0.004 ] ] ), m() );
		b.add( 'chrome', rev( [ [ 0, 0.0005 ], [ 0.0105, 0.0005 ], [ 0.0115, 0.002 ], [ 0.0115, 0.006 ], [ 0, 0.006 ] ] ), m() );
		b.add( 'knob', rev( [ [ 0, 0.006 ], [ 0.0125, 0.006 ], [ 0.0148, 0.01 ], [ 0.0152, 0.026 ], [ 0.0138, 0.034 ], [ 0.0075, 0.0372 ], [ 0, 0.0378 ] ] ), m() );
		b.add( 'chrome', rev( [ [ 0, 0.0375 ], [ 0.003, 0.0375 ], [ 0.003, 0.041 ], [ 0, 0.0415 ] ], 14 ), m() );
		pin.add( ...b.meshes( 'selector pin', tags ) );

	}

	lifted.add( pin );
	const LAN = 580;
	let lanyard = null;
	if ( lan ) {

		lanyard = new CableMesh( { radius: 0.0011, radialSegments: 4, rings: LAN, name: 'selector pin lanyard' } );
		finishTag( lanyard.mesh, tags.rubber[ 0 ], { seed: 16, params: { roughness: 0.45 } } );
		lifted.add( lanyard.mesh );

	}

	ignore( lifted );
	group.add( lifted );

	// ---- drop-down add-on weights --------------------------------------------------------------------
	const addGroups = [];
	if ( add ) {

		const h = add.height - 0.0006;
		for ( let k = 0; k < add.count; k ++ ) {

			const g = new THREE.Group();
			g.name = `add-on weight ${k + 1}`;
			const b = new PartBin();
			const flip = k % 2 ? - 1 : 1;
			for ( const s of [ - 1, 1 ] ) {

				b.add( 'addon', rev( [ [ rodR + 0.0042, 0 ], [ 0.0275, 0 ], [ 0.0295, 0.002 ], [ 0.0295, h - 0.002 ], [ 0.0275, h ], [ rodR + 0.0042, h ] ], 40, 40, true ), at( 0, 0, s * rod ) );
				b.add( 'poly', rev( [ [ rodR + 0.0006, 0.001 ], [ rodR + 0.0046, 0.001 ], [ rodR + 0.0046, h + 0.0002 ], [ rodR + 0.0006, h + 0.0002 ] ], 28, 40, true ), at( 0, 0, s * rod ) );

			}

			// front yoke: chamfered bridge that joins the two barrels clear of the stem and cable
			const e = rod + 0.0275, sh = new THREE.Shape();
			[ [ - e, 0.004 ], [ - e, 0.023 ], [ - e + 0.02, 0.05 ], [ e - 0.02, 0.05 ], [ e, 0.023 ], [ e, 0.004 ], [ e - 0.034, 0.0215 ], [ - e + 0.034, 0.0215 ] ]
				.forEach( ( [ z, x ], i ) => ( i ? sh.lineTo( z, x ) : sh.moveTo( z, x ) ) );
			sh.closePath();
			const bh = h * 0.8;
			b.add( 'addon', G.createPlateGeometry( sh, { thickness: bh, bevel: 0.0022, bevelSegments: 3, curveSegments: 8 } ), new THREE.Matrix4().makeBasis( V( 0, 0, 1 ), X, Y ).setPosition( V( 0, h - bh / 2, 0 ) ) );
			const ky = h - bh / 2;
			b.add( 'poly', rev( [ [ 0, - 0.002 ], [ 0.009, - 0.002 ], [ 0.0095, 0.006 ], [ 0.0135, 0.012 ], [ 0.015, 0.016 ], [ 0.015, 0.026 ], [ 0.0132, 0.029 ], [ 0, 0.03 ] ], 32 ), alongAxis( V( 0.05, ky, - flip * 0.034 ), X ) );
			b.add( 'label', G.createPlateGeometry( G.roundedRectShape( 0.022, 0.0155, 0.0022, 4 ), { thickness: 0.0004, bevel: 0, curveSegments: 3 } ), facing( V( 0.0502, ky, flip * 0.022 ) ) );
			for ( const t of textGeos( String( Math.round( add[ units0 ] ) ), 0.0105, 0.00025 ) ) b.add( 'digit', t, facing( V( 0.0505, ky, flip * 0.022 ) ) );
			g.add( ...b.meshes( g.name, tags ) );
			ignore( g );
			addGroups.push( g );
			group.add( g );

		}

	}

	// ---- state ---------------------------------------------------------------------------------------
	const state = { selected: 1, lift: 0, addOn: 0 };
	const maxLift = ( add ? add.park : rodSpan[ 1 ] ) - ( top + fitting );
	let written = null;
	function write() {

		const key = `${state.lift}|${state.selected}|${state.addOn}`;
		if ( key === written ) return;
		written = key;
		for ( const m of plateMeshes ) {

			const pos = m.geometry.attributes.position, a = pos.array, { baseY, stackRanges, restBox } = m.userData;
			for ( const r of stackRanges ) {

				const dy = r.plate <= state.selected ? state.lift : 0;
				for ( let v = r.start; v < r.end; v ++ ) a[ 3 * v + 1 ] = baseY[ v ] + dy;

			}

			pos.needsUpdate = true;
			m.geometry.boundingBox.copy( restBox );
			m.geometry.boundingBox.max.y += state.lift;
			m.geometry.boundingBox.getBoundingSphere( m.geometry.boundingSphere );

		}

		lifted.position.y = state.lift;
		addGroups.forEach( ( g, k ) => ( g.position.y = k < state.addOn ? top + 0.0045 + k * add.height + state.lift : add.park + k * add.height ) );

	}

	function placePin() {

		const ym = midY( state.selected );
		pin.position.set( depth / 2, ym, 0 );
		if ( ! lanyard ) return;
		const a = V( depth / 2 + 0.0065, midY( 1 ), lan.z ), b = V( depth / 2 + 0.0405, ym, 0 );
		const drop = Math.abs( a.y - b.y );
		const c1 = a.clone().add( V( 0.03, - 0.06 - 0.35 * drop, lan.z * 0.25 ) );
		const c2 = b.clone().add( V( 0.03, - 0.05, lan.z * 0.75 ) );
		const curve = new THREE.CubicBezierCurve3( a, c1, c2, b );
		const turns = Math.min( 90, curve.getLength() / 0.0032 );
		const pts = [], n1 = V(), n2 = V();
		for ( let k = 0; k < LAN; k ++ ) {

			const u = k / ( LAN - 1 );
			const p = curve.getPoint( u ), t = curve.getTangent( u );
			n1.copy( X ).addScaledVector( t, - t.x ).normalize();
			n2.crossVectors( t, n1 );
			const ph = u * turns * Math.PI * 2, r = 0.0042 * Math.min( 1, Math.min( u, 1 - u ) / 0.03 );
			pts.push( p.addScaledVector( n1, r * Math.cos( ph ) ).addScaledVector( n2, r * Math.sin( ph ) ) );

		}

		lanyard.setPolyline( pts );

	}

	const stack = {
		group, lifted, pin, addOns: addGroups, plateMeshes, state, plates, units: units0,
		top, bottom, pitch, depth, rod, maxLift, fitting,
		anchor: V( 0, top + fitting, 0 ),
		plateY: midY,
		load( u = units0 ) {

			return total( state.selected, u ) + ( add ? add[ u ] * state.addOn : 0 );

		},
		setSelected( n ) {

			const v = THREE.MathUtils.clamp( Math.round( Number( n ) || 1 ), 1, N );
			if ( v !== state.selected || written === null ) {

				state.selected = v;
				placePin();

			}

			write();
			return v;

		},
		setLift( m ) {

			state.lift = Math.max( 0, Number( m ) || 0 );
			write();
			return state.lift;

		},
		setAddOn( k ) {

			state.addOn = THREE.MathUtils.clamp( Math.round( Number( k ) || 0 ), 0, addGroups.length );
			write();
			return state.addOn;

		},
		envelope( lift = 0 ) {

			const L = Math.max( ...plates.map( ( p ) => p.length ?? 0.34 ) ) / 2;
			const up = top + Math.max( fitting, addGroups.length ? add.height * add.count + 0.005 : 0 );
			return new THREE.Box3( V( - depth / 2, bottom, - L ), V( depth / 2 + 0.045, up + lift, L ) );

		},
	};
	stack.setSelected( o.selected ?? 1 );
	return stack;

}

export function createStackShroud( o ) {

	const [ y0, y1 ] = o.y, w = o.width, t = o.thickness ?? 0.003, side = o.side ?? - 1;
	const slots = { panel: 'shroud', clip: 'plastic', bolt: 'hardware', ...( o.slots ?? {} ) };
	const tags = {
		panel: [ slots.panel, { seed: 21, params: { roughness: 0.42 } } ],
		clip: [ slots.clip, { seed: 22, params: { roughness: 0.5 } } ],
		bolt: [ slots.bolt, { seed: 23 } ],
	};
	const b = new PartBin();
	const zc = o.z ?? 0, xc = o.x ?? 0;
	b.add( 'panel', G.createPlateGeometry( G.roundedRectShape( w, y1 - y0, o.cornerRadius ?? 0.012, 6 ), { thickness: t, bevel: 0.0007, bevelSegments: 2 } ), facing( V( xc, ( y0 + y1 ) / 2, zc ) ) );
	const reach = o.clipReach ?? 0.02, cl = o.clipLength ?? 0.045;
	const bolt = rev( [ [ 0.0001, 0 ], [ 0.0056, 0 ], [ 0.0056, 0.0066 ], [ 0.005, 0.0075 ], [ 0.0033, 0.0075 ], [ 0.0033, 0.004 ], [ 0.0001, 0.0034 ] ], 12 );
	const box = ( x, y, z, w, h, d ) => G.createBevelBoxGeometry( { width: w, height: h, depth: d, radius: 0.0015, segments: 1 } ).translate( x, y, z );
	for ( const y of o.clipYs ?? [] ) for ( const s of [ - 1, 1 ] ) {

		// clip: pad on the panel + ear bolted to the post's inner face
		const zE = zc + s * ( w / 2 + reach );
		const x0 = xc - side * t / 2;
		b.add( 'clip', box( x0 - side * 0.003, y, zE - s * cl / 2, 0.006, 0.026, cl ) );
		b.add( 'clip', box( x0 - side * 0.016, y, zE - s * 0.003, 0.03, 0.026, 0.006 ) );
		b.add( 'bolt', bolt.clone(), alongAxis( V( x0 - side * 0.018, y, zE - s * 0.006 ), V( 0, 0, - s ) ) );
		b.add( 'bolt', bolt.clone(), alongAxis( V( xc + side * t / 2, y, zE - s * ( cl - 0.011 ) ), V( side, 0, 0 ) ) ); // outside, clear of the plates

	}

	bolt.dispose();
	const g = new THREE.Group();
	g.name = 'stack shroud';
	g.add( ...b.meshes( 'stack shroud', tags ) );
	return g;

}

/** Moves the stack through every given pin position and lift and measures the meshes, not the state. */
export function checkWeightStack( stack, o = {} ) {

	const lines = [];
	let ok = true;
	const say = ( c, msg ) => {

		lines.push( `  ${c ? 'ok  ' : 'FAIL'} ${msg}` );
		if ( ! c ) ok = false;

	};

	const N = stack.plates.length, save = { ...stack.state };
	const sel = o.selected ?? [ 1, Math.ceil( N / 2 ), N ];
	const lifts = o.lifts ?? [ 0, 0.1, stack.maxLift * 0.99 ];
	const A = stack.addOns.length;
	let errMove = 0, errPin = 0, nan = 0, errAdd = 0, over = - Infinity, setterMs = 0;
	const body = stack.plateMeshes.find( ( m ) => /\(stack\)/.test( m.name ) );
	for ( const n of sel ) for ( const lift of lifts ) for ( const k of A ? [ 0, A ] : [ 0 ] ) {

		stack.setSelected( n );
		stack.setAddOn( k );
		const t0 = performance.now();
		stack.setLift( lift );
		setterMs = Math.max( setterMs, performance.now() - t0 );
		for ( const m of stack.plateMeshes ) {

			const pos = m.geometry.attributes.position;
			for ( const r of m.userData.stackRanges ) for ( let v = r.start; v < r.end; v ++ ) {

				const d = pos.getY( v ) - m.userData.baseY[ v ];
				if ( ! Number.isFinite( d ) ) nan ++;
				errMove = Math.max( errMove, Math.abs( d - ( r.plate <= n ? lift : 0 ) ) );

			}

		}

		// the pin sits in the hole of plate n, measured on that plate's own vertices
		let lo = Infinity, hi = - Infinity;
		for ( const r of body.userData.stackRanges ) if ( r.plate === n ) for ( let v = r.start; v < r.end; v ++ ) {

			const y = body.geometry.attributes.position.getY( v );
			lo = Math.min( lo, y );
			hi = Math.max( hi, y );

		}

		errPin = Math.max( errPin, Math.abs( ( lo + hi ) / 2 - ( stack.lifted.position.y + stack.pin.position.y ) ) );
		const tip = stack.lifted.position.y + stack.top + stack.fitting;
		stack.addOns.forEach( ( g, i ) => {

			if ( i < k ) errAdd = Math.max( errAdd, Math.abs( g.position.y - ( stack.top + 0.0045 + i * ( stack.addOns.length > 1 ? stack.addOns[ 1 ].position.y - stack.addOns[ 0 ].position.y : 0 ) + lift ) ) );
			else over = Math.max( over, tip - g.position.y );

		} );

	}

	say( nan === 0, `no NaN over ${sel.length} pin positions x ${lifts.length} lifts` );
	say( errMove < 1e-6, `plates above and on the pin rise by exactly the lift, the rest stay (max error ${( errMove * 1000 ).toExponential( 1 )} mm, pins ${sel.join( ' / ' )})` );
	say( errPin < 2e-4, `pin centred in its plate's hole (max ${( errPin * 1000 ).toFixed( 4 )} mm)` );
	if ( A ) {

		say( errAdd < 1e-6, `dropped add-on weights ride on the top plate` );
		say( over <= 1e-6, `cable fitting stays below the parked add-on weights (closest ${( - over * 1000 ).toFixed( 1 )} mm)` );

	}

	say( setterMs < 5, `setLift ${setterMs.toFixed( 2 )} ms (< 5 ms)` );
	stack.setSelected( save.selected );
	stack.setAddOn( save.addOn );
	stack.setLift( save.lift );
	return { ok, lines };

}
