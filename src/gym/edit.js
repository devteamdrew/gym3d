// Edit mode: click a piece, move it with the arrow keys (5 cm, Shift 25 cm), turn it with R (15 deg, Shift the other way).
// "Copy layout" gives the equipment list back as text for the data file. Nothing is saved by itself.
import * as THREE from 'three';

/** A value as the source text of a data file. */
function js( v ) {

	if ( Array.isArray( v ) ) return v.length ? `[ ${v.map( js ).join( ', ' )} ]` : '[]';
	if ( v && typeof v === 'object' ) return `{ ${Object.entries( v ).filter( ( [ , x ] ) => x !== undefined ).map( ( [ k, x ] ) => `${/^[a-z_]\w*$/i.test( k ) ? k : js( k )}: ${js( x )}` ).join( ', ' )} }`;
	return typeof v === 'string' ? `'${v.replace( /['\\]/g, '\\$&' )}'` : String( v );

}

const round = ( v, n = 3 ) => + v.toFixed( n ) + 0;

export function createEditor( { data, plan, equipment, camera, dom, scene, onMove, onSelect } ) {

	const outline = new THREE.Box3Helper( new THREE.Box3(), 0xffa22e ), ray = new THREE.Raycaster(), p = new THREE.Vector2();
	outline.visible = false;
	outline.material.toneMapped = false;
	scene.add( outline );
	let on = false, picked = null, down = null;

	function mark() {

		outline.visible = !! picked;
		if ( picked ) outline.box.copy( picked.kind.rest ).applyMatrix4( picked.kind.mats[ picked.i ] ).expandByScalar( 0.01 );
		onSelect( picked?.kind.slots[ picked.i ] ?? null );

	}

	function pick( e ) {

		const r = dom.getBoundingClientRect();
		ray.setFromCamera( p.set( ( e.clientX - r.left ) / r.width * 2 - 1, 1 - ( e.clientY - r.top ) / r.height * 2 ), camera );
		const hit = ray.intersectObject( equipment.group, true )[ 0 ];
		picked = null;
		for ( const kind of hit ? equipment.kinds : [] ) for ( const part of kind.parts ) {

			if ( part.im === hit.object ) picked = { kind, i: Math.floor( hit.instanceId / part.k ) };
			else if ( part.copies?.includes( hit.object ) ) picked = { kind, i: part.copies.indexOf( hit.object ) };

		}

		mark();

	}

	dom.addEventListener( 'pointerdown', ( e ) => ( down = [ e.clientX, e.clientY ] ) );
	dom.addEventListener( 'pointerup', ( e ) => on && down && Math.hypot( e.clientX - down[ 0 ], e.clientY - down[ 1 ] ) < 4 && pick( e ) ); // a click, not a drag
	addEventListener( 'keydown', ( e ) => {

		if ( ! on || ! picked ) return;
		const s = picked.kind.slots[ picked.i ], step = e.shiftKey ? 0.25 : 0.05;
		const dir = { ArrowUp: [ 0, - 1 ], ArrowDown: [ 0, 1 ], ArrowLeft: [ - 1, 0 ], ArrowRight: [ 1, 0 ] }[ e.code ];
		if ( dir ) {

			// "up" is away from the viewer: the room axis closest to the way the camera looks
			const q = Math.round( new THREE.Euler().setFromQuaternion( camera.quaternion, 'YXZ' ).y / ( Math.PI / 2 ) ) * Math.PI / 2, c = Math.round( Math.cos( q ) ), n = Math.round( Math.sin( q ) );
			s.pos = [ round( s.pos[ 0 ] + ( dir[ 0 ] * c + dir[ 1 ] * n ) * step ), round( s.pos[ 1 ] + ( - dir[ 0 ] * n + dir[ 1 ] * c ) * step ) ];
			if ( s.autoY && ! picked.kind.root.userData.mount ) s.y = plan.floorAt( ...s.pos );

		} else if ( e.code === 'KeyR' ) s.rot = ( ( s.rot + ( e.shiftKey ? - 15 : 15 ) + 540 ) % 360 ) - 180;
		else if ( e.code === 'Escape' ) picked = null;
		else return;
		e.preventDefault();
		if ( picked ) onMove( picked.kind, picked.i );
		mark();

	} );

	return {
		setOn( v ) {

			on = v;
			picked = null;
			mark();

		},
		/** The equipment list of the data file with the pieces where they stand now. */
		layout() {

			const now = new Map( plan.slots.map( ( s ) => [ s.index, s ] ) );
			return `equipment: [\n${data.equipment.map( ( e, i ) => {

				const s = now.get( i ), { asset, pos, rot, ...rest } = e;
				return `\t\t${js( { asset, pos: s?.pos ?? pos, rot: s?.rot ?? rot ?? 0, ...rest } )},`;

			} ).join( '\n' )}\n\t],`;

		},
	};

}
