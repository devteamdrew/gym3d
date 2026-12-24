// The room around the equipment: walls with openings, floor and floor patches, ceiling with its lights, doors, windows,
// mirrors, skirting and the ground outside. Everything is built in world coordinates, so the procedural materials line up.
//   const room = createRoom( plan );   // { group, shell, floors, lamps, materials, mirrors, openings }
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { aabb, merge } from '../scene/warehouse/geom.js';
import { createBlockworkMaterial, createCladdingMaterial, createConcreteMaterial, createTurfMaterial } from '../scene/warehouse/materials.js';
import { createGymFloorMaterial } from '../materials/floor.js';
import { createSurfaceMaterial } from '../materials/surface.js';
import { createPlatformWoodMaterial } from '../assets/lifting-platform/materials.js';

const SKIN = 0.22; // wall thickness: the depth of the reveals
// what a mirror shows: the reflection with the faint green of the glass
const SILVER = {
	name: 'gym-mirror',
	uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
	vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; void main() { vUv = textureMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
	fragmentShader: 'uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; void main() { gl_FragColor = vec4( texture2DProj( tDiffuse, vUv ).rgb * color, 1.0 ); }',
};
const std = ( color, roughness = 0.6, o = {} ) => new THREE.MeshStandardMaterial( { color, roughness, ...o } );

// ---------------------------------------------------------------------------------------------- surfaces
function plaster( color, seed = 0 ) {

	return createSurfaceMaterial( {
		name: 'gym-plaster', seed,
		base: { color, roughness: 0.78, metalness: 0 },
		features: { micro: { scale: 260, strength: 0.05, roughBoost: 0.02 }, roughVar: { amount: 0.08, scale: 0.9 }, tintVar: { amount: 0.03, scale: 0.35 } },
	} );

}

function wallMaterial( look, color, axis ) {

	if ( look === 'block' ) return createBlockworkMaterial( { color: color ?? '#d5d4ce', axis, variation: 0.05 } );
	if ( look === 'brick' ) {

		const m = createBlockworkMaterial( { color: color ?? '#6a5448', axis } );
		m.gymUniforms.uBk.value.set( 0.225, 0.075, 0.011, 0.42 );
		return m;

	}

	if ( look === 'panel' ) return createCladdingMaterial( { name: 'gym-panel', color: color ?? '#c9cbca', axis, sheet: 1.0, joint: 0.5, micro: 0.05, microDepth: 0.15 } );
	return plaster( color ?? '#d9d8d3' );

}

function floorMaterial( look, color, seed ) {

	if ( look === 'rubber' ) return createGymFloorMaterial( { tileSize: 1.0, color: color ?? 0x27282a, variation: 0.03, seed } );
	if ( look === 'wood' ) return createPlatformWoodMaterial( { color: color ?? 0xa1835e, boardWidth: 0.12, wear: 0.0, lacquer: 0.35, toneVar: 0.22, seed } );
	return createConcreteMaterial( { color: color ?? 0x7f7d79, joint: 3.0, roughness: 0.34, scuff: 0.6 } );

}

// ---------------------------------------------------------------------------------------------- walls
// wall frame: s runs along the wall (= world x or z), y up; at( s, y, d ) is a point d metres into the room
function wallFrames( { length, width } ) {

	const L = length / 2, W = width / 2;
	return {
		north: { half: L, axis: [ 1, 0, 0 ], n: [ 0, 0, 1 ], at: ( s, y, d ) => [ s, y, - W + d ] },
		south: { half: L, axis: [ 1, 0, 0 ], n: [ 0, 0, - 1 ], at: ( s, y, d ) => [ s, y, W - d ] },
		west: { half: W, axis: [ 0, 0, 1 ], n: [ 1, 0, 0 ], at: ( s, y, d ) => [ - L + d, y, s ] },
		east: { half: W, axis: [ 0, 0, 1 ], n: [ - 1, 0, 0 ], at: ( s, y, d ) => [ L - d, y, s ] },
	};

}

/** Box in a wall's frame: along s0..s1, up y0..y1, from d0 to d1 metres into the room (negative = into the wall). */
function wallBox( f, s0, s1, y0, y1, d0, d1 ) {

	const a = f.at( s0, y0, d0 ), b = f.at( s1, y1, d1 ), q = ( i ) => [ Math.min( a[ i ], b[ i ] ), Math.max( a[ i ], b[ i ] ) ];
	return aabb( ...q( 0 ), ...q( 1 ), ...q( 2 ) );

}

/** The solid part of a wall band y0..y1 as boxes: the band cut along the edges of its openings. */
function wallCells( f, y0, y1, holes ) {

	const cut = ( lo, hi, list ) => [ ...new Set( [ lo, hi, ...list.filter( ( v ) => v > lo && v < hi ) ] ) ].sort( ( a, b ) => a - b );
	const S = cut( - f.half - SKIN, f.half + SKIN, holes.flatMap( ( h ) => [ h.at - h.width / 2, h.at + h.width / 2 ] ) );
	const Y = cut( y0, y1, holes.flatMap( ( h ) => [ h.sill, h.sill + h.height ] ) );
	const out = [];
	for ( let i = 0; i < S.length - 1; i ++ ) for ( let j = 0; j < Y.length - 1; j ++ ) {

		const s = ( S[ i ] + S[ i + 1 ] ) / 2, y = ( Y[ j ] + Y[ j + 1 ] ) / 2;
		if ( ! holes.some( ( h ) => Math.abs( s - h.at ) < h.width / 2 && y > h.sill && y < h.sill + h.height ) ) out.push( wallBox( f, S[ i ], S[ i + 1 ], Y[ j ], Y[ j + 1 ], - SKIN, 0 ) );

	}

	return out;

}

// ---------------------------------------------------------------------------------------------- the room
export function createRoom( plan ) {

	const { room, zones, mood } = plan, { length, width, height: H } = room, L = length / 2, W = width / 2;
	const group = new THREE.Group(), shell = new THREE.Group();
	group.name = 'room';
	shell.name = 'shell'; // walls and ceiling: hidden for the plan drawing
	group.add( shell );
	const frames = wallFrames( room );
	const mesh = ( geo, material, name, o = {} ) => {

		const m = new THREE.Mesh( Array.isArray( geo ) ? merge( geo ) : geo, material );
		m.name = name;
		m.castShadow = o.cast !== false;
		m.receiveShadow = true;
		( o.parent ?? shell ).add( m );
		return m;

	};

	const M = {
		trim: std( '#2b2d30', 0.5 ), frame: std( '#26282b', 0.42, { metalness: 0.5 } ), door: std( room.doors.some( ( d ) => d.kind === 'garage' ) ? '#c9c8c3' : '#35383c', 0.5 ), handle: std( '#c5c8cb', 0.3, { metalness: 1 } ),
		glass: std( '#dfe8ea', 0.05, { transparent: true, opacity: 0.12, depthWrite: false } ),
		lamp: new THREE.MeshBasicMaterial( { name: 'gym-lamp' } ), housing: std( mood.name === 'evening' || room.ceiling.look === 'black' ? '#17181a' : '#c9cac8', 0.45 ),
	};

	// ---- walls
	const openings = [ ...room.doors, ...room.windows ];
	for ( const [ side, f ] of Object.entries( frames ) ) {

		const w = room.walls[ side ], holes = openings.filter( ( o ) => o.wall === side ), dado = Math.min( w.dado?.height ?? 0, H );
		if ( dado ) mesh( wallCells( f, 0, dado, holes ), wallMaterial( w.dado.look ?? w.look, w.dado.color, f.axis ), `wall-${side}-dado` );
		mesh( wallCells( f, dado, H, holes ), wallMaterial( w.look, w.color, f.axis ), `wall-${side}` );
		// skirting: a coved rubber strip, open at the doors
		const doors = holes.filter( ( h ) => h.sill === 0 ).sort( ( a, b ) => a.at - b.at ), strip = [];
		let s = - f.half;
		for ( const d of [ ...doors, { at: f.half + 1, width: 2 } ] ) {

			const e = d.at - d.width / 2;
			if ( e > s + 0.02 ) strip.push( wallBox( f, s, e, 0, 0.1, 0, 0.012 ), wallBox( f, s, e, 0, 0.012, 0, 0.022 ) );
			s = d.at + d.width / 2;

		}

		if ( strip.length ) mesh( strip, M.trim, `skirting-${side}`, { cast: false } );

	}

	// ---- floor, patches
	const floors = new THREE.Group();
	floors.name = 'floors';
	group.add( floors );
	const slab = ( x0, x1, z0, z1, top, material, name ) => mesh( top ? aabb( x0, x1, 0.0005, top, z0, z1 ) : aabb( x0, x1, - 0.1, 0, z0, z1 ), material, name, { parent: floors, cast: false } );
	slab( - L - SKIN, L + SKIN, - W - SKIN, W + SKIN, 0, floorMaterial( room.floor.look, room.floor.color ), 'floor' );
	zones.forEach( ( z, i ) => {

		const [ x0, x1, z0, z1 ] = z.rect, name = `zone-${i + 1}-${z.floor}`;
		if ( z.floor === 'turf' ) {

			const m = createTurfMaterial( { color: z.color ?? '#2e6b34', lanes: z.lines === false ? [ 99, 99, 99 ] : [ z0 + 0.1, ( z0 + z1 ) / 2, z1 - 0.1 ], tickFrom: x0, tickStep: 1000 } );
			slab( x0, x1, z0, z1, z.top, m, name );

		} else if ( z.floor === 'platform' ) {

			// timber where the lifter stands, rubber where the plates land; the bar runs along x, or along z with along: 'z'
			const along = z.along === 'z', c = along ? ( z0 + z1 ) / 2 : ( x0 + x1 ) / 2, h = Math.min( 0.61, ( along ? z1 - z0 : x1 - x0 ) / 4 );
			const part = ( a, b, m, n ) => ( along ? slab( x0, x1, a, b, z.top, m, n ) : slab( a, b, z0, z1, z.top, m, n ) );
			const rubber = createGymFloorMaterial( { tileSize: 50, color: '#1f2022', flecks: 0.12, variation: 0, seed: i + 3 } );
			part( along ? z0 : x0, c - h - 0.002, rubber, name );
			part( c - h, c + h, createPlatformWoodMaterial( { color: z.color ?? 0xa88a63, wear: 0.25, stance: [ along ? ( x0 + x1 ) / 2 : c, along ? c : ( z0 + z1 ) / 2, 0.5, 0.4 ], seed: i } ), `${name}-wood` );
			part( c + h + 0.002, along ? z1 : x1, rubber, name );

		} else slab( x0, x1, z0, z1, z.top, floorMaterial( z.floor, z.color, i + 1 ), name );

	} );

	// ---- ceiling
	const c = room.ceiling, ceilingColor = c.color ?? { plaster: '#e4e3df', tiles: '#dedfdc', joists: '#cfcdc6', black: '#1d1e20' }[ c.look ];
	let soffit = H; // the lights hang from here
	mesh( aabb( - L - SKIN, L + SKIN, H, H + 0.15, - W - SKIN, W + SKIN ), plaster( ceilingColor, 5 ), 'ceiling' );
	if ( c.look === 'tiles' ) {

		const bars = [];
		for ( let x = Math.ceil( - L / 0.6 ) * 0.6; x < L; x += 0.6 ) bars.push( aabb( x - 0.012, x + 0.012, H - 0.006, H, - W, W ) );
		for ( let z = Math.ceil( - W / 0.6 ) * 0.6; z < W; z += 0.6 ) bars.push( aabb( - L, L, H - 0.006, H, z - 0.012, z + 0.012 ) );
		mesh( bars, std( '#f0f0ec', 0.5 ), 'ceiling-grid', { cast: false } );

	} else if ( c.look === 'joists' ) {

		const alongX = length < width, run = alongX ? W : L, list = [];
		for ( let p = - Math.floor( run / 0.6 ) * 0.6; p <= run; p += 0.6 ) list.push( alongX ? aabb( - L, L, H - 0.17, H, p - 0.024, p + 0.024 ) : aabb( p - 0.024, p + 0.024, H - 0.17, H, - W, W ) );
		mesh( list, createPlatformWoodMaterial( { color: c.color ?? 0xa8977a, boardWidth: 1, wear: 0, lacquer: 0.02, roughness: 0.75, grain: 0.3 } ), 'joists' );
		soffit = H - 0.17;

	} else if ( c.look === 'black' ) {

		// dark structure and one round duct along the long side
		const alongX = length >= width, run = alongX ? L : W, half = alongX ? W : L, beams = [];
		for ( let p = - Math.floor( run / 2.4 ) * 2.4; p <= run; p += 2.4 ) beams.push( ...[ [ 0.07, H - 0.2, H - 0.188 ], [ 0.006, H - 0.2, H ] ].map( ( [ w, y0, y1 ] ) => ( alongX ? aabb( p - w, p + w, y0, y1, - W, W ) : aabb( - L, L, y0, y1, p - w, p + w ) ) ) );
		mesh( beams, std( '#202124', 0.55 ), 'beams' );
		if ( H >= 2.9 ) {

			const r = 0.16, list = [ new THREE.CylinderGeometry( r, r, run * 2 - 0.3, 28 ).rotateZ( Math.PI / 2 ) ];
			for ( let p = - run + 0.6; p < run; p += 1.2 ) list.push( new THREE.TorusGeometry( r, 0.008, 6, 28 ).rotateY( Math.PI / 2 ).translate( p, 0, 0 ) );
			for ( const g of list ) alongX ? g.translate( 0, H - 0.4, half - 0.55 ) : g.rotateY( Math.PI / 2 ).translate( half - 0.55, H - 0.4, 0 );
			mesh( list, std( '#6d7072', 0.4, { metalness: 0.75 } ), 'duct' );

		}

		soffit = H - 0.2;

	}

	// ---- ceiling lights: rows of slim linear fittings
	const lamps = lampLines( plan, soffit );
	const bodies = [], tubes = [];
	for ( const l of lamps ) {

		const alongX = l.a[ 1 ] === l.b[ 1 ], a = Math.min( l.a[ alongX ? 0 : 1 ], l.b[ alongX ? 0 : 1 ] ), b = Math.max( l.a[ alongX ? 0 : 1 ], l.b[ alongX ? 0 : 1 ] ), q = l.a[ alongX ? 1 : 0 ];
		const box = ( s0, s1, y0, y1, w ) => ( alongX ? aabb( s0, s1, y0, y1, q - w, q + w ) : aabb( q - w, q + w, y0, y1, s0, s1 ) );
		const n = Math.max( 1, Math.round( ( b - a ) / 1.5 ) ), step = ( b - a ) / n;
		for ( let i = 0; i < n; i ++ ) {

			const s0 = a + i * step + 0.01, s1 = a + ( i + 1 ) * step - 0.01;
			bodies.push( box( s0, s1, l.y, l.y + 0.06, 0.05 ) );
			tubes.push( box( s0 + 0.012, s1 - 0.012, l.y - 0.006, l.y, 0.04 ) );
			for ( const s of [ s0 + 0.2, s1 - 0.2 ] ) bodies.push( box( s - 0.004, s + 0.004, l.y + 0.06, H, 0.004 ) );

		}

	}

	if ( bodies.length ) {

		mesh( bodies, M.housing, 'light-fittings', { cast: false } );
		mesh( tubes, M.lamp, 'light-tubes', { cast: false } );

	}

	for ( const [ i, s ] of room.strips.entries() ) {

		const f = frames[ s.wall ], m = new THREE.MeshBasicMaterial( { color: new THREE.Color( s.color ).multiplyScalar( s.power ?? 5 ), name: 'gym-strip' } );
		const s0 = s.from ?? - f.half + 0.02, s1 = s.to ?? f.half - 0.02;
		mesh( wallBox( f, s0, s1, s.y - 0.012, s.y + 0.012, 0.012, 0.024 ), m, `strip-${i + 1}`, { cast: false } );
		mesh( wallBox( f, s0, s1, s.y - 0.018, s.y + 0.018, 0, 0.012 ), M.frame, `strip-${i + 1}-rail`, { cast: false } );

	}

	// ---- doors and windows
	const joinery = [ ...room.doors.map( ( d, i ) => [ `door-${i + 1}`, doorParts( frames[ d.wall ], d ) ] ), ...room.windows.map( ( w, i ) => [ `window-${i + 1}`, windowParts( frames[ w.wall ], w ) ] ) ];
	for ( const [ name, parts ] of joinery ) for ( const [ k, list ] of Object.entries( parts ) ) if ( list.length ) mesh( list, M[ k ], `${name}-${k}`, { cast: k !== 'glass' } );

	// ---- mirrors: silvered panels 1.2 m wide with a real reflection
	const mirrors = [];
	for ( const [ i, m ] of room.mirrors.entries() ) {

		const f = frames[ m.wall ], n = Math.max( 1, Math.round( m.width / 1.2 ) ), p = m.width / n, px = Math.round( THREE.MathUtils.clamp( m.width * 460, 512, 2048 ) ), back = [];
		const geo = merge( Array.from( { length: n }, ( _, k ) => new THREE.PlaneGeometry( p - 0.004, m.height ).translate( - m.width / 2 + ( k + 0.5 ) * p, 0, 0 ) ) );
		const mirror = new Reflector( geo, { textureWidth: px, textureHeight: Math.round( px * m.height / m.width ), clipBias: 0, multisample: 4, color: 0xdfe5e3, shader: SILVER } );
		mirror.position.set( ...f.at( m.at, m.sill + m.height / 2, 0.012 ) );
		mirror.lookAt( mirror.position.clone().add( new THREE.Vector3( ...f.n ) ) );
		mirror.name = `mirror-${i + 1}`;
		mirror.material.transparent = true; // keeps it out of the ambient occlusion pass
		shell.add( mirror );
		mirrors.push( mirror );
		back.push( wallBox( f, m.at - m.width / 2, m.at + m.width / 2, m.sill, m.sill + m.height, 0, 0.004 ) );
		for ( const y of [ m.sill, m.sill + m.height ] ) back.push( wallBox( f, m.at - m.width / 2, m.at + m.width / 2, y - 0.012, y + 0.012, 0, 0.018 ) );
		mesh( back, M.frame, `mirror-${i + 1}-rails` );

	}

	return { group, shell, floors, lamps, materials: M, mirrors, openings, frames };

}

// ---------------------------------------------------------------------------------------------- lights
/** The lamp rows: room.lights = false | { rows, inset, y } | [ [ x0, z0, x1, z1 ], ... ]; by default a row every 2.4 m along the long side. */
function lampLines( { room }, soffit ) {

	if ( room.lights === false ) return [];
	const { length, width } = room, alongX = length >= width, long = ( alongX ? length : width ) / 2, short = alongX ? width : length;
	const o = Array.isArray( room.lights ) ? {} : room.lights ?? {};
	const y = o.y ?? Math.max( soffit - 0.1, room.height > 3.4 ? Math.min( soffit - 0.1, room.height - 0.5 ) : 0 );
	if ( Array.isArray( room.lights ) ) return room.lights.map( ( [ x0, z0, x1, z1 ] ) => ( { a: [ x0, z0 ], b: [ x1, z1 ], y } ) );
	const rows = o.rows ?? Math.max( 2, Math.round( short / 2.4 ) ), inset = o.inset ?? Math.min( 1.0, long * 0.25 );
	return Array.from( { length: rows }, ( _, i ) => {

		const p = ( ( i + 0.5 ) / rows - 0.5 ) * short;
		return alongX ? { a: [ - long + inset, p ], b: [ long - inset, p ], y } : { a: [ p, - long + inset ], b: [ p, long - inset ], y };

	} );

}

// ---------------------------------------------------------------------------------------------- doors and windows
function doorParts( f, d ) {

	const s0 = d.at - d.width / 2, s1 = d.at + d.width / 2, h = d.height, out = { frame: [], door: [], glass: [], handle: [] };
	const box = ( list, ...a ) => out[ list ].push( wallBox( f, ...a ) );
	box( 'frame', s0 - 0.05, s0 + 0.03, 0, h + 0.05, - 0.12, 0.015 );
	box( 'frame', s1 - 0.03, s1 + 0.05, 0, h + 0.05, - 0.12, 0.015 );
	box( 'frame', s0 + 0.03, s1 - 0.03, h - 0.03, h + 0.05, - 0.12, 0.015 );
	if ( d.kind === 'garage' ) {

		// sectional door: panels in the opening, the open share of them stowed under the ceiling on rails
		const n = Math.max( 3, Math.round( h / 0.53 ) ), p = h / n, up = Math.round( ( d.open ?? 0 ) * n );
		for ( let i = up; i < n; i ++ ) {

			const y0 = ( i ) * p, y1 = y0 + p - 0.006;
			box( 'door', s0 + 0.03, s1 - 0.03, y0, y1, - 0.1, - 0.055 );
			const cells = Math.max( 2, Math.round( d.width / 0.65 ) ), w = ( d.width - 0.06 ) / cells;
			for ( let k = 0; k < cells; k ++ ) box( 'door', s0 + 0.03 + k * w + 0.05, s0 + 0.03 + ( k + 1 ) * w - 0.05, y0 + 0.07, y1 - 0.07, - 0.055, - 0.045 );

		}

		for ( const s of [ s0 - 0.03, s1 + 0.03 ] ) {

			box( 'handle', s - 0.012, s + 0.012, 0, h + 0.12, 0.015, 0.05 );
			box( 'handle', s - 0.012, s + 0.012, h + 0.1, h + 0.125, 0.05, h + 0.2 );

		}

		for ( let i = 0; i < up; i ++ ) box( 'door', s0 + 0.02, s1 - 0.02, h + 0.06, h + 0.1, 0.15 + i * p, 0.15 + ( i + 1 ) * p - 0.006 );
		return out;

	}

	const leaves = d.width > 1.3 ? 2 : 1, w = ( d.width - 0.06 ) / leaves;
	for ( let i = 0; i < leaves; i ++ ) {

		const a = s0 + 0.03 + i * w + 0.003, b = a + w - 0.006, hinge = i ? b : a, free = i ? a : b, dir = Math.sign( hinge - free );
		if ( d.kind === 'glass' ) {

			for ( const [ x0, x1, y0, y1 ] of [ [ a, a + 0.07, 0.01, h - 0.035 ], [ b - 0.07, b, 0.01, h - 0.035 ], [ a + 0.07, b - 0.07, 0.01, 0.13 ], [ a + 0.07, b - 0.07, h - 0.12, h - 0.035 ] ] ) box( 'frame', x0, x1, y0, y1, - 0.075, - 0.03 );
			box( 'glass', a + 0.07, b - 0.07, 0.13, h - 0.12, - 0.056, - 0.05 );
			box( 'handle', free + dir * 0.03, free + dir * 0.055, 0.75, 1.45, - 0.0, 0.025 );
			for ( const y of [ 0.8, 1.4 ] ) box( 'handle', free + dir * 0.035, free + dir * 0.05, y - 0.008, y + 0.008, - 0.03, 0.002 );

		} else {

			box( 'door', a, b, 0.008, h - 0.035, - 0.075, - 0.03 );
			box( 'handle', free + dir * 0.05, free + dir * 0.18, 1.0, 1.02, - 0.0, 0.018 );
			box( 'handle', free + dir * 0.05, free + dir * 0.075, 0.99, 1.03, - 0.03, 0.0 );

		}

	}

	return out;

}

function windowParts( f, w ) {

	const s0 = w.at - w.width / 2, s1 = w.at + w.width / 2, y0 = w.sill, y1 = w.sill + w.height, out = { frame: [], glass: [], housing: [] };
	const box = ( list, ...a ) => out[ list ].push( wallBox( f, ...a ) ), t = 0.045;
	box( 'frame', s0, s0 + t, y0, y1, - 0.16, - 0.1 );
	box( 'frame', s1 - t, s1, y0, y1, - 0.16, - 0.1 );
	box( 'frame', s0 + t, s1 - t, y0, y0 + t, - 0.16, - 0.1 );
	box( 'frame', s0 + t, s1 - t, y1 - t, y1, - 0.16, - 0.1 );
	const n = Math.max( 1, Math.round( w.width / 0.95 ) ), p = w.width / n;
	for ( let i = 1; i < n; i ++ ) box( 'frame', s0 + i * p - 0.025, s0 + i * p + 0.025, y0 + t, y1 - t, - 0.16, - 0.1 );
	box( 'glass', s0 + t, s1 - t, y0 + t, y1 - t, - 0.134, - 0.128 );
	box( 'housing', s0 - 0.04, s1 + 0.04, y0 - 0.03, y0, - 0.1, 0.03 ); // sill board
	return out;

}
