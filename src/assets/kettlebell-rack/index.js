// Two-tier kettlebell rack (`kettlebell-rack`), a commercial universal-storage style in its
// 70 in, 2-tier KB / KB form: two end frames (3 x 3 in 11 ga upright with a 1 in hole pattern on a
// 3 x 3 in foot tube, swivel casters under the foot ends), two flat 3/16 in steel KB trays with a
// rolled front lip and a taller back lip, resting on angle brackets welded to the uprights and
// bolted through them. 1943 x 603 x 743 mm overall (official). No brand decal.
//
// build( { load = 'pairs', style = 'color', detail = 'high', finish } )
//   load 'pairs' (16 bells: 8-20 kg pairs on top, 24-36 kg pairs below) | 'set' (one of each,
//        8-48 kg, 11 bells) | 'empty'
//   style: the kettlebells' style ('color' | 'black' with colour bands)
// Anchors: kbSlots = every bell position (base centre on the tray top, 8 per tray at 220 mm pitch,
// numerals facing +Z), kbShelves = the two trays' flat top surfaces.
// Bells: one instanced, finished group (kettlebells/bells.js), nested; follows the rack's house preset.
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish, followHostFinish } from '../../core/finish.js';
import { createTubeGeometry, createPlateGeometry, createBevelBoxGeometry, revolveProfile, orientAxis, INCH, GAUGE } from '../../geometry/index.js';
import { createHexBoltHeadGeometry, createHexNutGeometry, createWasherGeometry, mergeAll } from '../../geometry/hardware.js';
import { createKettlebellInstances, kettlebellFrame } from '../kettlebells/bells.js';
import { KG_SIZES } from '../kettlebells/sizes.js';

const MM = 0.001;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/** Every dimension (m). SOURCE = published commercial dimensions, else ESTIMATED. */
export const RACK = Object.freeze( ( () => {

	const up = 3 * INCH, wall = GAUGE[ 11 ];
	const clear = 70 * INCH; // SOURCE: 70 in shelf between the end frames
	const xIn = clear / 2, xUp = xIn + up / 2, xOut = xIn + up; // upright inner face / centre / outer face
	const caster = 100 * MM; // floor to caster plate (75 mm wheel)
	const footY = caster, footTop = caster + up;
	const height = 29.25 * INCH; // SOURCE 743 mm
	const tray = { depth: 14 * INCH, t: 3 / 16 * INCH, back: 38 * MM, front: 25 * MM, rIn: 3 * MM, len: clear - 2 * MM };
	const tops = { bottom: 215 * MM, top: 700 * MM }; // tray top surfaces (flat plate top)
	return {
		up, wall, clear, xIn, xUp, xOut, caster, footY, footTop, height, tray, tops,
		depth: 23.75 * INCH, width: 76.5 * INCH, // SOURCE 603 / 1943
		pitch: 220 * MM, perRow: 8,
		bracket: { leg: 2 * INCH, t: 3 / 16 * INCH, depth: 14 * INCH - 20 * MM },
		wheel: { r: 37.5 * MM, w: 30 * MM },
	};

} )() );

const LOADS = {
	pairs: { top: [ 8, 8, 12, 12, 16, 16, 20, 20 ], bottom: [ 24, 24, 28, 28, 32, 32, 36, 36 ] },
	set: { top: KG_SIZES.slice( 0, 6 ), bottom: KG_SIZES.slice( 6 ) },
};

const box = ( cx, cy, cz, w, h, d, r = 1.5 * MM ) => createBevelBoxGeometry( { width: w, height: h, depth: d, radius: r, segments: 2 } ).translate( cx, cy, cz );
const lathe = ( prof, seg, axis = 'y' ) => orientAxis( revolveProfile( prof, { segments: seg, closed: true, creaseAngle: 35 } ), axis );

/** Centre a geometry's bounding box on the origin (createPlateGeometry extrudes from z = 0). */
function centred( g ) {

	g.computeBoundingBox();
	const c = g.boundingBox.getCenter( V() );
	return g.translate( - c.x, - c.y, - c.z );

}

/** Tray cross-section (z across, y up), y = 0 at the flat top surface, sheet bent with real radii. */
function trayShape() {

	const T = RACK.tray, t = T.t, h = T.depth / 2, ri = T.rIn, ro = ri + t;
	const s = new THREE.Shape();
	const arc = ( cx, cy, r, a0, a1, n = 6 ) => {

		for ( let k = 0; k <= n; k ++ ) {

			const a = a0 + ( ( a1 - a0 ) * k ) / n;
			s.lineTo( cx + r * Math.cos( a ), cy + r * Math.sin( a ) );

		}

	};
	// outer contour, counter-clockwise: back lip top (outer) -> down -> along the underside -> front lip
	s.moveTo( - h, T.back - t / 2 );
	arc( - h + ro, - t + ro, ro, Math.PI, 1.5 * Math.PI ); // back bottom corner (outside)
	arc( h - ro, - t + ro, ro, 1.5 * Math.PI, 2 * Math.PI ); // front bottom corner (outside)
	s.lineTo( h, T.front - t / 2 );
	arc( h - t / 2, T.front - t / 2, t / 2, 0, Math.PI, 4 ); // rolled front lip top
	arc( h - ro, - t + ro, ri, 0, - 0.5 * Math.PI ); // front inside corner
	arc( - h + ro, - t + ro, ri, - 0.5 * Math.PI, - Math.PI ); // back inside corner
	s.lineTo( - h + t, T.back - t / 2 );
	arc( - h + t / 2, T.back - t / 2, t / 2, 0, Math.PI, 4 ); // back lip top
	return s;

}

function trayGeometry() {

	const g = createPlateGeometry( trayShape(), { thickness: RACK.tray.len, bevel: 0.8 * MM, bevelSegments: 1, curveSegments: 6, creaseAngle: 50 } );
	g.computeBoundingBox();
	const zMid = ( g.boundingBox.min.z + g.boundingBox.max.z ) / 2;
	g.translate( 0, 0, - zMid ).rotateY( - Math.PI / 2 ); // extrusion -> X, shape x -> Z
	return g;

}

const DETAIL = { high: { seg: 32, small: 16, holes: 24, corner: 6 }, low: { seg: 16, small: 10, holes: 12, corner: 3 }, far: { seg: 10, small: 6, holes: 0, corner: 2 } };

function frameParts( det ) {

	const K = RACK, frame = [], caps = [], hardware = [], rubber = [], metal = [];
	const holes = det.holes ? [ { faces: [ 'front', 'back', 'left', 'right' ], diameter: 1 * INCH, spacing: 3 * INCH, start: 2 * INCH, segments: det.holes } ] : null;
	for ( const s of [ - 1, 1 ] ) {

		const x = s * K.xUp;
		// upright: on the foot tube, up to the cap
		const upLen = K.height - 3 * MM - K.footTop;
		frame.push( createTubeGeometry( { width: K.up, length: upLen, wall: K.wall, holes, cornerSegments: det.corner, holeSegments: det.holes || 8, capped: false } ).translate( x, K.footTop, 0 ) );
		// foot tube along Z (tube along Y rotated), holes on the X faces
		const foot = createTubeGeometry( { width: K.up, length: K.depth - 6 * MM, wall: K.wall, center: true, cornerSegments: det.corner, holeSegments: det.holes || 8,
			holes: det.holes ? [ { faces: [ 'left', 'right' ], diameter: 1 * INCH, spacing: 3 * INCH, start: 1.5 * INCH, end: K.depth - 1.5 * INCH - 6 * MM, segments: det.holes } ] : null } );
		frame.push( foot.rotateX( Math.PI / 2 ).translate( x, K.footY + K.up / 2, 0 ) );
		// end caps: upright top + both foot ends (plastic)
		caps.push( box( x, K.height - 3 * MM + 2 * MM, 0, K.up + 1 * MM, 4 * MM, K.up + 1 * MM, 1.5 * MM ) );
		for ( const z of [ - 1, 1 ] ) caps.push( box( x, K.footY + K.up / 2, z * ( K.depth / 2 - 1 * MM ), K.up - 1 * MM, K.up - 1 * MM, 4 * MM, 1.2 * MM ) );
		// tray brackets: 2 x 2 in angle under each tray end, vertical leg welded to the upright inner face
		for ( const yTop of Object.values( K.tops ) ) {

			const B = K.bracket, xi = s * K.xIn, yb = yTop - K.tray.t;
			frame.push( box( xi - s * ( B.leg / 2 ), yb - B.t / 2, 0, B.leg, B.t, B.depth, 1 * MM ) ); // horizontal leg
			frame.push( box( xi - s * ( B.t / 2 ), yb - B.leg / 2, 0, B.t, B.leg, B.depth, 1 * MM ) ); // vertical leg
			// two bolts through the upright and the vertical leg: heads outside, nuts inside
			for ( const z of [ - 0.021, 0.021 ] ) {

				const head = createHexBoltHeadGeometry( { acrossFlats: 0.017, height: 0.006 } );
				const wsh = createWasherGeometry( { outerDiameter: 0.022, innerDiameter: 0.0105, thickness: 0.002 } );
				for ( const g of [ head, wsh ] ) g.rotateZ( - s * Math.PI / 2 );
				head.translate( s * ( K.xOut + 2 * MM ), yb - B.leg / 2, z );
				wsh.translate( s * ( K.xOut ), yb - B.leg / 2, z );
				hardware.push( head, wsh );
				const nut = createHexNutGeometry( { acrossFlats: 0.017, height: 0.009, boreRadius: 0.005 } ).rotateZ( s * Math.PI / 2 ).translate( xi - s * B.t, yb - B.leg / 2, z );
				hardware.push( nut );

			}

		}

		// casters under both foot ends: plate, swivel fork, wheel, axle
		for ( const z of [ - 1, 1 ] ) {

			const zc = z * ( K.depth / 2 - 48 * MM ), W = K.wheel;
			metal.push( box( x, K.caster - 2 * MM, zc, 70 * MM, 4 * MM, 80 * MM, 1 * MM ) ); // top plate
			metal.push( lathe( [ [ 0, K.caster - 14 * MM ], [ 24 * MM, K.caster - 14 * MM ], [ 24 * MM, K.caster - 4 * MM ], [ 0, K.caster - 4 * MM ] ], det.small ).translate( x, 0, zc ) ); // swivel race
			const yAx = W.r, zAx = zc - z * 28 * MM; // trailing wheel
			for ( const sx of [ - 1, 1 ] ) metal.push( box( x + sx * ( W.w / 2 + 3 * MM ), ( yAx + K.caster - 14 * MM ) / 2, ( zc + zAx ) / 2, 3 * MM, K.caster - 14 * MM - yAx + 14 * MM, 40 * MM, 1 * MM ) ); // fork legs
			const tyre = lathe( [ [ 14 * MM, - W.w / 2 ], [ W.r - 4 * MM, - W.w / 2 ], [ W.r, - W.w / 2 + 4 * MM ], [ W.r, W.w / 2 - 4 * MM ], [ W.r - 4 * MM, W.w / 2 ], [ 14 * MM, W.w / 2 ] ], det.seg, 'x' );
			rubber.push( tyre.translate( x, yAx, zAx ) );
			metal.push( lathe( [ [ 0, - W.w / 2 - 5 * MM ], [ 14.5 * MM, - W.w / 2 - 1 * MM ], [ 14.5 * MM, W.w / 2 + 1 * MM ], [ 0, W.w / 2 + 5 * MM ] ], det.small, 'x' ).translate( x, yAx, zAx ) ); // hub + axle

		}

	}

	return { frame, caps, hardware, rubber, metal };

}

/** Bell slots: 8 per tray, base centre on the flat top, centred in the tray depth. */
function slotAnchors() {

	const K = RACK, out = [];
	for ( const [ tier, y ] of Object.entries( K.tops ) ) for ( let i = 0; i < K.perRow; i ++ ) {

		out.push( { name: `${tier}-${i + 1}`, tier, index: i, position: V( ( i - ( K.perRow - 1 ) / 2 ) * K.pitch, y, 0 ), normal: V( 0, 1, 0 ) } );

	}

	return out;

}

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high;
	const detail = DETAIL[ options.detail ] ? options.detail : 'high';
	const root = new THREE.Group();
	root.name = 'kettlebell-rack';
	const add = ( geo, slot, name, o = {} ) => {

		const m = new THREE.Mesh( geo, undefined );
		m.name = name;
		finishTag( m, slot, o );
		root.add( m );
		return m;

	};
	const P = frameParts( det );
	const trays = Object.values( RACK.tops ).map( ( y ) => trayGeometry().translate( 0, y, 0 ) );
	add( mergeAll( P.frame, 'frame' ), 'frame', 'end-frames' );
	add( mergeAll( trays, 'trays' ), 'frame', 'kb-trays' );
	add( mergeAll( P.caps, 'caps' ), 'plastic', 'end-caps' );
	add( mergeAll( P.hardware, 'bolts' ), 'hardware', 'bolts' );
	add( mergeAll( P.rubber, 'tyres' ), 'rubber', 'caster-tyres' );
	add( mergeAll( P.metal, 'casters' ), 'metal', 'casters' );
	const K = RACK;
	const slots = slotAnchors();
	root.userData.dims = { width: K.width, depth: K.depth, height: K.height, clear: K.clear, trayTops: { ...K.tops }, trayDepth: K.tray.depth, pitch: K.pitch };
	root.userData.anchors = {
		kbSlots: slots,
		kbShelves: Object.entries( K.tops ).map( ( [ tier, y ] ) => ( { name: tier, y, x: [ - K.tray.len / 2, K.tray.len / 2 ], z: [ - K.tray.depth / 2 + K.tray.t, K.tray.depth / 2 - K.tray.t ] } ) ),
	};
	initFinish( root, meta, options.finish );

	const load = LOADS[ options.load ?? 'pairs' ] ? ( options.load ?? 'pairs' ) : 'empty';
	if ( load !== 'empty' ) {

		const weights = [], mats = [], used = [];
		for ( const tier of [ 'top', 'bottom' ] ) {

			const row = LOADS[ load ][ tier ];
			const start = Math.floor( ( K.perRow - row.length ) / 2 );
			row.forEach( ( w, i ) => {

				const sl = slots.find( ( s ) => s.tier === tier && s.index === start + i );
				weights.push( w );
				mats.push( kettlebellFrame( sl.position, 0 ) );
				used.push( sl.name );

			} );

		}

		const bells = createKettlebellInstances( weights, mats, { style: options.style === 'black' ? 'black' : 'color', detail: detail === 'high' ? 'low' : 'far', bodyColor: options.bodyColor } );
		bells.name = 'kettlebells';
		root.add( bells );
		followHostFinish( root, bells );
		root.userData.load = { bells: weights.map( ( w, i ) => ( { weight: w, slot: used[ i ] } ) ), totalKg: weights.reduce( ( a, b ) => a + b, 0 ) };
		root.userData.parts = { bells };

	}

	return root;

}
