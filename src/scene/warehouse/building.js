// The warehouse shell: lattice-truss steel frame on UC columns, Z purlins and side rails,
// insulated profiled cladding (anthracite trapezoidal skin outside, white micro-rib liner inside),
// blockwork plinth / dado, clerestory glazing, rooflights, roller doors, entrance, gutters and
// flashings, the east block (changing rooms + reception) with the cardio mezzanine, high-bay
// lights, spiral ducts, the zone floors (polished concrete, rubber, platforms, turf) and the yard.
// Every repeated member is instanced or merged; geometry that carries world-space patterns
// (floors, walls, roof) is baked in world coordinates.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BUILDING as B, ZONES, FLOORS, SLOTS, PLINTHS } from './layout.js';
import { aabb, beam, rod, iSection, zSection, cSection, frame, cells, flatPanels, profiledSheet, merge, mesh } from './geom.js';
import { createCladdingMaterial } from './materials.js';
import { signLetters, signWidth, numberTexture, haloTexture } from './sign.js';

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const D2R = Math.PI / 180;

// LED light lines (x or z runs): over the aisles in the hall, along the deck. gi.js bakes their light, the fittings are built below.
export const LED_LINES = [
	...[ - 8.1, - 1.9, 3.7, 10.0 ].map( ( z ) => ( { a: [ - 19.2, z ], b: [ 12.2, z ], y: 6.42 } ) ),
	{ a: [ - 19.2, - 11.7 ], b: [ 12.2, - 11.7 ], y: 6.42, gain: 0.8 }, // washes the rack wall
	...[ 14.9, 18.9 ].map( ( x ) => ( { a: [ x, - 12 ], b: [ x, 12 ], y: 6.42, gain: 0.85 } ) ),
	{ a: [ 11.8, - 8.6 ], b: [ 11.8, 0.2 ], y: 3.3, gain: 1.5, spread: 0.8, built: false }, // the strip under the deck edge, aimed back at the dumbbells: placed in front of them so it lights their faces
];

export const DUCT_Z = [ - 7.1, 7.1 ]; // clear of the speakers at z +-6.3

/** Only the triangles of a box that face the room (toward the frame's inside). */
function facing( g, f ) {

	const s = g.index ? g.toNonIndexed() : g, p = s.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), keep = [];
	for ( let i = 0; i < p.count; i += 3 ) {

		a.fromBufferAttribute( p, i ); b.fromBufferAttribute( p, i + 1 ); c.fromBufferAttribute( p, i + 2 );
		const n = b.clone().sub( a ).cross( c.clone().sub( a ) ).normalize();
		if ( n.z * Math.sign( a.z ) < - 0.9 || Math.abs( n.z ) < 0.1 && n.x * Math.sign( a.x ) < - 0.9 && Math.abs( a.x ) > 20.4 ) for ( const v of [ a, b, c ] ) keep.push( v.x, v.y, v.z );

	}

	const out = new THREE.BufferGeometry();
	out.setAttribute( 'position', new THREE.Float32BufferAttribute( keep, 3 ) );
	out.computeVertexNormals();
	return out;

}

export function createBuilding( M ) {

	const root = new THREE.Group();
	root.name = 'warehouse';
	const parts = {};
	for ( const k of [ 'floors', 'walls', 'roof', 'structure', 'services', 'lights', 'eastBlock', 'exterior', 'fittings' ] ) {

		parts[ k ] = new THREE.Group();
		parts[ k ].name = `warehouse-${k}`;
		root.add( parts[ k ] );

	}

	const L2 = B.length / 2, W2 = B.span / 2;
	const T = Math.tan( B.pitchDeg * D2R ), C = Math.cos( B.pitchDeg * D2R ), S = Math.sin( B.pitchDeg * D2R );
	const roofY = ( z ) => B.eaves + ( W2 - Math.abs( z ) ) * T; // outer roof surface
	const ridge = roofY( 0 );
	const colZ = W2 - 0.43; // column centre line (inner flange 0.58 m inside the skin)
	const chordTop = ( z ) => roofY( z ) - B.skin - 0.2 - 0.075; // top chord centre under liner + purlins
	const chordBot = B.trussBottom + 0.075;
	const frameX = [];
	for ( let i = 0; i <= B.length / B.bay; i ++ ) frameX.push( THREE.MathUtils.clamp( - L2 + i * B.bay, - L2 + 0.45, L2 - 0.45 ) );

	const exteriorMaterials = [ M.skinWall, M.skinWallZ, M.skinRoof, M.plinth, M.plinthZ, M.asphalt, M.concreteYard, M.grass, M.glassExt, M.rooflightExt, M.foliage, M.bark, M.fence ];
	M.rollerSlat = createCladdingMaterial( { name: 'roller-slat', color: 0x8d9296, roughness: 0.42, metalness: 0.55, axis: [ 0, 1, 0 ], up: [ 1, 0, 0 ], sheet: 0.076, joint: 0.35, micro: 0.076, microDepth: 0.35 } );
	exteriorMaterials.push( M.rollerSlat );

	// box in a wall frame (u along, v up, h out)
	const fbox = ( f, u0, u1, v0, v1, h0, h1 ) => {

		const g = new THREE.BoxGeometry( Math.abs( u1 - u0 ), Math.abs( v1 - v0 ), Math.abs( h1 - h0 ) );
		const c = f.o.clone().addScaledVector( f.u, ( u0 + u1 ) / 2 ).addScaledVector( f.v, ( v0 + v1 ) / 2 ).addScaledVector( f.n, ( h0 + h1 ) / 2 );
		g.applyMatrix4( new THREE.Matrix4().makeBasis( f.u, f.v, f.n ).setPosition( c ) );
		return g;

	};

	// -------------------------------------------------------------------------------- walls
	const windowsOf = () => {

		const w = [];
		for ( let i = 0; i < B.length / B.bay; i ++ ) {

			const xa = - L2 + i * B.bay;
			w.push( [ xa + 0.75, xa + B.bay - 0.75, B.clerestory[ 0 ], B.clerestory[ 1 ] ] );

		}

		return w;

	};

	const rd = B.rollerDoor, ent = B.entrance;
	const WALLS = [
		{ name: 'south', f: frame( [ 0, 0, W2 ], [ 1, 0, 0 ], [ 0, 1, 0 ] ), u: [ - L2, L2 ], top: () => B.eaves, axis: 'x',
			holes: [ [ rd.x[ 0 ], rd.x[ 1 ], 0, rd.height ] ], windows: windowsOf() },
		{ name: 'north', f: frame( [ 0, 0, - W2 ], [ - 1, 0, 0 ], [ 0, 1, 0 ] ), u: [ - L2, L2 ], top: () => B.eaves, axis: 'x',
			holes: [], windows: windowsOf() },
		{ name: 'east', f: frame( [ L2, 0, 0 ], [ 0, 0, - 1 ], [ 0, 1, 0 ] ), u: [ - W2, W2 ], top: ( u ) => roofY( u ), axis: 'z', gable: true,
			holes: [ [ - ent.z[ 1 ], - ent.z[ 0 ], 0, ent.height ] ], windows: [] },
		{ name: 'west', f: frame( [ - L2, 0, 0 ], [ 0, 0, 1 ], [ 0, 1, 0 ] ), u: [ - W2, W2 ], top: ( u ) => roofY( u ), axis: 'z', gable: true,
			holes: [], windows: [] },
	];

	for ( const w of WALLS ) {

		const top = w.gable ? w.top : null;
		const vTop = w.gable ? Infinity : B.eaves;
		const holes = [ ...w.holes, ...w.windows ];
		// outer skin: profiled sheet from the plinth up
		const skinCells = cells( w.u[ 0 ], w.u[ 1 ], B.plinth, vTop, holes );
		const skin = mesh( profiledSheet( w.f, skinCells, { pitch: 0.25, depth: 0.032, top } ), w.axis === 'x' ? M.skinWall : M.skinWallZ, `skin-${w.name}` );
		parts.walls.add( skin );
		// drip flashing over the plinth
		const drip = merge( cells( w.u[ 0 ], w.u[ 1 ], B.plinth - 0.06, B.plinth, holes ).map( ( c ) => fbox( w.f, c[ 0 ], c[ 1 ], c[ 2 ], c[ 3 ], - 0.02, 0.06 ) ) );
		parts.walls.add( mesh( drip, M.steel, `drip-${w.name}` ) );
		// liner (inside face of the insulated panel) above the dado
		const linerTop = w.gable ? ( u ) => w.top( u ) - B.skin - 0.01 : null;
		const linerCells = cells( w.u[ 0 ] + ( w.gable ? 0.12 : 0.12 ), w.u[ 1 ] - 0.12, B.dado, w.gable ? Infinity : B.eaves - B.skin, holes );
		parts.walls.add( mesh( flatPanels( w.f, linerCells, { h: - B.skin, flip: true, top: linerTop } ), w.axis === 'x' ? M.linerWall : M.linerWallZ, `liner-${w.name}`, { cast: false } ) );
		// blockwork: exterior plinth face + interior dado face (one wall, two faces)
		for ( const c of cells( w.u[ 0 ] + ( w.gable ? 0.4 : 0.02 ), w.u[ 1 ] - ( w.gable ? 0.4 : 0.02 ), 0, B.dado, w.holes ) ) {

			const g = fbox( w.f, c[ 0 ], c[ 1 ], c[ 2 ], c[ 3 ], - 0.4, - 0.02 );
			const side = w.axis === 'x' ? M.blockX : M.blockZ, end = w.gable ? side : M.plinthZ; // the long walls own the corners
			const m = new THREE.Mesh( g, [ end, end, side, side, w.axis === 'x' ? M.plinth : M.plinthZ, side ] );
			m.name = `blockwork-${w.name}`;
			m.castShadow = m.receiveShadow = true;
			parts.walls.add( m );

		}

		// window frames, glass, reveals
		const fr = [], glass = [];
		for ( const [ u0, u1, v0, v1 ] of w.windows ) {

			fr.push( fbox( w.f, u0, u1, v0 - 0.06, v0, - B.skin - 0.04, 0.05 ) ); // sill
			fr.push( fbox( w.f, u0, u1, v1, v1 + 0.06, - B.skin - 0.04, 0.05 ) ); // head
			fr.push( fbox( w.f, u0 - 0.05, u0, v0, v1, - B.skin - 0.04, 0.05 ) );
			fr.push( fbox( w.f, u1, u1 + 0.05, v0, v1, - B.skin - 0.04, 0.05 ) );
			for ( let k = 1; k < 4; k ++ ) {

				const um = u0 + ( u1 - u0 ) * k / 4;
				fr.push( fbox( w.f, um - 0.025, um + 0.025, v0, v1, - 0.04, 0.05 ) );

			}

			fr.push( fbox( w.f, u0, u1, ( v0 + v1 ) / 2 - 0.02, ( v0 + v1 ) / 2 + 0.02, - 0.03, 0.04 ) ); // transom
			glass.push( fbox( w.f, u0, u1, v0, v1, 0.0, 0.006 ) );

		}

		if ( fr.length ) {

			parts.walls.add( mesh( merge( fr ), M.aluminium, `window-frames-${w.name}` ) );
			const gm = mesh( merge( glass ), M.glass, `glass-${w.name}`, { cast: false } );
			parts.walls.add( gm );
			// one-sided panes facing the room: a camera exposed for the room sees the day outside blown out
			const glare = w.windows.map( ( [ u0, u1, v0, v1 ] ) => fbox( w.f, u0, u1, v0, v1, 0.008, 0.009 ) );
			parts.walls.add( mesh( merge( glare.map( ( g ) => facing( g, w.f ) ) ), M.glare, `glare-${w.name}`, { cast: false } ) );

		}

		// side rails (galvanised) between columns, cut at openings
		const railH = [ 2.6, 4.1, B.clerestory[ 0 ] - 0.1, B.clerestory[ 1 ] + 0.1 ];
		if ( ! w.gable ) railH.push( B.eaves - 0.35 );
		const rails = [];
		for ( const y of railH ) {

			const segs = cells( w.u[ 0 ] + 0.3, w.u[ 1 ] - 0.3, y - 0.075, y + 0.075, w.holes );
			for ( const c of segs ) {

				if ( w.gable && y + 0.075 > w.top( c[ 0 ] ) - 0.4 ) continue;
				rails.push( fbox( w.f, c[ 0 ], c[ 1 ], c[ 2 ], c[ 3 ], - B.skin - 0.07, - B.skin ) );

			}

		}

		parts.structure.add( mesh( merge( rails ), M.galv, `side-rails-${w.name}` ) );

		// wall bracing in the end bays of the long walls (flat bars, X)
		if ( ! w.gable ) {

			const br = [];
			for ( const [ ua, ub ] of [ [ - L2 + 0.45, - L2 + B.bay ], [ L2 - B.bay, L2 - 0.45 ] ] ) {

				const p = ( u, v ) => w.f.o.clone().addScaledVector( w.f.u, u ).addScaledVector( w.f.v, v ).addScaledVector( w.f.n, - 0.43 + 0.17 );
				br.push( beam( p( ua, 2.45 ), p( ub, B.eaves - 0.5 ), 0.06, 0.012, w.f.n ) );
				br.push( beam( p( ua, B.eaves - 0.5 ), p( ub, 2.45 ), 0.06, 0.012, w.f.n ) );

			}

			parts.structure.add( mesh( merge( br ), M.steel, `wall-bracing-${w.name}` ) );

		}

	}

	// closers in the panel thickness where wall and roof linings meet: without them the sky shows through as a dotted blue line
	{

		const cl = [], x = L2 - 0.078;
		for ( const s of [ - 1, 1 ] ) {

			const zz = ( a, b ) => [ Math.min( s * a, s * b ), Math.max( s * a, s * b ) ];
			cl.push( aabb( - L2 + 0.05, L2 - 0.05, B.eaves - 0.2, B.eaves - 0.04, ...zz( W2 - 0.115, W2 - 0.04 ) ) );
			cl.push( aabb( - L2 + 0.05, L2 - 0.05, B.eaves - 0.075, B.eaves - 0.04, ...zz( W2 - 0.22, W2 - 0.04 ) ) );
			for ( const e of [ - 1, 1 ] ) cl.push( beam( V( e * x, B.eaves - 0.09, s * W2 ), V( e * x, ridge - 0.09, 0 ), 0.074, 0.12, V( 1, 0, 0 ) ) );

		}

		parts.walls.add( mesh( merge( cl ), M.linerWall, 'eaves-closers' ) );

	}

	// corner flashings, gutters, downpipes, barge + ridge
	{

		const fl = [];
		for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) {

			const x = sx * ( L2 + 0.04 ), z = sz * ( W2 + 0.04 );
			fl.push( aabb( x - 0.1, x + 0.1, B.plinth - 0.06, B.eaves + 0.02, z - 0.1, z + 0.1 ) );

		}

		for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) {

			fl.push( beam( V( sx * ( L2 + 0.06 ), B.eaves + 0.05, sz * ( W2 + 0.3 ) ), V( sx * ( L2 + 0.06 ), ridge + 0.08, 0 ), 0.12, 0.26, V( 1, 0, 0 ) ) );

		}

		for ( const sz of [ - 1, 1 ] ) {

			// ridge cap leaves
			const a = V( - L2 - 0.3, ridge + 0.05, 0 ), b = V( L2 + 0.3, ridge + 0.05, 0 );
			fl.push( beam( a.clone().add( V( 0, - 0.02, sz * 0.15 ) ), b.clone().add( V( 0, - 0.02, sz * 0.15 ) ), 0.3, 0.025, V( 0, 0, 1 ) ) );

		}

		parts.exterior.add( mesh( merge( fl ), M.steel, 'flashings' ) );
		const gut = [], dp = [];
		for ( const sz of [ - 1, 1 ] ) {

			gut.push( aabb( - L2 - 0.3, L2 + 0.3, B.eaves - 0.28, B.eaves - 0.02, sz * ( W2 + 0.06 ), sz * ( W2 + 0.36 ) ) );
			for ( const x of [ - L2 + 0.35, - 9, 3, 15, L2 - 0.35 ] ) {

				if ( sz > 0 && x > rd.x[ 0 ] - 0.5 && x < rd.x[ 1 ] + 0.5 ) continue;
				dp.push( rod( V( x, 0.05, sz * ( W2 + 0.16 ) ), V( x, B.eaves - 0.2, sz * ( W2 + 0.16 ) ), 0.055, 12 ) );

			}

		}

		parts.exterior.add( mesh( merge( gut ), M.steel, 'gutters' ) );
		parts.exterior.add( mesh( merge( dp ), M.steel, 'downpipes' ) );

	}

	// -------------------------------------------------------------------------------- roof
	const slopeLen = W2 / C;
	const ROOFS = [
		{ name: 'south', f: frame( [ 0, B.eaves, W2 ], [ 1, 0, 0 ], [ 0, S, - C ] ), lights: ( xa ) => xa + 1.5, sign: 1 },
		{ name: 'north', f: frame( [ 0, B.eaves, - W2 ], [ - 1, 0, 0 ], [ 0, S, C ] ), lights: ( xa ) => - ( xa + 4.5 ), sign: - 1 },
	];
	const rooflights = [];
	for ( const r of ROOFS ) {

		const holes = [];
		for ( let i = 0; i < B.length / B.bay; i ++ ) {

			const uc = r.lights( - L2 + i * B.bay );
			holes.push( [ uc - 0.5, uc + 0.5, 2.6, W2 - 3 ] );

		}

		rooflights.push( ...holes.map( ( h ) => ( { r, h } ) ) );
		const skin = mesh( profiledSheet( r.f, cells( - L2 - 0.3, L2 + 0.3, - 0.35, slopeLen + 0.01, holes ), { pitch: 0.25, depth: 0.035 } ), M.skinRoof, `roof-skin-${r.name}` );
		parts.roof.add( skin );
		const sheets = mesh( profiledSheet( r.f, holes, { pitch: 0.25, depth: 0.035 } ), M.rooflightExt, `rooflight-skin-${r.name}`, { cast: false } );
		parts.roof.add( sheets );
		// liner + rooflight diffusers from inside
		parts.roof.add( mesh( flatPanels( r.f, cells( - L2 + 0.12, L2 - 0.12, 0.13, slopeLen, holes ), { h: - B.skin, flip: true } ), M.linerRoof, `roof-liner-${r.name}`, { cast: false } ) );
		parts.roof.add( mesh( flatPanels( r.f, holes, { h: - B.skin + 0.01, flip: true } ), M.rooflight, `rooflight-${r.name}`, { cast: false } ) );
		// rooflight upstands (reveal boxes)
		const up = [];
		for ( const [ u0, u1, v0, v1 ] of holes ) {

			up.push( fbox( r.f, u0 - 0.03, u0, v0, v1, - B.skin, 0.03 ) );
			up.push( fbox( r.f, u1, u1 + 0.03, v0, v1, - B.skin, 0.03 ) );
			up.push( fbox( r.f, u0, u1, v0 - 0.03, v0, - B.skin, 0.03 ) );
			up.push( fbox( r.f, u0, u1, v1, v1 + 0.03, - B.skin, 0.03 ) );

		}

		parts.roof.add( mesh( merge( up ), M.paintWhite, `rooflight-upstands-${r.name}` ) );

	}

	// -------------------------------------------------------------------------------- frame
	const tmp = new THREE.Object3D();
	const inst = ( geo, mat, mats, name, cast = true ) => {

		const im = new THREE.InstancedMesh( geo, mat, mats.length );
		mats.forEach( ( m, i ) => im.setMatrixAt( i, m ) );
		im.name = name;
		im.castShadow = cast;
		im.receiveShadow = true;
		im.userData.castShadow = cast;
		im.computeBoundingSphere();
		return im;

	};

	const mtx = ( x, y, z, rx = 0, ry = 0, rz = 0 ) => {

		tmp.position.set( x, y, z );
		tmp.rotation.set( rx, ry, rz );
		tmp.updateMatrix();
		return tmp.matrix.clone();

	};

	// columns (UC 305) under every truss end
	{

		const h = chordTop( colZ ) - 0.08;
		const g = iSection( 0.31, 0.305, 0.011, 0.016, h );
		g.rotateX( - Math.PI / 2 );
		const plates = merge( [ aabb( - 0.22, 0.22, 0, 0.025, - 0.22, 0.22 ), aabb( - 0.18, 0.18, h, h + 0.025, - 0.2, 0.2 ) ] );
		const m = [];
		for ( const x of frameX ) for ( const z of [ - colZ, colZ ] ) m.push( mtx( x, 0, z ) );
		parts.structure.add( inst( g, M.steel, m, 'columns' ) );
		parts.structure.add( inst( plates, M.steel, m, 'column-plates' ) );
		// gable wind posts up to the end truss
		const posts = [], pg = iSection( 0.25, 0.146, 0.008, 0.012, B.trussBottom );
		pg.rotateX( - Math.PI / 2 );
		for ( const z of [ - 9, - 3, 3, 9 ] ) posts.push( mtx( L2 - 0.43, 0, z, 0, Math.PI / 2 ) );
		for ( const z of [ - 9, - 3, 3, 9 ] ) posts.push( mtx( - L2 + 0.43, 0, z, 0, Math.PI / 2 ) );
		parts.structure.add( inst( pg, M.steel, posts, 'gable-posts' ) );

	}

	// lattice trusses (Pratt): one merged geometry, instanced on every frame line
	{

		const g = [];
		const side = V( 1, 0, 0 );
		const n = 8, d = colZ / n;
		const zs = [];
		for ( let k = - n; k <= n; k ++ ) zs.push( k * d );
		g.push( beam( V( 0, chordBot, - colZ - 0.1 ), V( 0, chordBot, colZ + 0.1 ), 0.15, 0.15, side ) );
		g.push( beam( V( 0, chordTop( colZ ) + 0.02, - colZ - 0.1 ), V( 0, chordTop( 0 ), 0.05 ), 0.15, 0.15, side ) );
		g.push( beam( V( 0, chordTop( 0 ), - 0.05 ), V( 0, chordTop( colZ ) + 0.02, colZ + 0.1 ), 0.15, 0.15, side ) );
		for ( let i = 0; i < zs.length; i ++ ) {

			const z = zs[ i ];
			g.push( beam( V( 0, chordBot + 0.07, z ), V( 0, chordTop( z ) - 0.07, z ), 0.09, 0.09, side ) );
			if ( i < zs.length - 1 ) {

				const z2 = zs[ i + 1 ];
				// diagonals slope down towards midspan
				if ( z2 <= 0 ) g.push( beam( V( 0, chordTop( z ) - 0.06, z ), V( 0, chordBot + 0.06, z2 ), 0.08, 0.08, side ) );
				else g.push( beam( V( 0, chordBot + 0.06, z ), V( 0, chordTop( z2 ) - 0.06, z2 ), 0.08, 0.08, side ) );

			}

			// gusset plates
			g.push( aabb( - 0.006, 0.006, chordBot - 0.09, chordBot + 0.14, z - 0.16, z + 0.16 ) );
			g.push( aabb( - 0.006, 0.006, chordTop( z ) - 0.14, chordTop( z ) + 0.06, z - 0.16, z + 0.16 ) );

		}

		// knee plates on the columns
		for ( const s of [ - 1, 1 ] ) g.push( aabb( - 0.075, 0.075, chordBot - 0.25, chordTop( colZ ) + 0.06, s * colZ - 0.075, s * colZ + 0.075 ) );
		const truss = merge( g );
		parts.structure.add( inst( truss, M.steel, frameX.map( ( x ) => mtx( x, 0, 0 ) ), 'trusses' ) );

		// longitudinal ties at bottom-chord level + roof bracing rods in the end bays
		const ties = [];
		for ( const z of [ - colZ / 2, 0, colZ / 2 ] ) ties.push( beam( V( frameX[ 0 ], chordBot, z ), V( frameX[ frameX.length - 1 ], chordBot, z ), 0.1, 0.1, V( 0, 0, 1 ) ) );
		for ( const [ xa, xb ] of [ [ frameX[ 0 ], frameX[ 1 ] ], [ frameX[ frameX.length - 2 ], frameX[ frameX.length - 1 ] ] ] ) {

			for ( const s of [ - 1, 1 ] ) {

				const za = s * colZ, zb = s * colZ / 2;
				const y = ( z ) => chordTop( z ) + 0.09;
				ties.push( rod( V( xa, y( za ), za ), V( xb, y( zb ), zb ), 0.012, 6 ) );
				ties.push( rod( V( xa, y( zb ), zb ), V( xb, y( za ), za ), 0.012, 6 ) );
				ties.push( rod( V( xa, y( zb ), zb ), V( xb, y( 0 ), 0 ), 0.012, 6 ) );
				ties.push( rod( V( xa, y( 0 ), 0 ), V( xb, y( zb ), zb ), 0.012, 6 ) );

			}

		}

		parts.structure.add( mesh( merge( ties ), M.steel, 'ties-bracing' ) );

		// what the ceiling fans hang from: two beams under the bottom chords from truss to truss (the fan's guy wires clamp
		// to their lower flanges) and a wider one between them in the fan's mount (hvls-fan: flange 1.452 m above its lowest point)
		const hung = [];
		for ( const s of SLOTS ) if ( s.asset === 'hvls-fan' ) {

			const [ x, z ] = s.pos, y0 = s.y + 1.4521, h = B.trussBottom - y0, half = B.bay / 2 + 0.075, off = 0.65;
			for ( const q of [ - off, off ] ) hung.push( iSection( h, 0.09, 0.006, 0.008, 2 * half ).rotateY( Math.PI / 2 ).translate( x - half, y0 + h / 2, z + q ) );
			hung.push( iSection( h, 0.152, 0.007, 0.0098, 2 * off - 0.006 ).translate( x, y0 + h / 2, z - off + 0.003 ) );

		}

		parts.structure.add( mesh( merge( hung ), M.steel, 'fan-beams' ) );

	}

	// Z purlins: 9 per slope at about 1.55 m centres, galvanised
	{

		const len = B.length - 0.1;
		const g = zSection( 0.2, 0.072, 0.0025, len );
		g.translate( 0, 0, - len / 2 );
		g.rotateY( Math.PI / 2 );
		const m = [];
		for ( const sgn of [ 1, - 1 ] ) for ( let j = 0; j < 9; j ++ ) {

			const s = 0.35 + j * ( W2 / C - 0.65 ) / 8;
			const z = sgn * ( W2 - s * C ), y = B.eaves + s * S;
			// normal of this slope: (0, C, sgn * S)
			const off = B.skin + 0.1;
			m.push( mtx( 0, y - off * C, z - sgn * off * S, sgn * B.pitchDeg * D2R ) );

		}

		parts.structure.add( inst( g, M.galv, m, 'purlins' ) );

	}

	// -------------------------------------------------------------------------------- doors + entrance
	{

		const sf = WALLS[ 0 ].f, ef = WALLS[ 2 ].f;
		const hw = [];
		// south roller door: open, curtain rolled into the hood
		hw.push( fbox( sf, rd.x[ 0 ] - 0.12, rd.x[ 0 ], 0, rd.height + 0.25, - 0.42, - 0.12 ) );
		hw.push( fbox( sf, rd.x[ 1 ], rd.x[ 1 ] + 0.12, 0, rd.height + 0.25, - 0.42, - 0.12 ) );
		hw.push( fbox( sf, rd.x[ 0 ] - 0.3, rd.x[ 1 ] + 0.3, rd.height + 0.05, rd.height + 0.8, - 0.9, - 0.12 ) );
		hw.push( fbox( sf, rd.x[ 0 ] - 0.12, rd.x[ 1 ] + 0.12, rd.height, rd.height + 0.08, 0.0, 0.08 ) ); // head flashing
		hw.push( fbox( sf, rd.x[ 0 ] - 0.1, rd.x[ 0 ], 0, rd.height, 0.0, 0.08 ) );
		hw.push( fbox( sf, rd.x[ 1 ], rd.x[ 1 ] + 0.1, 0, rd.height, 0.0, 0.08 ) );
		parts.walls.add( mesh( merge( hw ), M.steelLight, 'roller-door-hardware' ) );
		parts.walls.add( mesh( merge( [ fbox( sf, rd.x[ 0 ], rd.x[ 1 ], rd.height - 0.02, rd.height + 0.06, - 0.5, - 0.38 ) ] ), M.rubberTrim, 'roller-door-bottom-rail' ) );
		// entrance: aluminium-framed glazed doors + canopy
		const u0 = - ent.z[ 1 ], u1 = - ent.z[ 0 ];
		const fr = [ fbox( ef, u0 - 0.06, u0, 0, ent.height + 0.06, - 0.3, - 0.1 ), fbox( ef, u1, u1 + 0.06, 0, ent.height + 0.06, - 0.3, - 0.1 ),
			fbox( ef, u0, u1, ent.height, ent.height + 0.08, - 0.3, - 0.1 ), fbox( ef, ( u0 + u1 ) / 2 - 0.03, ( u0 + u1 ) / 2 + 0.03, 0, ent.height, - 0.24, - 0.16 ),
			fbox( ef, u0, u1, 0, 0.1, - 0.24, - 0.16 ) ];
		for ( const s of [ - 1, 1 ] ) fr.push( fbox( ef, ( u0 + u1 ) / 2 + s * 0.12 - 0.012, ( u0 + u1 ) / 2 + s * 0.12 + 0.012, 0.8, 1.6, - 0.1, - 0.05 ) );
		parts.walls.add( mesh( merge( fr ), M.aluminium, 'entrance-frame' ) );
		parts.walls.add( mesh( fbox( ef, u0, u1, 0.1, ent.height, - 0.205, - 0.195 ), M.glassExt, 'entrance-glass', { cast: false } ) );
		parts.exterior.add( mesh( merge( [ aabb( L2 + 0.05, L2 + 1.6, 3.0, 3.18, ent.z[ 0 ] - 0.8, ent.z[ 1 ] + 0.8 ),
			rod( V( L2 + 1.5, 3.1, ent.z[ 0 ] - 0.7 ), V( L2 + 0.1, 4.2, ent.z[ 0 ] - 0.7 ), 0.02 ), rod( V( L2 + 1.5, 3.1, ent.z[ 1 ] + 0.7 ), V( L2 + 0.1, 4.2, ent.z[ 1 ] + 0.7 ), 0.02 ) ] ), M.steel, 'entrance-canopy' ) );

	}

	// -------------------------------------------------------------------------------- floors
	{

		const slab = new THREE.PlaneGeometry( B.length - 0.5, B.span - 0.5 );
		slab.rotateX( - Math.PI / 2 );
		parts.floors.add( mesh( slab, M.concrete, 'slab-polished-concrete', { cast: false } ) );
		const byMat = { rubber: [], platform: [], turf: [] };
		for ( const z of ZONES ) {

			if ( ! byMat[ z.floor ] ) continue;
			// zones along a wall run right up to it
			let [ x0, x1, z0, z1 ] = z.rect;
			if ( x0 < - L2 + 1.1 ) x0 = - L2 + 0.35;
			if ( z0 < - W2 + 1.1 ) z0 = - W2 + 0.35;
			if ( z1 > W2 - 1.1 ) z1 = W2 - 0.35;
			if ( x1 > B.eastBlockWall - 0.5 && x1 < B.eastBlockWall ) x1 = B.eastBlockWall;
			byMat[ z.floor ].push( aabb( x0, x1, 0, FLOORS[ z.floor ], z0, z1 ) );

		}

		parts.floors.add( mesh( merge( byMat.rubber ), M.rubber, 'rubber-zones', { cast: false } ) );
		parts.floors.add( mesh( merge( byMat.platform ), M.rubberPlatform, 'rack-platforms', { cast: false } ) );
		parts.floors.add( mesh( merge( byMat.turf ), M.turf, 'turf-lane', { cast: false } ) );
		// timber inlays on the rack platforms (centre of each rack bay)
		const inl = [];
		for ( const s of SLOTS.filter( ( q ) => q.asset === 'power-rack' ) ) inl.push( aabb( s.pos[ 0 ] - 0.62, s.pos[ 0 ] + 0.62, 0, FLOORS.platform + 0.0008, s.pos[ 1 ] - 0.75, s.pos[ 1 ] + 2.3 ) );
		parts.floors.add( mesh( merge( inl ), M.timber, 'platform-timber', { cast: false } ) );

	}

	// -------------------------------------------------------------------------------- east block + mezzanine
	{

		const m = B.mezzanine, ex = B.eastBlockWall, lvl = m.level;
		const voidR = B.stairVoid;
		const deckCells = cells( ex, L2 - 0.4, - W2 + 0.4, W2 - 0.4, [ [ voidR[ 0 ], voidR[ 1 ], voidR[ 2 ], voidR[ 3 ] ] ] );
		// cells() works in (u, v) = (x, z) here
		parts.eastBlock.add( mesh( merge( deckCells.map( ( c ) => aabb( c[ 0 ], c[ 1 ], lvl - m.slab, lvl, c[ 2 ], c[ 3 ] ) ) ), M.soffit, 'mezzanine-slab' ) );
		parts.eastBlock.add( mesh( merge( deckCells.map( ( c ) => aabb( c[ 0 ] + 0.05, c[ 1 ], lvl, FLOORS.deck, c[ 2 ], c[ 3 ] ) ) ), M.rubberDeck, 'mezzanine-deck', { cast: false } ) );
		parts.eastBlock.add( mesh( aabb( ex - 0.16, ex + 0.04, lvl - 0.5, lvl + 0.02, - W2 + 0.4, W2 - 0.4 ), M.steel, 'mezzanine-edge-beam' ) );
		// wall on x = 19: blockwork (mirror wall) to the reception opening, glazed screen beyond
		const op = B.receptionOpening;
		parts.eastBlock.add( mesh( aabb( ex, ex + 0.2, 0, lvl - 0.5, - W2 + 0.4, op[ 0 ] ), M.blockZ, 'east-block-wall' ) );
		const scr = [], gl = [];
		for ( let z = op[ 1 ]; z <= W2 - 0.4 + 1e-6; z += ( W2 - 0.4 - op[ 1 ] ) / 5 ) scr.push( aabb( ex + 0.02, ex + 0.1, 0, lvl - 0.5, z - 0.03, z + 0.03 ) );
		scr.push( aabb( ex + 0.02, ex + 0.1, 0, 0.08, op[ 1 ], W2 - 0.4 ), aabb( ex + 0.02, ex + 0.1, lvl - 0.58, lvl - 0.5, op[ 1 ], W2 - 0.4 ) );
		gl.push( aabb( ex + 0.055, ex + 0.062, 0.08, lvl - 0.58, op[ 1 ], W2 - 0.4 ) );
		parts.eastBlock.add( mesh( merge( scr ), M.aluminium, 'reception-screen-frame' ) );
		parts.eastBlock.add( mesh( merge( gl ), M.glass, 'reception-screen-glass', { cast: false } ) );
		// columns at the opening jambs
		const cg = [];
		for ( const z of [ op[ 0 ], op[ 1 ] ] ) {

			const g = iSection( 0.2, 0.2, 0.008, 0.012, lvl - 0.5 );
			g.rotateX( - Math.PI / 2 );
			g.translate( ex + 0.06, 0, z );
			cg.push( g );

		}

		parts.eastBlock.add( mesh( merge( cg ), M.steel, 'mezzanine-columns' ) );
		// internal wall changing / reception
		parts.eastBlock.add( mesh( aabb( ex + 0.2, L2 - 0.4, 0, lvl - m.slab, 1.8, 2.0 ), M.blockWhiteX, 'changing-reception-wall' ) );
		// glass balustrade + handrail along the deck edge
		const pan = [], shoe = [];
		for ( let z = - W2 + 0.45; z < W2 - 0.45; z += 1.5 ) pan.push( aabb( ex - 0.11, ex - 0.095, lvl + 0.1, lvl + 1.1, z + 0.01, Math.min( z + 1.49, W2 - 0.45 ) ) );
		shoe.push( aabb( ex - 0.15, ex - 0.05, lvl, lvl + 0.12, - W2 + 0.4, W2 - 0.4 ) );
		parts.eastBlock.add( mesh( merge( pan ), M.glass, 'balustrade-glass', { cast: false } ) );
		parts.eastBlock.add( mesh( merge( shoe ), M.aluminium, 'balustrade-shoe' ) );
		parts.eastBlock.add( mesh( rod( V( ex - 0.1, lvl + 1.13, - W2 + 0.4 ), V( ex - 0.1, lvl + 1.13, W2 - 0.4 ), 0.024, 16 ), M.stainless, 'balustrade-handrail' ) );
		// stair (inside the reception), steel treads on stringers
		const st = [];
		const nR = 20, rise = lvl / nR, go = 0.24, xb = voidR[ 1 ] - 0.2;
		for ( let i = 0; i < nR - 1; i ++ ) st.push( aabb( xb - ( i + 1 ) * go - 0.03, xb - i * go, ( i + 1 ) * rise - 0.04, ( i + 1 ) * rise, voidR[ 2 ] + 0.12, voidR[ 3 ] - 0.12 ) );
		for ( const z of [ voidR[ 2 ] + 0.1, voidR[ 3 ] - 0.1 ] ) st.push( beam( V( xb + 0.1, 0.12, z ), V( xb - nR * go, lvl - 0.05, z ), 0.02, 0.28, V( 0, 0, 1 ) ) );
		parts.eastBlock.add( mesh( merge( st ), M.steelLight, 'stair' ) );
		// oak slats behind the reception, over a black backing
		const slat = [];
		for ( let x = ex + 0.35; x < L2 - 0.5; x += 0.09 ) slat.push( aabb( x, x + 0.045, 2.05, lvl - m.slab, 2.0, 2.035 ) );
		parts.eastBlock.add( mesh( merge( slat ), M.oak, 'reception-slats' ) );
		parts.eastBlock.add( mesh( aabb( ex + 0.22, L2 - 0.42, 2.03, lvl - m.slab, 2.0, 2.006 ), M.ceiling, 'reception-slat-back', { cast: false } ) );
		// glass guard round the stair opening (open where the stair lands, at its west end)
		const gp = [], gs = [];
		const guard = ( x0, x1, z0, z1 ) => {

			gp.push( aabb( x0, x1, lvl + 0.1, lvl + 1.1, z0, z1 ) );
			gs.push( aabb( x0 - 0.02, x1 + 0.02, lvl, lvl + 0.12, z0 - 0.02, z1 + 0.02 ), aabb( x0 - 0.02, x1 + 0.02, lvl + 1.1, lvl + 1.14, z0 - 0.02, z1 + 0.02 ) );

		};

		for ( let x = voidR[ 0 ]; x < voidR[ 1 ] - 0.1; x += ( voidR[ 1 ] - voidR[ 0 ] ) / 4 ) guard( x + 0.01, x + ( voidR[ 1 ] - voidR[ 0 ] ) / 4 - 0.01, voidR[ 2 ] - 0.05, voidR[ 2 ] - 0.036 );
		guard( voidR[ 1 ] + 0.036, voidR[ 1 ] + 0.05, voidR[ 2 ], voidR[ 3 ] + 0.3 );
		parts.eastBlock.add( mesh( merge( gp ), M.glass, 'stair-guard-glass', { cast: false } ) );
		parts.eastBlock.add( mesh( merge( gs ), M.aluminium, 'stair-guard-rails' ) );
		// reception ceiling downlights
		const dl = new THREE.CircleGeometry( 0.09, 20 );
		dl.rotateX( Math.PI / 2 );
		const dm = [];
		for ( let x = ex + 1.3; x < L2 - 0.6; x += 1.7 ) for ( const z of [ 3.4, 5.4, 7.4, 9.4 ] ) dm.push( mtx( x, lvl - m.slab - 0.002, z ) );
		parts.eastBlock.add( inst( dl, M.downlight, dm, 'reception-downlights', false ) );

	}

	// -------------------------------------------------------------------------------- display plinths (small kit)
	{

		// satin body with soft edges, shadow gap and a light line all round under a rubber-topped steel tray
		const body = [], foot = [], tray = [], top = [], glow = [];
		for ( const p of PLINTHS ) {

			const [ w, d ] = p.size, h = p.top;
			const m = new THREE.Matrix4().makeRotationY( p.rot * D2R ).setPosition( p.pos[ 0 ], 0, p.pos[ 1 ] );
			const soft = ( list, x, z, y0, y1, r ) => { const g = new RoundedBoxGeometry( x, y1 - y0, z, 4, r ); g.translate( 0, ( y0 + y1 ) / 2, 0 ); list.push( g.applyMatrix4( m ) ); };
			soft( body, w, d, 0.07, h - 0.075, 0.018 );
			soft( foot, w - 0.12, d - 0.12, 0, 0.08, 0.004 );
			soft( glow, w - 0.03, d - 0.03, h - 0.08, h - 0.05, 0.004 );
			soft( tray, w + 0.03, d + 0.03, h - 0.055, h - 0.006, 0.012 );
			soft( top, w - 0.03, d - 0.03, h - 0.02, h, 0.004 );

		}

		parts.fittings.add( mesh( merge( body ), M.plinthBody, 'plinth-body' ) );
		parts.fittings.add( mesh( merge( foot ), M.steel, 'plinth-foot' ) );
		parts.fittings.add( mesh( merge( tray ), M.aluminium, 'plinth-tray' ) );
		parts.fittings.add( mesh( merge( top ), M.rubberTrim, 'plinth-top' ) );
		parts.fittings.add( mesh( merge( glow ), M.ledRed, 'plinth-light', { cast: false } ) );

	}

	// -------------------------------------------------------------------------------- mirror wall panels
	const mirrors = { panels: [], probe: V( B.eastBlockWall - 3.2, 1.6, ( B.mirror[ 0 ] + B.mirror[ 1 ] ) / 2 ), box: new THREE.Box3( V( - L2 + 0.4, 0, - W2 + 0.43 ), V( B.eastBlockWall, B.trussBottom, W2 - 0.43 ) ) };
	{

		const g = [];
		for ( let z = B.mirror[ 0 ]; z < B.mirror[ 1 ] - 1e-6; z += 1.1 ) g.push( aabb( B.eastBlockWall - 0.012, B.eastBlockWall - 0.006, 0.35, 2.35, z + 0.001, z + 1.099 ) );
		const geo = merge( g );
		mirrors.geometry = geo;
		mirrors.x = B.eastBlockWall - 0.012;
		const [ z0, z1 ] = B.mirror, x = B.eastBlockWall;
		parts.fittings.add( mesh( merge( [ aabb( x - 0.03, x, 2.35, 2.4, z0 - 0.04, z1 + 0.04 ), aabb( x - 0.03, x, 0.31, 0.35, z0 - 0.04, z1 + 0.04 ), aabb( x - 0.03, x, 0.31, 2.4, z0 - 0.04, z0 ), aabb( x - 0.03, x, 0.31, 2.4, z1, z1 + 0.04 ) ] ), M.aluminium, 'mirror-frame' ) );
		parts.fittings.add( mesh( aabb( x - 0.03, x - 0.008, 2.402, 2.42, z0, z1 ), M.led, 'mirror-light', { cast: false } ) );

	}

	// -------------------------------------------------------------------------------- LED light lines
	{

		const body = [], led = [], wire = [];
		for ( const l of LED_LINES ) {

			if ( l.built === false ) continue;
			const alongX = l.a[ 1 ] === l.b[ 1 ], len = alongX ? l.b[ 0 ] - l.a[ 0 ] : l.b[ 1 ] - l.a[ 1 ], n = Math.round( len / 3 ), step = len / n;
			const put = ( list, s0, s1, y0, y1, w ) => list.push( alongX ? aabb( l.a[ 0 ] + s0, l.a[ 0 ] + s1, y0, y1, l.a[ 1 ] - w, l.a[ 1 ] + w ) : aabb( l.a[ 0 ] - w, l.a[ 0 ] + w, y0, y1, l.a[ 1 ] + s0, l.a[ 1 ] + s1 ) );
			for ( let i = 0; i < n; i ++ ) {

				const s0 = i * step + 0.02, s1 = ( i + 1 ) * step - 0.02;
				put( body, s0, s1, l.y, l.y + 0.085, 0.045 );
				put( led, s0 + 0.012, s1 - 0.012, l.y - 0.008, l.y, 0.036 );
				for ( const s of [ s0 + 0.35, s1 - 0.35 ] ) {

					const x = alongX ? l.a[ 0 ] + s : l.a[ 0 ], z = alongX ? l.a[ 1 ] : l.a[ 1 ] + s;
					wire.push( rod( V( x, l.y + 0.08, z ), V( x, roofY( z ) - B.skin - 0.1, z ), 0.003, 5 ) );

				}

			}

		}

		led.push( aabb( B.eastBlockWall - 0.15, B.eastBlockWall - 0.12, B.mezzanine.level - 0.508, B.mezzanine.level - 0.5, - W2 + 0.5, W2 - 0.5 ) );
		parts.lights.add( mesh( merge( body ), M.lampHousing, 'led-line-bodies', { cast: false } ) );
		parts.lights.add( mesh( merge( led ), M.led, 'led-line-diffusers', { cast: false } ) );
		parts.lights.add( mesh( merge( wire ), M.lampHousing, 'led-line-wires', { cast: false } ) );

	}

	// -------------------------------------------------------------------------------- red bands, bay numbers, turf numbers, signs
	{

		const band = [];
		for ( const w of WALLS ) for ( const c of cells( w.u[ 0 ] + 0.4, w.u[ 1 ] - 0.4, 2.2, 2.36, w.holes ) ) {

			if ( w.name === 'east' ) continue;
			band.push( fbox( w.f, c[ 0 ], c[ 1 ], c[ 2 ], c[ 3 ], - 0.405, - 0.399 ) );

		}

		parts.fittings.add( mesh( merge( band ), M.paintRed, 'red-band', { cast: false } ) );
		// red light line under the deck edge
		parts.eastBlock.add( mesh( aabb( B.eastBlockWall - 0.166, B.eastBlockWall - 0.16, B.mezzanine.level - 0.44, B.mezzanine.level - 0.415, - W2 + 0.4, W2 - 0.4 ), M.ledRed, 'deck-edge-light', { cast: false } ) );
		const plate = ( text, w, h, x, y, z, ry, colour ) => {

			const g = new THREE.PlaneGeometry( w, h );
			g.applyMatrix4( new THREE.Matrix4().makeRotationY( ry ).setPosition( x, y, z ) );
			parts.fittings.add( mesh( g, new THREE.MeshStandardMaterial( { map: numberTexture( text, w / h, colour ), roughness: 0.5, name: `wh-plate-${text}` } ), `bay-${text}`, { cast: false } ) );

		};

		frameX.slice( 1, - 1 ).forEach( ( x, i ) => {

			for ( const s of [ - 1, 1 ] ) plate( String( s < 0 ? i + 1 : 12 - i ).padStart( 2, '0' ), 0.3, 0.42, x, 3.35, s * ( colZ - 0.162 ), s < 0 ? 0 : Math.PI, '#b30f18' );

		} );
		const tz = ZONES.find( ( z ) => z.floor === 'turf' ).rect;
		for ( let k = 1; k * 5 < 20; k ++ ) for ( const z of [ 8.83, 10.58 ] ) {

			const g = new THREE.PlaneGeometry( 1.15, 0.92 );
			g.applyMatrix4( new THREE.Matrix4().makeBasis( V( 0, 0, 1 ), V( 1, 0, 0 ), V( 0, 1, 0 ) ).setPosition( tz[ 0 ] + 0.0 + k * 5 + 0.62, FLOORS.turf + 0.0015, z ) );
			const m = new THREE.MeshStandardMaterial( { map: numberTexture( String( k * 5 ), 1.25, null ), transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2, name: 'wh-turf-number' } );
			m.userData.floor = true;
			parts.floors.add( mesh( g, m, `turf-${k * 5}`, { cast: false } ) );

		}

		// the big sign on the west gable, and a small one in the reception
		const sign = ( { height, depth, at, ry, board } ) => {

			const g = new THREE.Group(), w = signWidth( height );
			g.name = 'gym3d-sign';
			g.position.set( ...at );
			g.rotation.y = ry;
			for ( const l of signLetters( height, depth ) ) {

				const m = new THREE.Mesh( l.geometry, [ l.red ? M.signRed : M.signWhite, M.steel ] );
				m.name = `sign-${l.char}`;
				m.position.set( l.x - w / 2, - height / 2, 0.09 );
				m.castShadow = true;
				g.add( m );

			}

			if ( board ) {

				const [ bw, bh ] = board;
				const panel = new THREE.Mesh( new THREE.BoxGeometry( bw, bh, 0.05 ), M.signBoard );
				panel.position.z = - 0.028;
				panel.castShadow = true;
				g.add( panel );
				const halo = new THREE.Mesh( new THREE.PlaneGeometry( bw, bh ), new THREE.MeshStandardMaterial( { color: 0x0c0d0f, roughness: 0.55, emissive: 0xffffff, emissiveMap: haloTexture( height, bw, bh ), emissiveIntensity: 0.9, name: 'wh-sign-halo' } ) );
				g.add( halo );
				const edge = merge( [ aabb( - bw / 2, bw / 2, bh / 2 - 0.02, bh / 2 + 0.02, - 0.05, 0.012 ), aabb( - bw / 2, bw / 2, - bh / 2 - 0.02, - bh / 2 + 0.02, - 0.05, 0.012 ) ] );
				g.add( mesh( edge, M.ledRed, 'sign-edge-light', { cast: false } ) );

			}

			g.traverse( ( o ) => ( o.receiveShadow = true ) );
			return g;

		};

		parts.fittings.add( sign( { height: B.sign.height, depth: 0.14, at: [ - L2 + 0.66, B.sign.y, B.sign.z ], ry: Math.PI / 2, board: [ 11.6, B.sign.height + 0.75 ] } ) );
		parts.eastBlock.add( sign( { height: 0.42, depth: 0.05, at: [ 17.6, 2.78, 2.07 ], ry: 0 } ) );

	}

	// -------------------------------------------------------------------------------- spiral ducts
	{

		const runs = DUCT_Z.map( ( z ) => [ z, - 19.8, 12.6 ] );
		const r = 0.2, yc = B.trussBottom - 0.26; // slim and tight under the trusses: out of the wide shots
		const hang = [], noz = [];
		for ( const [ z, xa, xb ] of runs ) {

			const len = xb - xa;
			const g = new THREE.CylinderGeometry( r, r, len, 40, 1, false );
			g.rotateZ( Math.PI / 2 );
			const d = new THREE.Mesh( g, M.duct );
			d.position.set( ( xa + xb ) / 2, yc, z );
			d.name = `duct-${z}`;
			d.castShadow = true;
			d.receiveShadow = true;
			parts.services.add( d );
			const cap = new THREE.CircleGeometry( r, 40 );
			cap.rotateY( - Math.PI / 2 );
			cap.translate( xa, yc, z );
			hang.push( cap );
			for ( const x of frameX ) if ( x > xa && x < xb ) {

				hang.push( rod( V( x, yc + r - 0.02, z - r ), V( x, chordBot, z - r ), 0.008, 6 ) );
				hang.push( rod( V( x, yc + r - 0.02, z + r ), V( x, chordBot, z + r ), 0.008, 6 ) );
				hang.push( beam( V( x, yc - r - 0.02, z - r - 0.05 ), V( x, yc - r - 0.02, z + r + 0.05 ), 0.05, 0.04, V( 1, 0, 0 ) ) );
				hang.push( beam( V( x, yc - r - 0.02, z - r - 0.02 ), V( x, yc + r, z - r - 0.02 ), 0.04, 0.04, V( 1, 0, 0 ) ) );
				hang.push( beam( V( x, yc - r - 0.02, z + r + 0.02 ), V( x, yc + r, z + r + 0.02 ), 0.04, 0.04, V( 1, 0, 0 ) ) );

			}

			for ( let x = xa + 3; x < xb - 1; x += B.bay ) for ( const s of [ - 1, 1 ] ) {

				const a = V( x, yc - r * 0.6, z + s * r * 0.6 );
				const b = a.clone().add( V( 0, - 0.1, s * 0.1 ) );
				noz.push( rod( a, b, 0.06, 20 ) );
				noz.push( rod( b, b.clone().add( V( 0, - 0.03, s * 0.03 ) ), 0.048, 20 ) );

			}

		}

		parts.services.add( mesh( merge( hang ), M.steel, 'duct-hangers' ) );
		parts.services.add( mesh( merge( noz ), M.duct, 'duct-nozzles' ) );
		parts.services.add( mesh( rod( V( 17.65, 6.36, - 5.2 ), V( 17.65, roofY( - 5.2 ) - 0.2, - 5.2 ), 0.02, 16 ), M.steel, 'speaker-pole' ) );

	}

	// -------------------------------------------------------------------------------- exterior yard
	{

		const ground = new THREE.PlaneGeometry( 420, 420 );
		ground.rotateX( - Math.PI / 2 );
		ground.translate( 0, - 0.04, 0 );
		parts.exterior.add( mesh( ground, M.asphalt, 'yard-asphalt', { cast: false } ) );
		const ap = [];
		ap.push( aabb( - L2 - 1.5, L2 + 1.5, - 0.04, - 0.005, W2, W2 + 1.5 ), aabb( - L2 - 1.5, L2 + 1.5, - 0.04, - 0.005, - W2 - 1.5, - W2 ) );
		ap.push( aabb( - L2 - 1.5, - L2, - 0.04, - 0.005, - W2, W2 ), aabb( L2, L2 + 1.5, - 0.04, - 0.005, - W2, W2 ) );
		ap.push( aabb( rd.x[ 0 ] - 1, rd.x[ 1 ] + 1, - 0.04, - 0.004, W2 + 1.5, W2 + 9 ) ); // loading apron
		parts.exterior.add( mesh( merge( ap ), M.concreteYard, 'concrete-apron', { cast: false } ) );
		const lines = [];
		for ( let x = - 12; x <= 26.01; x += 2.6 ) lines.push( aabb( x - 0.05, x + 0.05, - 0.04, - 0.032, 21, 26 ) );
		lines.push( aabb( - 12.05, 26.05, - 0.04, - 0.032, 25.95, 26.05 ) );
		for ( let x = - 12; x <= 26.01; x += 2.6 ) lines.push( aabb( x - 0.05, x + 0.05, - 0.04, - 0.032, - 26, - 21 ) );
		parts.exterior.add( mesh( merge( lines ), M.paintWhite, 'parking-lines', { cast: false } ) );
		const kerb = [ aabb( - 210, 210, - 0.04, 0.12, 44.8, 45.05 ), aabb( - 210, 210, - 0.04, 0.12, - 45.05, - 44.8 ) ];
		parts.exterior.add( mesh( merge( kerb ), M.concreteYard, 'kerbs' ) );
		const grass = [ aabb( - 210, 210, - 0.04, 0.08, 45.05, 70 ), aabb( - 210, 210, - 0.04, 0.08, - 70, - 45.05 ) ];
		parts.exterior.add( mesh( merge( grass ), M.grass, 'verges', { cast: false } ) );
		// neighbouring units (simple masses, far)
		const nb = [ aabb( - 175, - 105, 0, 9.5, - 40, 18 ), aabb( 95, 175, 0, 11, - 36, 22 ), aabb( - 70, 30, 0, 8.5, - 140, - 95 ), aabb( - 40, 60, 0, 10, 105, 150 ) ];
		M.neighbour = createCladdingMaterial( { name: 'neighbour', color: 0x8c9196, roughness: 0.6, metalness: 0.1, axis: [ 1, 0, 0 ], sheet: 1.0, joint: 0.2, streaks: 0.5, top: 10, grime: 0.4, seed: 8 } );
		exteriorMaterials.push( M.neighbour );
		parts.exterior.add( mesh( merge( nb ), M.neighbour, 'neighbour-units' ) );
		// perimeter palisade fence along the road verges, street lamps, trees
		const pales = new THREE.BoxGeometry( 0.07, 2.4, 0.02 );
		pales.translate( 0, 1.2, 0 );
		const pm = [];
		for ( const z of [ 64, - 44.4 ] ) for ( let x = - 120; x <= 120; x += 0.2 ) if ( Math.abs( x - ( z > 0 ? 34 : - 30 ) ) > 4.5 ) pm.push( mtx( x, 0, z ) );
		parts.exterior.add( inst( pales, M.fence, pm, 'palisade-fence' ) );
		const rails = [];
		for ( const z of [ 63.96, - 44.36 ] ) for ( const y of [ 0.45, 2.0 ] ) rails.push( aabb( - 120, 120, y - 0.03, y + 0.03, z - 0.03, z + 0.01 ) );
		parts.exterior.add( mesh( merge( rails ), M.fence, 'fence-rails' ) );
		const poles = [];
		for ( const x of [ - 40, - 10, 20, 50 ] ) {

			poles.push( rod( V( x, 0, 30 ), V( x, 8, 30 ), 0.07, 10 ), beam( V( x, 7.95, 30 ), V( x, 7.95, 28.8 ), 0.12, 0.1, V( 1, 0, 0 ) ) );

		}

		parts.exterior.add( mesh( merge( poles ), M.steelLight, 'street-lamps' ) );
		const trunk = rod( V( 0, 0, 0 ), V( 0, 2.6, 0 ), 0.12, 8 );
		// crown: 5200 small leaf clumps on overlapping boughs, lit as one soft volume, darker inside and below
		const crown = new THREE.BufferGeometry();
		{

			const N = 5200, pos = new Float32Array( N * 18 ), nor = new Float32Array( N * 18 ), col = new Float32Array( N * 18 ), uv = new Float32Array( N * 12 );
			let seed = 7;
			const h = () => ( seed = ( seed * 16807 ) % 2147483647 ) / 2147483647;
			const boughs = Array.from( { length: 16 }, () => { const a = h() * 6.283, r = 1.55 * Math.sqrt( h() ), y = 3.0 + 3.4 * h(); return { c: V( Math.cos( a ) * r * ( 1.25 - 0.13 * y ), y, Math.sin( a ) * r * ( 1.25 - 0.13 * y ) ), r: 0.65 + 0.5 * h() }; } );
			const mid = V( 0, 4.3, 0 ), n = V(), c = V(), u = V(), w = V(), q = V();
			for ( let i = 0; i < N; i ++ ) {

				const b = boughs[ i % 16 ], d = Math.pow( h(), 0.35 );
				n.set( h() - 0.5, h() - 0.5, h() - 0.5 ).normalize();
				c.copy( b.c ).addScaledVector( n, b.r * d );
				u.set( h() - 0.5, h() - 0.5, h() - 0.5 ).normalize();
				w.crossVectors( n, u ).normalize();
				u.crossVectors( w, n ).addScaledVector( n, h() - 0.5 ).normalize();
				const s = 0.09 + 0.1 * h(), k = ( 0.4 + 0.6 * d ) * ( 0.72 + 0.09 * ( c.y - 3 ) ) * ( 0.8 + 0.4 * h() );
				const N1 = q.copy( c ).sub( mid ).normalize().addScaledVector( n, 0.6 ).normalize();
				[ [ - 1, 0 ], [ 0, - 0.55 ], [ 1, 0 ], [ - 1, 0 ], [ 1, 0 ], [ 0, 0.55 ] ].forEach( ( [ x, y ], j ) => {

					const o = ( i * 6 + j ) * 3;
					pos.set( [ c.x + ( u.x * x + w.x * y ) * s, c.y + ( u.y * x + w.y * y ) * s, c.z + ( u.z * x + w.z * y ) * s ], o );
					nor.set( [ N1.x, N1.y, N1.z ], o );
					col.set( [ k, k, k * 0.85 ], o );

				} );

			}

			for ( const [ name, a, size ] of [ [ 'position', pos, 3 ], [ 'normal', nor, 3 ], [ 'color', col, 3 ], [ 'uv', uv, 2 ] ] ) crown.setAttribute( name, new THREE.BufferAttribute( a, size ) );

		}

		const tm = [];
		for ( let i = 0; i < 26; i ++ ) {

			const x = - 110 + i * 9.1 + Math.sin( i * 7.1 ) * 2.5, z = - 50 - Math.abs( Math.sin( i * 3.3 ) ) * 4;
			tm.push( mtx( x, 0, z, 0, i ) );

		}

		parts.exterior.add( inst( trunk, M.bark, tm, 'tree-trunks' ) );
		parts.exterior.add( inst( crown, M.foliage, tm, 'tree-crowns' ) );
		// bollards by the roller door
		const bol = [];
		for ( const x of [ rd.x[ 0 ] - 0.5, rd.x[ 1 ] + 0.5 ] ) bol.push( rod( V( x, 0, W2 + 0.45 ), V( x, 1.1, W2 + 0.45 ), 0.08, 16 ) );
		parts.exterior.add( mesh( merge( bol ), M.paintWhite, 'bollards' ) );

	}

	root.traverse( ( o ) => {

		if ( o.isMesh ) o.receiveShadow = true;

	} );

	return { root, parts, mirrors, exteriorMaterials, rooflights, roofY, ridge, frameX, colZ };

}
