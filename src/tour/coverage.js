// Coverage: what is really visible, slot by slot, along the route. Draws the scene with one flat colour per slot
// (everything else black, see-through things hidden) and counts pixels; then draws a slot alone on a wider picture to get
// its full silhouette, so "seen" = visible pixels / silhouette, counting both hiding and cropping.
import * as THREE from 'three';

const W = 480, H = 270; // 1/4 of 1080p: 1 pixel here = 16 pixels of the picture

export function createProbe( { renderer, scene, camera, wh } ) {

	const rt = new THREE.WebGLRenderTarget( W, H, { type: THREE.UnsignedByteType } ), px = new Uint8Array( W * H * 4 );
	const uOnly = { value: - 1 };
	// id = slot index + 1 as a float; with uOnly set, every other slot is thrown out of the picture
	const flat = ( id, instanced ) => new THREE.ShaderMaterial( {
		uniforms: { uOnly, uId: { value: id } }, side: THREE.DoubleSide, toneMapped: false,
		vertexShader: `${instanced ? 'attribute float aSlot;' : 'uniform float uId;'} uniform float uOnly; varying float vId;
			void main() { vec4 p = vec4( position, 1.0 );
				#ifdef USE_INSTANCING
					p = instanceMatrix * p;
				#endif
				vId = ${instanced ? 'aSlot' : 'uId'}; gl_Position = projectionMatrix * modelViewMatrix * p;
				if ( uOnly > 0.0 && abs( vId - uOnly ) > 0.5 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
		fragmentShader: 'varying float vId; void main() { float i = floor( vId + 0.5 ), h = floor( i / 256.0 ); gl_FragColor = vec4( ( i - h * 256.0 ) / 255.0, h / 255.0, i > 0.5 ? 1.0 : 0.0, 1.0 ); }',
	} );
	const black = flat( 0, false ), byInstance = flat( 0, true ), slots = [], owner = new Map(); // mesh -> { mat } | { geo }
	for ( const k of wh.equipment.kinds ) {

		const hostBase = slots.length + 1;
		k.slots.forEach( ( s ) => slots.push( { id: s.id, asset: s.asset, group: k.group } ) );
		// a bar on its host is a piece of its own: it gets its own ids (its plates count with it)
		const bar = k.slots[ 0 ].bar, barBase = slots.length + 1;
		if ( bar ) k.slots.forEach( ( s ) => slots.push( { id: `${s.id}/bar`, asset: bar.asset, group: k.group } ) );
		const onBar = ( o ) => { for ( ; o; o = o.parent ) if ( o.name === `bar ${bar?.asset}` ) return true; return false; };
		for ( const p of k.parts ) {

			const base = bar && onBar( p.src ) ? barBase : hostBase;

			if ( p.copies ) p.copies.forEach( ( m, i ) => owner.set( m, { mat: m.userData.fx ? null : flat( base + i, false ) } ) );
			else {

				// same buffers, one more per-instance attribute: which slot the instance belongs to
				const g = new THREE.BufferGeometry(), src = p.im.geometry;
				g.index = src.index;
				for ( const [ n, at ] of Object.entries( src.attributes ) ) g.setAttribute( n, at );
				g.setAttribute( 'aSlot', new THREE.InstancedBufferAttribute( Float32Array.from( { length: p.im.count }, ( _, j ) => base + Math.floor( j / p.k ) ), 1 ) );
				owner.set( p.im, { mat: byInstance, geo: g } );

			}

		}

	}

	/** Draw ids (only = one slot index drawn alone, on a picture twice as wide and high). */
	function draw( only = null ) {

		const undo = [], bg = scene.background, keep = only == null ? null : slots[ only ].group;
		uOnly.value = only == null ? - 1 : only + 1;
		scene.traverse( ( o ) => {

			if ( ! ( o.isMesh || o.isSprite || o.isLine || o.isPoints ) ) return;
			const m = o.material, w = owner.get( o ), see = ! o.isMesh || ( ! Array.isArray( m ) && ( m.transparent || m.isShaderMaterial ) );
			undo.push( [ o, m, o.visible, o.geometry ] );
			if ( keep ? o.parent !== keep || ! w?.mat : w ? ! w.mat : see ) { o.visible = false; return; }
			o.material = w ? w.mat : black;
			if ( w?.geo ) o.geometry = w.geo;

		} );
		scene.background = null;
		if ( keep ) camera.setViewOffset( W, H, - W / 2, - H / 2, 2 * W, 2 * H );
		renderer.shadowMap.needsUpdate = false;
		renderer.setRenderTarget( rt );
		renderer.setClearColor( 0x000000, 1 );
		renderer.clear();
		renderer.render( scene, camera );
		renderer.readRenderTargetPixels( rt, 0, 0, W, H, px );
		renderer.setRenderTarget( null );
		if ( keep ) camera.clearViewOffset();
		scene.background = bg;
		for ( const [ o, m, v, g ] of undo ) { o.material = m; o.visible = v; o.geometry = g; }

	}

	/** slot index -> { n, x0, x1, y0, y1 } in pixels of this small picture */
	function count() {

		const r = new Map();
		for ( let i = 0, k = 0; i < W * H; i ++, k += 4 ) {

			if ( px[ k + 2 ] < 128 ) continue;
			const id = px[ k ] + ( px[ k + 1 ] << 8 ) - 1, x = i % W, y = ( i / W ) | 0;
			let q = r.get( id );
			if ( ! q ) r.set( id, q = { n: 0, x0: W, x1: 0, y0: H, y1: 0 } );
			q.n ++;
			if ( x < q.x0 ) q.x0 = x; if ( x > q.x1 ) q.x1 = x; if ( y < q.y0 ) q.y0 = y; if ( y > q.y1 ) q.y1 = y;

		}

		return r;

	}

	return { slots, draw, count };

}

/** Walk the route: samples every `every` frames. Returns rows per slot: [ frame, visible px (1080p), seen 0..1, box height px, box width px ]. */
export async function walk( T, { every = 6, from = 0, to = Infinity, min = 60, say = () => {} } = {} ) {

	const P = createProbe( T ), rows = P.slots.map( ( s ) => ( { id: s.id, asset: s.asset, at: [] } ) ), last = Math.min( to, T.info().frames - 1 );
	for ( let n = from; n <= last; n += every ) {

		T.poseAt( n / T.FPS );
		P.draw();
		for ( const [ i, q ] of P.count() ) {

			if ( ! rows[ i ] || q.n < min / 16 || Math.max( q.x1 - q.x0, q.y1 - q.y0 ) * 4 < 140 ) continue; // too small to matter: no second drawing
			P.draw( i );
			// alone: drawn on a canvas of twice the width and height in the same pixels = 1/4 the area
			const f = P.count().get( i ), full = f ? f.n * 4 : q.n;
			rows[ i ].at.push( [ n, q.n * 16, + Math.min( 1, q.n / full ).toFixed( 2 ), ( q.y1 - q.y0 + 1 ) * 4, ( q.x1 - q.x0 + 1 ) * 4 ] );

		}

		if ( n % 300 === 0 ) { say( `coverage f${n}/${last}` ); await new Promise( ( r ) => setTimeout( r ) ); }

	}

	return rows;

}
