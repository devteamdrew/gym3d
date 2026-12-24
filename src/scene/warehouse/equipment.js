// Fills the layout's slots. Every distinct piece (asset + finish + options + load + bar) is built ONCE as a
// template, loaded with its real plates / bar, and drawn with one InstancedMesh per part for all its slots.
// Motion: setTime( t ) poses the template once per slot with the asset's own live setters and writes the moving
// parts' matrices into the instances, so any number of machines move out of phase and share their geometry.
// Parts whose GEOMETRY changes over the motion (cables, weight-stack plates) get one copy per slot; parts that
// ray-march in object space (spin blur) get one plain mesh per slot.
// Everything is a pure function of t: no state carries over from one call to the next.
import * as THREE from 'three';
import { ASSETS } from '../../assets/index.js';
import { restPose } from '../../core/fit.js';
import { mountsOf, loadOnto, loadPlates, addCollar, seatOnPlates } from '../../assets/_shared/plate-loading.js';
import { DIM as SMITH, Q as smithPost } from '../../assets/smith-machine/index.js';
import { SLOTS, slotY } from './layout.js';
import { sceneFinish } from './finishes.js';

const D2R = Math.PI / 180;

export function slotMatrix( s ) {

	const m = new THREE.Matrix4().makeRotationY( ( s.rot ?? 0 ) * D2R );
	m.setPosition( s.pos[ 0 ], slotY( s ), s.pos[ 1 ] );
	return m;

}

// ---------------------------------------------------------------------------------------------
// building one template

const issues = [];
let finishOf = sceneFinish; // ( finish of the slot, asset id, meta ) -> finish spec; createEquipment( { finish } ) swaps it
const buildAsset = ( id, options, finish ) => {

	const A = ASSETS[ id ];
	if ( ! A ) throw new Error( `asset "${id}" is not in the registry` );
	return A.build( { ...options, finish: finishOf( finish ?? 'house', id, A.meta ) } );

};

function buildBar( b ) {

	const bar = buildAsset( b.asset, b.options ?? {}, b.finish );
	if ( b.plates?.length ) {

		const r = loadOnto( bar, { left: b.plates, right: b.plates }, { units: b.units, material: b.material } );
		for ( const [ k, v ] of Object.entries( r.results ) ) if ( v.rejected?.length ) issues.push( `${b.asset} ${k}: ${v.rejected.length} plate(s) do not fit` );

	}

	if ( b.collar ) for ( const m of mountsOf( bar ) ) {

		const r = addCollar( m, b.collar );
		if ( ! r.ok ) issues.push( `${b.asset} ${m.name}: no collar (${r.reason})` );

	}

	return bar;

}

/** Bar on the host's rest; bars that rest on another part than their sleeve axis carry a rackSpec. */
function seatBar( host, bar, b ) {

	const keep = bar.userData.barSpec;
	if ( bar.userData.rackSpec && host.userData.anchors?.barRests?.some( ( r ) => r.kind === 'jcup' ) ) bar.userData.barSpec = bar.userData.rackSpec;
	const pose = restPose( bar, host, b.rest );
	bar.userData.barSpec = keep;
	const g = new THREE.Group();
	g.name = `bar ${b.asset}`;
	pose.local.decompose( g.position, g.quaternion, g.scale );
	g.add( bar );
	host.add( g );
	host.updateMatrixWorld( true );
	if ( b.seat ) {

		g.position.y = 0;
		bar.position.y = 0;
		g.updateMatrixWorld( true );
		seatOnPlates( bar, host.userData.anchors?.surfaceY ?? 0 );

	}

}

const setterOf = ( root, control ) => root.userData[ `set${control[ 0 ].toUpperCase()}${control.slice( 1 )}` ];

// Storage pegs the assets do not publish as plate mounts: [ stop face, tip ] of the right one; the left one is its mirror image.
const IN = 0.0254, V3 = ( x, y, z ) => new THREE.Vector3( x, y, z );
const PEGS = {
	'power-rack': [ 24, 42 ].map( ( y ) => [ V3( 25.475, y, - 21 ).multiplyScalar( IN ), V3( 32.4, y, - 21 ).multiplyScalar( IN ) ] ), // on the rear uprights
	'smith-machine': SMITH.shroud.horns.map( ( v ) => [ 0.016, 0.2 ].map( ( x ) => smithPost( SMITH.XC + SMITH.shroud.half + x, v, SMITH.shroud.hornF ) ) ), // on the counterweight covers
};

/** Every plate mount of a built piece: its own, plus the storage pegs above. */
export const slotMounts = ( root, asset ) => [ ...mountsOf( root ), ...pegMounts( root, asset ) ];

/** Mounts 'peg-<n>-left|right', n counted from the floor up, for plate-loading.js. */
function pegMounts( root, asset ) {

	return ( PEGS[ asset ] ?? [] ).flatMap( ( p, i ) => [ - 1, 1 ].map( ( s ) => {

		const [ start, end ] = p.map( ( q ) => V3( s * q.x, q.y, q.z ) );
		return { name: `peg-${i + 1}-${s < 0 ? 'left' : 'right'}`, kind: 'storage', host: root, follow: root, start, end, axis: V3( s, 0, 0 ), length: start.distanceTo( end ), diameter: 0.05, sleeveDiameter: 0.05, maxPlate: null, minPlate: null, anchor: null, live: null };

	} ) );

}

function buildTemplate( s ) {

	const root = s.platesOnly ? new THREE.Group() : buildAsset( s.asset, { ...s.options, ...( s.anim?.set ?? {} ) }, s.finish );
	const mounts = s.load ? slotMounts( root, s.asset ) : [];
	for ( const l of [ s.load ?? [] ].flat() ) for ( const name of l.mounts ) if ( ! mounts.some( ( m ) => m.name === name ) ) issues.push( `${s.id ?? s.asset}: no plate mount "${name}" (it has: ${mounts.map( ( m ) => m.name ).join( ', ' ) || 'none'})` );
	for ( const l of [ s.load ?? [] ].flat() ) for ( const m of mounts ) if ( l.mounts.includes( m.name ) ) {

		// storage pegs are never the subject of a shot: lighter plates pay for having them loaded at all
		const r = loadPlates( m, l.plates, { units: l.units ?? 'lb', material: l.material ?? 'rubber', ...( PEGS[ s.asset ] && m.name.startsWith( 'peg-' ) ? { detail: 'low' } : {} ) } );
		if ( r.rejected?.length ) issues.push( `${s.id ?? s.asset} ${m.name}: ${r.rejected.length} plate(s) do not fit` );

	}

	if ( s.bar ) seatBar( root, buildBar( s.bar ), s.bar );
	root.position.set( 0, 0, 0 );
	root.updateMatrixWorld( true );
	return root;

}

// ---------------------------------------------------------------------------------------------
// motion: value of an anim at time t (pure)

const ease = ( x ) => x * x * x * ( x * ( 6 * x - 15 ) + 10 ); // smootherstep: velocity and acceleration are 0 at both ends
/** Natural rep over one period: drive 32 %, squeeze 8 %, slower return 45 %, rest 15 %. */
export function repCurve( u ) {

	if ( u < 0.32 ) return ease( u / 0.32 );
	if ( u < 0.4 ) return 1;
	if ( u < 0.85 ) return 1 - ease( ( u - 0.4 ) / 0.45 );
	return 0;

}

export function animValue( a, t ) {

	const x = a.kind === 'loop' ? a.phase + t * a.rate : a.phase + t / a.period;
	const u = x - Math.floor( x );
	if ( a.kind === 'loop' ) return u;
	const r = repCurve( u );
	return a.from === 'hi' ? a.hi + ( a.lo - a.hi ) * r : a.lo + ( a.hi - a.lo ) * r;

}

// ---------------------------------------------------------------------------------------------
// parts

const isVisibleChain = ( o, root ) => {

	for ( let p = o; p && p !== root.parent; p = p.parent ) if ( ! p.visible ) return false;
	return true;

};

const geoVersion = ( g ) => g.uuid + Object.values( g.attributes ).map( ( a ) => a.version ).join() + ( g.index?.version ?? '' ) + g.drawRange.count;
const instVersion = ( o ) => ( o.isInstancedMesh ? o.instanceMatrix.version : 0 );

const tmpM = new THREE.Matrix4(), tmpN = new THREE.Matrix4(), tmpV = new THREE.Vector3();

/** Exact box of the visible meshes in their current pose, from every k-th vertex (plus instances). */
function poseBox( root, box = new THREE.Box3(), step = 13 ) {

	root.traverse( ( o ) => {

		if ( ! o.isMesh || o.userData.fx || ! isVisibleChain( o, root ) ) return;
		const p = o.geometry.attributes.position, n = o.isInstancedMesh ? o.count : 1;
		const st = p.count < 400 ? 1 : step;
		for ( let k = 0; k < n; k ++ ) {

			tmpM.copy( o.matrixWorld );
			if ( o.isInstancedMesh ) {

				o.getMatrixAt( k, tmpN );
				tmpM.multiply( tmpN );

			}

			for ( let i = 0; i < p.count; i += st ) box.expandByPoint( tmpV.fromBufferAttribute( p, i ).applyMatrix4( tmpM ) );

		}

	} );
	return box;

}

/** Geometry for n copies of a (possibly instanced) source: instanced attributes repeat per copy. */
function tiledGeometry( o, n ) {

	const g = o.geometry;
	const inst = Object.entries( g.attributes ).filter( ( [ , a ] ) => a.isInstancedBufferAttribute );
	if ( ! inst.length || n === 1 ) return g;
	const out = new THREE.BufferGeometry();
	out.index = g.index;
	out.groups = g.groups;
	for ( const [ k, a ] of Object.entries( g.attributes ) ) {

		if ( ! a.isInstancedBufferAttribute ) out.setAttribute( k, a );
		else {

			const arr = new a.array.constructor( a.array.length * n );
			for ( let i = 0; i < n; i ++ ) arr.set( a.array, i * a.array.length );
			out.setAttribute( k, new THREE.InstancedBufferAttribute( arr, a.itemSize, a.normalized, a.meshPerAttribute ) );

		}

	}

	out.boundingBox = g.boundingBox;
	out.boundingSphere = g.boundingSphere;
	return out;

}

class Kind {

	constructor( slots, group ) {

		this.slots = slots;
		this.anim = slots.some( ( s ) => s.anim );
		this.mats = slots.map( slotMatrix );
		const s0 = slots[ 0 ];
		this.root = buildTemplate( s0 );
		this.group = new THREE.Group();
		this.group.name = `${s0.asset} x${slots.length}`;
		group.add( this.group );
		this.set = this.anim ? setterOf( this.root, s0.anim.control ) : null;
		if ( this.anim && typeof this.set !== 'function' ) throw new Error( `${s0.asset}: no live setter for "${s0.anim.control}"` );
		this.sweep = new THREE.Box3(); // everything the piece ever covers, template frame
		this.rest = poseBox( this.root );
		this.sweep.copy( this.rest );
		this.scan();
		this.build();

	}

	pose( v ) {

		this.set( v );
		this.root.updateMatrixWorld( true );

	}

	/** Which parts move, and which change their geometry, over the motion. */
	scan() {

		this.moving = new Set();
		this.deform = new Set();
		if ( ! this.anim ) return;
		const a = this.slots[ 0 ].anim;
		const lo = a.kind === 'loop' ? 0 : a.lo, hi = a.kind === 'loop' ? 0.999 : a.hi;
		const ref = new Map();
		for ( const f of [ 0, 0.27, 0.5, 0.73, 1 ] ) {

			this.pose( lo + ( hi - lo ) * f );
			poseBox( this.root, this.sweep, 29 );
			this.root.traverse( ( o ) => {

				if ( ! o.isMesh ) return;
				const m = o.matrixWorld.elements.map( ( e ) => e.toFixed( 6 ) ).join() + '|' + instVersion( o ), g = geoVersion( o.geometry );
				const r = ref.get( o );
				if ( ! r ) ref.set( o, { m, g } );
				else {

					if ( r.m !== m ) this.moving.add( o );
					if ( r.g !== g ) this.deform.add( o );

				}

			} );

		}

		this.pose( animValue( a, 0 ) );

	}

	build() {

		const n = this.slots.length;
		this.parts = [];
		this.root.traverse( ( o ) => {

			if ( ! o.isMesh || ! isVisibleChain( o, this.root ) ) return;
			const cast = o.userData.castShadow ?? true;
			const finish = ( m ) => {

				m.name = o.name || 'part';
				m.castShadow = cast && ! o.userData.fx;
				m.receiveShadow = ! o.userData.fx;
				m.userData = { castShadow: m.castShadow, fx: !! o.userData.fx, asset: this.slots[ 0 ].asset };
				m.renderOrder = o.renderOrder;
				if ( Object.prototype.hasOwnProperty.call( o, 'onBeforeRender' ) ) m.onBeforeRender = o.onBeforeRender;
				this.group.add( m );
				return m;

			};

			if ( o.userData.fx || this.deform.has( o ) ) {

				const copies = this.mats.map( ( sm ) => {

					const deform = this.deform.has( o );
					const m = finish( o.isInstancedMesh ? new THREE.InstancedMesh( deform ? o.geometry.clone() : o.geometry, o.material, o.count ) : new THREE.Mesh( deform ? o.geometry.clone() : o.geometry, o.material ) );
					if ( o.isInstancedMesh ) m.instanceMatrix.copy( o.instanceMatrix );
					m.matrixAutoUpdate = false;
					m.matrix.multiplyMatrices( sm, o.matrixWorld );
					m.frustumCulled = ! deform; // its bounds change with the pose
					return m;

				} );
				this.parts.push( { src: o, copies, deform: this.deform.has( o ) } );
				return;

			}

			const k = o.isInstancedMesh ? o.count : 1;
			const im = finish( new THREE.InstancedMesh( tiledGeometry( o, n ), o.material, n * k ) );
			if ( o.isInstancedMesh && o.instanceColor ) {

				const c = new Float32Array( n * k * 3 );
				for ( let i = 0; i < n; i ++ ) c.set( o.instanceColor.array.subarray( 0, k * 3 ), i * k * 3 );
				im.instanceColor = new THREE.InstancedBufferAttribute( c, 3 );

			}

			const part = { src: o, im, k, moving: this.moving.has( o ) };
			if ( part.moving ) im.instanceMatrix.setUsage( THREE.DynamicDrawUsage );
			for ( let i = 0; i < n; i ++ ) this.write( part, i );
			im.computeBoundingSphere();
			if ( part.moving ) im.boundingSphere.radius += this.sweep.getSize( tmpV ).length() * 0.5; // the pose changes, the bounds do not
			this.parts.push( part );

		} );

	}

	write( part, i ) {

		tmpM.multiplyMatrices( this.mats[ i ], part.src.matrixWorld );
		if ( part.k === 1 && ! part.src.isInstancedMesh ) part.im.setMatrixAt( i, tmpM );
		else for ( let j = 0; j < part.k; j ++ ) {

			part.src.getMatrixAt( j, tmpN );
			part.im.setMatrixAt( i * part.k + j, tmpN.premultiply( tmpM ) );

		}

	}

	/** Slot i has a new pos, rot or y: put its instances there (the scene never calls this, an editor does). */
	place( i, t = 0 ) {

		this.mats[ i ] = slotMatrix( this.slots[ i ] );
		for ( const p of this.parts ) {

			if ( p.copies ) {

				p.copies[ i ].matrix.multiplyMatrices( this.mats[ i ], p.src.matrixWorld );
				p.copies[ i ].updateMatrixWorld( true );
				continue;

			}

			const grow = p.im.boundingSphere.radius;
			this.write( p, i );
			p.im.instanceMatrix.needsUpdate = true;
			p.im.computeBoundingSphere();
			if ( p.moving ) p.im.boundingSphere.radius = Math.max( grow, p.im.boundingSphere.radius + this.sweep.getSize( tmpV ).length() * 0.5 );

		}

		this.setTime( t );

	}

	setTime( t ) {

		if ( ! this.anim ) return;
		for ( let i = 0; i < this.slots.length; i ++ ) {

			const a = this.slots[ i ].anim;
			if ( ! a ) continue;
			this.pose( this.override ?? animValue( a, t ) );
			for ( const p of this.parts ) {

				if ( p.copies ) {

					const c = p.copies[ i ];
					c.matrix.multiplyMatrices( this.mats[ i ], p.src.matrixWorld );
					c.matrixWorldNeedsUpdate = true;
					if ( ! p.deform ) continue;
					for ( const [ k, at ] of Object.entries( p.src.geometry.attributes ) ) {

						const d = c.geometry.attributes[ k ];
						if ( at.version === 0 || d.array.length !== at.array.length ) continue;
						d.array.set( at.array );
						d.needsUpdate = true;

					}

					if ( p.src.isInstancedMesh ) {

						c.instanceMatrix.array.set( p.src.instanceMatrix.array );
						c.instanceMatrix.needsUpdate = true;

					}

				} else if ( p.moving ) this.write( p, i );

			}

		}

		for ( const p of this.parts ) if ( p.moving && p.im ) p.im.instanceMatrix.needsUpdate = true;

	}

}

// ---------------------------------------------------------------------------------------------

/**
 * @param {object[]} [o.slots]   what stands where (layout.js); default the warehouse
 * @param {function} [o.finish]  ( slot.finish ?? 'house', asset id, meta ) -> finish spec; default the warehouse's own finishes
 * @returns {{ group, kinds: Kind[], report: object[], issues: string[], setTime, colliders, buildMs }}
 */
export function createEquipment( { slots = SLOTS, finish = sceneFinish } = {} ) {

	finishOf = finish;
	const group = new THREE.Group();
	group.name = 'equipment';
	const t0 = performance.now();
	issues.length = 0;
	const by = new Map();
	for ( const s of slots ) {

		// air bikes spin a fan whose blur is one texture per template: phases still differ per slot
		const key = JSON.stringify( [ s.asset, s.finish ?? null, s.options ?? null, s.load ?? null, s.bar ?? null, s.anim ? [ s.anim.control, s.anim.set ?? null ] : null ] );
		if ( ! by.has( key ) ) by.set( key, [] );
		by.get( key ).push( s );

	}

	// plates on storage pegs that are the same on many slots: one kind for all of them, whatever bar the host carries
	for ( const s of slots ) if ( s.pegs ) {

		const key = JSON.stringify( [ s.asset, 'pegs', s.pegs ] );
		if ( ! by.has( key ) ) by.set( key, [] );
		by.get( key ).push( { ...s, id: `${s.id}/pegs`, load: s.pegs, platesOnly: true, bar: undefined, anim: undefined } );

	}

	const kinds = [], report = [];
	for ( const list of by.values() ) {

		const tb = performance.now();
		let k;
		try {

			k = new Kind( list, group );

		} catch ( e ) {

			e.message = `${list[ 0 ].id ?? list[ 0 ].asset}: ${e.message}`; // say which slot
			throw e;

		}

		kinds.push( k );
		report.push( { asset: list[ 0 ].asset, finish: list[ 0 ].finish, count: list.length, parts: k.parts.length, moving: k.moving.size, deform: k.deform.size, ms: Math.round( performance.now() - tb ) } );

	}

	group.traverse( ( o ) => {

		if ( ! o.matrixAutoUpdate ) o.updateMatrixWorld( true );

	} );

	/** World boxes of every slot over its whole motion. */
	function colliders() {

		const out = [];
		for ( const k of kinds ) k.slots.forEach( ( s, i ) => {

			const box = k.sweep.clone().applyMatrix4( k.mats[ i ] );
			if ( s.platesOnly ) out.find( ( c ) => `${c.id}/pegs` === s.id ).box.union( box ); // counts with its host
			else out.push( { id: s.id, asset: s.asset, box } );

		} );
		return out;

	}

	return {
		group, kinds, report, issues: issues.slice(),
		setTime( t ) {

			for ( const k of kinds ) k.setTime( t );

		},
		colliders,
		buildMs: Math.round( performance.now() - t0 ),
	};

}
