// Barbell collars as finished groups: the part plate-loading.js puts on a sleeve (addCollar) and the
// collars asset shows. No import of plate-loading.js here (it imports this file).
//
// Three types:
//   'spring'       spring clip: 4.8 mm chrome wire, ~2.9-turn close-wound coil (ID 50 mm, 19 mm wide),
//                  two crossing tails (one long teardrop loop handle, one hooked handle)
//   'leverClamp'      lever cam-lock clamp (commercial style): nylon-resin body 89 x 95 mm, 50 mm along
//                  the bar, red elastomer liner, hinge barrel + cam lever on top, latch tab, pin heads
//   'competition'  competition collar (2.5 kg): knurled band (plate side, rubber face seal), octagonal
//                  head, blank printed ring on the outer face, side spanner lever with a knurled grip
//
// Collar frame: axis +Z, inner face (the face against the last plate) at z = 0, outer face at
// z = spec.width; +Y up (the lever-clamp lever on top, the spring tails hang to -Y).
//
// collarSpec( type ) -> { type, label, width, bore, massKg, bands: [ [ a0, a1, r0, r1 ] ] } (bands =
//   solid annuli about the axis, collar frame; tools/plate-fit uses them for the overlap test)
// createCollar( type, { detail, finish, open } ) -> finished Group (own slots, follows a host preset)
// getCollarGeometry( type, detail, open ) -> cached { parts: [ { slot, geo, family?, params? } ], tris }
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, applyFinish, resetFinish } from '../../core/finish.js';
import { revolveProfile, orientAxis, createPlateGeometry, createBevelBoxGeometry, circlePath } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';

const MM = 0.001;
export const COLLAR_TYPES = [ 'spring', 'leverClamp', 'competition' ];
export const DETAIL = {
	high: { seg: 96, wireStep: 1.2 * MM, wireRadial: 12, knurl: true },
	low: { seg: 48, wireStep: 2.5 * MM, wireRadial: 8, knurl: true },
	far: { seg: 24, wireStep: 5 * MM, wireRadial: 5, knurl: false },
};

// ------------------------------------------------------------------------------------- specs
const WIRE_D = 4.8 * MM; // spring wire (ESTIMATED 5 mm)
const SPRING = { rc: 25 * MM + WIRE_D / 2, turns: 2.861, pitch: 4.95 * MM, exitA: - 65 * Math.PI / 180 };
SPRING.width = WIRE_D + SPRING.turns * SPRING.pitch; // 19.0 mm

const SPECS = {
	spring: {
		type: 'spring', label: 'Spring clip', width: SPRING.width, bore: 2 * ( SPRING.rc - WIRE_D / 2 ), massKg: 0.05,
		bands: [ [ 0, SPRING.width, 25 * MM, SPRING.rc + WIRE_D / 2 ], [ 0, SPRING.width, SPRING.rc + WIRE_D / 2, 105 * MM ] ],
		source: 'ESTIMATED (spring collars; no published dimensions)',
	},
	leverClamp: {
		type: 'leverClamp', label: 'Lever clamp (lever-clamp)', width: 50 * MM, bore: 50.2 * MM, massKg: 0.227,
		bands: [ [ 0, 50 * MM, 25.1 * MM, 44.5 * MM ], [ 0, 50 * MM, 44.5 * MM, 62 * MM ] ],
		source: 'SOURCE 95 x 89 x 50 mm, 1 lb / pair (published lever clamp); section ESTIMATED',
	},
	competition: {
		type: 'competition', label: 'Competition collar 2.5 kg', width: 40 * MM, bore: 50.2 * MM, massKg: 2.5,
		bands: [ [ 0, 40 * MM, 25.1 * MM, 50 * MM ], [ 0, 46 * MM, 50 * MM, 73 * MM ] ],
		source: 'SOURCE 50 mm bore, 40 mm wide, 2.5 kg (competition collar); body ~92 mm ESTIMATED',
	},
};
for ( const s of Object.values( SPECS ) ) Object.freeze( s );

/** Spec of a collar type ('spring' | 'leverClamp' | 'competition'; 'spring-clip', 'lever-clamp', 'comp' accepted). */
export function collarSpec( type = 'spring' ) {

	const t = String( type ).toLowerCase().replace( /[^a-z]/g, '' );
	const key = t.startsWith( 'spring' ) ? 'spring' : t.startsWith( 'lever' ) ? 'leverClamp' : t.startsWith( 'comp' ) ? 'competition' : null;
	return key ? SPECS[ key ] : null;

}

// ------------------------------------------------------------------------------------- helpers
const V3 = ( x, y, z ) => new THREE.Vector3( x, y, z );

/** Convex CCW polygon [[x, y]] with every corner filleted (radius r or r[i]). */
function roundedPoly( pts, r, seg = 4 ) {

	const s = new THREE.Shape();
	const n = pts.length;
	for ( let i = 0; i < n; i ++ ) {

		const p = new THREE.Vector2( ...pts[ i ] ), a = new THREE.Vector2( ...pts[ ( i - 1 + n ) % n ] ), b = new THREE.Vector2( ...pts[ ( i + 1 ) % n ] );
		const ri = Array.isArray( r ) ? r[ i ] : r;
		const v1 = a.sub( p ).normalize(), v2 = b.sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( v1.dot( v2 ), - 1, 1 ) );
		const t = ri / Math.tan( ang / 2 );
		const p1 = p.clone().addScaledVector( v1, t );
		const c = p.clone().addScaledVector( v1.clone().add( v2 ).normalize(), ri / Math.sin( ang / 2 ) );
		const a1 = Math.atan2( p1.y - c.y, p1.x - c.x );
		const p2 = p.clone().addScaledVector( v2, t );
		let da = Math.atan2( p2.y - c.y, p2.x - c.x ) - a1;
		while ( da > Math.PI ) da -= 2 * Math.PI;
		while ( da < - Math.PI ) da += 2 * Math.PI;
		if ( i === 0 ) s.moveTo( p1.x, p1.y );
		else s.lineTo( p1.x, p1.y );
		for ( let k = 1; k <= seg; k ++ ) s.lineTo( c.x + ri * Math.cos( a1 + ( da * k ) / seg ), c.y + ri * Math.sin( a1 + ( da * k ) / seg ) );

	}

	s.closePath();
	return s;

}

/** Extruded outline (+ bore hole) between z0 and z1, rounded edges. */
function slab( shape, z0, z1, bevel, curveSegments = 48 ) {

	const g = createPlateGeometry( shape, { thickness: z1 - z0, bevel, bevelSegments: 3, curveSegments, creaseAngle: 40 } );
	g.translate( 0, 0, ( z0 + z1 ) / 2 );
	return g;

}

/** Solid of revolution about +Z from a CCW (r, z) loop. */
const lathe = ( prof, seg, o = {} ) => orientAxis( revolveProfile( prof, { segments: seg, closed: o.closed ?? true, creaseAngle: o.crease ?? 35 } ), 'z' );

/** Cylinder along +Z at (x, y), z0..z1, with a rounded end radius e (both ends). */
function pin( x, y, r, z0, z1, seg, e = 0 ) {

	const k = 3, prof = [ [ 0, z0 ] ];
	if ( e > 0 ) {

		for ( let i = 0; i <= k; i ++ ) prof.push( [ r - e + e * Math.sin( ( i / k ) * Math.PI / 2 ), z0 + e - e * Math.cos( ( i / k ) * Math.PI / 2 ) ] );
		for ( let i = 0; i <= k; i ++ ) prof.push( [ r - e + e * Math.cos( ( i / k ) * Math.PI / 2 ), z1 - e + e * Math.sin( ( i / k ) * Math.PI / 2 ) ] );

	} else prof.push( [ r, z0 ], [ r, z1 ] );
	prof.push( [ 0, z1 ] );
	const g = orientAxis( revolveProfile( prof, { segments: seg, creaseAngle: 50 } ), 'z' );
	return g.translate( x, y, 0 );

}

/** Box (rounded edges) between two corners. */
function box( x0, x1, y0, y1, z0, z1, r = 1 * MM ) {

	const g = createBevelBoxGeometry( { width: x1 - x0, height: y1 - y0, depth: z1 - z0, radius: r, segments: 3 } );
	return g.translate( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 );

}

// ------------------------------------------------------------------------------------- spring clip
/** Centre-line of the spring wire: tip A -> tail A -> coil -> tail B -> tip B. */
function springPath( step ) {

	const { rc, turns, pitch, exitA } = SPRING;
	const wr = WIRE_D / 2;
	const pts = [];
	const line = ( a, b ) => {

		const n = Math.max( 1, Math.ceil( a.distanceTo( b ) / step ) );
		for ( let i = 1; i <= n; i ++ ) pts.push( a.clone().lerp( b, i / n ) );

	};
	// planar arc in z = const from p (heading d) turning by `turn` rad with radius rr (+ = CCW)
	const arcFrom = ( p, d, rr, turn ) => {

		const nrm = V3( - d.y, d.x, 0 ).multiplyScalar( Math.sign( turn ) ); // towards the centre
		const c = p.clone().addScaledVector( nrm, rr );
		const a0 = Math.atan2( p.y - c.y, p.x - c.x );
		const n = Math.max( 4, Math.ceil( ( rr * Math.abs( turn ) ) / step ) );
		for ( let i = 1; i <= n; i ++ ) {

			const a = a0 + ( turn * i ) / n;
			pts.push( V3( c.x + rr * Math.cos( a ), c.y + rr * Math.sin( a ), p.z ) );

		}

		const dd = d.clone().applyAxisAngle( V3( 0, 0, 1 ), turn );
		return { p: pts[ pts.length - 1 ].clone(), d: dd };

	};
	// tail A (plate side, z = wr): leaves the coil start backwards along the tangent, ends in a teardrop loop
	const pA = V3( rc * Math.cos( exitA ), rc * Math.sin( exitA ), wr );
	const dA = V3( Math.sin( exitA ), - Math.cos( exitA ), 0 ); // -tangent at the coil start
	const tailA = [];
	{

		const tipStart = pts.length;
		const far = pA.clone().addScaledVector( dA, 66 * MM );
		pts.push( pA.clone() );
		line( pA, far );
		// teardrop: U-turn (r 3.6 mm) and a return leg converging on the tail
		const u = arcFrom( far, dA, 3.6 * MM, Math.PI * 1.08 );
		const back = u.p.clone().addScaledVector( u.d, 26 * MM ).addScaledVector( V3( - dA.y, dA.x, 0 ), 3.2 * MM );
		line( u.p, back );
		tailA.push( ...pts.splice( tipStart ).reverse() ); // tip -> coil

	}

	// coil: exitA .. exitA + 2 pi turns, z rising by pitch per turn
	const coil = [];
	const L = 2 * Math.PI * turns;
	const nc = Math.ceil( ( rc * L ) / step );
	for ( let i = 0; i <= nc; i ++ ) {

		const th = exitA + ( L * i ) / nc;
		coil.push( V3( rc * Math.cos( th ), rc * Math.sin( th ), wr + pitch * turns * ( i / nc ) ) );

	}

	// tail B (outer side, z = width - wr): leaves the coil end along the tangent, ends in a short hook
	const thB = exitA + L;
	const pB = V3( rc * Math.cos( thB ), rc * Math.sin( thB ), SPRING.width - wr );
	const dB = V3( - Math.sin( thB ), Math.cos( thB ), 0 );
	const tailB = [];
	{

		const s0 = pts.length;
		const far = pB.clone().addScaledVector( dB, 62 * MM );
		line( pB, far );
		const u = arcFrom( far, dB, 3.2 * MM, - Math.PI );
		line( u.p, u.p.clone().addScaledVector( u.d, 11 * MM ) );
		tailB.push( ...pts.splice( s0 ) );

	}

	// the coil's first point = pA, its last = pB (drop duplicates)
	return [ ...tailA.slice( 0, - 1 ), ...coil, ...tailB ];

}

/** Polyline curve (arc-length parametrised) for TubeGeometry. */
class PolyCurve extends THREE.Curve {

	constructor( pts ) {

		super();
		this.pts = pts;
		this.cum = [ 0 ];
		for ( let i = 1; i < pts.length; i ++ ) this.cum.push( this.cum[ i - 1 ] + pts[ i ].distanceTo( pts[ i - 1 ] ) );
		this.len = this.cum[ this.cum.length - 1 ];

	}

	getPoint( t, out = new THREE.Vector3() ) {

		const s = THREE.MathUtils.clamp( t, 0, 1 ) * this.len;
		let lo = 0, hi = this.cum.length - 1;
		while ( hi - lo > 1 ) {

			const m = ( lo + hi ) >> 1;
			if ( this.cum[ m ] <= s ) lo = m; else hi = m;

		}

		const f = ( s - this.cum[ lo ] ) / Math.max( 1e-12, this.cum[ hi ] - this.cum[ lo ] );
		return out.copy( this.pts[ lo ] ).lerp( this.pts[ hi ], f );

	}

}

/** Light smoothing so the bends between the straight tails and arcs are round, not kinked. */
function smooth( pts, passes = 2 ) {

	let p = pts;
	for ( let k = 0; k < passes; k ++ ) p = p.map( ( q, i ) => ( i === 0 || i === p.length - 1 ? q.clone() : q.clone().multiplyScalar( 0.5 ).addScaledVector( p[ i - 1 ], 0.25 ).addScaledVector( p[ i + 1 ], 0.25 ) ) );
	return p;

}

function springParts( det ) {

	const pts = smooth( springPath( det.wireStep ) );
	const curve = new PolyCurve( pts );
	const tube = new THREE.TubeGeometry( curve, pts.length - 1, WIRE_D / 2, det.wireRadial, false );
	const caps = [ pts[ 0 ], pts[ pts.length - 1 ] ].map( ( p ) => new THREE.SphereGeometry( WIRE_D / 2, det.wireRadial, Math.max( 3, det.wireRadial >> 1 ) ).translate( p.x, p.y, p.z ) );
	return [ { slot: 'wire', geo: mergeAll( [ tube, ...caps ], 'spring-wire' ) } ];

}

// ------------------------------------------------------------------------------------- lever-clamp
const LJ = {
	W: 50 * MM, // along the bar
	rLiner: 25.1 * MM, rHole: 28 * MM,
	outline: [ [ - 28, - 40 ], [ 28, - 40 ], [ 44.5, - 22 ], [ 44.5, 22 ], [ 32, 40 ], [ - 32, 40 ], [ - 44.5, 22 ], [ - 44.5, - 22 ] ].map( ( [ x, y ] ) => [ x * MM, y * MM ] ),
	knuckle: { x: 26 * MM, y: 42 * MM, r: 7.5 * MM },
};

function leverClampParts( det, open ) {

	const { W, rHole, rLiner, knuckle: K } = LJ;
	const seg = det.seg;
	const z0 = 1.5 * MM, z1 = W - 1.5 * MM;
	// body: rounded octagon ring + hinge barrel (left) + split pivot knuckles (right) + blank tab
	const outline = roundedPoly( LJ.outline, 5 * MM, 4 );
	outline.holes.push( circlePath( rHole ) );
	const body = [
		slab( outline, z0, z1, 1.6 * MM, seg ),
		pin( - K.x, K.y, K.r, 3 * MM, W - 3 * MM, Math.max( 16, seg / 3 ), 0.8 * MM ),
		pin( K.x, K.y, K.r, 3 * MM, 12 * MM, Math.max( 16, seg / 3 ), 0.8 * MM ),
		pin( K.x, K.y, K.r, W - 12 * MM, W - 3 * MM, Math.max( 16, seg / 3 ), 0.8 * MM ),
		// the jaw split under the lever: a shallow saddle the lever closes onto
		box( - 20 * MM, 18 * MM, 38.5 * MM, 41.5 * MM, 6 * MM, W - 6 * MM, 1.2 * MM ),
	];
	// cam lever: barrel round the right pivot, arm across the top to a flat thumb tab past the hinge
	const lever = [
		pin( 0, 0, 8.4 * MM, 12.4 * MM, W - 12.4 * MM, Math.max( 16, seg / 3 ), 0.6 * MM ),
		box( - 70 * MM, 3 * MM, 7.5 * MM, 13.5 * MM, 8 * MM, W - 8 * MM, 2 * MM ),
		box( - 78 * MM, - 64 * MM, 8.5 * MM, 12.5 * MM, 4 * MM, W - 4 * MM, 1.6 * MM ),
		box( - 60 * MM, - 6 * MM, 5.5 * MM, 8 * MM, 12 * MM, W - 12 * MM, 0.8 * MM ), // under-rib
	];
	const leverGeo = mergeAll( lever, 'leverClamp-lever' );
	leverGeo.rotateZ( - ( open ? 110 : 0 ) * Math.PI / 180 );
	leverGeo.translate( K.x, K.y, 0 );
	const bodyGeo = mergeAll( [ ...body, leverGeo ], 'leverClamp-body' );
	// elastomer liner with rounded lips
	const liner = lathe( [ [ rLiner + 1.1 * MM, 0.8 * MM ], [ rHole + 0.5 * MM, 0.8 * MM ], [ rHole + 0.5 * MM, W - 0.8 * MM ], [ rLiner + 1.1 * MM, W - 0.8 * MM ], [ rLiner, W - 2.6 * MM ], [ rLiner, 2.6 * MM ] ], seg );
	// latch tab (left side, under the lever's thumb tab)
	const latch = box( - 50.5 * MM, - 42.5 * MM, 22 * MM, 36 * MM, 17 * MM, 33 * MM, 1.5 * MM );
	// pin heads, both faces: hinge, pivot, two body pins
	const heads = [];
	const hs = Math.max( 10, seg / 6 );
	for ( const [ x, y, zin, zout ] of [ [ - K.x, K.y, 3 * MM, W - 3 * MM ], [ K.x, K.y, 3 * MM, W - 3 * MM ], [ - 30 * MM, - 26 * MM, z0, z1 ], [ 30 * MM, - 26 * MM, z0, z1 ] ] ) {

		heads.push( pin( x, y, 2.8 * MM, zout - 0.3 * MM, zout + 1.1 * MM, hs, 0.6 * MM ) );
		heads.push( pin( x, y, 2.8 * MM, zin - 1.1 * MM, zin + 0.3 * MM, hs, 0.6 * MM ) );

	}

	return [
		{ slot: 'body', geo: bodyGeo },
		{ slot: 'liner', geo: liner, family: 'turned' },
		{ slot: 'latch', geo: latch },
		{ slot: 'hardware', geo: mergeAll( heads, 'leverClamp-pins' ), family: 'turned' },
	];

}

// ------------------------------------------------------------------------------------- competition
const CO = { W: 40 * MM, rBore: 26.6 * MM, rBand: 42.3 * MM, zHead: 22.2 * MM, apothem: 46 * MM, grip: { x: 64 * MM, r: 8.4 * MM, z0: 2 * MM, z1: 46 * MM } };

function competitionParts( det ) {

	const { W, rBore, rBand, zHead, apothem, grip: G } = CO;
	const seg = det.seg;
	const c = 0.6 * MM;
	// knurled band (plate side), turned
	const band = lathe( [ [ rBore + c, 1.2 * MM ], [ rBand - c, 1.2 * MM ], [ rBand, 1.2 * MM + c ], [ rBand, zHead + 0.6 * MM ], [ rBore, zHead + 0.6 * MM ], [ rBore, 1.2 * MM + c ] ], seg );
	// octagonal head with rounded corners
	const Rc = apothem / Math.cos( Math.PI / 8 );
	const oct = Array.from( { length: 8 }, ( _, i ) => {

		const a = Math.PI / 8 + ( i / 8 ) * Math.PI * 2;
		return [ Rc * Math.cos( a ), Rc * Math.sin( a ) ];

	} );
	const head = roundedPoly( oct, 7 * MM, 3 );
	head.holes.push( circlePath( rBore ) );
	const metal = [ slab( head, zHead, W - 0.2 * MM, 1.6 * MM, seg ) ];
	// spanner lever: radial boss out of the +X flat, elbow, grip core parallel to the axis
	const zl = 31 * MM;
	const boss = orientAxis( revolveProfile( [ [ 0, apothem - 2 * MM ], [ 6.2 * MM, apothem - 2 * MM ], [ 6.2 * MM, G.x - 2 * MM ], [ 0, G.x - 2 * MM ] ], { segments: 20, creaseAngle: 50 } ), 'x' );
	boss.translate( 0, 0, zl );
	metal.push( boss );
	metal.push( new THREE.SphereGeometry( 7.4 * MM, 20, 12 ).translate( G.x, 0, zl ) );
	metal.push( pin( G.x, 0, G.r, G.z0, G.z1, 24, 2.6 * MM ) );
	const parts = [
		{ slot: 'metal', geo: band, family: 'turned' },
		{ slot: 'metal', geo: mergeAll( metal, 'competition-head' ) },
	];
	if ( det.knurl ) {

		// knurled shells at the peak radius (knurl family draws the diamonds)
		const shell = ( r, a, b ) => lathe( [ [ r, a ], [ r, b ] ], seg, { closed: false } );
		parts.push( { slot: 'metal', geo: shell( rBand + 0.25 * MM, 3 * MM, zHead - 1.8 * MM ), family: 'knurl', params: { radius: rBand + 0.25 * MM, axis: [ 0, 0, 1 ], origin: [ 0, 0, 0 ], pitch: 0.0016 } } );
		const gs = shell( G.r + 0.2 * MM, G.z0 + 4 * MM, G.z1 - 4 * MM );
		gs.translate( G.x, 0, 0 );
		parts.push( { slot: 'metal', geo: gs, family: 'knurl', params: { radius: G.r + 0.2 * MM, axis: [ 0, 0, 1 ], origin: [ G.x, 0, 0 ], pitch: 0.0012 } } );

	}

	// blank printed ring on the outer face
	parts.push( { slot: 'ring', geo: lathe( [ [ 30.5 * MM, W - 0.5 * MM ], [ 38.5 * MM, W - 0.5 * MM ], [ 38.5 * MM, W ], [ 30.5 * MM, W ] ], seg ) } );
	// rubber: plate-side face seal + bore liner
	const seal = lathe( [ [ 31 * MM, 0 ], [ 39 * MM, 0 ], [ 39 * MM, 1.6 * MM ], [ 31 * MM, 1.6 * MM ] ], seg );
	const liner = lathe( [ [ 25.1 * MM, 3.5 * MM ], [ rBore + 0.3 * MM, 3 * MM ], [ rBore + 0.3 * MM, W - 3 * MM ], [ 25.1 * MM, W - 3.5 * MM ] ], seg );
	parts.push( { slot: 'seal', geo: mergeAll( [ seal, liner ], 'competition-rubber' ), family: 'turned' } );
	return parts;

}

// ------------------------------------------------------------------------------------- cache + groups
const CACHE = new Map();

export function getCollarGeometry( type = 'spring', detail = 'high', open = false ) {

	const spec = collarSpec( type ) ?? SPECS.spring;
	const dname = DETAIL[ detail ] ? detail : 'high';
	const key = `${spec.type}|${dname}|${open && spec.type === 'leverClamp' ? 'open' : 'shut'}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );
	const det = DETAIL[ dname ];
	const parts = spec.type === 'spring' ? springParts( det ) : spec.type === 'leverClamp' ? leverClampParts( det, open ) : competitionParts( det );
	for ( const p of parts ) {

		p.geo.computeBoundingBox();
		p.geo.computeBoundingSphere();

	}

	const out = { spec, detail: dname, parts, tris: parts.reduce( ( a, p ) => a + ( p.geo.index ? p.geo.index.count : p.geo.attributes.position.count ) / 3, 0 ) };
	CACHE.set( key, out );
	return out;

}

/**
 * One finished collar (own finish slots: wire / body / liner / latch / hardware / metal / ring / seal).
 * Loaded on a host it follows the host's house preset (finishFollow) unless an explicit finish is given.
 * @param {string} type
 * @param {object} [o] detail, finish, open (lever-clamp lever up), own (false = tag only, no initFinish)
 */
export function createCollar( type = 'spring', o = {} ) {

	const G = getCollarGeometry( type, o.detail, o.open );
	const root = new THREE.Group();
	root.name = `collar-${G.spec.type}`;
	G.parts.forEach( ( p, i ) => {

		const m = new THREE.Mesh( p.geo );
		m.name = `${G.spec.type}-${p.slot}-${i}`;
		finishTag( m, p.slot, { family: p.family, seed: i, params: p.params ?? ( p.family === 'turned' ? { axis: [ 0, 0, 1 ], origin: [ 0, 0, 0 ] } : undefined ) } );
		root.add( m );

	} );
	root.userData.collar = { type: G.spec.type, spec: G.spec, detail: G.detail, tris: G.tris, draws: G.parts.length };
	if ( o.own === false ) return root; // tagged only: the caller's root runs initFinish over it
	root.userData.finishFollow = ( preset ) => {

		if ( o.finish != null && o.finish !== '' ) return null;
		return preset ? applyFinish( root, preset ) : resetFinish( root );

	};
	return initFinish( root, meta, o.finish );

}
