// The warehouse shell: lattice-truss steel frame on UC columns, Z purlins and side rails,
// insulated profiled cladding (anthracite trapezoidal skin outside, white micro-rib liner inside),
// blockwork plinth / dado, clerestory glazing, rooflights, roller doors, entrance, gutters and
// flashings, the east block (changing rooms + reception) with the cardio mezzanine, high-bay
// lights, spiral ducts, the zone floors (polished concrete, rubber, platforms, turf) and the yard.
// Every repeated member is instanced or merged; geometry that carries world-space patterns
// (floors, walls, roof) is baked in world coordinates.
import * as THREE from 'three';
import { BUILDING as B, ZONES, FLOORS, SLOTS } from './layout.js';
import { aabb, beam, rod, iSection, zSection, cSection, frame, cells, flatPanels, profiledSheet, merge, mesh } from './geom.js';
import { createCladdingMaterial } from './materials.js';

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const D2R = Math.PI / 180;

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

	const exteriorMaterials = [ M.skinWall, M.skinWallZ, M.skinRoof, M.plinth, M.plinthZ, M.asphalt, M.concreteYard, M.grass, M.glassExt, M.rooflightExt ];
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

	const rd = B.rollerDoor, rdw = B.rollerDoorWest, ent = B.entrance;
	const WALLS = [
		{ name: 'south', f: frame( [ 0, 0, W2 ], [ 1, 0, 0 ], [ 0, 1, 0 ] ), u: [ - L2, L2 ], top: () => B.eaves, axis: 'x',
			holes: [ [ rd.x[ 0 ], rd.x[ 1 ], 0, rd.height ] ], windows: windowsOf() },
		{ name: 'north', f: frame( [ 0, 0, - W2 ], [ - 1, 0, 0 ], [ 0, 1, 0 ] ), u: [ - L2, L2 ], top: () => B.eaves, axis: 'x',
			holes: [], windows: windowsOf() },
		{ name: 'east', f: frame( [ L2, 0, 0 ], [ 0, 0, - 1 ], [ 0, 1, 0 ] ), u: [ - W2, W2 ], top: ( u ) => roofY( u ), axis: 'z', gable: true,
			holes: [ [ - ent.z[ 1 ], - ent.z[ 0 ], 0, ent.height ] ], windows: [] },
		{ name: 'west', f: frame( [ - L2, 0, 0 ], [ 0, 0, 1 ], [ 0, 1, 0 ] ), u: [ - W2, W2 ], top: ( u ) => roofY( u ), axis: 'z', gable: true,
			holes: [ [ rdw.z[ 0 ], rdw.z[ 1 ], 0, rdw.height ] ], windows: [] },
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
		for ( const c of cells( w.u[ 0 ] + 0.02, w.u[ 1 ] - 0.02, 0, B.dado, w.holes ) ) {

			const g = fbox( w.f, c[ 0 ], c[ 1 ], c[ 2 ], c[ 3 ], - 0.4, - 0.02 );
			const side = w.axis === 'x' ? M.blockX : M.blockZ;
			const m = new THREE.Mesh( g, [ side, side, side, side, w.axis === 'x' ? M.plinth : M.plinthZ, side ] );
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
			for ( const x of [ - 25.6, - 13, 0, 13, 25.6 ] ) {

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
			holes.push( [ uc - 0.5, uc + 0.5, 3.0, 11.0 ] );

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
		for ( const z of [ - 9, - 3, 3, 7.2, 12.0 ] ) posts.push( mtx( L2 - 0.43, 0, z, 0, Math.PI / 2 ) );
		for ( const z of [ - 9, - 3, 3, 9.6 ] ) posts.push( mtx( - L2 + 0.43, 0, z, 0, Math.PI / 2 ) );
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

	}

	// Z purlins: 10 per slope at 1.6 m centres, galvanised
	{

		const len = B.length - 0.1;
		const g = zSection( 0.2, 0.072, 0.0025, len );
		g.translate( 0, 0, - len / 2 );
		g.rotateY( Math.PI / 2 );
		const m = [];
		for ( const sgn of [ 1, - 1 ] ) for ( let j = 0; j < 10; j ++ ) {

			const s = 0.35 + j * 1.6;
			const z = sgn * ( W2 - s * C ), y = B.eaves + s * S;
			// normal of this slope: (0, C, sgn * S)
			const off = B.skin + 0.1;
			m.push( mtx( 0, y - off * C, z - sgn * off * S, sgn * B.pitchDeg * D2R ) );

		}

		parts.structure.add( inst( g, M.galv, m, 'purlins' ) );

	}

	// -------------------------------------------------------------------------------- doors + entrance
	{

		const sf = WALLS[ 0 ].f, wf = WALLS[ 3 ].f, ef = WALLS[ 2 ].f;
		const hw = [];
		// south roller door: open, curtain rolled into the hood
		hw.push( fbox( sf, rd.x[ 0 ] - 0.12, rd.x[ 0 ], 0, rd.height + 0.25, - 0.42, - 0.12 ) );
		hw.push( fbox( sf, rd.x[ 1 ], rd.x[ 1 ] + 0.12, 0, rd.height + 0.25, - 0.42, - 0.12 ) );
		hw.push( fbox( sf, rd.x[ 0 ] - 0.3, rd.x[ 1 ] + 0.3, rd.height + 0.05, rd.height + 0.8, - 0.9, - 0.12 ) );
		hw.push( fbox( sf, rd.x[ 0 ] - 0.12, rd.x[ 1 ] + 0.12, rd.height, rd.height + 0.08, 0.0, 0.08 ) ); // head flashing
		hw.push( fbox( sf, rd.x[ 0 ] - 0.1, rd.x[ 0 ], 0, rd.height, 0.0, 0.08 ) );
		hw.push( fbox( sf, rd.x[ 1 ], rd.x[ 1 ] + 0.1, 0, rd.height, 0.0, 0.08 ) );
		// west roller door: closed
		hw.push( fbox( wf, rdw.z[ 0 ] - 0.12, rdw.z[ 0 ], 0, rdw.height + 0.25, - 0.42, - 0.12 ) );
		hw.push( fbox( wf, rdw.z[ 1 ], rdw.z[ 1 ] + 0.12, 0, rdw.height + 0.25, - 0.42, - 0.12 ) );
		hw.push( fbox( wf, rdw.z[ 0 ] - 0.3, rdw.z[ 1 ] + 0.3, rdw.height + 0.05, rdw.height + 0.8, - 0.9, - 0.12 ) );
		parts.walls.add( mesh( merge( hw ), M.steelLight, 'roller-door-hardware' ) );
		const curtain = mesh( merge( [ flatPanels( wf, [ [ rdw.z[ 0 ], rdw.z[ 1 ], 0, rdw.height + 0.05 ] ], { h: - 0.2 } ), flatPanels( wf, [ [ rdw.z[ 0 ], rdw.z[ 1 ], 0, rdw.height + 0.05 ] ], { h: - 0.24, flip: true } ) ] ), M.rollerSlat, 'roller-door-west-curtain' );
		parts.walls.add( curtain );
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
			const [ x0, x1, z0, z1 ] = z.rect;
			byMat[ z.floor ].push( aabb( x0, x1, 0, FLOORS[ z.floor ], z0, z1 ) );

		}

		parts.floors.add( mesh( merge( byMat.rubber ), M.rubber, 'rubber-zones', { cast: false } ) );
		parts.floors.add( mesh( merge( byMat.platform ), M.rubberPlatform, 'rack-platforms', { cast: false } ) );
		parts.floors.add( mesh( merge( byMat.turf ), M.turf, 'turf-lane', { cast: false } ) );
		// timber inlays on the rack platforms (centre of each rack bay)
		const inl = [];
		for ( const s of SLOTS.filter( ( q ) => q.asset === 'power-rack' ) ) inl.push( aabb( s.pos[ 0 ] - 0.62, s.pos[ 0 ] + 0.62, 0, FLOORS.platform + 0.0008, - 14.5, - 11.15 ) );
		parts.floors.add( mesh( merge( inl ), M.timber, 'platform-timber', { cast: false } ) );

	}

	// -------------------------------------------------------------------------------- east block + mezzanine
	{

		const m = B.mezzanine, ex = B.eastBlockWall, lvl = m.level;
		const voidR = [ 20.4, 25.6, 4.7, 6.5 ];
		const deckCells = cells( ex, L2 - 0.4, - W2 + 0.4, W2 - 0.4, [ [ voidR[ 0 ], voidR[ 1 ], voidR[ 2 ], voidR[ 3 ] ] ] );
		// cells() works in (u, v) = (x, z) here
		parts.eastBlock.add( mesh( merge( deckCells.map( ( c ) => aabb( c[ 0 ], c[ 1 ], lvl - m.slab, lvl, c[ 2 ], c[ 3 ] ) ) ), M.ceiling, 'mezzanine-slab' ) );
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
		parts.eastBlock.add( mesh( aabb( ex + 0.2, L2 - 0.4, 0, lvl - m.slab, op[ 0 ] - 0.1, op[ 0 ] + 0.1 ), M.blockWhiteX, 'changing-reception-wall' ) );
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
		// reception ceiling downlights
		const dl = new THREE.CircleGeometry( 0.09, 20 );
		dl.rotateX( Math.PI / 2 );
		const dm = [];
		for ( let x = 20.6; x < 26.5; x += 1.8 ) for ( let z = 7.8; z < 14.6; z += 2.0 ) dm.push( mtx( x, lvl - m.slab - 0.002, z ) );
		parts.eastBlock.add( inst( dl, M.downlight, dm, 'reception-downlights', false ) );

	}

	// -------------------------------------------------------------------------------- mirror wall panels
	const mirrors = { panels: [], probe: V( 15.2, 1.6, - 3.1 ), box: new THREE.Box3( V( - L2 + 0.4, 0, - W2 + 0.43 ), V( B.eastBlockWall, B.trussBottom, W2 - 0.43 ) ) };
	{

		const g = [];
		for ( let z = - 8.6; z < 2.4 - 1e-6; z += 1.1 ) g.push( aabb( B.eastBlockWall - 0.012, B.eastBlockWall - 0.006, 0.35, 2.35, z + 0.002, z + 1.098 ) );
		const geo = merge( g );
		mirrors.geometry = geo;

	}

	// -------------------------------------------------------------------------------- high-bay lights
	{

		const lampX = frameX.slice( 1, - 1 ), lampZ = [ - 11.25, - 3.75, 3.75, 11.25 ];
		const y0 = B.trussBottom - 0.45; // underside of the fitting
		const prof = [ [ 0.0, 0.0 ], [ 0.165, 0.0 ], [ 0.172, 0.012 ], [ 0.172, 0.085 ], [ 0.12, 0.095 ], [ 0.085, 0.1 ], [ 0.085, 0.17 ], [ 0.03, 0.18 ], [ 0.0, 0.18 ] ];
		const housing = new THREE.LatheGeometry( prof.map( ( p ) => new THREE.Vector2( p[ 0 ], p[ 1 ] ) ), 28 );
		// heat-sink fins
		const fins = [];
		for ( let i = 0; i < 18; i ++ ) {

			const a = ( i / 18 ) * Math.PI * 2;
			const g = new THREE.BoxGeometry( 0.004, 0.07, 0.04 );
			g.translate( 0, 0.05, 0.15 );
			g.rotateY( a );
			fins.push( g );

		}

		const housingAll = merge( [ housing, ...fins, rod( V( 0, 0.18, 0 ), V( 0, 0.45, 0 ), 0.006, 6 ) ] );
		const em = new THREE.CircleGeometry( 0.155, 28 );
		em.rotateX( Math.PI / 2 );
		em.translate( 0, - 0.001, 0 );
		const m = [];
		for ( const x of lampX ) for ( const z of lampZ ) m.push( mtx( x, y0, z ) );
		parts.lights.add( inst( housingAll, M.lampHousing, m, 'highbay-housings', false ) );
		parts.lights.add( inst( em, M.lamp, m, 'highbay-emitters', false ) );
		parts.lights.userData.positions = m.map( ( q ) => new THREE.Vector3().setFromMatrixPosition( q ) );

	}

	// -------------------------------------------------------------------------------- spiral ducts
	{

		const runs = [ [ - 7.5, - 25.5, 18.5 ], [ 7.5, - 25.5, 18.5 ] ];
		const r = 0.35, yc = B.trussBottom - 0.6;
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

				hang.push( rod( V( x, yc + r - 0.02, z - 0.3 ), V( x, chordBot, z - 0.3 ), 0.008, 6 ) );
				hang.push( rod( V( x, yc + r - 0.02, z + 0.3 ), V( x, chordBot, z + 0.3 ), 0.008, 6 ) );
				hang.push( beam( V( x, yc - r - 0.02, z - 0.42 ), V( x, yc - r - 0.02, z + 0.42 ), 0.05, 0.04, V( 1, 0, 0 ) ) );
				hang.push( beam( V( x, yc - r - 0.02, z - 0.3 ), V( x, yc + r, z - 0.3 ), 0.04, 0.04, V( 1, 0, 0 ) ) );
				hang.push( beam( V( x, yc - r - 0.02, z + 0.3 ), V( x, yc + r, z + 0.3 ), 0.04, 0.04, V( 1, 0, 0 ) ) );

			}

			for ( let x = xa + 3; x < xb - 1; x += B.bay ) for ( const s of [ - 1, 1 ] ) {

				const a = V( x, yc - r * 0.6, z + s * r * 0.6 );
				const b = a.clone().add( V( 0, - 0.22, s * 0.22 ) );
				noz.push( rod( a, b, 0.09, 16 ) );
				noz.push( rod( b, b.clone().add( V( 0, - 0.06, s * 0.06 ) ), 0.07, 16 ) );

			}

		}

		parts.services.add( mesh( merge( hang ), M.galv, 'duct-hangers' ) );
		parts.services.add( mesh( merge( noz ), M.galv, 'duct-nozzles' ) );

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
		const crown = new THREE.IcosahedronGeometry( 2.3, 2 );
		crown.scale( 1, 1.25, 1 );
		crown.translate( 0, 4.6, 0 );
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
