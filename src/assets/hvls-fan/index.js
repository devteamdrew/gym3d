// Large (7.3 m) low-speed ceiling fan. Dimensions and their sources: Metres, +Z = front.
// Ceiling piece: modelled with its lowest point on y = 0; userData.mount gives the installed height.
//
// Axis = the world Y axis. `rotor` holds everything that turns; its airfoils, tips and root joints are instanced 8 times.
// At 62 rpm the eight airfoils advance 0.14 of a pitch per 60 fps frame, so the real geometry never strobes.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { PartBin, cylY, ringY } from '../_shared/linear-carriage.js';
import meta from './meta.json';

const mm = 0.001, DEG = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const V2 = ( x, y ) => new THREE.Vector2( x * mm, y * mm );

/** All sizes in mm. */
export const DIM = {
	R: 3650, blades: 8, chord: 170, thick: 29, wall: 2.4, pitch: 8, axisAt: 0.38, // axisAt: pitch axis and bolts, share of the chord
	y: 56, root: 222, bolt1: 262, bolt2: 420, fence: 2300, tip: 3508,
	gear: 84, plate: 522, yoke: 532, tube: 76, tubeY: [ 548, 1330 ], mountTop: 1452, top: 1490, guy: 900,
	maxRpm: 62,
};

const D = DIM;

function box( x0, x1, y0, y1, z0, z1, r = 1.5 ) {

	const s = [ x1 - x0, y1 - y0, z1 - z0 ];
	return G.createBevelBoxGeometry( { width: s[ 0 ] * mm, height: s[ 1 ] * mm, depth: s[ 2 ] * mm, radius: Math.min( r, ...s.map( ( v ) => v / 3 ) ) * mm, segments: r >= 3 ? 2 : 1 } )
		.translate( ( x0 + x1 ) / 2 * mm, ( y0 + y1 ) / 2 * mm, ( z0 + z1 ) / 2 * mm );

}

const revolve = ( prof, seg = 48, crease = 35, closed = false ) => G.revolveProfile( prof.map( ( p ) => p.map( ( v ) => v * mm ) ), { segments: seg, creaseAngle: crease, closed } );
const cyl = ( r, y0, y1, seg = 32, chamfer ) => cylY( r * mm, ( y1 - y0 ) * mm, { seg, chamfer: chamfer === undefined ? undefined : chamfer * mm } ).translate( 0, y0 * mm, 0 );

/** Plate from a 2D outline in mm; axis 'z' = outline (x, y), thickness z0..z1; axis 'y' = outline (x, z), thickness y0..y1. */
function plate( pts, t0, t1, axis = 'z', o = {} ) {

	const s = ! Array.isArray( pts ) ? pts : new THREE.Shape( ( axis === 'y' ? pts.map( ( p ) => [ p[ 0 ], - p[ 1 ] ] ) : pts ).map( ( p ) => V2( ...p ) ) );
	for ( const [ x, y, r ] of o.holes ?? [] ) s.holes.push( new THREE.Path().absarc( x * mm, ( axis === 'y' ? - y : y ) * mm, r * mm, 0, Math.PI * 2, true ) );
	const g = G.createPlateGeometry( s, { thickness: ( t1 - t0 ) * mm, bevel: ( o.bevel ?? 0.8 ) * mm, bevelSegments: o.bs ?? 1, curveSegments: o.cs ?? 14, creaseAngle: o.crease ?? 35 } );
	if ( axis === 'y' ) g.rotateX( - Math.PI / 2 ).translate( 0, ( t0 + t1 ) / 2 * mm, 0 );
	else g.translate( 0, 0, ( t0 + t1 ) / 2 * mm );
	return g;

}

/** Hex bolt with washers along +Y: first washer on y = 0, head above it, nut under a grip of `grip` mm. */
function bolt( d, grip, o = {} ) {

	const af = d * 1.55, hex = ( h ) => G.createPlateGeometry( G.polygonShape( 6, af / Math.sqrt( 3 ) * mm, false ), { thickness: h * mm, bevel: 0.6 * mm, bevelSegments: 1 } ).rotateX( - Math.PI / 2 );
	const washer = ( y0 ) => cylY( d * 1.08 * mm, 1.8 * mm, { seg: 14, chamfer: 0 } ).translate( 0, y0 * mm, 0 );
	const L = [ washer( 0 ), hex( d * 0.64 ).translate( 0, ( 1.8 + d * 0.32 ) * mm, 0 ) ];
	if ( o.nut !== false ) L.push( washer( - grip - 1.8 ), hex( d * 0.9 ).translate( 0, ( - grip - 1.8 - d * 0.45 ) * mm, 0 ) );
	const end = grip + ( o.nut === false ? 0 : d * 1.5 + 2 );
	L.push( cylY( d / 2 * mm, ( end + 2 ) * mm, { seg: 8, chamfer: 0 } ).translate( 0, - end * mm, 0 ) );
	return G.mergeAll( L, 'bolt' );

}

const toDir = ( g, dir ) => g.applyQuaternion( new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), dir ) );
const put = ( g, x, y, z, dir ) => ( dir ? toDir( g, dir ) : g ).translate( x * mm, y * mm, z * mm );
const wire = ( pts, r, n = 24 ) => new THREE.TubeGeometry( new THREE.CatmullRomCurve3( pts.map( ( p ) => V( ...p ).multiplyScalar( mm ) ), false, 'centripetal' ), n, r * mm, 6, false );

// ---- airfoil section -------------------------------------------------------------------------------------------------
/** Cambered section as [ [ c, y ] ] in mm, c = 0 at the pitch axis, negative towards the leading edge; y = 0 midway through it there. */
function section( grow = 0, n = 17 ) {

	const c = D.chord, t = D.thick / c, m = 0.04, p = 0.4, up = [], lo = [];
	const at = ( x ) => {

		const h = 5 * t * ( 0.2969 * Math.sqrt( x ) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4 ) + 0.011 * x; // thick, extrudable trailing edge
		const k = x < p ? m / p / p * ( 2 * p * x - x * x ) : m / ( 1 - p ) ** 2 * ( 1 - 2 * p + 2 * p * x - x * x );
		return [ k + h, k - h ];

	};

	const mid = ( at( D.axisAt )[ 0 ] + at( D.axisAt )[ 1 ] ) / 2;
	for ( let i = 0; i <= n; i ++ ) {

		const x = ( 1 - Math.cos( i / n * Math.PI ) ) / 2, [ a, b ] = at( x );
		up.push( [ ( x - D.axisAt ) * c, ( a - mid ) * c ] );
		if ( i ) lo.push( [ ( x - D.axisAt ) * c, ( b - mid ) * c ] );

	}

	const pts = [ ...lo.reverse(), ...up ]; // trailing edge, underside, nose, top side (clockwise seen with c to the right)
	if ( ! grow ) return pts;
	return pts.map( ( q, i ) => { // offset along the outline normal, mitred at the trailing edge

		const a = pts[ ( i - 1 + pts.length ) % pts.length ], b = pts[ ( i + 1 ) % pts.length ];
		const n1 = new THREE.Vector2( - ( q[ 1 ] - a[ 1 ] ), q[ 0 ] - a[ 0 ] ).normalize(), n2 = new THREE.Vector2( - ( b[ 1 ] - q[ 1 ] ), b[ 0 ] - q[ 0 ] ).normalize();
		const k = n1.clone().add( n2 ).normalize();
		const d = grow / Math.max( 0.4, k.dot( n2 ) );
		return [ q[ 0 ] + k.x * d, q[ 1 ] + k.y * d ];

	} );

}

const TOP0 = section().filter( ( p ) => p[ 1 ] > 0 ).sort( ( a, b ) => Math.abs( a[ 0 ] ) - Math.abs( b[ 0 ] ) )[ 0 ][ 1 ]; // half thickness at the bolts

/** Outline ( c, y ) extruded along the span x0..x1. */
function span( pts, x0, x1, hole, bevel = 0 ) {

	const s = new THREE.Shape( pts.map( ( [ c, y ] ) => V2( - c, y ) ) );
	if ( hole ) s.holes.push( new THREE.Path( hole.map( ( [ c, y ] ) => V2( - c, y ) ) ) );
	return G.createPlateGeometry( s, { thickness: ( x1 - x0 ) * mm, bevel: bevel * mm, bevelSegments: 1, creaseAngle: 40 } ).rotateY( Math.PI / 2 ).translate( ( x0 + x1 ) / 2 * mm, 0, 0 );

}

/** Rounded outline through corner points [ x, y, corner length ]. */
function rounded( pts ) {

	const s = new THREE.Shape(), n = pts.length;
	pts.forEach( ( [ x, y, r ], i ) => {

		const p = new THREE.Vector2( x, y ), to = ( q ) => new THREE.Vector2( q[ 0 ], q[ 1 ] ).sub( p ).normalize();
		const u = p.clone().addScaledVector( to( pts[ ( i - 1 + n ) % n ] ), r ).multiplyScalar( mm ), w = p.clone().addScaledVector( to( pts[ ( i + 1 ) % n ] ), r ).multiplyScalar( mm );
		if ( i ) s.lineTo( u.x, u.y );
		else s.moveTo( u.x, u.y );
		s.quadraticCurveTo( x * mm, y * mm, w.x, w.y );

	} );
	s.closePath();
	return s;

}

// ---- rotor -----------------------------------------------------------------------------------------------------------
function rotor() {

	const g = new THREE.Group();
	g.name = 'rotor';
	const tilt = new THREE.Matrix4().makeTranslation( 0, D.y * mm, 0 ).multiply( new THREE.Matrix4().makeRotationX( D.pitch * DEG ) );
	const ring8 = ( geo, name, slot, tag ) => {

		const m = new THREE.InstancedMesh( geo, undefined, D.blades ), q = new THREE.Matrix4();
		for ( let k = 0; k < D.blades; k ++ ) m.setMatrixAt( k, q.makeRotationY( k * Math.PI * 2 / D.blades ) );
		m.computeBoundingBox();
		m.computeBoundingSphere();
		m.name = name;
		finishTag( m, slot, tag );
		g.add( m );
		return m;

	};

	// airfoil: hollow extrusion from the hub to the tip
	ring8( span( section(), D.root, D.tip, section( - D.wall ) ).applyMatrix4( tilt ), 'airfoils', 'airfoils', { seed: 1 } );

	// winglet (moulded, pushed on to the tip) and the small fence clipped on at two thirds of the span
	const collar = section( 2.2, 11 ), bore = section( 0, 11 ), tips = [];
	tips.push( span( collar, D.tip - 46, D.tip + 1, bore ) );
	// winglet: a broad moulded plate past the tip, wider than the airfoil, its outer part turned up
	const wing = G.createPlateGeometry( rounded( [ [ - 40, - 150, 6 ], [ 60, - 205, 30 ], [ 150, - 160, 30 ], [ 150, 110, 30 ], [ 70, 165, 30 ], [ - 40, 95, 6 ] ] ), { thickness: 5 * mm, bevel: 2 * mm, bevelSegments: 2, curveSegments: 5 } ).rotateX( Math.PI / 2 );
	{

		// shape x = span past the tip, shape y = chord (towards the trailing edge, -z after the turn)
		const P = wing.attributes.position;
		for ( let i = 0; i < P.count; i ++ ) {

			const sp = Math.max( 0, P.getX( i ) / mm - 20 );
			P.setY( i, P.getY( i ) + ( sp * sp * 0.0016 ) * mm );

		}

		wing.computeVertexNormals();
		wing.translate( ( D.tip - 6 ) * mm, ( TOP0 + 2.5 ) * mm, 0 );

	}

	tips.push( wing );
	tips.push( span( collar, D.fence - 17, D.fence + 17, bore ) );
	const all = section( 1, 11 ), top = all.slice( ( all.length - 1 ) / 2 ); // nose to trailing edge along the top
	const fence = [ ...top.map( ( [ c, y ], i ) => [ - c * 1.08 + 2, y + 11 + 9 * Math.sin( i / ( top.length - 1 ) * Math.PI ) ] ), [ - 122, - 2 ], [ - 104, - 16 ], [ 0, - 21 ], [ 60, - 19 ], [ 88, - 8 ] ];
	tips.push( G.createPlateGeometry( new THREE.Shape( fence.map( ( p ) => V2( ...p ) ) ), { thickness: 4 * mm, bevel: 1.5 * mm, bevelSegments: 2, creaseAngle: 50 } ).rotateY( Math.PI / 2 ).translate( D.fence * mm, 0, 0 ) );
	tips.push( put( cylY( 5 * mm, 3 * mm, { seg: 12 } ), D.tip - 24, TOP0 + 1, 0 ) );
	ring8( G.mergeAll( tips, 'tips' ).applyMatrix4( tilt ), 'winglets and fences', 'accent', { seed: 2 } );

	// root joint: flat bar into the airfoil, two bolts, and the linked retainer to the next airfoil
	const yt = D.y + TOP0 + 0.4, w = 14, A = Math.PI * 2 / D.blades, r1 = D.bolt1, r2 = D.bolt2, root = [];
	root.push( box( 100, 216, D.y - 6, D.y + 6, - 24, 24, 1 ) );
	root.push( box( 205, 470, - 6, 6, - 24, 24, 1 ).applyMatrix4( tilt ) );
	const out = [], N = 9, polar = ( r, a ) => [ r * Math.cos( a ), r * Math.sin( a ) ];
	const ca = Math.cos( A ), sa = Math.sin( A ), arm = ( r, s ) => [ r * ca - s * sa, r * sa + s * ca ]; // along the next airfoil, s = sideways
	for ( let i = 0; i <= 6; i ++ ) {

		const a = Math.PI + i / 6 * Math.PI; // round end over this airfoil's bolt
		out.push( [ r1 + w * Math.cos( a ), w * Math.sin( a ) ] );

	}

	for ( let i = 1; i <= N; i ++ ) out.push( polar( r1 + w, i / N * ( A - Math.asin( w / ( r1 + w ) ) ) ) );
	for ( let i = 0; i <= 8; i ++ ) {

		const a = - Math.PI / 2 + i / 8 * Math.PI;
		out.push( arm( r2 + w * Math.cos( a ), w * Math.sin( a ) ) );

	}

	for ( let i = 0; i <= 5; i ++ ) {

		const a = Math.PI / 2 + i / 5 * Math.PI * 0.45;
		out.push( arm( r1 + w * Math.cos( a ), w * Math.sin( a ) ) );

	}

	for ( let i = N - 1; i > 0; i -- ) out.push( polar( r1 - w, i / N * A ) );
	const link = plate( out, yt, yt + 4.6, 'y', { bevel: 0.5 } ), P = link.attributes.position;
	for ( let i = 0; i < P.count; i ++ ) { // the first end rides over the neighbour's retainer

		const a = Math.atan2( P.getZ( i ), P.getX( i ) ) / A;
		P.setY( i, P.getY( i ) + 4.7 * mm * ( 1 - THREE.MathUtils.smoothstep( a, 0.1, 0.8 ) ) );

	}

	root.push( link );
	const grip = 2 * TOP0 + 1.5;
	root.push( put( bolt( 8, grip + 9.2 ), r1, yt + 9.2, 0 ) );
	root.push( put( bolt( 8, grip + 4.5 ), r2, yt + 4.5, 0 ) );
	for ( const r of [ 132, 176 ] ) root.push( put( bolt( 10, 32 ), r, D.y + 14, 0 ) );
	ring8( G.mergeAll( root, 'root' ), 'airfoil roots', 'hardware', { seed: 3 } );

	// hub: plate, clamping ring, shaft boss, dished cover with an open centre
	const hub = [];
	hub.push( revolve( [ [ 0, D.y - 18 ], [ 197, D.y - 18 ], [ 198, D.y - 17 ], [ 198, D.y - 7 ], [ 197, D.y - 6 ], [ 0, D.y - 6 ] ], 56 ) );
	hub.push( revolve( [ [ 112, D.y + 5.8 ], [ 197, D.y + 5.8 ], [ 198, D.y + 7 ], [ 198, D.y + 13 ], [ 197, D.y + 14 ], [ 112, D.y + 14 ] ], 56, 35, true ) );
	hub.push( cyl( 66, D.y - 7, D.gear + 6, 40, 1 ) );
	hub.push( revolve( [ [ 68, 18 ], [ 80, 6 ], [ 96, 0 ], [ 165, 0 ], [ 188, 6 ], [ 203, 20 ], [ 205, 38.2 ], [ 190, 38.2 ], [ 190, 36 ], [ 202.5, 35 ], [ 200.5, 21 ], [ 187, 8.5 ], [ 165, 2.5 ], [ 97, 2.5 ], [ 82, 8 ], [ 70, 20 ], [ 70, 26 ], [ 68, 26 ] ], 72, 28, true ) );
	hub.push( cyl( 72, 24, D.y - 17, 48, 1.5 ) );
	hub.push( revolve( [ [ 30, 19 ], [ 62, 19 ], [ 64, 21 ], [ 64, 25 ], [ 30, 25 ] ], 48, 35, true ) );
	const hubM = new THREE.Mesh( G.mergeAll( hub, 'hub' ) );
	hubM.name = 'hub';
	finishTag( hubM, 'airfoils', { seed: 4 } );
	g.add( hubM );
	const bits = [];
	for ( let i = 0; i < 10; i ++ ) {

		const a = i / 10 * Math.PI * 2;
		bits.push( put( bolt( 8, 2, { nut: false } ), 47 * Math.cos( a ), 19.2, 47 * Math.sin( a ), V( 0, - 1, 0 ) ) );

	}

	const bm = new THREE.Mesh( G.mergeAll( bits, 'hub-bolts' ) );
	bm.name = 'hub bolts';
	finishTag( bm, 'hardware', { seed: 5 } );
	g.add( bm );
	return g;

}

// ---- motor, gearbox, tube, mount, wires -----------------------------------------------------------------------------------
function fixedParts( o ) {

	const bin = new PartBin(), A = ( g ) => bin.add( 'accent', g ), F = ( g ) => bin.add( 'frame', g ), H = ( g ) => bin.add( 'hardware', g ), M = ( g ) => bin.add( 'motor', g ), K = ( g ) => bin.add( 'plastic', g );
	const sorted = ( a, b ) => [ Math.min( a, b ), Math.max( a, b ) ];
	const stadium = ( x0, x1, r ) => {

		const s = new THREE.Shape();
		s.absarc( x1 * mm, 0, r * mm, - Math.PI / 2, Math.PI / 2, false );
		s.absarc( x0 * mm, 0, r * mm, Math.PI / 2, Math.PI * 1.5, false );
		s.closePath();
		return s;

	};

	// cast gearbox: round output stage, two oblong halves with a bolted split line, motor adapter
	A( revolve( [ [ 74, D.gear ], [ 118, D.gear ], [ 122, D.gear + 4 ], [ 122, D.gear + 20 ], [ 112, D.gear + 34 ], [ 74, D.gear + 34 ] ], 64, 35, true ) );
	A( cyl( 76, D.gear + 5, D.gear + 40, 40 ) );
	A( plate( stadium( - 48, 112, 96 ), 116, 158, 'y', { bevel: 6, bs: 3, cs: 16 } ) );
	A( plate( stadium( - 48, 112, 100 ), 158, 170, 'y', { bevel: 1.5, bs: 2, cs: 16 } ) );
	A( plate( stadium( - 48, 112, 94 ), 169, 208, 'y', { bevel: 9, bs: 3, cs: 16 } ) );
	A( cyl( 66, 200, 226, 48, 2 ) );
	A( cyl( 62, 204, 236, 48, 2 ).translate( 0.112, 0, 0 ) );
	for ( let i = 0; i < 10; i ++ ) A( box( 80, 119, D.gear + 18, 122, - 4, 4, 1 ).rotateY( ( i + 0.5 ) / 10 * Math.PI * 2 ) ); // ribs round the output stage
	for ( const [ x, z ] of [ [ - 100, 77 ], [ - 100, - 77 ], [ 32, 98 ], [ 32, - 98 ], [ 164, 77 ], [ 164, - 77 ], [ - 143, 0 ], [ 207, 0 ] ] ) {

		A( cyl( 11, 128, 182, 14, 1.5 ).translate( x * mm, 0, z * mm ) );
		H( put( bolt( 8, 54 ), x, 182, z ) );

	}

	H( put( cylY( 9 * mm, 6 * mm, { seg: 6 } ), 60, 140, 95, V( 0, 0, 1 ) ) ); // oil plug

	// motor beside the axis: flange, finned body, terminal box, fan cowl with a grille
	const mx = 112, at = ( g ) => g.translate( mx * mm, 0, 0 );
	M( at( revolve( [ [ 0, 235 ], [ 74, 235 ], [ 75, 236 ], [ 75, 247 ], [ 66, 252 ], [ 63, 262 ], [ 63, 412 ], [ 70, 416 ], [ 74, 424 ], [ 74, 462 ], [ 68, 476 ], [ 52, 482 ], [ 0, 482 ] ], 48 ) ) );
	for ( let i = 0; i < 28; i ++ ) {

		const a = ( i + 0.5 ) / 28 * 360;
		if ( Math.abs( a - 90 ) > 28 ) M( at( box( 60, 72, 256, 414, - 1.5, 1.5, 0.6 ).rotateY( - a * DEG ) ) ); // fins, except behind the terminal box

	}

	M( at( box( - 34, 34, 296, 384, 58, 98, 4 ) ) );
	M( at( box( - 30, 30, 300, 380, 97, 101, 1.5 ) ) );
	for ( const r of [ 18, 30, 42 ] ) K( at( ringY( ( r + 3 ) * mm, r * mm, 1.6 * mm, { seg: 36, chamfer: 0.0003 } ).translate( 0, 481.4 * mm, 0 ) ) );
	for ( let i = 0; i < 4; i ++ ) {

		const a = ( i + 0.5 ) * Math.PI / 2;
		H( at( put( bolt( 6, 12, { nut: false } ), 68 * Math.cos( a ), 247, 68 * Math.sin( a ) ) ) );

	}

	K( at( put( cylY( 9 * mm, 20 * mm, { seg: 16 } ), 0, 297, 78, V( 0, - 1, 0 ) ) ) );

	// upright: folded channel from the gearbox to the top plate, on the axis between motor and enclosure
	A( box( - 44, - 36, 204, D.plate + 2, - 70, 70 ) );
	for ( const s of [ - 1, 1 ] ) {

		A( box( - 44, 30, 204, D.plate + 2, ...sorted( s * 70, s * 62 ) ) );
		A( plate( [ [ - 43, 400 ], [ 30, 400 ], [ 88, D.plate + 1 ], [ - 43, D.plate + 1 ] ], s * 72 - 3.5, s * 72 + 3.5 ) );

	}

	A( plate( G.roundedRectShape( 0.2, 0.19, 0.014, 5 ), D.plate, D.yoke, 'y', { bevel: 1 } ) );

	// moulded drive enclosure on the other side, on its back plate
	const shell = rounded( [ [ - 50, 168, 4 ], [ - 160, 176, 40 ], [ - 238, 268, 50 ], [ - 246, 372, 50 ], [ - 190, 470, 30 ], [ - 50, 506, 6 ] ] );
	K( G.createPlateGeometry( shell, { thickness: 0.224, bevel: 0.026, bevelSegments: 4, curveSegments: 7, creaseAngle: 50 } ) );
	F( box( - 51, - 43, 164, 510, - 118, 118, 1.5 ) );
	for ( const z of [ - 1, 1 ] ) for ( const y of [ 250, 400 ] ) { // pressed ribs on the cheeks

		const rib = new THREE.CapsuleGeometry( 8 * mm, 96 * mm, 3, 10 ).rotateZ( Math.PI / 2 - ( y > 300 ? - 0.12 : 0.2 ) ).scale( 1, 1, 0.6 );
		K( rib.translate( - 0.118, y * mm, z * 111.5 * mm ) );

	}

	for ( const z of [ - 106, 106 ] ) for ( const y of [ 180, 335, 494 ] ) H( put( bolt( 6, 8, { nut: false } ), - 43.2, y, z, V( 1, 0, 0 ) ) );
	for ( let i = 0; i < 5; i ++ ) K( box( - 156 + i * 22, - 144 + i * 22, 163, 180, - 70, 70, 2 ) ); // cooling slats underneath

	// lower yoke: base plate, two triangular cheeks, through bolts
	F( plate( G.roundedRectShape( 0.2, 0.17, 0.01, 4 ), D.yoke, D.yoke + 10, 'y', { bevel: 1 } ) );
	for ( const x of [ - 80, 80 ] ) for ( const z of [ - 66, 66 ] ) H( put( bolt( 12, 20 ), x, D.yoke + 10, z ) );
	const ty0 = D.tubeY[ 0 ], ty1 = D.tubeY[ 1 ], h = D.tube / 2;
	for ( const s of [ - 1, 1 ] ) F( plate( rounded( [ [ - 66, D.yoke + 8, 2 ], [ 66, D.yoke + 8, 2 ], [ 66, D.yoke + 40, 6 ], [ 34, 742, 22 ], [ - 34, 742, 22 ], [ - 66, D.yoke + 40, 6 ] ] ), s * ( h + 4 ) - 4.1, s * ( h + 4 ) + 4 ) );
	for ( const y of [ 618, 706 ] ) H( put( bolt( 12, 2 * h + 16 ), 0, y, h + 8, V( 0, 0, 1 ) ) );

	// extension tube
	F( G.createTubeGeometry( { width: D.tube * mm, depth: D.tube * mm, length: ( ty1 - ty0 ) * mm, wall: 0.005, radius: 0.006, center: true } ).translate( 0, ( ty0 + ty1 ) / 2 * mm, 0 ) );

	// beam mount: swivel plates on the tube, two flanged side channels, flange clamps
	const T = D.mountTop;
	for ( const s of [ - 1, 1 ] ) {

		const sw = new THREE.Shape(), slot = new THREE.Path(), yc = 1330;
		sw.moveTo( - 88 * mm, 1438 * mm );
		sw.lineTo( - 88 * mm, yc * mm );
		sw.absarc( 0, yc * mm, 88 * mm, Math.PI, Math.PI * 2, false );
		sw.lineTo( 88 * mm, 1438 * mm );
		sw.closePath();
		// curved slot that lets the tube hang plumb from a sloping beam
		slot.absarc( 0, 1398 * mm, 112 * mm, Math.PI * 1.36, Math.PI * 1.64, false );
		slot.absarc( 0, 1398 * mm, 96 * mm, Math.PI * 1.64, Math.PI * 1.36, true );
		slot.closePath();
		sw.holes.push( slot );
		F( plate( sw, s * ( h + 4 ) - 4.1, s * ( h + 4 ) + 4, 'z', { cs: 14 } ) );
		F( plate( [ [ - 174, T - 2 ], [ - 174, T - 26 ], [ - 108, 1370 ], [ 108, 1370 ], [ 174, T - 26 ], [ 174, T - 2 ] ], s * ( h + 11 ) - 3.1, s * ( h + 11 ) + 3 ) );
		// top flange with two holes at each end
		F( plate( [ [ - 174.5, s * ( h + 8 ) ], [ 174.5, s * ( h + 8 ) ], [ 174.5, s * 120.5 ], [ - 174.5, s * 120.5 ] ], T - 6, T, 'y', { holes: [ - 155, - 131, 131, 155 ].map( ( x ) => [ x, s * 70, 7 ] ) } ) );

	}

	for ( const x of [ - 84, 0, 84 ] ) {

		H( put( bolt( 12, 2 * h + 28 ), x, 1412, h + 14, V( 0, 0, 1 ) ) );
		F( put( cylY( 10 * mm, ( 2 * h + 1 ) * mm, { seg: 20 } ), x, 1412, - h - 0.5, V( 0, 0, 1 ) ) ); // spacer between the plates

	}

	H( put( bolt( 12, 2 * h + 16 ), 0, 1294, h + 8, V( 0, 0, 1 ) ) );
	for ( const s of [ - 1, 1 ] ) {

		F( box( ...sorted( s * 88, s * 122 ), T - 0.2, T + 10, - 108, 108, 1 ) );
		F( plate( [ [ s * 50, - 108 ], [ s * 122, - 108 ], [ s * 122, 108 ], [ s * 50, 108 ] ], T + 10, T + 19, 'y' ) );
		for ( const z of [ - 70, 70 ] ) H( put( bolt( 12, 25 ), s * 106, T + 19, z ) );

	}

	if ( o.beam ) { // short length of I-beam, its lower flange in the clamps

		for ( const y of [ T + 0.1, T + 200 ] ) F( box( - 76, 76, y, y + 9.8, - 450, 450, 1 ) );
		F( box( - 3.5, 3.5, T + 9, T + 201, - 450, 450, 1 ) );

	}

	// safety cables: from the yoke bolts down to lugs on the gearbox; power cord up the tube
	for ( const s of [ - 1, 1 ] ) {

		H( wire( [ [ 6, 690, s * 66 ], [ 16, 660, s * 80 ], [ 20, 600, s * 102 ], [ 20, 535, s * 114 ], [ 18, 400, s * 115 ], [ 12, 260, s * 110 ], [ 4, 190, s * 106 ], [ 0, 166, s * 104 ] ], 3.2, 36 ) );
		A( box( - 14, 14, 158, 170, ...sorted( s * 94, s * 114 ), 2 ) );
		H( new THREE.TorusGeometry( 13 * mm, 3 * mm, 6, 14 ).translate( 0, 698 * mm, s * 66 * mm ) ); // eye round the yoke bolt

	}

	K( wire( [ [ - 100, 470, - 60 ], [ - 112, 530, - 62 ], [ - 114, 575, - 58 ], [ - 84, 660, - 36 ], [ - 48, 760, - 12 ], [ - 43, 900, - 8 ], [ - 43, 1100, - 8 ], [ - 43, 1225, - 8 ] ], 5, 48 ) );
	for ( const y of [ 800, 1000, 1180 ] ) K( box( - 49.5, 39.5, y - 3, y + 3, - 39.5, 39.5, 1 ) ); // cable ties round the tube

	// guy wires: eye on the yoke plate, turnbuckle, cable, clamp for a beam flange at ceiling height
	for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) {

		const p0 = V( sx * 94, D.yoke + 17, sz * 79 ), p1 = V( sx * D.guy * 0.75, D.top - 60, sz * D.guy * 0.66 ), dir = p1.clone().sub( p0 ).normalize(), L = p1.distanceTo( p0 );
		const along = ( g, s ) => H( put( g, p0.x + dir.x * s, p0.y + dir.y * s, p0.z + dir.z * s, dir ) );
		along( new THREE.TorusGeometry( 12 * mm, 3 * mm, 6, 14 ), 0 );
		along( cylY( 4 * mm, 50 * mm, { seg: 8, chamfer: 0 } ), 11 );
		for ( const q of [ - 8, 8 ] ) along( cylY( 3 * mm, 104 * mm, { seg: 8, chamfer: 0 } ).translate( q * mm, 0, 0 ), 50 );
		for ( const q of [ 48, 148 ] ) along( cylY( 13 * mm, 12 * mm, { seg: 16 } ), q );
		along( cylY( 4 * mm, 40 * mm, { seg: 8, chamfer: 0 } ), 152 );
		along( new THREE.TorusGeometry( 10 * mm, 3 * mm, 6, 14 ), 200 );
		along( cylY( 2 * mm, ( L - 218 ) * mm, { seg: 6, chamfer: 0 } ), 208 );
		for ( const q of [ 222, L - 36 ] ) along( cylY( 5 * mm, 22 * mm, { seg: 8, chamfer: 0 } ), q ); // swaged sleeves
		along( new THREE.TorusGeometry( 11 * mm, 3 * mm, 6, 14 ), L );
		const yaw = Math.atan2( sx * 0.75, sz * 0.66 ), cl = ( g ) => F( g.rotateY( yaw ).translate( p1.x * mm, 0, p1.z * mm ) );
		cl( box( - 18, 18, D.top - 12, D.top, - 8, 46, 2 ) );
		cl( box( - 18, 18, D.top - 52, D.top - 40, - 8, 46, 2 ) );
		cl( box( - 18, 18, D.top - 52, D.top, - 20, - 7.5, 2 ) );
		H( put( bolt( 10, 30, { nut: false } ), p1.x + Math.sin( yaw ) * 28, D.top - 51.8, p1.z + Math.cos( yaw ) * 28, V( 0, - 1, 0 ) ) );

	}

	return bin.meshes( 'fixed', { accent: [ 'accent', { seed: 11 } ], frame: [ 'frame', { seed: 12 } ], hardware: [ 'hardware', { seed: 13 } ], motor: [ 'motor', { seed: 14 } ], plastic: [ 'plastic', { seed: 15 } ] } );

}

/**
 * @param {object} [options]
 * @param {number} [options.spin=0]   rotation phase 0..1 (one turn); loops
 * @param {number} [options.rpm=24]   speed of the loop, 5..62
 * @param {boolean} [options.beam=false]  short length of beam in the mount (for stills)
 * @param {string|object} [options.finish]
 */
export function build( options = {} ) {

	const root = new THREE.Group(), state = { spin: 0, rpm: 24 };
	root.name = 'hvls-fan';
	const turning = rotor(), fixed = new THREE.Group();
	fixed.name = 'fixed';
	fixed.add( ...fixedParts( { beam: options.beam === true || options.beam === 'true' } ) );
	root.add( turning, fixed );
	root.userData.setSpin = ( v ) => {

		v = Number( v ) || 0;
		state.spin = v - Math.floor( v );
		turning.rotation.y = state.spin * Math.PI * 2;

	};

	root.userData.setRpm = ( v ) => { state.rpm = THREE.MathUtils.clamp( Number( v ) || 24, 5, D.maxRpm ); };
	root.userData.state = state;
	root.userData.parts = { rotor: turning, fixed };
	root.userData.mount = { kind: 'ceiling', height_m: 4.0, top_m: D.mountTop * mm, note: 'height_m = lowest point above the floor; a beam flange sits on top_m, beam along z' };
	root.userData.setSpin( options.spin ?? 0 );
	root.userData.setRpm( options.rpm ?? 24 );
	return initFinish( root, meta, options.finish );

}
