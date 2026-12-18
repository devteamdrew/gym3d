// Small indexed-mesh accumulator used by every generator in src/geometry.
// Vertices carry explicit normals, so hard creases are made by emitting
// separate vertices and smooth surfaces by sharing them.
// Triangles are auto-oriented against an expected normal, so callers never
// have to reason about winding order.
import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();

export class MeshBuilder {

	constructor() {

		this.pos = [];
		this.nor = [];
		this.uv = [];
		this.idx = [];

	}

	get count() {

		return this.pos.length / 3;

	}

	/** Add a vertex. p, n: [x,y,z] arrays or Vector3. Returns its index. */
	vertex( p, n, u = 0, v = 0 ) {

		const px = p.isVector3 ? p.x : p[ 0 ], py = p.isVector3 ? p.y : p[ 1 ], pz = p.isVector3 ? p.z : p[ 2 ];
		let nx = n.isVector3 ? n.x : n[ 0 ], ny = n.isVector3 ? n.y : n[ 1 ], nz = n.isVector3 ? n.z : n[ 2 ];
		const l = Math.hypot( nx, ny, nz ) || 1;
		nx /= l; ny /= l; nz /= l;
		this.pos.push( px, py, pz );
		this.nor.push( nx, ny, nz );
		this.uv.push( u, v );
		return this.count - 1;

	}

	_p( i, out ) {

		return out.set( this.pos[ i * 3 ], this.pos[ i * 3 + 1 ], this.pos[ i * 3 + 2 ] );

	}

	/** Triangle; winding is flipped if needed so the face normal agrees with the vertex normals. */
	tri( a, b, c ) {

		if ( a === b || b === c || a === c ) return;
		this._p( a, _a ); this._p( b, _b ); this._p( c, _c );
		_b.sub( _a ); _c.sub( _a );
		const fn = _b.cross( _c );
		if ( fn.lengthSq() < 1e-24 ) return; // degenerate (e.g. a pole)
		const ex = this.nor[ a * 3 ] + this.nor[ b * 3 ] + this.nor[ c * 3 ];
		const ey = this.nor[ a * 3 + 1 ] + this.nor[ b * 3 + 1 ] + this.nor[ c * 3 + 1 ];
		const ez = this.nor[ a * 3 + 2 ] + this.nor[ b * 3 + 2 ] + this.nor[ c * 3 + 2 ];
		if ( fn.x * ex + fn.y * ey + fn.z * ez >= 0 ) this.idx.push( a, b, c );
		else this.idx.push( a, c, b );

	}

	/** Quad a-b-c-d (in loop order). */
	quad( a, b, c, d ) {

		this.tri( a, b, c );
		this.tri( a, c, d );

	}

	/** Join two equal-length vertex rows into a strip of quads. */
	strip( rowA, rowB, closed = false ) {

		const n = rowA.length;
		const last = closed ? n : n - 1;
		for ( let i = 0; i < last; i ++ ) {

			const j = ( i + 1 ) % n;
			this.quad( rowA[ i ], rowA[ j ], rowB[ j ], rowB[ i ] );

		}

	}

	/** Append another builder (or geometry-like arrays) with an optional Matrix4. */
	merge( other, matrix ) {

		const base = this.count;
		const nm = matrix ? new THREE.Matrix3().getNormalMatrix( matrix ) : null;
		const v = new THREE.Vector3();
		for ( let i = 0; i < other.pos.length; i += 3 ) {

			v.set( other.pos[ i ], other.pos[ i + 1 ], other.pos[ i + 2 ] );
			if ( matrix ) v.applyMatrix4( matrix );
			this.pos.push( v.x, v.y, v.z );
			v.set( other.nor[ i ], other.nor[ i + 1 ], other.nor[ i + 2 ] );
			if ( nm ) v.applyMatrix3( nm ).normalize();
			this.nor.push( v.x, v.y, v.z );

		}

		this.uv.push( ...other.uv );
		for ( const i of other.idx ) this.idx.push( i + base );
		return this;

	}

	build( name ) {

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( this.pos, 3 ) );
		g.setAttribute( 'normal', new THREE.Float32BufferAttribute( this.nor, 3 ) );
		g.setAttribute( 'uv', new THREE.Float32BufferAttribute( this.uv, 2 ) );
		const n = this.count;
		g.setIndex( n > 65535 ? new THREE.Uint32BufferAttribute( this.idx, 1 ) : new THREE.Uint16BufferAttribute( this.idx, 1 ) );
		g.computeBoundingBox();
		g.computeBoundingSphere();
		if ( name ) g.name = name;
		return g;

	}

}

/** Rotate a Y-axis geometry onto 'x' | 'y' | 'z' (in place). */
export function orientAxis( geometry, axis = 'y' ) {

	if ( axis === 'x' ) geometry.rotateZ( - Math.PI / 2 );
	else if ( axis === 'z' ) geometry.rotateX( Math.PI / 2 );
	return geometry;

}
