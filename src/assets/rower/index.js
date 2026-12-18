// Air rower in the style of a commercial air rower (standard legs, performance monitor).
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (metres, Y up, origin floor centre). The machine runs along Z: the rear leg at -Z, the
// flywheel at +Z (the user sits facing +Z, so +X is the seated user's LEFT hand, as in the other
// assets). DIM uses `s` = distance from the rear end of the machine along its length (the side
// reference axis); z = s - S0.
//   MONORAIL   a 54 in aluminium box beam (black sides) with a bare stainless top track; the seat
//              rolls on it on a 4-roller carriage with side guide rollers. Rear end: plastic cap
//              (seat stop) on a steel T leg with rubber end pads and levelling glides.
//   FRONT      the rail's front end locks into the socket (bezel, latch, cross pin) of the front
//              beam: a box beam that runs level under the footplates, rises at 24.5 deg and turns
//              level again as the head beam. A window tower on the beam carries the monitor arm.
//              Two 45 deg footplates (heel cups, straps, toe tabs) sit on moulded trays either side.
//   FLYWHEEL   a 48 cm fan housing bolted to the -X side of the head beam: plain back cover, mesh
//              band, front cover with a ring grille and hub cap, 4 cage clips, a damper lever on a
//              ribbed scale. The fan (10 vanes) spins inside on the axle (X).
//   LEGS       an A-leg and a strut from the beam down to a front crossbar with 2 castors.
//   CHAIN      a 1/2 in roller chain (instanced links) from the handle eye, straight to the guide
//              sprocket on the beam top in front of the tower where it dives into the beam.
//   HANDLE     V bar with navy grips, moulded yoke, swivel eye; pitched to follow the chain.
//
// Live (no rebuild): userData.setStroke( phase 0..1 ), setStrokeRate( spm ), setDamper( 1..10 ),
// setMonitorTilt( deg ). One stroke = one loop of `stroke`: the pose is a pure periodic function of
// the phase (pose(0) == pose(1), the flywheel turns an integer number of times per stroke).
// userData.strokePose( phase, spm ) = the pure pose (no side effects), userData.state = the current
// one, userData.parts = the moving groups, userData.chainExit = the fixed point where the chain
// leaves the guide sprocket. Fan spin blur (_shared/spin-blur.js): once the rower is set in
// motion (a live stroke / rate change) and the vanes step > 0.2 of a vane pitch per 60 fps frame the
// vanes swap to a translucent spin volume (no strobing); setSpinBlur( 'auto' | 'on' | 'off' ),
// userData.flywheelSpeed( phase, spm ) = fan turns / s.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath } from '../_shared/swept-tube.js';
import { PartBin } from '../_shared/linear-carriage.js';
import { createSpinBlur } from '../_shared/spin-blur.js';
import { alongAxis, addRoundBar } from '../_shared/lever-arm.js';
import meta from './meta.json';

const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const S0 = 1.2235; // z = s - S0 (s = 0 at the rear end, 2.44 at the flywheel housing front)
	const rail = { s0: 0.012, s1: 1.38, w: 0.076, h: 0.105, top: 0.345, r: 0.007 };
	rail.yc = rail.top - rail.h / 2;
	rail.bottom = rail.top - rail.h;
	const track = { w: 0.068, t: 0.003, s0: 0.03, s1: 1.372 };
	track.top = rail.top + track.t;
	const rear = {
		s: 0.05, up: { s: 0.024, w: 0.072, d: 0.02, y0: 0.06 },
		bar: { len: 0.36, d: 0.05, h: 0.034, y: 0.045 },
		pad: { x: 0.172, w: 0.05, d: 0.09, y0: 0.014, y1: 0.07 },
		glide: { r: 0.018, h: 0.008 },
		strut: { a: [ 0.036, 0.09 ], b: [ 0.16, rail.bottom + 0.003 ], w: 0.05, d: 0.008 },
	};
	const beam = { w: 0.096, h: 0.112, r: 0.009, nose: 1.20, k1: 1.42, slope: 24.5, headY: 0.625, end: 2.40, bend1: 0.10, bend2: 0.12 };
	beam.tan = Math.tan( beam.slope * D2R );
	beam.k2 = beam.k1 + ( beam.headY - rail.yc ) / beam.tan;
	beam.halfV = beam.h / 2 / Math.cos( beam.slope * D2R ); // vertical half-depth of the sloped part
	const tower = { s0: 1.93, s1: 2.0, y1: 0.80, cap: 0.035, plate: 0.006, win: [ 1.946, 1.984, 0.66, 0.782 ] };
	const housing = { s: 2.205, y: 0.64, x0: - 0.058, R: 0.241, depth: 0.205 };
	const legs = {
		main: { top: [ 2.37, 0.578 ], bot: [ 2.33, 0.058 ], w: 0.075, d: 0.024 },
		strut: { top: [ 2.035, 0.53 ], bot: [ 2.30, 0.058 ], w: 0.045, d: 0.02 },
	};
	const cross = { s: 2.32, len: 0.50, d: 0.06, h: 0.04, y: 0.045, cap: [ 0.25, 0.298 ], foot: [ 0.18, 0.235 ], wheel: { x: 0.274, s: 2.37, y: 0.040, r: 0.032, w: 0.022 } };
	const foot = { x: 0.13, heel: [ 1.225, 0.175 ], angle: 45, L: 0.31, W: 0.15 };
	const seat = { W: 0.33, L: 0.285, catch: 0.98, finish: 0.42, bottom: 0.383, roller: { r: 0.0125, len: 0.062, dz: 0.105 } };
	const handle = { catch: [ 1.40, 0.52 ], finish: [ 0.50, 0.80 ], bump: 0.035, half: 0.285 };
	const chain = { pitch: 0.5 * G.INCH, roller: { s: 1.905, r: 0.012, pitchR: 0.0145 } };
	const monitor = { pivot: [ 1.955, 0.86 ], angle: 38, len: 0.18 };
	const damper = { min: - 112, max: - 46, clips: [ 32, - 32, 125, - 125 ] };
	const fly = { turns: 12, boost: 1.25 };
	return { S0, rail, track, rear, beam, tower, housing, legs, cross, foot, seat, handle, chain, monitor, damper, fly };

} )();

export const DEFAULTS = { stroke: 0.2, strokeRate: 24, damper: 5, monitorTilt: 5, wear: 0.06, spinBlur: 'auto' };

// ---------------------------------------------------------------------------------
// stroke timing (pure functions of the phase)
// ---------------------------------------------------------------------------------
const clamp01 = ( x ) => Math.min( 1, Math.max( 0, x ) );
const ss5 = ( x ) => {

	x = clamp01( x );
	return x * x * x * ( x * ( x * 6 - 15 ) + 10 );

};

/** Drive fraction of the stroke at a stroke rate: the drive takes about the same time at any rate
 *  (0.90 s at 16 spm .. 0.74 s at 36 spm), so the ratio tightens from about 1:3 to 1:1.25. */
export function driveFraction( spm ) {

	const r = Math.min( 40, Math.max( 10, Number( spm ) || 24 ) );
	const td = 0.9 - 0.008 * ( r - 16 );
	return Math.min( 0.48, Math.max( 0.18, td * r / 60 ) );

}

/**
 * Pose of the moving parts at a phase (0 = catch, the drive runs to D = driveFraction, then the
 * recovery back to the catch at 1). Periodic: strokePose(0) == strokePose(1).
 * seatU / handleU: 0 = catch, 1 = finish. fly = flywheel turns done since the catch (0..turns).
 */
export function strokePose( phase, spm = 24 ) {

	const D = driveFraction( spm );
	const ph = Number.isFinite( phase ) ? phase : 0;
	let seatU, handleU, bump, fly;
	const F = DIM.fly, s0 = 1, s1 = F.boost, T = ( s0 + s1 ) / 2;
	if ( ph <= D ) {

		// drive: legs first (seat done at 72 % of the drive), then back and arms
		const p = ph / D;
		seatU = ss5( p / 0.72 );
		handleU = 0.62 * seatU + 0.38 * ss5( ( p - 0.45 ) / 0.55 );
		bump = DIM.handle.bump * Math.sin( Math.PI * handleU );
		fly = D * ( s0 * p + ( s1 - s0 ) * ( p ** 3 - p ** 4 / 2 ) );

	} else {

		// recovery: arms away, body over, then the slide (seat arrives at the catch with no speed)
		const q = ( ph - D ) / ( 1 - D );
		seatU = 1 - ss5( ( q - 0.22 ) / 0.78 );
		handleU = 1 - 0.38 * ss5( q / 0.3 ) - 0.62 * ( 1 - seatU );
		bump = 0;
		fly = D * ( s0 + ( s1 - s0 ) / 2 ) + ( 1 - D ) * ( s1 * q - ( s1 - s0 ) * q * q / 2 );

	}

	const H = DIM.handle, S = DIM.seat;
	const seatS = S.catch + ( S.finish - S.catch ) * seatU;
	const hs = H.catch[ 0 ] + ( H.finish[ 0 ] - H.catch[ 0 ] ) * handleU;
	const hy = H.catch[ 1 ] + ( H.finish[ 1 ] - H.catch[ 1 ] ) * handleU + bump;
	return { phase: ph, D, drive: ph <= D, seatU, handleU, seatS, handle: [ hs, hy ], flyTurns: F.turns * fly / T };

}

// ---------------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------------
const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

function shapeOf( pts, holes = [] ) {

	const sh = new THREE.Shape();
	pts.forEach( ( [ a, b ], i ) => ( i ? sh.lineTo( a, b ) : sh.moveTo( a, b ) ) );
	sh.closePath();
	for ( const h of holes ) sh.holes.push( h );
	return sh;

}

function rrectPath( cx, cy, w, h, r, PathClass = THREE.Path, seg = 6 ) {

	const p = new PathClass();
	r = Math.min( r, w / 2 - 1e-5, h / 2 - 1e-5 );
	const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
	const pts = [];
	const arc = ( cx2, cy2, a0 ) => {

		for ( let i = 0; i <= seg; i ++ ) {

			const a = a0 + ( i / seg ) * Math.PI / 2;
			pts.push( [ cx2 + r * Math.cos( a ), cy2 + r * Math.sin( a ) ] );

		}

	};

	arc( x1 - r, y0 + r, - Math.PI / 2 );
	arc( x1 - r, y1 - r, 0 );
	arc( x0 + r, y1 - r, Math.PI / 2 );
	arc( x0 + r, y0 + r, Math.PI );
	pts.forEach( ( [ a, b ], i ) => ( i ? p.lineTo( a, b ) : p.moveTo( a, b ) ) );
	p.closePath();
	return p;

}

/** Rounded polygon outline (corner radius r) as [a, b] points, CCW in, CCW out. */
function roundPoly( pts, r, seg = 5 ) {

	const out = [];
	const n = pts.length;
	for ( let i = 0; i < n; i ++ ) {

		const p = pts[ i ], a = pts[ ( i + n - 1 ) % n ], b = pts[ ( i + 1 ) % n ];
		const va = [ a[ 0 ] - p[ 0 ], a[ 1 ] - p[ 1 ] ], vb = [ b[ 0 ] - p[ 0 ], b[ 1 ] - p[ 1 ] ];
		const la = Math.hypot( ...va ), lb = Math.hypot( ...vb );
		const ua = [ va[ 0 ] / la, va[ 1 ] / la ], ub = [ vb[ 0 ] / lb, vb[ 1 ] / lb ];
		const ang = Math.acos( Math.max( - 1, Math.min( 1, ua[ 0 ] * ub[ 0 ] + ua[ 1 ] * ub[ 1 ] ) ) );
		const rr = Math.min( r, la * 0.45 * Math.tan( ang / 2 ), lb * 0.45 * Math.tan( ang / 2 ) );
		const t = rr / Math.tan( ang / 2 );
		const p0 = [ p[ 0 ] + ua[ 0 ] * t, p[ 1 ] + ua[ 1 ] * t ], p1 = [ p[ 0 ] + ub[ 0 ] * t, p[ 1 ] + ub[ 1 ] * t ];
		for ( let k = 0; k <= seg; k ++ ) {

			// quadratic Bezier through the corner (close to a circular fillet for small radii)
			const s = k / seg, w0 = ( 1 - s ) ** 2, w1 = 2 * s * ( 1 - s ), w2 = s * s;
			out.push( [ w0 * p0[ 0 ] + w1 * p[ 0 ] + w2 * p1[ 0 ], w0 * p0[ 1 ] + w1 * p[ 1 ] + w2 * p1[ 1 ] ] );

		}

	}

	return out;

}

/** Plate from an outline drawn in world (z, y) = (s - S0, y), thickness along X centred on xc. */
function plateZY( shape, thick, xc, bevel = 0.0008 ) {

	const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 1, curveSegments: 8 } );
	return g.applyMatrix4( basis( V( xc, 0, 0 ), Z, Y, X.clone().negate() ) );

}

/** Axis-aligned rounded box centred on (cx, cy, cz) (2 bevel segments: small parts, many of them). */
const boxAt = ( cx, cy, cz, sx, sy, sz, r = 0.0012, seg = 2 ) => G.createBevelBoxGeometry( { width: sx, height: sy, depth: sz, radius: Math.min( r, sx / 3, sy / 3, sz / 3 ), segments: seg } ).translate( cx, cy, cz );

/** Box with its local axes (x = u, y = v, z = u x v) at a centre. */
function obox( c, u, v, w, h, d, r = 0.0015, seg = 2 ) {

	const g = G.createBevelBoxGeometry( { width: w, height: h, depth: d, radius: Math.min( r, w / 3, h / 3, d / 3 ), segments: seg } );
	const uu = u.clone().normalize();
	const vv = v.clone().addScaledVector( uu, - v.dot( uu ) ).normalize();
	return g.applyMatrix4( basis( c, uu, vv, new THREE.Vector3().crossVectors( uu, vv ) ) );

}

const cyl = ( r, L, seg = 24, chamfer ) => G.createChamferedCylinderGeometry( { radius: r, length: L, chamfer: chamfer ?? Math.min( 0.0008, r * 0.2 ), center: false, segments: seg } );
/** Revolved profile [[r, y]] (solid on the left walking it), local +Y laid along `axis` at p. */
const rev = ( prof, p, axis, side, o = {} ) => G.revolveProfile( prof, { segments: o.seg ?? 48, closed: o.closed ?? true, creaseAngle: o.crease ?? 40 } ).applyMatrix4( alongAxis( p, axis, side ) );

/** Button-head screw on a surface (head + washer face), axis = surface normal. */
function screw( bin, key, p, n, d = 0.009 ) {

	bin.add( key, G.revolveProfile( [ [ 0.0001, 0 ], [ d / 2, 0 ], [ d / 2, 0.0008 ], [ d * 0.42, 0.0022 ], [ d * 0.22, 0.0029 ], [ 0.0001, 0.003 ] ], { segments: 10, closed: true, creaseAngle: 50 } ), alongAxis( p, n ) );

}

/** Moulded rower seat: superelliptic plan with a front notch, saddle top, rounded edges. Bottom at
 *  y = 0, centred on x / z, +z = front. */
function mouldedSeatGeometry( W, L ) {

	const NA = 72, n = 4.2;
	const outline = [];
	for ( let i = 0; i < NA; i ++ ) {

		const a = ( i / NA ) * Math.PI * 2, c = Math.cos( a ), s = Math.sin( a );
		const x = W / 2 * Math.sign( c ) * Math.abs( c ) ** ( 2 / n );
		let z = L / 2 * Math.sign( s ) * Math.abs( s ) ** ( 2 / n );
		if ( z > 0 ) z -= 0.022 * Math.exp( - ( ( x / 0.075 ) ** 2 ) ) * ( z / ( L / 2 ) ) ** 2;
		outline.push( [ x, z ] );

	}

	const nrm = outline.map( ( p, i ) => {

		const a = outline[ ( i + NA - 1 ) % NA ], b = outline[ ( i + 1 ) % NA ];
		const tx = b[ 0 ] - a[ 0 ], tz = b[ 1 ] - a[ 1 ], l = Math.hypot( tx, tz );
		return [ tz / l, - tx / l ];

	} );
	const at = ( i, inset ) => [ outline[ i ][ 0 ] - nrm[ i ][ 0 ] * inset, outline[ i ][ 1 ] - nrm[ i ][ 1 ] * inset ];
	const top = ( x, z ) => {

		const u = x / ( W / 2 ), v = z / ( L / 2 );
		let y = 0.056 + 0.026 * u ** 4 + 0.016 * Math.max( 0, - v ) ** 3 + 0.004 * Math.max( 0, v ) ** 2;
		y += 0.007 * Math.exp( - ( ( x / 0.05 ) ** 2 ) ) * Math.max( 0, v ) ** 1.5; // front hump
		for ( const sx of [ - 1, 1 ] ) y -= 0.012 * Math.exp( - ( ( ( x - sx * 0.072 ) / 0.05 ) ** 2 + ( ( z + 0.025 ) / 0.07 ) ** 2 ) ); // sit-bone dips
		return y;

	};

	const re = 0.016, rb = 0.004, draft = 0.006;
	const rows = [];
	const NT = 10;
	for ( let k = 0; k <= NT; k ++ ) {

		const r = ( k / NT ) ** 0.85;
		rows.push( outline.map( ( _, i ) => {

			const [ x, z ] = at( i, re );
			return [ x * r, top( x * r, z * r ), z * r ];

		} ) );

	}

	const edgeY = outline.map( ( _, i ) => {

		const [ x, z ] = at( i, re );
		return top( x, z );

	} );
	for ( let j = 1; j <= 5; j ++ ) {

		const t = ( j / 5 ) * Math.PI / 2;
		rows.push( outline.map( ( _, i ) => {

			const [ x, z ] = at( i, re * ( 1 - Math.sin( t ) ) );
			return [ x, edgeY[ i ] - re * ( 1 - Math.cos( t ) ), z ];

		} ) );

	}

	for ( let j = 0; j <= 3; j ++ ) {

		const t = ( j / 3 ) * Math.PI / 2;
		rows.push( outline.map( ( _, i ) => {

			const [ x, z ] = at( i, draft + rb * ( 1 - Math.cos( t ) ) );
			return [ x, rb * ( 1 - Math.sin( t ) ), z ];

		} ) );

	}

	for ( let k = 4; k >= 0; k -- ) {

		const r = k / 5;
		rows.push( outline.map( ( _, i ) => {

			const [ x, z ] = at( i, draft + rb );
			return [ x * r, 0, z * r ];

		} ) );

	}

	const pos = [], idx = [];
	for ( const row of rows ) for ( const p of row ) pos.push( ...p );
	for ( let r = 0; r < rows.length - 1; r ++ ) for ( let i = 0; i < NA; i ++ ) {

		const a = r * NA + i, b = r * NA + ( i + 1 ) % NA, c = a + NA, d = b + NA;
		idx.push( a, b, c, b, d, c );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	// orientation check: the top must face up
	const nr = g.attributes.normal;
	if ( nr.getY( NA * 3 ) < 0 ) {

		const ix = g.index.array;
		for ( let i = 0; i < ix.length; i += 3 ) {

			const t = ix[ i + 1 ];
			ix[ i + 1 ] = ix[ i + 2 ];
			ix[ i + 2 ] = t;

		}

		g.computeVertexNormals();

	}

	return g;

}

/** Roller-chain link plates (figure-8 outline), built along +Z centred, plate normal X. */
function chainLinkGeometry( p, kind ) {

	const c = p / 2;
	const R = kind === 'inner' ? 0.0046 : 0.0047, hw = 0.0034;
	const a0 = Math.asin( hw / R );
	const pts = [];
	const N = 5;
	for ( let i = 0; i <= N; i ++ ) {

		const a = - ( Math.PI - a0 ) + ( i / N ) * 2 * ( Math.PI - a0 );
		pts.push( [ c + R * Math.cos( a ), R * Math.sin( a ) ] );

	}

	for ( let i = 0; i <= N; i ++ ) {

		const a = a0 + ( i / N ) * ( 2 * Math.PI - 2 * a0 );
		pts.push( [ - c + R * Math.cos( a ), R * Math.sin( a ) ] );

	}

	// shape in (z, y), extruded along X
	const sh = shapeOf( pts );
	const th = 0.0008;
	const xs = kind === 'inner' ? 0.0044 : 0.0061;
	const parts = [];
	for ( const sx of [ - 1, 1 ] ) {

		const g = G.createPlateGeometry( sh, { thickness: th, bevel: 0, curveSegments: 4 } );
		g.applyMatrix4( basis( V( sx * xs, 0, 0 ), Z, Y, X.clone().negate() ) );
		parts.push( g );

	}

	for ( const sz of [ - 1, 1 ] ) {

		const g = kind === 'inner'
			? cyl( 0.0039, 0.0082, 7, 0 ).applyMatrix4( alongAxis( V( - 0.0041, 0, sz * c ), X ) )
			: cyl( 0.0019, 0.0148, 5, 0 ).applyMatrix4( alongAxis( V( - 0.0074, 0, sz * c ), X ) );
		parts.push( g );

	}

	return G.mergeAll( parts, `chain-${kind}` );

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.stroke=0.2]      stroke phase 0..1 (0 = catch; one loop = one stroke)
 * @param {number} [options.strokeRate=24]   strokes per minute (16..36): sets the drive:recovery ratio
 * @param {number} [options.damper=5]        damper lever setting 1..10
 * @param {number} [options.monitorTilt=5]   monitor tilt (deg, + = screen faces up)
 * @param {number} [options.wear=0.06]       powder-coat edge wear 0..1
 * @param {string} [options.spinBlur='auto'] fan motion blur: 'auto' (once set in motion), 'on', 'off'
 * @param {string|object} [options.finish]   finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const zs = ( s ) => s - D.S0;
	const P = ( s, y, x = 0 ) => V( x, y, s - D.S0 );
	const root = new THREE.Group();
	root.name = 'rower';
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.38, wear: o.wear } } ],
		steel: [ 'frame', { seed: 2, params: { roughness: 0.42, wear: o.wear } } ],
		housing: [ 'housing', { seed: 3, params: { roughness: 0.34, peel: 0.3, wear: 0.02 } } ],
		grille: [ 'housing', { seed: 4, params: { roughness: 0.48, peel: 0.15, wear: 0 } } ],
		fan: [ 'housing', { seed: 5, params: { roughness: 0.55, peel: 0.1, wear: 0 } } ],
		vane: [ 'housing', { seed: 5, params: { roughness: 0.55, peel: 0.1, wear: 0 } } ],
		mesh: [ 'mesh', { seed: 6 } ],
		track: [ 'track', { seed: 7 } ],
		plastic: [ 'plastic', { seed: 8, params: { roughness: 0.48 } } ],
		foot: [ 'plastic', { seed: 9, params: { roughness: 0.62 } } ],
		rubber: [ 'rubber', { seed: 10 } ],
		strap: [ 'rubber', { seed: 11, params: { roughness: 0.72 } } ],
		hw: [ 'hardware', { seed: 12 } ],
		metal: [ 'metal', { seed: 13 } ],
		seat: [ 'seat', { seed: 14, params: { roughness: 0.58 } } ],
		roller: [ 'roller', { seed: 15, params: { roughness: 0.4 } } ],
		grip: [ 'handle', { seed: 16, params: { roughness: 0.62 } } ],
		screen: [ 'screen', { seed: 18, params: { roughness: 0.05, wear: 0 } } ],
		button: [ 'rubber', { seed: 19, params: { roughness: 0.55 } } ],
	};

	const fb = new PartBin();

	// =================================================================================
	// monorail + top track + rear end cap
	// =================================================================================
	const R = D.rail;
	fb.add( 'frame', G.createTubeGeometry( { width: R.w, depth: R.h, length: R.s1 - R.s0, radius: R.r, wall: 0.0025 } ), alongAxis( P( R.s0, R.yc ), Z, X ) );
	// extrusion feature lines along both sides (the real rail shows a shallow groove pair)
	for ( const sx of [ - 1, 1 ] ) for ( const dy of [ - 0.028, 0.03 ] ) fb.add( 'frame', boxAt( sx * ( R.w / 2 + 0.0004 ), R.yc + dy, zs( ( R.s0 + R.s1 ) / 2 ), 0.0016, 0.004, R.s1 - R.s0 - 0.03, 0.0006 ) );
	const TR = D.track;
	fb.add( 'track', boxAt( 0, R.top + TR.t / 2, zs( ( TR.s0 + TR.s1 ) / 2 ), TR.w, TR.t, TR.s1 - TR.s0, 0.0012 ) );
	// rear end cap: plastic, stands proud of the track (seat stop), two screws on top
	fb.add( 'plastic', boxAt( 0, ( R.bottom - 0.004 + R.top + 0.011 ) / 2, zs( 0.008 ), R.w + 0.008, R.h + 0.015, 0.016, 0.003 ) );
	fb.add( 'plastic', boxAt( 0, R.top + 0.006, zs( 0.022 ), TR.w - 0.006, 0.010, 0.014, 0.003 ) );
	for ( const sx of [ - 1, 1 ] ) screw( fb, 'hw', P( 0.008, R.top + 0.0115, sx * 0.024 ), Y, 0.008 );

	// =================================================================================
	// rear leg: upright, strut, foot bar, end pads, levelling glides
	// =================================================================================
	const RL = D.rear;
	{

		const up = RL.up;
		fb.add( 'steel', boxAt( 0, ( up.y0 + R.bottom + 0.004 ) / 2, zs( up.s ), up.w, R.bottom + 0.004 - up.y0, up.d, 0.003 ) );
		// pressed flanges down both edges of the post
		for ( const sx of [ - 1, 1 ] ) fb.add( 'steel', boxAt( sx * ( up.w / 2 - 0.002 ), ( up.y0 + R.bottom ) / 2, zs( up.s + up.d / 2 + 0.006 ), 0.004, R.bottom - up.y0 - 0.01, 0.012, 0.0015 ) );
		const bar = RL.bar;
		fb.add( 'steel', G.createTubeGeometry( { width: bar.d, depth: bar.h, length: 2 * RL.pad.x, radius: 0.004, wall: 0.002 } ), alongAxis( P( RL.s, bar.y, - RL.pad.x ), X, Z ) );
		const st = RL.strut;
		const a = P( st.a[ 0 ], st.a[ 1 ] ), b = P( st.b[ 0 ], st.b[ 1 ] );
		fb.add( 'steel', G.createTubeGeometry( { width: st.w, depth: st.d, length: a.distanceTo( b ), radius: 0.002, wall: 0.002, capped: true } ), alongAxis( a, b.clone().sub( a ), X ) );
		for ( const sx of [ - 1, 1 ] ) {

			const pd = RL.pad;
			fb.add( 'rubber', boxAt( sx * ( pd.x + pd.w / 2 - 0.02 ), ( pd.y0 + pd.y1 ) / 2, zs( RL.s ), pd.w, pd.y1 - pd.y0, pd.d, 0.007 ) );
			// levelling glide: rubber disc, threaded stud, lock nut
			const gx = sx * ( pd.x + 0.008 );
			fb.add( 'rubber', rev( [ [ 0.0001, 0 ], [ RL.glide.r - 0.002, 0 ], [ RL.glide.r, 0.002 ], [ RL.glide.r - 0.003, RL.glide.h ], [ 0.0001, RL.glide.h ] ], P( RL.s, 0, gx ), Y, null, { seg: 28 } ) );
			fb.add( 'hw', cyl( 0.005, RL.pad.y0 - RL.glide.h + 0.004, 12 ), alongAxis( P( RL.s, RL.glide.h - 0.001, gx ), Y ) );
			fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 0.017, height: 0.005, boreRadius: 0.0045 } ), alongAxis( P( RL.s, RL.glide.h + 0.0005, gx ), Y ) );

		}

		// bolts: upright to the rail, foot bar to the upright
		for ( const sx of [ - 1, 1 ] ) {

			screw( fb, 'hw', P( RL.up.s, R.bottom + 0.035, sx * ( R.w / 2 ) ), V( sx, 0, 0 ) );
			screw( fb, 'hw', P( RL.s - RL.bar.d / 2, RL.bar.y, sx * 0.02 ), Z.clone().negate() );

		}

	}

	// =================================================================================
	// front beam (socket -> slope -> head beam), bezel, latch, tower, screws
	// =================================================================================
	const BM = D.beam;
	const beamPath = bentPath( [ P( BM.nose, R.yc ), P( BM.k1, R.yc ), P( BM.k2, BM.headY ), P( BM.end, BM.headY ) ], 0.11, 12 );
	fb.add( 'frame', createSweptTubeGeometry( { points: beamPath, width: BM.w, depth: BM.h, radius: BM.r, side: X } ) );
	fb.add( 'plastic', G.createEndCapGeometry( { width: BM.w, depth: BM.h, wall: 0.003, radius: BM.r } ), alongAxis( P( BM.end, BM.headY ), Z, X ) );
	const beamY = ( s ) => ( s <= BM.k1 ? R.yc : s >= BM.k2 ? BM.headY : R.yc + ( s - BM.k1 ) * BM.tan );
	const beamTop = ( s ) => beamY( s ) + ( s > BM.k1 + 0.03 && s < BM.k2 - 0.03 ? BM.halfV : BM.h / 2 );
	{

		// socket bezel where the monorail enters the beam
		const sh = rrectPath( 0, R.yc, BM.w + 0.01, BM.h + 0.01, 0.012, THREE.Shape );
		sh.holes.push( rrectPath( 0, R.yc, R.w + 0.003, R.h + 0.003, R.r + 0.001 ) );
		const bz = G.createPlateGeometry( sh, { thickness: 0.016, bevel: 0.002, bevelSegments: 2, curveSegments: 6 } );
		fb.add( 'plastic', bz, new THREE.Matrix4().makeTranslation( 0, 0, zs( BM.nose - 0.006 ) ) );
		// latch under the socket: housing, lever, release pin across the socket with a knob
		const by = R.yc - BM.h / 2;
		fb.add( 'plastic', boxAt( 0, by - 0.011, zs( 1.29 ), 0.05, 0.022, 0.085, 0.004 ) );
		fb.add( 'plastic', obox( P( 1.235, by - 0.026 ), Z, V( 0, 1, - 0.35 ), 0.035, 0.012, 0.07, 0.004 ) );
		fb.add( 'metal', cyl( 0.006, BM.w + 0.02, 18 ), alongAxis( P( 1.36, R.yc - 0.02, - BM.w / 2 - 0.01 ), X ) );
		fb.add( 'plastic', rev( [ [ 0.0001, 0 ], [ 0.016, 0 ], [ 0.017, 0.004 ], [ 0.015, 0.014 ], [ 0.0001, 0.016 ] ], P( 1.36, R.yc - 0.02, BM.w / 2 + 0.004 ), X, null, { seg: 10, crease: 30 } ) );
		for ( const sx of [ - 1, 1 ] ) {

			screw( fb, 'hw', P( 1.27, R.yc + 0.03, sx * BM.w / 2 ), V( sx, 0, 0 ) );
			screw( fb, 'hw', P( 1.27, R.yc - 0.03, sx * BM.w / 2 ), V( sx, 0, 0 ) );
			// screws on the sloped beam, the tower foot and the head beam
			for ( const s of [ 1.62, 1.88 ] ) screw( fb, 'hw', P( s, beamY( s ) + 0.035, sx * BM.w / 2 ), V( sx, 0, 0 ) );
			for ( const s of [ 2.06, 2.33 ] ) for ( const dy of [ - 0.035, 0.035 ] ) if ( sx > 0 || s > 2.3 ) screw( fb, 'hw', P( s, beamY( s ) + dy, sx * BM.w / 2 ), V( sx, 0, 0 ) );

		}

		// handle rest hook on the beam top (the handle parks here between sessions)
		const hs = 1.50, ht = beamTop( hs );
		fb.add( 'plastic', obox( P( hs, ht + 0.004 ), V( 0, BM.tan, 1 ), Y, 0.04, 0.008, 0.07, 0.003 ) );
		fb.add( 'plastic', obox( P( hs + 0.022, ht + 0.018 ), V( 0, BM.tan, 1 ), Y, 0.04, 0.024, 0.012, 0.003 ) );

	}

	// tower: two side plates with a window, top cap, monitor pivot cheeks
	const TW = D.tower;
	{

		const yb0 = beamTop( TW.s0 ) - 0.03, yb1 = beamTop( TW.s1 ) - 0.03;
		const outline = roundPoly( [ [ zs( TW.s0 ), yb0 ], [ zs( TW.s1 ), yb1 ], [ zs( TW.s1 ), TW.y1 ], [ zs( TW.s0 ), TW.y1 ] ], 0.006 );
		const win = rrectPath( zs( ( TW.win[ 0 ] + TW.win[ 1 ] ) / 2 ), ( TW.win[ 2 ] + TW.win[ 3 ] ) / 2, TW.win[ 1 ] - TW.win[ 0 ], TW.win[ 3 ] - TW.win[ 2 ], 0.008 );
		for ( const sx of [ - 1, 1 ] ) {

			fb.add( 'frame', plateZY( shapeOf( outline, [ win ] ), TW.plate, sx * ( BM.w / 2 - TW.plate / 2 ) ) );
			for ( const y of [ 0.64, 0.77 ] ) screw( fb, 'hw', P( TW.s0 + 0.01, y, sx * BM.w / 2 ), V( sx, 0, 0 ), 0.008 );

		}

		// front and back webs (inside the side plates), top cap
		for ( const s of [ TW.s0 + 0.004, TW.s1 - 0.004 ] ) {

			const y0 = beamTop( s ) - 0.004;
			fb.add( 'frame', boxAt( 0, ( y0 + TW.y1 ) / 2, zs( s ), BM.w - 2 * TW.plate, TW.y1 - y0, 0.008, 0.002 ) );

		}
		fb.add( 'frame', boxAt( 0, TW.y1 + TW.cap / 2, zs( ( TW.s0 + TW.s1 ) / 2 ), BM.w, TW.cap, TW.s1 - TW.s0 + 0.006, 0.004 ) );
		// monitor pivot cheeks
		const MN = D.monitor, pv = MN.pivot;
		const cheek = roundPoly( [ [ zs( TW.s0 + 0.004 ), TW.y1 + TW.cap - 0.004 ], [ zs( TW.s1 - 0.004 ), TW.y1 + TW.cap - 0.004 ], [ zs( pv[ 0 ] + 0.022 ), pv[ 1 ] + 0.012 ], [ zs( pv[ 0 ] ), pv[ 1 ] + 0.024 ], [ zs( pv[ 0 ] - 0.024 ), pv[ 1 ] + 0.006 ] ], 0.01 );
		for ( const sx of [ - 1, 1 ] ) fb.add( 'frame', plateZY( shapeOf( cheek ), 0.006, sx * 0.024 ) );
		fb.add( 'metal', cyl( 0.006, 0.062, 16 ), alongAxis( P( pv[ 0 ], pv[ 1 ], - 0.031 ), X ) );
		for ( const sx of [ - 1, 1 ] ) fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.017, height: 0.007 } ), alongAxis( P( pv[ 0 ], pv[ 1 ], sx * 0.027 ), V( sx, 0, 0 ) ) );

	}

	// =================================================================================
	// monitor arm (static) : telescoping square tube from the tower pivot to the head pivot
	// =================================================================================
	const MN = D.monitor;
	const armDir = V( 0, Math.sin( MN.angle * D2R ), - Math.cos( MN.angle * D2R ) );
	const PV = P( MN.pivot[ 0 ], MN.pivot[ 1 ] );
	const P2 = PV.clone().addScaledVector( armDir, MN.len );
	{

		const a0 = PV.clone().addScaledVector( armDir, - 0.018 );
		fb.add( 'frame', G.createTubeGeometry( { width: 0.036, depth: 0.03, length: 0.14, radius: 0.004, wall: 0.002, capped: true } ), alongAxis( a0, armDir, X ) );
		const a1 = PV.clone().addScaledVector( armDir, 0.10 );
		fb.add( 'frame', G.createTubeGeometry( { width: 0.03, depth: 0.024, length: MN.len - 0.10 + 0.012, radius: 0.004, wall: 0.002, capped: true } ), alongAxis( a1, armDir, X ) );
		// monitor cable: from under the head pivot, along the arm, looping into the tower top
		{

			const nrm = V( 0, - armDir.z, armDir.y ); // arm 'down' side (towards the floor / rear)
			const c0 = P2.clone().addScaledVector( armDir, - 0.03 ).addScaledVector( nrm, - 0.006 ).add( V( - 0.0185, 0, 0 ) );
			const c1 = PV.clone().addScaledVector( armDir, 0.03 ).addScaledVector( nrm, - 0.01 ).add( V( - 0.023, 0, 0 ) );
			const c2 = P( TW.s0 - 0.012, TW.y1 + 0.005, - 0.024 );
			const c3 = P( TW.s0 + 0.012, TW.y1 - 0.03, - 0.024 );
			addRoundBar( fb, 'rubber', [ c0, c1, c2, c3 ], { radius: 0.0024, bend: 0.03, caps: { start: true, end: false }, capKey: 'rubber', radial: 8 } );

		}

		// device holder clipped round the outer tube: collar + a ledge with two upturned prongs (user side)
		{

			const hc = PV.clone().addScaledVector( armDir, 0.06 );
			const back = V( 0, - armDir.z, armDir.y ).negate(); // away from the arm, towards the user
			fb.add( 'plastic', obox( hc, X, armDir, 0.046, 0.03, 0.04, 0.004 ) );
			const ledge = hc.clone().addScaledVector( back, 0.035 ).addScaledVector( armDir, - 0.012 );
			fb.add( 'plastic', obox( ledge, X, back, 0.07, 0.04, 0.006, 0.002 ) );
			for ( const sx of [ - 1, 1 ] ) fb.add( 'plastic', obox( ledge.clone().addScaledVector( back, 0.019 ).add( V( sx * 0.024, 0, 0 ) ).addScaledVector( armDir, 0.012 ), X, armDir, 0.012, 0.028, 0.005, 0.002 ) );

		}

		// height-adjust knob (star knob) on the +X side of the outer tube, at its mouth
		const kn = PV.clone().addScaledVector( armDir, 0.105 ).add( V( 0.018, 0, 0 ) );
		fb.add( 'metal', cyl( 0.004, 0.012, 10 ), alongAxis( kn, X ) );
		const knob = [];
		knob.push( cyl( 0.011, 0.012, 20, 0.002 ) );
		for ( let k = 0; k < 6; k ++ ) {

			const a = k * Math.PI / 3;
			knob.push( G.createBevelBoxGeometry( { width: 0.009, height: 0.012, depth: 0.009, radius: 0.003 } ).translate( 0.012 * Math.cos( a ), 0.006, 0.012 * Math.sin( a ) ) );

		}

		for ( const g of knob ) fb.add( 'plastic', g, alongAxis( kn.clone().add( V( 0.01, 0, 0 ) ), X ) );

	}

	// =================================================================================
	// footplates: trays, carriers, plates, heel cups, straps, toe tabs
	// =================================================================================
	const FT = D.foot;
	const fa = FT.angle * D2R;
	const fu = V( 0, Math.sin( fa ), Math.cos( fa ) ); // up the plate (towards the front)
	const fn = V( 0, Math.cos( fa ), - Math.sin( fa ) ); // plate normal (towards the user)
	for ( const sx of [ - 1, 1 ] ) {

		const H0 = P( FT.heel[ 0 ], FT.heel[ 1 ], sx * FT.x );
		const fp = ( a, b, c ) => H0.clone().addScaledVector( X, - a ).addScaledVector( fu, b ).addScaledVector( fn, c );
		const fbasis = ( a, b, c ) => basis( fp( a, b, c ), X.clone().negate(), fu, fn );
		const plate = ( key, shape, b0, c0, thick, bevel = 0.0012 ) => fb.add( key, G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 1, curveSegments: 6 } ), fbasis( 0, b0, c0 + thick / 2 ) );
		// tray under the plate (side profile extruded along X)
		const c1 = fp( 0, - 0.012, - 0.006 ), c2 = fp( 0, FT.L + 0.012, - 0.006 );
		const tray = roundPoly( [ [ zs( 1.18 ), 0.15 ], [ zs( 1.19 ), 0.128 ], [ zs( 1.34 ), 0.122 ], [ c2.z + 0.012, c2.y - 0.016 ], [ c2.z, c2.y ], [ c1.z, c1.y ] ], 0.012 );
		fb.add( 'foot', plateZY( shapeOf( tray ), 0.158, sx * ( FT.x + 0.002 ), 0.004 ) );
		// carrier plate
		plate( 'frame', shapeOf( rrectPath( 0, FT.L / 2, FT.W + 0.012, FT.L + 0.02, 0.02, THREE.Shape ).getPoints( 4 ).map( ( q ) => [ q.x, q.y ] ) ), 0, - 0.006, 0.006 );
		// footplate body
		plate( 'foot', shapeOf( rrectPath( 0, FT.L / 2, FT.W, FT.L, 0.03, THREE.Shape ).getPoints( 4 ).map( ( q ) => [ q.x, q.y ] ) ), 0, 0, 0.010, 0.002 );
		// raised side rims
		for ( const sa of [ - 1, 1 ] ) fb.add( 'foot', obox( fp( sa * ( FT.W / 2 - 0.006 ), 0.18, 0.014 ), X.clone().negate(), fu, 0.008, 0.22, 0.008, 0.0025 ) );
		// ribbed shoe pad + toe tab with adjustment holes
		for ( let k = 0; k < 9; k ++ ) fb.add( 'foot', obox( fp( 0, 0.205 + k * 0.009, 0.0115 ), X.clone().negate(), fu, 0.11, 0.0035, 0.003, 0.001 ) );
		const tabHoles = [];
		for ( const ha of [ - 0.018, 0.018 ] ) for ( const hb of [ 0.335, 0.355 ] ) tabHoles.push( G.circlePath( 0.0055, ha, hb ) );
		const tab = shapeOf( roundPoly( [ [ - 0.045, 0.29 ], [ 0.045, 0.29 ], [ 0.04, 0.372 ], [ - 0.04, 0.372 ] ], 0.012 ), tabHoles );
		plate( 'foot', tab, 0, 0.004, 0.008, 0.0015 );
		// heel cup (U wall standing off the plate)
		const Ro = 0.058, Ri = 0.050, cb = 0.056, top = 0.088;
		const U = [ [ - Ro, top ] ];
		for ( let k = 0; k <= 10; k ++ ) {

			const a = Math.PI + ( k / 10 ) * Math.PI;
			U.push( [ Ro * Math.cos( a ), cb + Ro * Math.sin( a ) ] );

		}

		U.push( [ Ro, top ], [ Ri, top ] );
		for ( let k = 10; k >= 0; k -- ) {

			const a = Math.PI + ( k / 10 ) * Math.PI;
			U.push( [ Ri * Math.cos( a ), cb + Ri * Math.sin( a ) ] );

		}

		U.push( [ - Ri, top ] );
		plate( 'foot', shapeOf( U ), 0, 0.008, 0.045, 0.002 );
		// strap over the foot + buckle on the outer side
		const strap = [];
		for ( let k = 0; k <= 16; k ++ ) {

			const a = - 0.078 + ( k / 16 ) * 0.156;
			const c = 0.012 + 0.052 * Math.max( 0, 1 - ( a / 0.078 ) ** 2 ) ** 0.55;
			strap.push( fp( a, 0.165, c ) );

		}

		fb.add( 'strap', createSweptTubeGeometry( { points: strap, width: 0.042, depth: 0.0028, side: fu, radius: 0.0012, cornerSegments: 2 } ) );
		fb.add( 'plastic', obox( fp( - sx * 0.081, 0.165, 0.03 ), fu, fn.clone().addScaledVector( X, - sx * 0.25 ), 0.046, 0.034, 0.007, 0.002 ) );
		for ( const b of [ 0.02, FT.L - 0.02 ] ) for ( const sa of [ - 1, 1 ] ) screw( fb, 'hw', fp( sa * 0.062, b, 0.010 ), fn, 0.007 );

	}

	// =================================================================================
	// flywheel housing (-X side of the head beam)
	// =================================================================================
	const HS = D.housing;
	const C = P( HS.s, HS.y, HS.x0 );
	const AX = X.clone().negate(); // axial, outward (towards the grille)
	const hp = ( r, th, ax ) => C.clone().addScaledVector( Y, r * Math.cos( th * D2R ) ).addScaledVector( Z, r * Math.sin( th * D2R ) ).addScaledVector( AX, ax );
	const hframe = ( th ) => {

		const rd = V( 0, Math.cos( th * D2R ), Math.sin( th * D2R ) ), td = V( 0, - Math.sin( th * D2R ), Math.cos( th * D2R ) );
		return { rd, td };

	};

	{

		// back cover (plain dish, beam side)
		fb.add( 'housing', rev( [ [ 0.0001, - 0.004 ], [ 0.07, - 0.004 ], [ 0.08, 0 ], [ 0.222, 0 ], [ 0.234, 0.005 ], [ 0.239, 0.015 ], [ 0.239, 0.026 ], [ 0.229, 0.031 ], [ 0.0001, 0.031 ] ], C, AX, Z, { seg: 96 } ) );
		// mesh band
		fb.add( 'mesh', rev( [ [ 0.2265, 0.029 ], [ 0.2295, 0.029 ], [ 0.2295, 0.134 ], [ 0.2265, 0.134 ] ], C, AX, Z, { seg: 96 } ) );
		// front cover: outer rim, flat face, raised ring, lip into the grille opening
		fb.add( 'housing', rev( [ [ 0.226, 0.132 ], [ 0.236, 0.134 ], [ 0.2415, 0.145 ], [ 0.2415, 0.18 ], [ 0.237, 0.193 ], [ 0.227, 0.198 ], [ 0.178, 0.198 ], [ 0.172, 0.204 ], [ 0.164, 0.2055 ], [ 0.159, 0.2005 ], [ 0.156, 0.186 ], [ 0.1515, 0.183 ], [ 0.1515, 0.15 ], [ 0.2, 0.14 ] ], C, AX, Z, { seg: 96, crease: 35 } ) );
		// grille: concentric rings, spokes, hub cap
		// fine wire grille: 12 rings, 7 thin spokes (as the real cage)
		for ( let k = 0; k < 12; k ++ ) {

			const r = 0.031 + k * 0.0105;
			fb.add( 'grille', rev( [ [ r - 0.0012, 0.187 ], [ r + 0.0012, 0.187 ], [ r + 0.0012, 0.195 ], [ r - 0.0012, 0.195 ] ], C, AX, Z, { seg: 32 + k * 6, crease: 50 } ) );

		}

		for ( let k = 0; k < 7; k ++ ) {

			const th = 15 + k * 360 / 7, { rd, td } = hframe( th );
			fb.add( 'grille', obox( hp( 0.092, th, 0.1905 ), td, rd, 0.0022, 0.124, 0.011, 0.0006, 1 ) );

		}

		fb.add( 'grille', rev( [ [ 0.0001, 0.18 ], [ 0.026, 0.18 ], [ 0.027, 0.192 ], [ 0.024, 0.199 ], [ 0.016, 0.2035 ], [ 0.0001, 0.2045 ] ], C, AX, Z, { seg: 36, crease: 35 } ) );
		// 4 cage clips over the band, front and back tabs, screw
		for ( const th of D.damper.clips ) {

			const { rd, td } = hframe( th );
			fb.add( 'housing', obox( hp( 0.2455, th, 0.1 ), td, rd, 0.044, 0.008, 0.21, 0.003 ) );
			fb.add( 'housing', obox( hp( 0.2345, th, 0.2015 ), td, rd, 0.044, 0.025, 0.008, 0.003 ) );
			fb.add( 'housing', obox( hp( 0.2345, th, - 0.0035 ), td, rd, 0.044, 0.025, 0.008, 0.003 ) );
			screw( fb, 'hw', hp( 0.23, th, 0.2055 ), AX, 0.008 );

		}

		// damper scale: 10 raised ribs on the front face
		for ( let k = 0; k < 10; k ++ ) {

			const th = D.damper.min + ( k / 9 ) * ( D.damper.max - D.damper.min ), { rd, td } = hframe( th );
			fb.add( 'housing', obox( hp( 0.2135 - ( k % 3 === 0 ? 0.003 : 0 ), th, 0.1988 ), td, rd, 0.0022, k % 3 === 0 ? 0.021 : 0.015, 0.0016, 0.0005, 1 ) );

		}

		// mounting plate (beam side of the housing -> head beam / tower), axle boss and cap on +X
		const mp = roundPoly( [ [ zs( 1.948 ), 0.56 ], [ zs( 2.30 ), 0.56 ], [ zs( 2.30 ), 0.74 ], [ zs( 1.948 ), 0.785 ] ], 0.02 );
		fb.add( 'frame', plateZY( shapeOf( mp ), 0.0095, - BM.w / 2 - 0.0048 ) );
		for ( const y of [ 0.575, 0.765 ] ) screw( fb, 'hw', P( 1.958, y, - BM.w / 2 - 0.0095 ), X.clone().negate(), 0.008 );
		fb.add( 'metal', cyl( 0.012, 0.03, 20 ), alongAxis( P( HS.s, HS.y, BM.w / 2 - 0.002 ), X ) );
		fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 0.024, height: 0.01, boreRadius: 0.006 } ), alongAxis( P( HS.s, HS.y, BM.w / 2 + 0.002 ), X ) );
		fb.add( 'plastic', rev( [ [ 0.0001, 0 ], [ 0.03, 0 ], [ 0.031, 0.003 ], [ 0.026, 0.009 ], [ 0.0001, 0.011 ] ], P( HS.s, HS.y, BM.w / 2 + 0.012 ), X, null, { seg: 32 } ) );

	}

	// =================================================================================
	// front legs, crossbar, castors, feet
	// =================================================================================
	const LG = D.legs, CR = D.cross;
	for ( const L of [ LG.main, LG.strut ] ) {

		const a = P( L.top[ 0 ], L.top[ 1 ] ), b = P( L.bot[ 0 ], L.bot[ 1 ] );
		fb.add( 'steel', createSweptTubeGeometry( { points: [ a, b ], width: L.w, depth: L.d, radius: 0.006, side: X } ) );

	}

	// a shallow channel down the face of the main leg (the real A-leg is a pressed channel)
	{

		const a = P( LG.main.top[ 0 ], LG.main.top[ 1 ] - 0.02 ), b = P( LG.main.bot[ 0 ], LG.main.bot[ 1 ] + 0.03 );
		const dir = b.clone().sub( a ).normalize(), nrm = new THREE.Vector3().crossVectors( dir, X ).normalize();
		for ( const sx of [ - 1, 1 ] ) for ( const sn of [ - 1, 1 ] ) fb.add( 'steel', obox( a.clone().add( b ).multiplyScalar( 0.5 ).add( V( sx * 0.02, 0, 0 ) ).addScaledVector( nrm, sn * LG.main.d / 2 ), X, dir, 0.005, a.distanceTo( b ), 0.003, 0.0012 ) );

	}

	fb.add( 'steel', G.createTubeGeometry( { width: CR.d, depth: CR.h, length: 2 * CR.cap[ 0 ], radius: 0.005, wall: 0.002 } ), alongAxis( P( CR.s, CR.y, - CR.cap[ 0 ] ), X, Z ) );
	for ( const sx of [ - 1, 1 ] ) {

		// wheel housing end caps
		fb.add( 'plastic', boxAt( sx * ( CR.cap[ 0 ] + CR.cap[ 1 ] ) / 2, 0.047, zs( CR.s + 0.004 ), CR.cap[ 1 ] - CR.cap[ 0 ], 0.074, CR.d + 0.014, 0.008 ) );
		const W = CR.wheel, wc = P( W.s, W.y, sx * W.x );
		fb.add( 'rubber', rev( [ [ 0.012, - W.w / 2 ], [ W.r - 0.005, - W.w / 2 ], [ W.r, - W.w / 2 + 0.005 ], [ W.r, W.w / 2 - 0.005 ], [ W.r - 0.005, W.w / 2 ], [ 0.012, W.w / 2 ] ], wc, X, null, { seg: 32, crease: 50 } ) );
		fb.add( 'metal', rev( [ [ 0.004, - W.w / 2 - 0.001 ], [ 0.0125, - W.w / 2 - 0.001 ], [ 0.0125, W.w / 2 + 0.001 ], [ 0.004, W.w / 2 + 0.001 ] ], wc, X, null, { seg: 20 } ) );
		fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.012, height: 0.005 } ), alongAxis( wc.clone().add( V( sx * ( CR.cap[ 1 ] - W.x + 0.0005 ), 0, 0 ) ), V( sx, 0, 0 ) ) );
		// rubber foot under the crossbar end
		fb.add( 'rubber', boxAt( sx * ( CR.foot[ 0 ] + CR.foot[ 1 ] ) / 2, ( CR.y - CR.h / 2 ) / 2, zs( CR.s ), CR.foot[ 1 ] - CR.foot[ 0 ], CR.y - CR.h / 2, CR.d - 0.008, 0.005 ) );
		// leg bolts
		screw( fb, 'hw', P( CR.s, CR.y, sx * 0.03 ).setZ( zs( CR.s - CR.d / 2 ) ), Z.clone().negate() );

	}

	// =================================================================================
	// chain guide sprocket bracket (beam top, behind the tower) + chain slot grommet
	// =================================================================================
	const CH = D.chain;
	const RS = CH.roller.s;
	const R0 = P( RS, beamTop( RS ) + 0.024 );
	const E = R0.clone().addScaledVector( Y, CH.roller.pitchR ); // where the chain leaves the sprocket
	{

		const cheek = roundPoly( [ [ zs( RS - 0.02 ), beamTop( RS - 0.02 ) - 0.003 ], [ zs( RS + 0.022 ), beamTop( RS + 0.022 ) - 0.003 ], [ zs( RS + 0.012 ), R0.y + 0.006 ], [ zs( RS ), R0.y + 0.012 ], [ zs( RS - 0.012 ), R0.y + 0.006 ] ], 0.006 );
		for ( const sx of [ - 1, 1 ] ) fb.add( 'plastic', plateZY( shapeOf( cheek ), 0.003, sx * 0.013 ) );
		fb.add( 'metal', cyl( 0.003, 0.034, 10 ), alongAxis( R0.clone().add( V( - 0.017, 0, 0 ) ), X ) );
		// rubber slot collar where the chain dives into the beam (dark opening on top)
		const gs = RS + 0.016, gy = beamTop( gs );
		fb.add( 'rubber', obox( P( gs, gy + 0.002 ), V( 0, BM.tan, 1 ), Y, 0.026, 0.006, 0.034, 0.0015 ) );

	}

	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	root.add( frame );

	// =================================================================================
	// moving parts
	// =================================================================================
	const meshesOf = ( bin, name, group ) => {

		for ( const m of bin.meshes( name, tags ) ) group.add( m );
		return group;

	};

	// ---- seat + carriage (built at the catch position; the group slides along Z) ----------------
	const SE = D.seat;
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	{

		const sb = new PartBin();
		const zc = zs( SE.catch );
		sb.add( 'seat', mouldedSeatGeometry( SE.W, SE.L ), new THREE.Matrix4().makeTranslation( 0, SE.bottom, zc ) );
		sb.add( 'frame', boxAt( 0, SE.bottom - 0.004, zc, 0.13, 0.008, 0.17, 0.002 ) );
		const ry = TR.top + SE.roller.r;
		for ( const sx of [ - 1, 1 ] ) {

			// cheek: a trapezoid hanger with round bosses carrying the roller axles at its corners
			const ch = roundPoly( [ [ zc - 0.085, SE.bottom - 0.002 ], [ zc + 0.085, SE.bottom - 0.002 ], [ zc + 0.03, 0.302 ], [ zc - 0.03, 0.302 ] ], 0.01 );
			sb.add( 'frame', plateZY( shapeOf( ch ), 0.006, sx * 0.061 ) );
			for ( const sz of [ - 1, 1 ] ) {

				// axle arm from the cheek out to the roller
				const za = zc + sz * SE.roller.dz;
				sb.add( 'frame', plateZY( shapeOf( roundPoly( sz > 0 ? [ [ zc + 0.05, ry - 0.008 ], [ za + 0.009, ry - 0.009 ], [ za + 0.009, ry + 0.009 ], [ zc + 0.07, SE.bottom - 0.002 ], [ zc + 0.05, SE.bottom - 0.002 ] ] : [ [ zc - 0.05, ry - 0.008 ], [ zc - 0.05, SE.bottom - 0.002 ], [ zc - 0.07, SE.bottom - 0.002 ], [ za - 0.009, ry + 0.009 ], [ za - 0.009, ry - 0.009 ] ], 0.006 ) ), 0.006, sx * 0.061 ) );
				sb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 0.011, height: 0.004, boreRadius: 0.003 } ), alongAxis( V( sx * 0.064, ry, zc + sz * SE.roller.dz ), V( sx, 0, 0 ) ) );
				// side guide roller under a tab from the cheek
				sb.add( 'frame', boxAt( sx * 0.051, 0.3075, zc + sz * 0.025, 0.016, 0.004, 0.022, 0.001 ) );
				sb.add( 'roller', cyl( 0.009, 0.012, 16, 0.0012 ), alongAxis( V( sx * 0.048, 0.3105, zc + sz * 0.025 ), Y ) );
				sb.add( 'metal', cyl( 0.0025, 0.02, 8 ), alongAxis( V( sx * 0.048, 0.303, zc + sz * 0.025 ), Y ) );

			}

		}

		for ( const sz of [ - 1, 1 ] ) {

			const c = V( 0, ry, zc + sz * SE.roller.dz );
			sb.add( 'roller', rev( [ [ 0.005, - SE.roller.len / 2 ], [ SE.roller.r - 0.002, - SE.roller.len / 2 ], [ SE.roller.r, - SE.roller.len / 2 + 0.002 ], [ SE.roller.r, SE.roller.len / 2 - 0.002 ], [ SE.roller.r - 0.002, SE.roller.len / 2 ], [ 0.005, SE.roller.len / 2 ] ], c, X, null, { seg: 32 } ) );
			sb.add( 'metal', cyl( 0.004, 0.128, 12 ), alongAxis( c.clone().add( V( - 0.064, 0, 0 ) ), X ) );
			// rubber seat stops on the carriage ends
			sb.add( 'rubber', boxAt( 0, SE.bottom - 0.0045, zc + sz * 0.074, 0.04, 0.007, 0.008, 0.002 ) );

		}

		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) screw( sb, 'hw', V( a * 0.045, SE.bottom - 0.008, zc + b * 0.07 ), Y.clone().negate(), 0.008 );
		meshesOf( sb, 'seat', seatGroup );

	}

	root.add( seatGroup );

	// ---- handle (origin = chain eye; +Z points along the chain, towards the sprocket) ------------
	const HD = D.handle;
	const handleGroup = new THREE.Group();
	handleGroup.name = 'handle';
	{

		const hb = new PartBin();
		// swivel eye + swivel body
		hb.add( 'metal', rev( [ [ 0.0055, - 0.0022 ], [ 0.0105, - 0.0022 ], [ 0.0105, 0.0022 ], [ 0.0055, 0.0022 ] ], V( 0, 0, 0.004 ), X, null, { seg: 20, crease: 60 } ) );
		hb.add( 'metal', cyl( 0.0055, 0.03, 16 ), alongAxis( V( 0, 0, - 0.034 ), Z ) );
		// moulded yoke (plate in the XZ plane, thickness along Y)
		const yoke = roundPoly( [ [ - 0.014, 0.022 ], [ 0.014, 0.022 ], [ 0.112, 0.064 ], [ 0.112, 0.084 ], [ - 0.112, 0.084 ], [ - 0.112, 0.064 ] ], 0.008 );
		hb.add( 'plastic', G.createPlateGeometry( shapeOf( yoke ), { thickness: 0.014, bevel: 0.003, bevelSegments: 2, curveSegments: 6 } ), basis( V( 0, 0, 0 ), X, Z.clone().negate(), Y ) );
		// moulded webbing on the yoke: edge ribs both faces, a boss round the swivel
		for ( const sy of [ - 1, 1 ] ) {

			for ( const sx of [ - 1, 1 ] ) {

				const a = V( sx * 0.014, sy * 0.0085, - 0.026 ), b = V( sx * 0.104, sy * 0.0085, - 0.066 );
				hb.add( 'plastic', obox( a.clone().lerp( b, 0.5 ), b.clone().sub( a ), Y, a.distanceTo( b ), 0.004, 0.005, 0.0015 ) );

			}

			hb.add( 'plastic', obox( V( 0, sy * 0.0085, - 0.076 ), X, Y, 0.2, 0.004, 0.005, 0.0015 ) );

		}

		hb.add( 'plastic', cyl( 0.013, 0.022, 20, 0.002 ), alongAxis( V( 0, - 0.011, - 0.03 ), Y ) );
		// bar: shallow V, ends a little up and back
		const H = HD.half;
		const bar = [ V( - H, 0.012, - 0.09 ), V( - 0.12, 0, - 0.074 ), V( 0.12, 0, - 0.074 ), V( H, 0.012, - 0.09 ) ];
		addRoundBar( hb, 'frame', bar, { radius: 0.0105, bend: 0.05, caps: { start: false, end: false }, radial: 20 } );
		for ( const [ i0, i1 ] of [ [ 1, 0 ], [ 2, 3 ] ] ) {

			const a = bar[ i0 ].clone().lerp( bar[ i1 ], 0.1 ), b = bar[ i1 ].clone();
			addRoundBar( hb, 'grip', [ a, b ], { radius: 0.0165, caps: { start: false, end: true }, capKey: 'grip', radial: 24 } );
			const dir = b.clone().sub( a ).normalize();
			hb.add( 'grip', rev( [ [ 0.011, 0 ], [ 0.0205, 0 ], [ 0.0205, 0.004 ], [ 0.0168, 0.012 ], [ 0.011, 0.012 ] ], a.clone().addScaledVector( dir, - 0.006 ), dir, null, { seg: 24 } ) );

		}

		meshesOf( hb, 'handle', handleGroup );

	}

	root.add( handleGroup );

	// ---- chain (instanced links) -----------------------------------------------------------------
	const chainGroup = new THREE.Group();
	chainGroup.name = 'chain';
	const pitch = CH.pitch;
	const NWRAP = 2; // links wrapped over the guide sprocket (50..100 deg) before the chain enters the beam
	const maxLen = ( () => {

		let m = 0;
		for ( const spm of [ 16, 36 ] ) for ( let i = 0; i <= 200; i ++ ) {

			const ps = strokePose( i / 200, spm );
			m = Math.max( m, Math.hypot( ps.handle[ 0 ] - RS, ps.handle[ 1 ] - E.y ) );

		}

		return m + 0.05;

	} )();
	const maxLinks = Math.ceil( maxLen / pitch ) + 4;
	const links = {};
	for ( const kind of [ 'inner', 'outer' ] ) {

		const im = new THREE.InstancedMesh( chainLinkGeometry( pitch, kind ), undefined, Math.ceil( maxLinks / 2 ) + 1 );
		im.name = `chain ${kind} links`;
		finishTag( im, 'chain', { seed: kind === 'inner' ? 17 : 20 } );
		im.frustumCulled = false;
		chainGroup.add( im );
		links[ kind ] = im;

	}

	root.add( chainGroup );

	// ---- guide sprocket (turns with the chain) ---------------------------------------------------
	const sprocket = new THREE.Group();
	sprocket.name = 'chain-roller';
	sprocket.position.copy( R0 );
	{

		const sp = new PartBin();
		sp.add( 'metal', rev( [ [ 0.003, - 0.0045 ], [ CH.roller.r, - 0.0045 ], [ CH.roller.r, 0.0045 ], [ 0.003, 0.0045 ] ], V(), X, null, { seg: 24 } ) );
		for ( let k = 0; k < 10; k ++ ) {

			const a = k * Math.PI / 5;
			sp.add( 'metal', obox( V( 0, Math.cos( a ), Math.sin( a ) ).multiplyScalar( CH.roller.r + 0.0012 ), X, V( 0, Math.cos( a ), Math.sin( a ) ), 0.0075, 0.004, 0.0035, 0.0008, 1 ) );

		}

		for ( const sx of [ - 1, 1 ] ) sp.add( 'metal', rev( [ [ 0.003, 0 ], [ 0.0105, 0 ], [ 0.0105, 0.0012 ], [ 0.003, 0.0012 ] ], V( sx * 0.0058, 0, 0 ), V( sx, 0, 0 ), null, { seg: 20 } ) );
		meshesOf( sp, 'chain-roller', sprocket );

	}

	root.add( sprocket );

	// ---- flywheel fan (inside the housing) ----------------------------------------------------
	const fly = new THREE.Group();
	fly.name = 'flywheel';
	fly.position.copy( C );
	{

		const fw = new PartBin();
		fw.add( 'fan', rev( [ [ 0.02, 0.035 ], [ 0.212, 0.035 ], [ 0.212, 0.039 ], [ 0.02, 0.039 ] ], V(), AX, Z, { seg: 64 } ) );
		fw.add( 'fan', rev( [ [ 0.006, 0.034 ], [ 0.03, 0.034 ], [ 0.032, 0.04 ], [ 0.032, 0.13 ], [ 0.026, 0.14 ], [ 0.006, 0.14 ] ], V(), AX, Z, { seg: 32 } ) );
		for ( let k = 0; k < 10; k ++ ) {

			const th = k * 36;
			const rd = V( 0, Math.cos( th * D2R ), Math.sin( th * D2R ) ), td = V( 0, - Math.sin( th * D2R ), Math.cos( th * D2R ) );
			const g = obox( rd.clone().multiplyScalar( 0.1265 ).addScaledVector( AX, 0.0815 ), td, rd, 0.0035, 0.167, 0.083, 0.001, 1 );
			g.applyMatrix4( new THREE.Matrix4().makeTranslation( - rd.x * 0.1265 - AX.x * 0.0815, - rd.y * 0.1265, - rd.z * 0.1265 ) );
			g.applyMatrix4( new THREE.Matrix4().makeRotationAxis( rd, 14 * D2R ) );
			g.applyMatrix4( new THREE.Matrix4().makeTranslation( rd.x * 0.1265 + AX.x * 0.0815, rd.y * 0.1265, rd.z * 0.1265 ) );
			fw.add( 'vane', g );

		}

		fw.add( 'metal', G.createHexNutGeometry( { acrossFlats: 0.019, height: 0.009, boreRadius: 0.005 } ), alongAxis( V( - 0.139, 0, 0 ), AX ) );
		meshesOf( fw, 'flywheel', fly );

	}

	root.add( fly );
	// speed-dependent spin blur of the 10 vanes (the fan turns 12 times per stroke: it would strobe)
	const spin = createSpinBlur( { frame: fly, sources: [ fly.getObjectByName( 'flywheel (vane)' ) ], order: 10, tag: [ 'housing', { seed: 105, params: tags.fan[ 1 ].params } ], name: 'flywheel spin-blur', axis: 'x' } );

	// ---- damper lever (turns about the axle over the ribbed scale) -----------------------------------
	const damperGroup = new THREE.Group();
	damperGroup.name = 'damper';
	damperGroup.position.copy( C );
	{

		const db = new PartBin();
		// built at theta = -90 (pointing to the rear): rd = -Z, td = +Y, axial = -X; local to C
		const rd = V( 0, 0, - 1 ), td = V( 0, 1, 0 );
		const lever = shapeOf( roundPoly( [ [ - 0.017, 0.184 ], [ 0.017, 0.184 ], [ 0.0115, 0.263 ], [ - 0.0115, 0.263 ] ], 0.004 ) );
		db.add( 'plastic', G.createPlateGeometry( lever, { thickness: 0.014, bevel: 0.003, bevelSegments: 2, curveSegments: 6 } ), basis( AX.clone().multiplyScalar( 0.2 + 0.007 ), td, rd, AX ) );
		// finger ridge across the lever tip
		db.add( 'plastic', obox( rd.clone().multiplyScalar( 0.252 ).addScaledVector( AX, 0.2155 ), td, rd, 0.024, 0.006, 0.006, 0.002 ) );
		// pointer notch over the scale
		db.add( 'plastic', obox( rd.clone().multiplyScalar( 0.2 ).addScaledVector( AX, 0.2145 ), td, rd, 0.003, 0.018, 0.003, 0.0008 ) );
		meshesOf( db, 'damper', damperGroup );

	}

	root.add( damperGroup );

	// ---- monitor (tilts about the head pivot) -----------------------------------------------------
	const monitor = new THREE.Group();
	monitor.name = 'monitor';
	monitor.position.copy( P2 );
	{

		const mb = new PartBin();
		mb.add( 'plastic', obox( V( 0, 0.006, 0.008 ), X, Y, 0.05, 0.03, 0.034, 0.006 ) ); // bracket block on the pivot
		mb.add( 'metal', cyl( 0.009, 0.056, 16 ), alongAxis( V( - 0.028, 0, 0 ), X ) );
		for ( const sx of [ - 1, 1 ] ) mb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.014, height: 0.006 } ), alongAxis( V( sx * 0.028, 0, 0 ), V( sx, 0, 0 ) ) );
		const cy = 0.1, cz = 0.006;
		mb.add( 'plastic', G.createBevelBoxGeometry( { width: 0.162, height: 0.166, depth: 0.03, radius: 0.008 } ).translate( 0, cy, cz ) );
		// screen glass (no text) on the user side (-Z), buttons on the user's right (-X) and below
		mb.add( 'screen', G.createPlateGeometry( shapeOf( rrectPath( 0, 0, 0.104, 0.096, 0.004, THREE.Shape ).getPoints( 3 ).map( ( q ) => [ q.x, q.y ] ) ), { thickness: 0.0016, bevel: 0.0005, bevelSegments: 1 } ), new THREE.Matrix4().makeTranslation( 0.01, cy + 0.02, cz - 0.015 - 0.0004 ) );
		mb.add( 'plastic', G.createPlateGeometry( shapeOf( rrectPath( 0, 0, 0.115, 0.107, 0.006, THREE.Shape ).getPoints( 3 ).map( ( q ) => [ q.x, q.y ] ), [ rrectPath( 0, 0, 0.105, 0.097, 0.004 ) ] ), { thickness: 0.0022, bevel: 0.0006, bevelSegments: 1 } ), new THREE.Matrix4().makeTranslation( 0.01, cy + 0.02, cz - 0.015 - 0.0008 ) );
		for ( let k = 0; k < 5; k ++ ) mb.add( 'button', G.createBevelBoxGeometry( { width: 0.011, height: 0.0075, depth: 0.004, radius: 0.0015, segments: 2 } ).translate( - 0.062, cy + 0.056 - k * 0.018, cz - 0.016 ) );
		for ( let k = - 1; k <= 1; k ++ ) mb.add( 'button', G.createBevelBoxGeometry( { width: 0.019, height: 0.008, depth: 0.004, radius: 0.0018, segments: 2 } ).translate( 0.01 + k * 0.036, cy - 0.062, cz - 0.016 ) );
		// battery / electronics box on the back
		mb.add( 'plastic', G.createBevelBoxGeometry( { width: 0.11, height: 0.1, depth: 0.032, radius: 0.006 } ).translate( 0, cy - 0.012, cz + 0.03 ) );
		for ( const sx of [ - 1, 1 ] ) screw( mb, 'hw', V( sx * 0.042, cy - 0.048, cz + 0.046 ), Z, 0.006 );
		meshesOf( mb, 'monitor', monitor );

	}

	root.add( monitor );

	root.traverse( ( m ) => {

		if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

	} );

	// =================================================================================
	// live state
	// =================================================================================
	const st = { stroke: 0, strokeRate: 24, damper: 5, monitorTilt: 5, spinBlur: 'auto', moving: false };
	// flywheel speed (turns / s) at a phase: d(flyTurns)/d(phase) x strokes per second (pure)
	const flySpeed = ( ph, spm ) => {

		const h = 1e-4;
		const f = ( x ) => strokePose( x - Math.floor( x ), spm ).flyTurns + Math.floor( x ) * D.fly.turns;
		return ( ( f( ph + h ) - f( ph - h ) ) / ( 2 * h ) ) * ( spm / 60 );

	};
	// spin blur: 'auto' engages once the stroke or rate is changed live; a still keeps crisp vanes
	const spinUpdate = () => spin.update( flySpeed( st.stroke, st.strokeRate ), st.spinBlur === 'on' || ( st.spinBlur === 'auto' && st.moving ) );
	const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), one = V( 1, 1, 1 );
	const bx = V(), by = V();
	const L0 = Math.hypot( HD.catch[ 0 ] - RS, HD.catch[ 1 ] - E.y ); // chain length at the catch (sprocket angle 0)
	let chainInfo = { length: 0, links: 0 };

	const placeChain = ( eye, d ) => {

		// first link starts at the swivel eye; links lie along d up to the sprocket
		// then wraps over the top of the guide sprocket (NWRAP links) and dives into the beam slot
		const A = eye.clone().addScaledVector( d, 0.0105 );
		const len = A.distanceTo( E );
		const pR = CH.roller.pitchR;
		const n = Math.max( 0, Math.min( maxLinks, Math.floor( len / pitch + 0.5 ) + NWRAP ) );
		by.crossVectors( d, X ).normalize();
		bx.copy( X );
		tmpM.makeBasis( bx, by, d );
		tmpQ.setFromRotationMatrix( tmpM );
		const qArc = new THREE.Quaternion(), tg = V(), up = V(), c = V();
		let ni = 0, no = 0, nS = 0;
		for ( let k = 0; k < n; k ++ ) {

			const dist = pitch * ( k + 0.5 );
			if ( dist <= len ) {

				c.copy( A ).addScaledVector( d, dist );
				tmpM.compose( c, tmpQ, one );
				nS ++;

			} else {

				const a = ( dist - len ) / pR;
				c.set( 0, Math.cos( a ), Math.sin( a ) ).multiplyScalar( pR ).add( R0 );
				tg.set( 0, - Math.sin( a ), Math.cos( a ) );
				up.crossVectors( tg, X ).normalize();
				qArc.setFromRotationMatrix( tmpM.makeBasis( X, up, tg ) );
				tmpM.compose( c, qArc, one );

			}

			if ( k % 2 === 0 ) links.inner.setMatrixAt( ni ++, tmpM );
			else links.outer.setMatrixAt( no ++, tmpM );

		}

		links.inner.count = ni;
		links.outer.count = no;
		links.inner.instanceMatrix.needsUpdate = true;
		links.outer.instanceMatrix.needsUpdate = true;
		chainInfo = { length: len, links: n, straight: nS, wrapped: n - nS, start: A.clone(), end: A.clone().addScaledVector( d, pitch * nS ), dir: d.clone(), sprocket: R0.clone(), pitchR: pR };

	};

	const report = ( ps ) => {

		root.userData.state = {
			stroke: st.stroke, strokeRate: st.strokeRate, damper: st.damper, monitorTilt: st.monitorTilt,
			phase: ps.drive ? 'drive' : 'recovery', driveFraction: ps.D, seatU: ps.seatU, handleU: ps.handleU,
			seatS: ps.seatS, seatZ: zs( ps.seatS ), handle: { s: ps.handle[ 0 ], y: ps.handle[ 1 ], pitch: handleGroup.rotation.x / D2R },
			chainLength: chainInfo.length, chainLinks: chainInfo.links,
			flywheelTurns: ps.flyTurns, flywheelAngle: fly.rotation.x, sprocketAngle: sprocket.rotation.x,
			damperAngle: D.damper.min + ( st.damper - 1 ) / 9 * ( D.damper.max - D.damper.min ),
			spin: { mode: st.spinBlur, engaged: st.moving, ...spin.state },
		};
		return root.userData.state;

	};

	const wrap = ( x ) => {

		const v = Number( x );
		if ( ! Number.isFinite( v ) ) return 0;
		return v - Math.floor( v );

	};

	const applyStroke = () => {

		const ps = strokePose( st.stroke, st.strokeRate );
		seatGroup.position.set( 0, 0, ps.seatS - SE.catch );
		const eye = P( ps.handle[ 0 ], ps.handle[ 1 ] );
		const d = E.clone().sub( eye ).normalize();
		handleGroup.position.copy( eye );
		handleGroup.rotation.set( Math.atan2( - d.y, d.z ), 0, 0 );
		placeChain( eye, d );
		// flywheel: integer turns per stroke -> wrap to [0, 2pi) so pose(1) == pose(0) exactly
		fly.rotation.x = ( ps.flyTurns % 1 ) * Math.PI * 2;
		sprocket.rotation.x = - ( E.distanceTo( eye ) - L0 ) / CH.roller.pitchR;
		spinUpdate();
		return report( ps );

	};

	root.userData.setStroke = ( p ) => {

		const w = wrap( p );
		if ( w !== st.stroke ) st.moving = true;
		st.stroke = w;
		return applyStroke();

	};

	root.userData.setStrokeRate = ( spm ) => {

		const v = Number( spm );
		const r = Number.isFinite( v ) ? Math.min( 40, Math.max( 10, v ) ) : 24;
		if ( r !== st.strokeRate ) st.moving = true;
		st.strokeRate = r;
		return applyStroke();

	};

	root.userData.setDamper = ( dv ) => {

		const v = Number( dv );
		st.damper = Number.isFinite( v ) ? Math.min( 10, Math.max( 1, v ) ) : 5;
		const th = D.damper.min + ( st.damper - 1 ) / 9 * ( D.damper.max - D.damper.min );
		damperGroup.rotation.x = ( th + 90 ) * D2R;
		return applyStroke();

	};

	root.userData.setMonitorTilt = ( deg ) => {

		const v = Number( deg );
		st.monitorTilt = Number.isFinite( v ) ? Math.min( 30, Math.max( - 15, v ) ) : 5;
		monitor.rotation.x = st.monitorTilt * D2R;
		return applyStroke();

	};

	root.userData.strokePose = ( phase, spm = st.strokeRate ) => strokePose( phase, spm );
	root.userData.flywheelSpeed = ( phase = st.stroke, spm = st.strokeRate ) => flySpeed( phase, spm );
	root.userData.spinBlur = spin;
	root.userData.setSpinBlur = ( mode ) => {

		st.spinBlur = mode === true || mode === 'on' ? 'on' : mode === false || mode === 'off' ? 'off' : 'auto';
		return applyStroke();

	};
	root.userData.chainExit = E.clone();
	root.userData.chain = () => ( { ...chainInfo } );
	root.userData.parts = { frame, seat: seatGroup, handle: handleGroup, chain: chainGroup, links, sprocket, flywheel: fly, damper: damperGroup, monitor };
	root.userData.dims = D;
	root.userData.options = { ...o };

	st.strokeRate = Number.isFinite( Number( o.strokeRate ) ) ? Math.min( 40, Math.max( 10, Number( o.strokeRate ) ) ) : 24;
	st.stroke = wrap( o.stroke );
	st.spinBlur = o.spinBlur === true || o.spinBlur === 'on' ? 'on' : o.spinBlur === false || o.spinBlur === 'off' ? 'off' : 'auto';
	root.userData.setMonitorTilt( o.monitorTilt );
	root.userData.setDamper( o.damper );
	st.moving = false; // the build itself is not motion
	applyStroke();

	return initFinish( root, meta, options.finish );

}
