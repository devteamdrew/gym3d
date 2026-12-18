// Fasteners and fittings. All sit on y = 0 and grow along +Y (bearing face down),
// so they can be dropped onto a surface and rotated to its normal.
import * as THREE from 'three';
import { createPlateGeometry, polygonShape, ringShape, roundedRectShape } from './plate.js';
import { revolveProfile } from './lathe.js';
import { MeshBuilder } from './MeshBuilder.js';
import { INCH } from './tube.js';

const layFlat = ( g, t ) => g.rotateX( - Math.PI / 2 ).translate( 0, t / 2, 0 );

/**
 * Hex bolt head (edge-broken hex prism) and optional shank stub below y = 0.
 * Defaults: 5/8" bolt - 15/16" across flats, 25/64" head height.
 * @param {object} [o] acrossFlats, height, edgeBreak, shank {radius, length}
 */
export function createHexBoltHeadGeometry( o = {} ) {

	const af = o.acrossFlats ?? ( 15 / 16 ) * INCH;
	const k = o.height ?? ( 25 / 64 ) * INCH;
	const R = af / Math.sqrt( 3 ); // circumradius
	const edge = o.edgeBreak ?? Math.min( 0.0004, k * 0.1 );
	const head = layFlat( createPlateGeometry( polygonShape( 6, R, false ), { thickness: k, bevel: edge, bevelSegments: 2, creaseAngle: 40 } ), k );

	const parts = [ head ];
	if ( o.shank ) {

		const sr = o.shank.radius ?? ( 5 / 16 ) * INCH;
		const sl = o.shank.length ?? 0.02;
		const shank = revolveProfile( [ [ 0, - sl ], [ sr * 0.9, - sl ], [ sr, - sl + sr * 0.1 ], [ sr, 0.0005 ], [ 0, 0.0005 ] ], { segments: 24 } );
		parts.push( shank );

	}

	return mergeAll( parts, 'hex-bolt-head' );

}

/** Hex nut (with bore) - same defaults as the bolt head, height 35/64". */
export function createHexNutGeometry( o = {} ) {

	const af = o.acrossFlats ?? ( 15 / 16 ) * INCH;
	const m = o.height ?? ( 35 / 64 ) * INCH;
	const bore = o.boreRadius ?? ( 5 / 16 ) * INCH;
	const s = polygonShape( 6, af / Math.sqrt( 3 ), false );
	s.holes.push( new THREE.Path().absarc( 0, 0, bore, 0, Math.PI * 2, true ) );
	return layFlat( createPlateGeometry( s, { thickness: m, bevel: Math.min( 0.0005, m * 0.08 ), bevelSegments: 2, creaseAngle: 40 } ), m );

}

/** Flat washer. Defaults: 5/8" SAE - OD 1-5/16", ID 21/32", 0.095" thick. */
export function createWasherGeometry( o = {} ) {

	const od = o.outerDiameter ?? ( 21 / 16 ) * INCH;
	const id = o.innerDiameter ?? ( 21 / 32 ) * INCH;
	const t = o.thickness ?? 0.095 * INCH;
	return layFlat( createPlateGeometry( ringShape( od / 2, id / 2 ), { thickness: t, bevel: Math.min( 0.0004, t * 0.3 ), bevelSegments: 2, curveSegments: 32 } ), t );

}

/**
 * Plastic end cap for a rectangular tube: a domed-edge cap plate slightly
 * proud of the tube, plus a short ribbed plug that sits inside (y < 0).
 * @param {object} [o] width, depth, radius (outer corner), thickness, wall (tube wall, for the plug), plug (length)
 */
export function createEndCapGeometry( o = {} ) {

	const w = o.width ?? 3 * INCH, d = o.depth ?? w;
	const t = o.thickness ?? 0.004;
	const r = o.radius ?? 0.006;
	const over = o.overhang ?? 0.0005;
	const cap = layFlat( createPlateGeometry( roundedRectShape( w + 2 * over, d + 2 * over, r + over, 8 ), { thickness: t, bevel: t * 0.45, bevelSegments: 4, curveSegments: 8 } ), t );
	const parts = [ cap ];
	const plug = o.plug ?? 0.012;
	if ( plug > 0 ) {

		const wall = o.wall ?? 0.1196 * INCH;
		const pw = w - 2 * wall - 0.001, pd = d - 2 * wall - 0.001;
		const g = layFlat( createPlateGeometry( roundedRectShape( pw, pd, Math.max( 0.001, r - wall ), 6 ), { thickness: plug, bevel: 0.0008, bevelSegments: 1 } ), plug );
		g.translate( 0, - plug, 0 );
		parts.push( g );

	}

	return mergeAll( parts, 'end-cap' );

}

/** Merge indexed geometries that share position/normal/uv attributes. */
export function mergeAll( geoms, name ) {

	const b = new MeshBuilder();
	for ( const g of geoms ) {

		const src = { pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv ? g.attributes.uv.array : new Float32Array( g.attributes.position.count * 2 ), idx: g.index.array };
		b.merge( src );
		g.dispose();

	}

	return b.build( name );

}
