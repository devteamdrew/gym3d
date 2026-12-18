// Revolving-staircase stair climber (stepmill), in the style of a commercial stair climber.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the landing plates, the climber faces -Z towards the
// console and climbs UP the stairs, which rise towards the rear; Y up, metres):
//   HOUSINGS    two solid side shrouds (x = +-0.284 .. +-0.432) with a sloped top edge tangent to the
//               round rear-top, raised sprocket-cover rings + discs and capsule bands on the outer
//               faces, base skirts below them, base rails, front levelling feet, rear transport wheels.
//   STAIRCASE   9 identical steps on one chain loop (2 sprockets, 12 teeth, 6 chain links per step):
//               straight incline at 40 deg (3.5 step pitches) -> half turn round the bottom sprocket
//               -> straight return under the incline -> half turn round the top sprocket. The steps
//               stay HORIZONTAL everywhere (each one rides the chain on a pin and a trailing roller, a
//               paternoster), so the visible staircase slides down and a new step slides out from under
//               the top hood. Loop length = 9 pitches exactly, so phase 1 == phase 0 (seamless).
//               One step = cast body (tread plate, nosing beam, riser at the back, side cheeks) +
//               ribbed rubber tread with crenellated nosing cleats + 4 guide rollers. Instanced.
//   ENCLOSURE   bottom: comb plate (teeth) on a dotted rubber kick panel (the steps slide under the
//               comb), base pan; top: hood with a toothed lip (the steps come out from under it),
//               rear panel with a U transport handle and a power-inlet box.
//   LANDING     two fixed plates in front of the housings, ribbed rubber tops, red trim.
//   RAILS       per side a leaning post on the housing top, a long top bar descending forward into a
//               big grab loop that returns into the post, a rear bend down to the console hub, an
//               upright horn; chrome contact-grip sleeves; a red stop button on the right rail.
//   CONSOLE     mast on the hood, rail hub, two cup holders, tilting neck, 16 in-class console with a
//               blank glossy screen, a 20-segment level LED bar, raised keys and a red stop button.
//
// Live (no rebuild): userData.setStairPhase( p ) (0..1 = one step pitch of chain travel; periodic),
// userData.setStepRate( spm ) (24..162; lights the level LEDs, the viewer's loop rate key).
// userData.state = { phase, stepRate, level }; userData.kin = { noseAt, poseOf, ... } (the chain
// kinematics the gates use); userData.obstacles = fixed parts that bridge the stair channel.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { PartBin } from '../_shared/linear-carriage.js';
import { createSweptTubeGeometry } from '../_shared/swept-tube.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/** Real-world dimensions (metres), design frame: bottom chain-path centre at z = 0 (shifted by Z0). */
export const DIM = ( () => {

	const step = { rise: 8 * I, depth: 10 * I, width: 22 * I, theta: 40 * D2R };
	step.run = step.rise / Math.tan( step.theta );
	step.pitch = step.rise / Math.sin( step.theta );
	step.sin = Math.sin( step.theta );
	step.cos = Math.cos( step.theta );
	// step local frame: origin = nose (top front edge of the tread), +Z forward, +Y up
	step.riserTop = step.rise - 0.036; // riser stops 4 mm under the next step's nosing beam
	step.riserT = 0.007;
	step.yMin = - 0.058; // side cheeks / guide rollers
	step.xHalf = step.width / 2;
	// chain loop: 2 half turns of radius R (pitch / pi => each half turn is one step pitch) and 2
	// straight runs; 9 steps; sprockets 12 teeth, 6 chain links per step (one step = half a turn)
	const loop = { n: 9, teeth: 12, links: 6 };
	loop.R = step.pitch / Math.PI;
	loop.D = ( loop.n - 2 ) * step.pitch / 2;
	loop.length = loop.n * step.pitch;
	loop.chainPitch = step.pitch / loop.links;
	const base = { y: 0.035, panY0: 0.02 };
	const Cb = { z: 0, y: 0.199 }; // bottom path centre (nose path)
	const Tbot = { z: Cb.z + loop.R * step.sin, y: Cb.y + loop.R * step.cos };
	const Ttop = { z: Tbot.z - loop.D * step.cos, y: Tbot.y + loop.D * step.sin };
	const Ct = { z: Ttop.z - loop.R * step.sin, y: Ttop.y - loop.R * step.cos };
	loop.Cb = Cb; loop.Ct = Ct; loop.Tbot = Tbot; loop.Ttop = Ttop;
	loop.sprocketLift = 0.04; // sprockets sit 40 mm above the nose path centres (steps hang on brackets)
	const channel = { x: 0.284 }; // skirt (housing inner face)
	// side shroud = slanted capsule: round ends on the two sprocket covers (measured centres)
	const housing = { xOut: 0.4095, front: 0.13, bottom: 0.115, low: { z: - 0.095, y: 0.335, r: 0.237 }, rTop: 0.262, top: { z: - 0.985, y: 1.03 }, rim: 0.036, boxInset: 0.022, rearZ: - 1.212, bevel: 0.022,
		covers: [ { ro: 0.198, ri: 0.142 }, { ro: 0.222, ri: 0.152 } ] };
	// bottom: comb plate + kick panel (steps slide under the comb teeth)
	const comb = { zTeeth: 0.050, zLip: 0.062, zFront: 0.124, yTop: 0.309, yBot: 0.297, teethBot: 0.299 };
	const kick = { z0: 0.112, z1: 0.124, y0: base.y, y1: comb.yBot };
	// top hood: outer arc (round rear-top), toothed lip, underside clear of the riser envelope
	const hood = { cz: housing.top.z, cy: housing.top.y, r: 0.248, lipZ: - 0.93, lipY: 1.16, lipT: 0.02, x: 0.30 };
	hood.ez = Ct.z - ( step.depth - step.riserT / 2 );
	hood.ey = Ct.y + step.riserTop;
	hood.er = loop.R + 0.0135;
	hood.underY = hood.ey + hood.er;
	const rear = { zTop: - 1.236, zBot: - 1.196, yTop: housing.top.y, t: 0.022 };
	const landing = { x0: 0.300, x1: housing.xOut, z0: 0.138, z1: 0.27, top: 0.26, t: 0.04 };
	const rail = { x: 0.35, r: 0.024, postW: 0.042, postD: 0.064, postBaseZ: - 0.40, J: [ - 0.29, 1.56 ], K1: [ - 0.03, 1.485 ], K2: [ - 0.03, 1.239 ], R1: [ 0.32, - 0.78, 1.70 ], hub: [ 0.11, - 0.975, 1.545 ] };
	const mast = { z0: - 1.005, y0: 1.24, z1: - 0.975, y1: 1.66, r: 0.045, hubR: 0.05, hubHalf: 0.125 };
	const consoleD = { w: 0.43, h: 0.34, t: 0.065, tilt: 46, B: [ - 0.90, 2.007 - 0.34 * Math.cos( 46 * D2R ) ] };
	const overall = { height: 79 * I, width: 34 * I, depth: 58 * I };
	return { step, loop, base, channel, housing, comb, kick, hood, rear, landing, rail, mast, console: consoleD, overall };

} )();

export const DEFAULTS = { stepRate: 60, stairPhase: 0, wear: 0.05 };
const RATE = { min: 24, max: 162, levels: 20 };
export const levelOf = ( spm ) => Math.max( 1, Math.min( RATE.levels, 1 + Math.round( ( RATE.levels - 1 ) * ( spm - RATE.min ) / ( RATE.max - RATE.min ) ) ) );

// ------------------------------------------------------------------------------------------------
// chain kinematics (design frame): arc length s along the loop from the top tangent point, in the
// direction of travel (down the incline). Returns the nose [z, y] of a step whose pin is at s.
const S = DIM.step, L = DIM.loop;
export function noseAt( s ) {

	const { R, D, Cb, Ct, Ttop } = L;
	const p = S.pitch;
	s = ( ( s % L.length ) + L.length ) % L.length;
	if ( s < D ) return [ Ttop.z + s * S.cos, Ttop.y - s * S.sin ];
	s -= D;
	if ( s < p ) {

		const f = S.theta + s / R;
		return [ Cb.z + R * Math.sin( f ), Cb.y + R * Math.cos( f ) ];

	}

	s -= p;
	if ( s < D ) return [ Cb.z - R * S.sin - s * S.cos, Cb.y - R * S.cos + s * S.sin ];
	s -= D;
	const f = Math.PI + S.theta + s / R;
	return [ Ct.z + R * Math.sin( f ), Ct.y + R * Math.cos( f ) ];

}

/** Which part of the loop a pin at s is on: 'incline' | 'bottom' | 'return' | 'top'. */
export function segmentAt( s ) {

	s = ( ( s % L.length ) + L.length ) % L.length;
	if ( s < L.D ) return 'incline';
	if ( s < L.D + S.pitch ) return 'bottom';
	if ( s < 2 * L.D + S.pitch ) return 'return';
	return 'top';

}

// ------------------------------------------------------------------------------------------------
// geometry helpers
const XEXT = new THREE.Matrix4().makeBasis( V( 0, 0, 1 ), V( 0, 1, 0 ), V( - 1, 0, 0 ) ); // shape (u=z, v=y), thickness -> x

function polyShape( pts ) {

	const s = new THREE.Shape();
	pts.forEach( ( [ a, b ], i ) => ( i ? s.lineTo( a, b ) : s.moveTo( a, b ) ) );
	s.closePath();
	return s;

}

/** A (z, y) outline extruded across x0..x1 with rounded edges. */
function prismX( shapeOrPts, x0, x1, bevel = 0.002, o = {} ) {

	const shape = Array.isArray( shapeOrPts ) ? polyShape( shapeOrPts ) : shapeOrPts;
	const t = Math.abs( x1 - x0 );
	const g = G.createPlateGeometry( shape, { thickness: t, bevel: Math.min( bevel, t * 0.45 ), bevelSegments: o.seg ?? 3, curveSegments: o.curve ?? 24, creaseAngle: o.crease ?? 35 } );
	g.applyMatrix4( XEXT );
	g.translate( ( x0 + x1 ) / 2, 0, 0 );
	return g;

}

/** 2D polyline with rounded corners (per-corner radius); returns points incl. the end points. */
function fillet2( corners, radii, seg = 8 ) {

	const out = [ corners[ 0 ].slice() ];
	for ( let i = 1; i < corners.length - 1; i ++ ) {

		const p = corners[ i ], r = radii[ i ] ?? 0;
		if ( r <= 0 ) {

			out.push( p.slice() );
			continue;

		}

		const a = [ corners[ i - 1 ][ 0 ] - p[ 0 ], corners[ i - 1 ][ 1 ] - p[ 1 ] ], b = [ corners[ i + 1 ][ 0 ] - p[ 0 ], corners[ i + 1 ][ 1 ] - p[ 1 ] ];
		const la = Math.hypot( ...a ), lb = Math.hypot( ...b );
		a[ 0 ] /= la; a[ 1 ] /= la; b[ 0 ] /= lb; b[ 1 ] /= lb;
		const ang = Math.acos( THREE.MathUtils.clamp( a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ], - 1, 1 ) );
		const tl = Math.min( r / Math.tan( ang / 2 ), la * 0.49, lb * 0.49 );
		const rr = tl * Math.tan( ang / 2 );
		const bis = [ a[ 0 ] + b[ 0 ], a[ 1 ] + b[ 1 ] ];
		const lbis = Math.hypot( ...bis );
		const c = [ p[ 0 ] + bis[ 0 ] / lbis * rr / Math.sin( ang / 2 ), p[ 1 ] + bis[ 1 ] / lbis * rr / Math.sin( ang / 2 ) ];
		const p0 = [ p[ 0 ] + a[ 0 ] * tl, p[ 1 ] + a[ 1 ] * tl ], p1 = [ p[ 0 ] + b[ 0 ] * tl, p[ 1 ] + b[ 1 ] * tl ];
		let a0 = Math.atan2( p0[ 1 ] - c[ 1 ], p0[ 0 ] - c[ 0 ] ), a1 = Math.atan2( p1[ 1 ] - c[ 1 ], p1[ 0 ] - c[ 0 ] );
		let da = a1 - a0;
		while ( da > Math.PI ) da -= 2 * Math.PI;
		while ( da < - Math.PI ) da += 2 * Math.PI;
		for ( let k = 0; k <= seg; k ++ ) out.push( [ c[ 0 ] + rr * Math.cos( a0 + da * k / seg ), c[ 1 ] + rr * Math.sin( a0 + da * k / seg ) ] );

	}

	out.push( corners[ corners.length - 1 ].slice() );
	return out;

}

/** 3D polyline with rounded corners (per-corner radius). */
function fillet3( corners, radii, seg = 12 ) {

	const out = [ corners[ 0 ].clone() ];
	for ( let i = 1; i < corners.length - 1; i ++ ) {

		const p = corners[ i ], r = radii[ i ] ?? 0;
		const a = corners[ i - 1 ].clone().sub( p ), b = corners[ i + 1 ].clone().sub( p );
		const la = a.length(), lb = b.length();
		a.normalize(); b.normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		if ( r <= 0 || Math.PI - ang < 1e-4 ) {

			out.push( p.clone() );
			continue;

		}

		const tl = Math.min( r / Math.tan( ang / 2 ), la * 0.49, lb * 0.49 );
		const rr = tl * Math.tan( ang / 2 );
		const turn = Math.PI - ang;
		const p0 = p.clone().addScaledVector( a, tl ), p1 = p.clone().addScaledVector( b, tl );
		const c = p.clone().addScaledVector( a.clone().add( b ).normalize(), rr / Math.sin( ang / 2 ) );
		const v0 = p0.clone().sub( c ), v1 = p1.clone().sub( c );
		for ( let k = 0; k <= seg; k ++ ) {

			const t = k / seg;
			const s0 = Math.sin( ( 1 - t ) * turn ) / Math.sin( turn ), s1 = Math.sin( t * turn ) / Math.sin( turn );
			out.push( c.clone().addScaledVector( v0, s0 ).addScaledVector( v1, s1 ) );

		}

	}

	out.push( corners[ corners.length - 1 ].clone() );
	return out;

}

/** Insert points so no segment is longer than maxLen (smooth shading along long straights). */
function densify( pts, maxLen = 0.06 ) {

	const out = [ pts[ 0 ].clone() ];
	for ( let i = 1; i < pts.length; i ++ ) {

		const n = Math.max( 1, Math.ceil( pts[ i ].distanceTo( pts[ i - 1 ] ) / maxLen ) );
		for ( let k = 1; k <= n; k ++ ) out.push( pts[ i - 1 ].clone().lerp( pts[ i ], k / n ) );

	}

	return out;

}

/** Round tube swept along a polyline (rotation-minimising frames), optional flat or domed ends. */
function roundTube( pts, r, o = {} ) {

	const seg = o.radial ?? 20;
	const b = new G.MeshBuilder();
	const N = pts.length;
	const T = pts.map( ( p, i ) => pts[ Math.min( N - 1, i + 1 ) ].clone().sub( pts[ Math.max( 0, i - 1 ) ] ).normalize() );
	let n = Math.abs( T[ 0 ].y ) < 0.9 ? V( 0, 1, 0 ) : V( 1, 0, 0 );
	n.addScaledVector( T[ 0 ], - n.dot( T[ 0 ] ) ).normalize();
	const rows = [];
	let along = 0;
	for ( let i = 0; i < N; i ++ ) {

		if ( i > 0 ) {

			n.applyQuaternion( new THREE.Quaternion().setFromUnitVectors( T[ i - 1 ], T[ i ] ) );
			n.addScaledVector( T[ i ], - n.dot( T[ i ] ) ).normalize();
			along += pts[ i ].distanceTo( pts[ i - 1 ] );

		}

		const bn = new THREE.Vector3().crossVectors( T[ i ], n );
		const row = [];
		for ( let k = 0; k <= seg; k ++ ) {

			const a = ( k / seg ) * Math.PI * 2;
			const d = n.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( bn, Math.sin( a ) );
			row.push( b.vertex( pts[ i ].clone().addScaledVector( d, r ), d, along, a * r ) );

		}

		rows.push( { row, n: n.clone(), bn } );

	}

	for ( let i = 0; i < N - 1; i ++ ) b.strip( rows[ i ].row, rows[ i + 1 ].row );
	const cap = ( i, sign, dome ) => {

		const t = T[ i ].clone().multiplyScalar( sign ), { n: nn, bn } = rows[ i ];
		if ( dome ) {

			const rings = 5;
			let prev = rows[ i ].row.map( ( _, k ) => k ).map( ( k ) => {

				const a = ( k / seg ) * Math.PI * 2;
				const d = nn.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( bn, Math.sin( a ) );
				return b.vertex( pts[ i ].clone().addScaledVector( d, r ), d, 0, 0 );

			} );
			for ( let j = 1; j <= rings; j ++ ) {

				const ph = ( j / rings ) * Math.PI / 2;
				const cur = [];
				for ( let k = 0; k <= seg; k ++ ) {

					const a = ( k / seg ) * Math.PI * 2;
					const d = nn.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( bn, Math.sin( a ) );
					const dir = d.clone().multiplyScalar( Math.cos( ph ) ).addScaledVector( t, Math.sin( ph ) );
					cur.push( b.vertex( pts[ i ].clone().addScaledVector( d, r * Math.cos( ph ) ).addScaledVector( t, r * Math.sin( ph ) * ( o.domeK ?? 0.8 ) ), dir, 0, 0 ) );

				}

				b.strip( prev, cur );
				prev = cur;

			}

			return;

		}

		const c = b.vertex( pts[ i ], t, 0, 0 );
		const ring = [];
		for ( let k = 0; k <= seg; k ++ ) {

			const a = ( k / seg ) * Math.PI * 2;
			const d = nn.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( bn, Math.sin( a ) );
			ring.push( b.vertex( pts[ i ].clone().addScaledVector( d, r ), t, Math.cos( a ) * r, Math.sin( a ) * r ) );

		}

		for ( let k = 0; k < seg; k ++ ) b.tri( c, ring[ k ], ring[ k + 1 ] );

	};

	if ( o.capStart ) cap( 0, - 1, o.capStart === 'dome' );
	if ( o.capEnd ) cap( N - 1, 1, o.capEnd === 'dome' );
	return b.build( 'round-tube' );

}

/** Matrix standing a +Y-built part on p with +Y along dir. */
function onAxis( p, dir, spin = 0 ) {

	const y = dir.clone().normalize();
	const ref = Math.abs( y.x ) > 0.9 ? V( 0, 1, 0 ) : V( 1, 0, 0 );
	const x = ref.clone().addScaledVector( y, - ref.dot( y ) ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y );
	const m = new THREE.Matrix4().makeBasis( x, y, z ).setPosition( p );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

const cyl = ( r, h, o = {} ) => G.createChamferedCylinderGeometry( { radius: r, length: h, chamfer: o.chamfer ?? Math.min( 0.001, r * 0.2 ), fillet: o.fillet, center: false, segments: o.seg ?? 24 } );
const lathe = ( prof, o = {} ) => G.revolveProfile( prof, { segments: o.seg ?? 28, creaseAngle: o.crease ?? 40, closed: o.closed } );
/** Axis-aligned box from min/max corners (rounded edges). */
const boxMM = ( x0, x1, y0, y1, z0, z1, r = 0.0015, seg = 2 ) => G.createBevelBoxGeometry( { width: x1 - x0, height: y1 - y0, depth: z1 - z0, radius: Math.min( r, ( x1 - x0 ) / 3, ( y1 - y0 ) / 3, ( z1 - z0 ) / 3 ), segments: seg } ).translate( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 );

/** Plain 12-triangle box (exactly 36 indices: the LED bar shows N segments with drawRange). */
function addPlainBox( b, x0, x1, y0, y1, z0, z1, m ) {

	const P = ( x, y, z ) => V( x, y, z ).applyMatrix4( m );
	const nm = new THREE.Matrix3().getNormalMatrix( m );
	const N = ( x, y, z ) => V( x, y, z ).applyMatrix3( nm ).normalize();
	const faces = [
		[ [ x1, y0, z0 ], [ x1, y1, z0 ], [ x1, y1, z1 ], [ x1, y0, z1 ], N( 1, 0, 0 ) ],
		[ [ x0, y0, z1 ], [ x0, y1, z1 ], [ x0, y1, z0 ], [ x0, y0, z0 ], N( - 1, 0, 0 ) ],
		[ [ x0, y1, z0 ], [ x0, y1, z1 ], [ x1, y1, z1 ], [ x1, y1, z0 ], N( 0, 1, 0 ) ],
		[ [ x0, y0, z1 ], [ x0, y0, z0 ], [ x1, y0, z0 ], [ x1, y0, z1 ], N( 0, - 1, 0 ) ],
		[ [ x0, y0, z1 ], [ x1, y0, z1 ], [ x1, y1, z1 ], [ x0, y1, z1 ], N( 0, 0, 1 ) ],
		[ [ x1, y0, z0 ], [ x0, y0, z0 ], [ x0, y1, z0 ], [ x1, y1, z0 ], N( 0, 0, - 1 ) ],
	];
	for ( const [ a, c, d, e, n ] of faces ) {

		const ids = [ a, c, d, e ].map( ( q ) => b.vertex( P( ...q ), n, 0, 0 ) );
		b.quad( ...ids );

	}

}

// ------------------------------------------------------------------------------------------------
// one step (local: nose at origin) -> { body, tread, roller } geometries
function stepGeometries() {

	const W = S.width, hw = S.xHalf;
	const body = [], tread = [], roller = [];
	// cast body: tread plate, nosing beam, riser (at the back, rising to the next step's nosing), cheeks
	body.push( boxMM( - hw, hw, - 0.022, - 0.004, - S.depth, - 0.006, 0.002 ) );
	body.push( boxMM( - hw, hw, - 0.032, - 0.004, - 0.016, 0, 0.003 ) );
	body.push( boxMM( - hw + 0.001, hw - 0.001, - 0.02, S.riserTop, - S.depth, - S.depth + S.riserT, 0.0015 ) );
	// riser: two shallow horizontal stiffening ribs on its back face
	for ( const y of [ 0.05, 0.11 ] ) body.push( boxMM( - hw + 0.02, hw - 0.02, y, y + 0.008, - S.depth - 0.006, - S.depth + 0.001, 0.001 ) );
	for ( const sx of [ - 1, 1 ] ) {

		const x0 = sx * ( hw - 0.0045 );
		body.push( prismX( [ [ - 0.03, - 0.021 ], [ - S.depth + 0.019, - 0.021 ], [ - 0.03, S.yMin ] ], x0 - 0.003, x0 + 0.003, 0.0008, { seg: 1 } ) );
		// guide rollers (pin roller at the front, trailing roller at the back) + axle bosses
		for ( const z of [ - 0.05, - 0.21 ] ) {

			const xr = sx * 0.2585;
			roller.push( cyl( 0.016, 0.014, { seg: 14, chamfer: 0.002, fillet: true } ).rotateZ( Math.PI / 2 ).translate( xr + 0.007, - 0.040, z ) );
			body.push( cyl( 0.007, 0.012, { seg: 8 } ).rotateZ( Math.PI / 2 ).translate( sx * 0.2695 + ( sx > 0 ? 0.006 : 0.006 ), - 0.040, z ) );

		}

	}

	// ribbed rubber mat (ribs run front to back): a thin mat + plain-box ribs
	const xm = hw - 0.007, ribW = 0.0048, pitch = 0.0115;
	const nR = Math.floor( ( 2 * xm - ribW ) / pitch ) + 1;
	const x0r = - ( ( nR - 1 ) * pitch ) / 2;
	const zr0 = - S.depth + 0.008, zr1 = - 0.022;
	tread.push( boxMM( - xm, xm, - 0.0045, 0, zr0, zr1, 0.001, 1 ) );
	{

		const rb = new G.MeshBuilder(), I4 = new THREE.Matrix4();
		for ( let k = 0; k < nR; k ++ ) {

			const c = x0r + k * pitch;
			addPlainBox( rb, c - ribW / 2, c + ribW / 2, - 0.001, 0.003, zr0 + 0.004, zr1, I4 );

		}

		tread.push( rb.build( 'ribs' ) );

	}

	// crenellated nosing cleats wrapping the nosing beam
	const nC = 10, cw = 0.034, span = W - 0.05;
	for ( let k = 0; k < nC; k ++ ) {

		const cx = - span / 2 + ( k + 0.5 ) * span / nC;
		tread.push( boxMM( cx - cw / 2, cx + cw / 2, - 0.030, 0.004, - 0.024, 0.002, 0.0025 ) );

	}

	// rubber strip between the cleats on the nosing top
	tread.push( boxMM( - hw + 0.004, hw - 0.004, - 0.004, 0.0015, - 0.022, - 0.002, 0.0008 ) );
	const merge = ( list ) => {

		const bin = new PartBin();
		list.forEach( ( g ) => bin.add( 'g', g ) );
		const [ m ] = bin.meshes( 'tmp', { g: [ 'frame', {} ] } );
		return m.geometry;

	};

	return { body: merge( body ), tread: merge( tread ), roller: merge( roller ) };

}

/** Sprocket pair (12 teeth, 6 lightening holes) at x = +-xs, axis X, centred on the origin. */
function sprocketGeometry() {

	const T = L.teeth, rp = L.R + 0.003, ro = rp + 0.011, rr = rp - 0.009;
	const pts = [];
	for ( let k = 0; k < T; k ++ ) {

		const a0 = ( k / T ) * Math.PI * 2;
		const w = Math.PI * 2 / T;
		for ( const [ f, r ] of [ [ 0.0, rr ], [ 0.2, rr ], [ 0.36, ro ], [ 0.64, ro ], [ 0.8, rr ] ] ) pts.push( [ r * Math.cos( a0 + f * w ), r * Math.sin( a0 + f * w ) ] );

	}

	const shape = polyShape( pts );
	for ( let k = 0; k < 6; k ++ ) {

		const a = ( k / 6 ) * Math.PI * 2;
		shape.holes.push( G.circlePath( 0.022, 0.058 * Math.cos( a ), 0.058 * Math.sin( a ) ) );

	}

	const parts = [];
	for ( const sx of [ - 1, 1 ] ) {

		const xc = sx * 0.304;
		parts.push( prismX( shape, xc - 0.005, xc + 0.005, 0.0008, { seg: 1, curve: 12 } ) );
		parts.push( cyl( 0.026, 0.04, { seg: 20 } ).rotateZ( Math.PI / 2 ).translate( sx * 0.31 + 0.02, 0, 0 ) );

	}

	return G.mergeAll( parts, 'sprocket' );

}

// ------------------------------------------------------------------------------------------------
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, H = D.housing;
	const root = new THREE.Group();
	root.name = 'stair-climber';
	const bin = new PartBin();
	const add = ( key, g, m ) => bin.add( key, g, m );
	const X = V( 1, 0, 0 );

	// ---- housings: slanted capsule shrouds (round ends on the sprocket covers) over a rear box ------
	const C = H.top;
	const caps = [ { z: H.low.z, y: H.low.y, r: H.low.r }, { z: C.z, y: C.y, r: H.rTop } ];
	/** Outer tangent of two circles on side sgn (+1 = upper/left of the c1 -> c2 direction). */
	const tangent = ( c1, c2, r1, r2, sgn ) => {

		const u = [ c2.z - c1.z, c2.y - c1.y ], Lc = Math.hypot( ...u );
		u[ 0 ] /= Lc; u[ 1 ] /= Lc;
		const w = [ - u[ 1 ], u[ 0 ] ];
		const sg = ( r2 - r1 ) / Lc, cg = Math.sqrt( 1 - sg * sg );
		const m = [ sgn * w[ 0 ] * cg - u[ 0 ] * sg, sgn * w[ 1 ] * cg - u[ 1 ] * sg ];
		return { m, a: [ c1.z + r1 * m[ 0 ], c1.y + r1 * m[ 1 ] ], b: [ c2.z + r2 * m[ 0 ], c2.y + r2 * m[ 1 ] ] };

	};

	/** Capsule outline (z, y), offset inwards by `inset`. */
	const capsule = ( inset = 0, n = 48 ) => {

		const [ c1, c2 ] = caps, r1 = c1.r - inset, r2 = c2.r - inset;
		const up = tangent( c1, c2, r1, r2, - 1 ), lo = tangent( c1, c2, r1, r2, 1 );
		const pts = [];
		const arc = ( c, r, a0, a1 ) => {

			let da = a1 - a0;
			while ( da <= 0 ) da += Math.PI * 2;
			for ( let k = 0; k <= n; k ++ ) pts.push( [ c.z + r * Math.cos( a0 + da * k / n ), c.y + r * Math.sin( a0 + da * k / n ) ] );

		};

		const ang = ( m ) => Math.atan2( m[ 1 ], m[ 0 ] );
		arc( c1, r1, ang( lo.m ), ang( up.m ) ); // round the front-bottom end (counter-clockwise)
		arc( c2, r2, ang( up.m ), ang( lo.m ) ); // round the rear-top end
		return { pts, up, lo };

	};

	const cap0 = capsule( 0 ), capIn = capsule( H.rim );
	const topSlope = ( cap0.up.b[ 1 ] - cap0.up.a[ 1 ] ) / ( cap0.up.a[ 0 ] - cap0.up.b[ 0 ] );
	const yTop = ( z ) => cap0.up.a[ 1 ] + ( cap0.up.a[ 0 ] - z ) * topSlope;
	H.topLine = { a: cap0.up.a, b: cap0.up.b, slope: topSlope };
	const outline = cap0.pts;
	// rear box under the upper round end (set back from the shroud face) + a front plinth
	const rearBox = fillet2( [ [ - 0.30, H.bottom ], [ - 0.30, 0.36 ], [ - 0.80, 1.0 ], [ H.rearZ, 1.0 ], [ H.rearZ, H.bottom ], [ - 0.30, H.bottom ] ], [ 0, 0.04, 0.04, 0.03, 0.03, 0 ], 6 );
	rearBox.pop();
	const plinth = [ [ - 0.36, H.bottom ], [ 0.07, H.bottom ], [ 0.07, 0.24 ], [ - 0.36, 0.24 ] ];
	for ( const sx of [ - 1, 1 ] ) {

		const xi = sx * D.channel.x, xo = sx * H.xOut, xb = sx * ( H.xOut - H.boxInset );
		add( 'frame', prismX( outline, xi, xo, H.bevel, { seg: 4, curve: 12 } ) );
		add( 'frame', prismX( rearBox, xi, xb, 0.02, { seg: 3 } ) );
		add( 'frame', prismX( plinth, xi, xb, 0.012, { seg: 2 } ) );
		// glossy capsule rim (outer outline minus the inset outline), proud of the face
		const rimShape = polyShape( outline );
		rimShape.holes.push( new THREE.Path( capIn.pts.map( ( [ z, y ] ) => new THREE.Vector2( z, y ) ).reverse() ) );
		add( 'cover', prismX( rimShape, xo - sx * 0.004, xo + sx * 0.007, 0.0035, { seg: 2 } ) );
		// recessed centre panel between the covers (slightly dished in)
		for ( const [ c, ro, ri ] of [ [ caps[ 0 ], H.covers[ 0 ].ro, H.covers[ 0 ].ri ], [ caps[ 1 ], H.covers[ 1 ].ro, H.covers[ 1 ].ri ] ] ) {

			// raised sprocket-cover ring (thick, glossy, rounded) + dark inner disc
			const ring = prismX( G.ringShape( ro, ri ), xo - sx * 0.004, xo + sx * 0.022, 0.009, { seg: 4, curve: 72 } );
			add( 'cover', ring.translate( 0, c.y, c.z ) );
			add( 'frame-disc', prismX( G.ringShape( ri + 0.004, 0 ), xo - sx * 0.004, xo + sx * 0.012, 0.004, { seg: 3, curve: 64 } ).translate( 0, c.y, c.z ) );

		}

		// moulding screws (button heads) along the rim
		const nS = 14;
		const ring = capsule( H.rim / 2, 24 ).pts;
		for ( let k = 0; k < nS; k ++ ) {

			const [ z, y ] = ring[ Math.floor( k * ring.length / nS ) ];
			add( 'hw', lathe( [ [ 0, 0 ], [ 0.0055, 0 ], [ 0.005, 0.0018 ], [ 0.0025, 0.0028 ], [ 0, 0.003 ] ], { seg: 12 } ).rotateZ( - sx * Math.PI / 2 ).translate( xo + sx * 0.0065, y, z ) );

		}

	}

	// ---- base: pan, channel skirts, rails, feet, wheels -------------------------------------------
	add( 'frame-dark', boxMM( - D.channel.x - 0.006, D.channel.x + 0.006, D.base.panY0, D.base.y, D.rear.zBot + D.rear.t, D.kick.z1, 0.002 ) );
	for ( const sx of [ - 1, 1 ] ) {

		const xi = sx * D.channel.x;
		add( 'frame-dark', boxMM( Math.min( xi, xi + sx * 0.008 ), Math.max( xi, xi + sx * 0.008 ), D.base.y - 0.004, H.bottom + 0.01, - 1.17, D.kick.z1, 0.002 ) );
		// base frame: a square tube under the shroud + the round outer base rail (rear wheel to front foot)
		add( 'frame', G.createTubeGeometry( { width: 0.05, depth: 0.05, length: 1.17, capped: true } ), onAxis( V( sx * 0.35, 0.077, - 1.11 ), V( 0, 0, 1 ) ) );
		const xr = sx * 0.388;
		add( 'frame', roundTube( densify( fillet3( [ V( xr, 0.13, - 1.13 ), V( xr, 0.064, - 1.10 ), V( xr, 0.064, 0.0 ), V( xr, 0.10, 0.045 ) ], [ 0, 0.03, 0.03, 0 ], 8 ), 0.05 ), 0.019, { radial: 18, capStart: true, capEnd: 'dome' } ) );
		for ( const z of [ - 0.75, - 0.30 ] ) add( 'frame', boxMM( Math.min( sx * 0.33, xr ), Math.max( sx * 0.33, xr ), 0.05, 0.078, z - 0.02, z + 0.02, 0.004 ) );
		// front levelling foot: rubber pad, steel cup, threaded rod, lock nut
		const fz = 0.025;
		add( 'rubber', cyl( 0.032, 0.008, { seg: 28, chamfer: 0.002 } ).translate( xr, 0, fz ) );
		add( 'metal', lathe( [ [ 0, 0.008 ], [ 0.030, 0.008 ], [ 0.031, 0.012 ], [ 0.018, 0.020 ], [ 0, 0.020 ] ], { seg: 28 } ).translate( xr, 0, fz ) );
		add( 'metal', cyl( 0.0075, 0.035, { seg: 14 } ).translate( xr, 0.02, fz ) );
		add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.024, height: 0.009 } ).translate( xr, 0.043, fz ) );
		// rear transport wheel: tyre, hub, axle cap, fork plate
		const wz = - 1.175, wy = 0.066, wr = 0.066, wx = sx * 0.345;
		add( 'rubber', lathe( [ [ 0.044, - 0.019 ], [ wr - 0.008, - 0.019 ], [ wr, - 0.012 ], [ wr, 0.012 ], [ wr - 0.008, 0.019 ], [ 0.044, 0.019 ] ], { seg: 40 } ).rotateZ( Math.PI / 2 ).translate( wx, wy, wz ) );
		add( 'plastic', lathe( [ [ 0.012, - 0.021 ], [ 0.045, - 0.021 ], [ 0.045, 0.021 ], [ 0.012, 0.021 ] ], { seg: 28, closed: true } ).rotateZ( Math.PI / 2 ).translate( wx, wy, wz ) );
		add( 'metal', lathe( [ [ 0, 0 ], [ 0.012, 0 ], [ 0.011, 0.006 ], [ 0, 0.007 ] ], { seg: 18 } ).rotateZ( - sx * Math.PI / 2 ).translate( wx + sx * 0.021, wy, wz ) );
		add( 'frame', boxMM( Math.min( wx - sx * 0.026, wx - sx * 0.034 ), Math.max( wx - sx * 0.026, wx - sx * 0.034 ), wy - 0.02, 0.16, wz - 0.045, wz + 0.06, 0.003 ) );
		add( 'frame', boxMM( Math.min( wx + sx * 0.024, wx + sx * 0.031 ), Math.max( wx + sx * 0.024, wx + sx * 0.031 ), wy - 0.02, 0.11, wz - 0.03, wz + 0.05, 0.003 ) );

	}

	// ---- bottom front: dotted kick panel, comb plate with teeth, bottom cleats ------------------------
	const K = D.kick, CB = D.comb, xc = D.channel.x;
	add( 'frame-dark', boxMM( - xc - 0.004, xc + 0.004, K.y0, K.y1, K.z0, K.z1, 0.002 ) );
	{

		const nx = 15, ny = 6;
		for ( let i = 0; i < nx; i ++ ) for ( let j = 0; j < ny; j ++ ) {

			const x = - 0.25 + ( i + ( j % 2 ) * 0.5 ) * ( 0.5 / ( nx - 0.5 ) ), y = 0.085 + j * 0.033;
			add( 'tread', lathe( [ [ 0, 0 ], [ 0.0105, 0 ], [ 0.0095, 0.002 ], [ 0.006, 0.0035 ], [ 0, 0.004 ] ], { seg: 10 } ).rotateX( Math.PI / 2 ).translate( x, y, K.z1 ) );

		}

		// recessed field frame + bottom cleat strip
		add( 'tread', boxMM( - xc + 0.02, xc - 0.02, K.y0 + 0.005, K.y0 + 0.03, K.z1 - 0.002, K.z1 + 0.006, 0.002 ) );
		for ( let k = 0; k < 10; k ++ ) {

			const x = - 0.24 + k * ( 0.48 / 9 );
			add( 'tread', boxMM( x - 0.016, x + 0.016, K.y0 + 0.012, K.y0 + 0.036, K.z1, K.z1 + 0.01, 0.002 ) );

		}

	}

	add( 'step-dark', boxMM( - xc - 0.004, xc + 0.004, CB.yBot, CB.yTop, CB.zLip, CB.zFront, 0.003 ) );
	{

		// comb teeth: crenellated blocks at the lip, meshing between the tread cleats
		const n = 16, span = 2 * xc - 0.03;
		for ( let k = 0; k < n; k ++ ) {

			const x = - span / 2 + ( k + 0.5 ) * span / n;
			add( 'step-dark', boxMM( x - 0.012, x + 0.012, CB.teethBot, CB.yTop, CB.zTeeth, CB.zLip + 0.01, 0.002 ) );

		}

		// front crenellation on the comb's front edge (as on the real machine)
		for ( let k = 0; k < 12; k ++ ) {

			const x = - 0.26 + k * ( 0.52 / 11 );
			add( 'tread', boxMM( x - 0.014, x + 0.014, CB.yTop - 0.002, CB.yTop + 0.003, CB.zFront - 0.03, CB.zFront + 0.002, 0.0015 ) );

		}

	}

	// ---- top hood with toothed lip, rear panel, rear handle, power inlet -----------------------------
	const HD = D.hood;
	const hoodPoly = [];
	{

		const psiLip = Math.acos( ( HD.lipZ - HD.cz ) / HD.r );
		for ( let k = 0; k <= 36; k ++ ) {

			const a = Math.PI + ( psiLip - Math.PI ) * k / 36;
			hoodPoly.push( [ HD.cz + HD.r * Math.cos( a ), HD.cy + HD.r * Math.sin( a ) ] );

		}

		hoodPoly.push( [ HD.lipZ, HD.lipY ], [ HD.lipZ - HD.lipT, HD.lipY ], [ HD.lipZ - HD.lipT, HD.underY ] );
		for ( let k = 0; k <= 16; k ++ ) {

			const a = Math.PI / 2 + ( Math.PI / 2 ) * k / 16;
			hoodPoly.push( [ HD.ez + HD.er * Math.cos( a ), HD.ey + HD.er * Math.sin( a ) ] );

		}

		hoodPoly.push( [ HD.ez - HD.er, HD.cy ] );

	}

	add( 'frame', prismX( hoodPoly, - HD.x, HD.x, 0.006, { seg: 3, crease: 50 } ) );
	{

		// lip teeth (the "top comb"): blocks hanging from the lip, between which the treads come out
		const n = 14, span = 2 * xc - 0.03;
		for ( let k = 0; k < n; k ++ ) {

			const x = - span / 2 + ( k + 0.5 ) * span / n;
			add( 'step-dark', boxMM( x - 0.013, x + 0.013, HD.lipY - 0.012, HD.lipY + 0.004, HD.lipZ - HD.lipT - 0.002, HD.lipZ + 0.003, 0.002 ) );

		}

	}

	const RP = D.rear;
	const rearPoly = [ [ RP.zTop, RP.yTop ], [ RP.zBot, D.base.panY0 ], [ RP.zBot + RP.t, D.base.panY0 ], [ RP.zTop + RP.t, RP.yTop ] ];
	add( 'frame', prismX( rearPoly, - D.channel.x - 0.012, D.channel.x + 0.012, 0.003, { seg: 2 } ) );
	{

		// U transport handle on the rear face (stand-offs), power-inlet box at the bottom
		const zAt = ( y ) => RP.zTop + ( RP.zBot - RP.zTop ) * ( RP.yTop - y ) / ( RP.yTop - D.base.panY0 ) - 0.026;
		const P = ( x, y ) => V( x, y, zAt( y ) );
		const hp = fillet3( [ P( - 0.29, 0.26 ), P( - 0.29, 0.86 ), P( 0.29, 0.86 ), P( 0.29, 0.26 ) ], [ 0, 0.12, 0.12, 0 ], 14 );
		add( 'frame', roundTube( densify( hp, 0.05 ), 0.014, { capStart: 'dome', capEnd: 'dome', radial: 16 } ) );
		for ( const [ x, y ] of [ [ - 0.29, 0.30 ], [ 0.29, 0.30 ], [ - 0.20, 0.86 ], [ 0.20, 0.86 ] ] ) add( 'frame', cyl( 0.012, 0.04, { seg: 14 } ).rotateX( Math.PI / 2 ).translate( x, y, zAt( y ) + 0.026 ) );
		const zb = zAt( 0.12 ) + 0.026;
		add( 'plastic', boxMM( - 0.085, 0.085, 0.07, 0.17, zb - 0.03, zb + 0.004, 0.006 ) );
		for ( const x of [ - 0.035, 0, 0.035 ] ) add( 'metal', lathe( [ [ 0, 0 ], [ 0.008, 0 ], [ 0.008, 0.004 ], [ 0.004, 0.004 ], [ 0.004, 0.001 ], [ 0, 0.001 ] ], { seg: 16 } ).rotateX( - Math.PI / 2 ).translate( x, 0.12, zb - 0.03 ) );

	}

	// ---- landing plates ---------------------------------------------------------------------------
	const LP = D.landing;
	for ( const sx of [ - 1, 1 ] ) {

		const x0 = sx * LP.x0, x1 = sx * LP.x1, lo = Math.min( x0, x1 ), hi = Math.max( x0, x1 );
		add( 'frame', boxMM( lo, hi, LP.top - LP.t, LP.top - 0.008, LP.z0, LP.z1, 0.008 ) );
		// mounting bracket into the shroud front
		add( 'frame', boxMM( lo + 0.02, hi - 0.02, LP.top - LP.t - 0.05, LP.top - LP.t + 0.005, H.front - 0.02, LP.z0 + 0.06, 0.004 ) );
		// ribbed rubber top
		add( 'tread', boxMM( lo + 0.008, hi - 0.008, LP.top - 0.009, LP.top - 0.003, LP.z0 + 0.006, LP.z1 - 0.008, 0.003 ) );
		for ( let k = 0; k < 9; k ++ ) {

			const x = lo + 0.016 + k * ( ( hi - lo - 0.032 ) / 8 );
			add( 'tread', boxMM( x - 0.0035, x + 0.0035, LP.top - 0.004, LP.top, LP.z0 + 0.012, LP.z1 - 0.014, 0.0012 ) );

		}

		// red trim: a band round the front and outer side
		add( 'accent', boxMM( lo + 0.004, hi - 0.004, LP.top - 0.030, LP.top - 0.016, LP.z1 - 0.004, LP.z1 + 0.003, 0.002 ) );
		const xa = sx > 0 ? hi - 0.004 : lo - 0.003, xb = sx > 0 ? hi + 0.003 : lo + 0.004;
		add( 'accent', boxMM( xa, xb, LP.top - 0.030, LP.top - 0.016, LP.z0 + 0.01, LP.z1 - 0.008, 0.002 ) );

	}

	// ---- handrails ---------------------------------------------------------------------------------
	const RL = D.rail;
	const postTopZ = RL.J[ 0 ], postTopY = RL.J[ 1 ];
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * RL.x;
		const baseY = yTop( RL.postBaseZ );
		const P0 = V( x, baseY - 0.015, RL.postBaseZ ), PJ = V( x, postTopY, postTopZ );
		add( 'frame', createSweptTubeGeometry( { points: [ P0, PJ ], width: RL.postW, depth: RL.postD, side: X, radius: 0.008, capEnd: true } ) );
		// welded junction sleeve where the post meets the top bar
		add( 'frame', G.createBevelBoxGeometry( { width: RL.postW + 0.01, height: 0.075, depth: RL.postD + 0.008, radius: 0.016 } ).translate( 0, - 0.02, 0 ), onAxis( PJ, PJ.clone().sub( P0 ) ) );
		// post base bracket on the sloped shroud top + 2 bolts per side face
		const nTop = V( 0, Math.cos( Math.atan( topSlope ) ), Math.sin( Math.atan( topSlope ) ) );
		const tAlong = V( 0, Math.sin( Math.atan( topSlope ) ), - Math.cos( Math.atan( topSlope ) ) );
		const mB = new THREE.Matrix4().makeBasis( X, nTop, new THREE.Vector3().crossVectors( X, nTop ) ).setPosition( V( x, baseY, RL.postBaseZ ) );
		add( 'frame', G.createBevelBoxGeometry( { width: 0.075, height: 0.016, depth: 0.12, radius: 0.006 } ).applyMatrix4( mB ) );
		add( 'frame', G.createBevelBoxGeometry( { width: 0.058, height: 0.06, depth: 0.085, radius: 0.008 } ).translate( 0, 0.035, 0 ).applyMatrix4( mB ) );
		for ( const sd of [ - 1, 1 ] ) for ( const k of [ - 1, 1 ] ) {

			const p = V( x + sd * 0.029, baseY + 0.04, RL.postBaseZ ).addScaledVector( tAlong, k * 0.022 );
			add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.013, height: 0.006 } ), onAxis( p, V( sd, 0, 0 ) ) );

		}

		// top bar: hub -> rear bend -> forward-descending bar -> grab loop -> lower arm into the post
		const yAtPost = ( y ) => RL.postBaseZ + ( postTopZ - RL.postBaseZ ) * ( y - baseY ) / ( postTopY - baseY );
		const corners = [ V( sx * RL.hub[ 0 ], RL.hub[ 2 ], RL.hub[ 1 ] ), V( sx * RL.R1[ 0 ], RL.R1[ 2 ], RL.R1[ 1 ] ), V( x, RL.K1[ 1 ], RL.K1[ 0 ] ), V( x, RL.K2[ 1 ], RL.K2[ 0 ] ), V( x, RL.K2[ 1 ], yAtPost( RL.K2[ 1 ] ) ) ];
		const path = densify( fillet3( corners, [ 0, 0.10, 0.12, 0.115, 0 ], 16 ), 0.05 );
		add( 'frame', roundTube( path, RL.r, { radial: 22 } ) );
		// upright horn rising off the top bar, rubber grip + domed end
		const R1 = corners[ 1 ], K1 = corners[ 2 ];
		const hb = R1.clone().lerp( K1, 0.11 );
		const tip = V( sx * 0.292, 1.915, - 0.835 );
		const hp = densify( [ hb, hb.clone().lerp( tip, 0.35 ), tip ], 0.04 );
		add( 'frame', roundTube( hp, 0.021, { radial: 20 } ) );
		add( 'rubber', roundTube( densify( [ hb.clone().lerp( tip, 0.45 ), tip ], 0.03 ), 0.0245, { radial: 20, capStart: true, capEnd: 'dome' } ) );
		// chrome contact-grip sleeve + grey collar on the top bar
		const along = ( t ) => R1.clone().lerp( K1, t );
		const tz = ( z ) => ( z - R1.z ) / ( K1.z - R1.z );
		add( 'metal', roundTube( densify( [ along( tz( - 0.60 ) ), along( tz( - 0.45 ) ) ], 0.03 ), RL.r + 0.0028, { radial: 22, capStart: true, capEnd: true } ), null );
		add( 'plastic', roundTube( [ along( tz( - 0.385 ) ), along( tz( - 0.36 ) ) ], RL.r + 0.004, { radial: 22, capStart: true, capEnd: true } ) );
		add( 'plastic', roundTube( [ along( tz( - 0.62 ) ), along( tz( - 0.60 ) ) ], RL.r + 0.004, { radial: 22, capStart: true, capEnd: true } ) );
		// rail end into the hub: collar
		add( 'plastic', roundTube( [ corners[ 0 ].clone().lerp( R1, 0.0 ), corners[ 0 ].clone().lerp( R1, 0.12 ) ], RL.r + 0.004, { radial: 22, capEnd: true } ) );
		if ( sx > 0 ) {

			// red stop button pod on the right rail (top of the bar near the post)
			const pp = along( tz( - 0.32 ) );
			add( 'plastic', G.createBevelBoxGeometry( { width: 0.05, height: 0.03, depth: 0.07, radius: 0.012 } ).translate( pp.x, pp.y + RL.r + 0.006, pp.z ) );
			add( 'estop', cyl( 0.014, 0.012, { seg: 24, chamfer: 0.004, fillet: true } ).translate( pp.x, pp.y + RL.r + 0.018, pp.z ) );

		}

	}

	// ---- console mast, hub, cup holders, neck --------------------------------------------------------
	const MS = D.mast;
	const mA = V( 0, MS.y0, MS.z0 ), mB2 = V( 0, MS.y1, MS.z1 );
	add( 'frame', roundTube( densify( [ mA, mB2 ], 0.05 ), MS.r, { radial: 28, capEnd: true } ) );
	add( 'plastic', lathe( [ [ MS.r - 0.002, 0 ], [ 0.075, 0 ], [ 0.07, 0.01 ], [ MS.r + 0.006, 0.04 ], [ MS.r - 0.002, 0.04 ] ], { seg: 32, closed: true } ), onAxis( V( 0, 1.262, MS.z0 + 0.002 ), mB2.clone().sub( mA ) ) );
	const hubC = V( 0, RL.hub[ 2 ], RL.hub[ 1 ] );
	add( 'plastic', roundTube( [ hubC.clone().setX( - MS.hubHalf ), hubC.clone().setX( MS.hubHalf ) ], MS.hubR, { radial: 28, capStart: 'dome', capEnd: 'dome', domeK: 0.45 } ) );
	add( 'plastic', G.createBevelBoxGeometry( { width: 0.11, height: 0.12, depth: 0.10, radius: 0.025 } ).translate( hubC.x, hubC.y, hubC.z ) );
	// cup holders on a cross arm
	{

		const y0 = 1.315, y1 = 1.42, zc = - 0.905;
		add( 'plastic', G.createBevelBoxGeometry( { width: 0.30, height: 0.03, depth: 0.05, radius: 0.01 } ).translate( 0, 1.39, - 0.955 ) );
		for ( const sx of [ - 1, 1 ] ) {

			const ring = G.roundedRectShape( 0.09, 0.09, 0.018, 6 );
			ring.holes.push( G.roundedRectShape( 0.081, 0.081, 0.014, 6 ) );
			const wall = G.createPlateGeometry( ring, { thickness: y1 - y0, bevel: 0.0015, bevelSegments: 2, curveSegments: 6 } ).rotateX( - Math.PI / 2 ).translate( sx * 0.165, ( y0 + y1 ) / 2, zc );
			add( 'plastic', wall );
			add( 'plastic', G.createBevelBoxGeometry( { width: 0.086, height: 0.005, depth: 0.086, radius: 0.002 } ).translate( sx * 0.165, y0 + 0.004, zc ) );
			add( 'plastic', G.createBevelBoxGeometry( { width: 0.09, height: 0.028, depth: 0.04, radius: 0.008 } ).translate( sx * 0.10, 1.39, - 0.935 ) );

		}

	}

	// ---- console: neck, tilting body, glossy blank screen, LED level bar, keys, stop button ---------
	const CN = D.console;
	const tilt = CN.tilt * D2R;
	const eu = V( 0, Math.cos( tilt ), - Math.sin( tilt ) ), en = V( 0, Math.sin( tilt ), Math.cos( tilt ) );
	const Bc = V( 0, CN.B[ 1 ], CN.B[ 0 ] );
	const Mc = new THREE.Matrix4().makeBasis( X, eu, en ).setPosition( Bc );
	const onC = ( g ) => g.applyMatrix4( Mc );
	{

		// neck from the hub up to the console's pivot block
		const pivot = Bc.clone().addScaledVector( eu, 0.06 ).addScaledVector( en, - CN.t - 0.02 );
		const nb = hubC.clone().add( V( 0, 0.05, 0.005 ) );
		const axis = pivot.clone().sub( nb );
		add( 'plastic', G.createBevelBoxGeometry( { width: 0.12, height: axis.length(), depth: 0.075, radius: 0.022 } ).translate( 0, axis.length() / 2, 0 ), onAxis( nb, axis ) );
		add( 'plastic', roundTube( [ pivot.clone().setX( - 0.09 ), pivot.clone().setX( 0.09 ) ], 0.03, { radial: 24, capStart: 'dome', capEnd: 'dome', domeK: 0.4 } ) );

	}

	add( 'console', onC( boxMM( - CN.w / 2, CN.w / 2, 0, CN.h, - CN.t, 0, 0.014 ) ) );
	add( 'console', onC( boxMM( - CN.w / 2 + 0.05, CN.w / 2 - 0.05, 0.04, CN.h - 0.05, - CN.t - 0.012, - CN.t + 0.01, 0.01 ) ) ); // rear cover
	add( 'console', onC( boxMM( - 0.16, 0.16, - 0.035, 0.004, - 0.05, 0.035, 0.008 ) ) ); // phone ledge
	add( 'screen', onC( boxMM( - 0.178, 0.178, 0.115, 0.318, - 0.002, 0.0025, 0.0015 ) ) );
	add( 'console', onC( boxMM( - 0.186, 0.186, 0.108, 0.325, - 0.004, 0.0012, 0.003 ) ) ); // bezel lip
	// keys (raised, rounded), LED bar housing, stop button
	for ( const [ x, y ] of [ [ 0.08, 0.075 ], [ 0.118, 0.075 ], [ 0.156, 0.075 ], [ 0.08, 0.04 ], [ 0.118, 0.04 ], [ 0.156, 0.04 ] ] ) add( 'keys', onC( boxMM( x - 0.015, x + 0.015, y - 0.011, y + 0.011, - 0.002, 0.005, 0.0035 ) ) );
	add( 'console', onC( boxMM( - 0.188, - 0.058, 0.067, 0.091, - 0.002, 0.0018, 0.002 ) ) );
	const ledM = new THREE.Matrix4().multiplyMatrices( Mc, new THREE.Matrix4() );
	const ledSeg = ( k ) => [ - 0.182 + k * 0.0061, - 0.182 + k * 0.0061 + 0.0045 ];
	{

		const off = new G.MeshBuilder();
		for ( let k = 0; k < RATE.levels; k ++ ) {

			const [ a, b2 ] = ledSeg( k );
			addPlainBox( off, a, b2, 0.072, 0.086, 0.0015, 0.0026, ledM );

		}

		add( 'keys', off.build( 'led-off' ) );

	}

	add( 'console', onC( lathe( [ [ 0, 0 ], [ 0.026, 0 ], [ 0.026, 0.004 ], [ 0.021, 0.006 ], [ 0, 0.006 ] ], { seg: 32 } ).rotateX( Math.PI / 2 ).translate( 0, 0.058, - 0.001 ) ) );
	add( 'estop', onC( lathe( [ [ 0, 0 ], [ 0.018, 0 ], [ 0.018, 0.006 ], [ 0.016, 0.011 ], [ 0.008, 0.013 ], [ 0, 0.0135 ] ], { seg: 32 } ).rotateX( Math.PI / 2 ).translate( 0, 0.058, 0.004 ) ) );

	// ---- merge the static parts, centre the footprint -------------------------------------------------
	const TAGS = {
		frame: [ 'frame', { seed: 1 } ],
		'frame-disc': [ 'frame', { seed: 2 } ],
		'frame-dark': [ 'step', { seed: 3 } ], // kick panel, base pan, channel skirts: always dark
		cover: [ 'cover', { seed: 4 } ],
		accent: [ 'accent', { seed: 5 } ],
		tread: [ 'tread', { seed: 6 } ],
		'step-dark': [ 'step', { seed: 7 } ],
		rubber: [ 'rubber', { seed: 8 } ],
		metal: [ 'metal', { seed: 9 } ],
		hw: [ 'hardware', { seed: 10 } ],
		plastic: [ 'plastic', { seed: 11 } ],
		console: [ 'console', { seed: 12 } ],
		screen: [ 'screen', { seed: 13 } ],
		keys: [ 'keys', { seed: 14 } ],
		estop: [ 'estop', { seed: 15 } ],
	};
	const statics = bin.meshes( 'stair-climber', TAGS );
	const bb = new THREE.Box3();
	for ( const m of statics ) bb.union( m.geometry.boundingBox );
	const Z0 = - ( bb.min.z + bb.max.z ) / 2;
	for ( const m of statics ) {

		m.geometry.translate( 0, 0, Z0 );
		m.geometry.computeBoundingBox();
		m.geometry.computeBoundingSphere();
		root.add( m );

	}

	// ---- moving parts: LED level bar, sprockets, steps ------------------------------------------------
	const ledB = new G.MeshBuilder();
	for ( let k = 0; k < RATE.levels; k ++ ) {

		const [ a, b2 ] = ledSeg( k );
		addPlainBox( ledB, a + 0.0003, b2 - 0.0003, 0.0725, 0.0855, 0.0026, 0.0034, ledM );

	}

	const ledGeo = ledB.build( 'led-level' );
	ledGeo.translate( 0, 0, Z0 );
	const led = finishTag( new THREE.Mesh( ledGeo ), 'led', { seed: 16 } );
	led.name = 'led-level';
	led.userData.castShadow = false;
	root.add( led );

	const sprGeo = sprocketGeometry();
	const sprockets = [ [ 'sprocket-bottom', L.Cb ], [ 'sprocket-top', L.Ct ] ].map( ( [ name, c ] ) => {

		const m = finishTag( new THREE.Mesh( name === 'sprocket-bottom' ? sprGeo : sprGeo.clone() ), 'hardware', { seed: 17 } );
		m.name = name;
		m.position.set( 0, c.y + L.sprocketLift, c.z + Z0 );
		root.add( m );
		return m;

	} );

	const SG = stepGeometries();
	const steps = new THREE.Group();
	steps.name = 'steps';
	root.add( steps );
	const ims = [ [ 'step-body', SG.body, 'step', 18 ], [ 'step-tread', SG.tread, 'tread', 19 ], [ 'step-rollers', SG.roller, 'rubber', 20 ] ].map( ( [ name, g, slot, seed ] ) => {

		const im = new THREE.InstancedMesh( g, undefined, L.n );
		im.name = name;
		im.frustumCulled = false;
		im.castShadow = im.receiveShadow = true;
		finishTag( im, slot, { seed } );
		steps.add( im );
		return im;

	} );

	const st = { phase: 0, stepRate: DEFAULTS.stepRate, level: levelOf( DEFAULTS.stepRate ), Z0 };
	const tmpM = new THREE.Matrix4();
	/** World-space nose [x=0, y, z] of step i at phase ph (unwrapped ph allowed). */
	const poseOf = ( i, ph ) => {

		const [ z, y ] = noseAt( ( i + ph ) * S.pitch );
		return { y, z: z + Z0, s: ( ( ( i + ph ) * S.pitch ) % L.length + L.length ) % L.length };

	};

	const setStairPhase = ( p ) => {

		let ph = Number( p );
		if ( ! Number.isFinite( ph ) ) ph = 0;
		ph = ( ( ph % 1 ) + 1 ) % 1;
		st.phase = ph;
		for ( let i = 0; i < L.n; i ++ ) {

			const q = poseOf( i, ph );
			tmpM.makeTranslation( 0, q.y, q.z );
			for ( const im of ims ) im.setMatrixAt( i, tmpM );

		}

		for ( const im of ims ) im.instanceMatrix.needsUpdate = true;
		// the chain advances ph * pitch: each sprocket turns ph * pitch / R = ph * pi (6 of 12 teeth per step)
		for ( const m of sprockets ) m.rotation.x = ph * S.pitch / L.R;
		return st;

	};

	const setStepRate = ( v ) => {

		let spm = Math.round( Number( v ) );
		if ( ! Number.isFinite( spm ) ) spm = DEFAULTS.stepRate;
		spm = THREE.MathUtils.clamp( spm, RATE.min, RATE.max );
		st.stepRate = spm;
		st.level = levelOf( spm );
		led.geometry.setDrawRange( 0, st.level * 36 );
		return st;

	};

	root.userData.setStairPhase = setStairPhase;
	root.userData.setStepRate = setStepRate;
	root.userData.state = st;
	root.userData.dims = D;
	root.userData.parts = { steps, stepMeshes: ims, sprockets, led };
	root.userData.kin = { noseAt, segmentAt, poseOf, Z0, pitch: S.pitch, loopLength: L.length, n: L.n, R: L.R, theta: S.theta };
	root.userData.options = { ...o };
	// fixed parts that bridge the stair channel (world z): the gate tests every step against them
	const zs = ( pts ) => pts.map( ( [ z, y ] ) => [ z + Z0, y ] );
	root.userData.obstacles = [
		{ name: 'housing-left', x: [ - H.xOut, - D.channel.x ], poly: zs( outline ) },
		{ name: 'housing-right', x: [ D.channel.x, H.xOut ], poly: zs( outline ) },
		{ name: 'hood', x: [ - HD.x, HD.x ], poly: zs( hoodPoly ) },
		{ name: 'rear-panel', x: [ - D.channel.x - 0.012, D.channel.x + 0.012 ], poly: zs( rearPoly ) },
		{ name: 'comb-plate', x: [ - xc, xc ], poly: zs( [ [ CB.zLip, CB.yBot ], [ CB.zFront, CB.yBot ], [ CB.zFront, CB.yTop ], [ CB.zLip, CB.yTop ] ] ) },
		{ name: 'comb-teeth', x: [ - xc, xc ], poly: zs( [ [ CB.zTeeth, CB.teethBot ], [ CB.zLip, CB.teethBot ], [ CB.zLip, CB.yTop ], [ CB.zTeeth, CB.yTop ] ] ) },
		{ name: 'hood-lip-teeth', x: [ - xc, xc ], poly: zs( [ [ HD.lipZ - HD.lipT - 0.002, HD.lipY - 0.012 ], [ HD.lipZ + 0.003, HD.lipY - 0.012 ], [ HD.lipZ + 0.003, HD.lipY + 0.004 ], [ HD.lipZ - HD.lipT - 0.002, HD.lipY + 0.004 ] ] ) },
		{ name: 'kick-panel', x: [ - xc, xc ], poly: zs( [ [ K.z0, K.y0 ], [ K.z1, K.y0 ], [ K.z1, K.y1 ], [ K.z0, K.y1 ] ] ) },
		{ name: 'base-pan', x: [ - xc, xc ], poly: zs( [ [ D.rear.zBot + D.rear.t, D.base.panY0 ], [ K.z1, D.base.panY0 ], [ K.z1, D.base.y ], [ D.rear.zBot + D.rear.t, D.base.y ] ] ) },
		{ name: 'landing-left', x: [ - LP.x1, - LP.x0 ], poly: zs( [ [ LP.z0, LP.top - LP.t ], [ LP.z1, LP.top - LP.t ], [ LP.z1, LP.top ], [ LP.z0, LP.top ] ] ) },
		{ name: 'landing-right', x: [ LP.x0, LP.x1 ], poly: zs( [ [ LP.z0, LP.top - LP.t ], [ LP.z1, LP.top - LP.t ], [ LP.z1, LP.top ], [ LP.z0, LP.top ] ] ) },
	];
	root.userData.stepLocal = SG;

	setStepRate( o.stepRate );
	setStairPhase( o.stairPhase );
	return initFinish( root, meta, options.finish );

}
