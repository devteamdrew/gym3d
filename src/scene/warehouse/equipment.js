// Fills the layout's slots: every asset that exists in src/assets/index.js is built with its own
// build() (default finish or the slot's finish) and placed; repeated static assets are instanced
// (build once, one InstancedMesh per part); slots with an animation hook get their own live copy.
// Everything not yet built becomes a labelled, translucent placeholder of the catalogue footprint.
import * as THREE from 'three';
import { ASSETS } from '../../assets/index.js';
import { restPose } from '../../core/fit.js';
import { CATALOGUE_BY_ID } from './catalogue.js';
import { SLOTS, slotY } from './layout.js';

const D2R = Math.PI / 180;

export function slotMatrix( s ) {

	const m = new THREE.Matrix4().makeRotationY( ( s.rot ?? 0 ) * D2R );
	m.setPosition( s.pos[ 0 ], slotY( s ), s.pos[ 1 ] );
	return m;

}

function isVisibleChain( o, root ) {

	for ( let p = o; p && p !== root.parent; p = p.parent ) if ( ! p.visible ) return false;
	return true;

}

/** Build-once instancer: one InstancedMesh per visible mesh of `template`, one instance per matrix. */
export function instanceTemplate( template, matrices, name ) {

	const out = new THREE.Group();
	out.name = name;
	template.position.set( 0, 0, 0 );
	template.rotation.set( 0, 0, 0 );
	template.scale.set( 1, 1, 1 );
	template.updateMatrixWorld( true );
	const tmp = new THREE.Matrix4();
	template.traverse( ( o ) => {

		if ( ! o.isMesh || ! isVisibleChain( o, template ) ) return;
		const im = new THREE.InstancedMesh( o.geometry, o.material, matrices.length );
		matrices.forEach( ( m, i ) => im.setMatrixAt( i, tmp.multiplyMatrices( m, o.matrixWorld ) ) );
		im.name = o.name || 'part';
		im.castShadow = o.userData.castShadow ?? true;
		im.receiveShadow = true;
		im.userData.castShadow = im.castShadow;
		im.computeBoundingSphere();
		out.add( im );

	} );
	out.userData.template = template; // keeps the finish state alive (materials shared)
	return out;

}

function prepLive( obj ) {

	obj.traverse( ( o ) => {

		if ( o.isMesh ) {

			o.castShadow = o.userData.castShadow ?? true;
			o.receiveShadow = true;

		}

	} );
	return obj;

}

// ---------------------------------------------------------------------------------------------
// placeholders

const CAT_TINT = {
	'free-weights': 0xd4d7da, 'racks-benches': 0xd4d7da, 'plate-loaded': 0xd9d6d0, selectorized: 0xd0d6dc,
	cardio: 0xd2d8d2, functional: 0xd9d5d0, fittings: 0xd4d4d4,
};

function labelSprite( text, sub ) {

	const pad = 18, fs = 44, fs2 = 26;
	const c = document.createElement( 'canvas' );
	const g = c.getContext( '2d' );
	g.font = `600 ${fs}px ui-sans-serif, system-ui, "Segoe UI", Arial, sans-serif`;
	const w1 = g.measureText( text ).width;
	g.font = `500 ${fs2}px ui-sans-serif, system-ui, "Segoe UI", Arial, sans-serif`;
	const w2 = sub ? g.measureText( sub ).width : 0;
	c.width = Math.ceil( Math.max( w1, w2 ) + pad * 2 );
	c.height = sub ? fs + fs2 + pad * 2 + 6 : fs + pad * 2;
	g.fillStyle = 'rgba(14, 15, 17, 0.72)';
	const r = 14;
	g.beginPath();
	g.roundRect( 0, 0, c.width, c.height, r );
	g.fill();
	g.fillStyle = '#eceae4';
	g.font = `600 ${fs}px ui-sans-serif, system-ui, "Segoe UI", Arial, sans-serif`;
	g.textBaseline = 'top';
	g.fillText( text, pad, pad );
	if ( sub ) {

		g.fillStyle = '#9b9891';
		g.font = `500 ${fs2}px ui-sans-serif, system-ui, "Segoe UI", Arial, sans-serif`;
		g.fillText( sub, pad, pad + fs + 6 );

	}

	const tex = new THREE.CanvasTexture( c );
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 4;
	const sp = new THREE.Sprite( new THREE.SpriteMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false } ) );
	const h = 0.2;
	sp.scale.set( h * c.width / c.height, h, 1 );
	sp.center.set( 0.5, 0 );
	sp.renderOrder = 10;
	return sp;

}

function buildPlaceholders( list ) {

	const group = new THREE.Group();
	group.name = 'placeholders';
	const labels = new THREE.Group();
	labels.name = 'placeholder-labels';
	if ( ! list.length ) return { group, labels };
	const box = new THREE.BoxGeometry( 1, 1, 1 );
	box.translate( 0, 0.5, 0 );
	const mat = new THREE.MeshStandardMaterial( { color: 0xffffff, roughness: 0.55, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, name: 'placeholder-volume' } );
	const im = new THREE.InstancedMesh( box, mat, list.length );
	im.name = 'placeholder-volumes';
	im.castShadow = false;
	im.receiveShadow = false;
	im.renderOrder = 2;
	const edges = new THREE.EdgesGeometry( box );
	const ep = edges.attributes.position;
	const pos = [];
	const v = new THREE.Vector3();
	list.forEach( ( { s, e, reason }, i ) => {

		const [ w, d, h ] = e?.dims ?? [ 1, 1, 1 ];
		const m = slotMatrix( s ).multiply( new THREE.Matrix4().makeScale( Math.max( w, 0.05 ), Math.max( h, 0.03 ), Math.max( d, 0.05 ) ) );
		im.setMatrixAt( i, m );
		im.setColorAt( i, new THREE.Color( CAT_TINT[ e?.cat ] ?? 0xcccccc ) );
		for ( let k = 0; k < ep.count; k ++ ) {

			v.fromBufferAttribute( ep, k ).applyMatrix4( m );
			pos.push( v.x, v.y, v.z );

		}

		const sp = labelSprite( e?.name ?? s.asset, reason ?? ( e ? `not modelled yet` : 'not in catalogue' ) );
		sp.position.set( s.pos[ 0 ], slotY( s ) + Math.max( h, 0.03 ) + 0.08, s.pos[ 1 ] );
		sp.userData.slot = s.id;
		labels.add( sp );

	} );
	im.computeBoundingSphere();
	group.add( im );
	const lg = new THREE.BufferGeometry();
	lg.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	const lines = new THREE.LineSegments( lg, new THREE.LineBasicMaterial( { color: 0xeef2f6, transparent: true, opacity: 0.7, depthWrite: false } ) );
	lines.name = 'placeholder-edges';
	lines.renderOrder = 3;
	group.add( lines );
	return { group, labels };

}

// ---------------------------------------------------------------------------------------------

/**
 * @returns {{ group, placeholders, labels, live: Array<{ slot, root }>, report: object[] }}
 */
export function createEquipment( { slots = SLOTS } = {} ) {

	const group = new THREE.Group();
	group.name = 'equipment';
	const report = [];
	const missing = [];
	const live = [];

	// group static real placements by build key
	const groups = new Map();
	for ( const s of slots ) {

		const e = CATALOGUE_BY_ID[ s.asset ];
		if ( ! ASSETS[ s.asset ] ) {

			missing.push( { s, e } );
			continue;

		}

		if ( s.anim ) {

			live.push( { s } );
			continue;

		}

		const key = JSON.stringify( [ s.asset, s.finish ?? null, s.options ?? null ] );
		if ( ! groups.has( key ) ) groups.set( key, { asset: s.asset, finish: s.finish, options: s.options, slots: [] } );
		groups.get( key ).slots.push( s );

	}

	const bars = []; // [ slot matrix * bar pose ]
	let barTemplate = null;
	const getBar = () => {

		if ( barTemplate === null ) {

			try {

				barTemplate = ASSETS[ 'olympic-barbell' ].build( { variant: 'mens20' } );

			} catch ( err ) {

				console.error( 'barbell failed to build', err );
				barTemplate = false;

			}

		}

		return barTemplate;

	};

	const t0 = performance.now();
	for ( const g of groups.values() ) {

		let tpl;
		const tb = performance.now();
		try {

			tpl = ASSETS[ g.asset ].build( { ...( g.options ?? {} ), ...( g.finish ? { finish: g.finish } : {} ) } );
			if ( ! tpl?.isObject3D ) throw new Error( 'build() did not return an Object3D' );

		} catch ( err ) {

			console.error( `asset "${g.asset}" failed to build; using placeholders`, err );
			for ( const s of g.slots ) missing.push( { s, e: CATALOGUE_BY_ID[ s.asset ], reason: 'build failed - placeholder' } );
			report.push( { asset: g.asset, count: g.slots.length, error: String( err?.message ?? err ) } );
			continue;

		}

		const mats = g.slots.map( slotMatrix );
		const ig = instanceTemplate( tpl, mats, `${g.asset} x${mats.length}` );
		group.add( ig );
		let parts = 0;
		ig.traverse( ( o ) => o.isInstancedMesh && parts ++ );
		report.push( { asset: g.asset, count: g.slots.length, parts, ms: Math.round( performance.now() - tb ) } );
		// bars on this host's rest
		const withBar = g.slots.filter( ( s ) => s.bar );
		if ( withBar.length && getBar() ) {

			try {

				const pose = restPose( barTemplate, tpl, withBar[ 0 ].rest );
				for ( const s of withBar ) bars.push( slotMatrix( s ).multiply( pose.local ) );

			} catch ( err ) {

				console.warn( `no bar rest on ${g.asset}`, err );

			}

		}

	}

	if ( bars.length && barTemplate ) {

		const bg = instanceTemplate( barTemplate, bars, `olympic-barbell x${bars.length} (on rests)` );
		group.add( bg );
		report.push( { asset: 'olympic-barbell', count: bars.length, onRests: true } );

	}

	// live (animated) copies
	for ( const l of live ) {

		try {

			const root = prepLive( ASSETS[ l.s.asset ].build( { ...( l.s.options ?? {} ), ...( l.s.finish ? { finish: l.s.finish } : {} ) } ) );
			root.applyMatrix4( slotMatrix( l.s ) );
			root.name = `${l.s.asset} (live ${l.s.id})`;
			group.add( root );
			l.root = root;
			report.push( { asset: l.s.asset, count: 1, live: l.s.anim } );

		} catch ( err ) {

			console.error( `live asset "${l.s.asset}" failed`, err );
			missing.push( { s: l.s, e: CATALOGUE_BY_ID[ l.s.asset ], reason: 'build failed - placeholder' } );

		}

	}

	const { group: placeholders, labels } = buildPlaceholders( missing );
	return { group, placeholders, labels, live: live.filter( ( l ) => l.root ), report, missing, buildMs: Math.round( performance.now() - t0 ) };

}
