// Fixed-barbell rack (asset fixed-barbell-rack), two styles:
//   'tree' (default)  double-sided centre tree, 20 bars (tree.js, after a commercial double-sided 20-bar rack): 5 tiers x 2 faces x a staggered pair in a forked V saddle
//   'wall'            single-sided (wall.js, after a commercial oval-frame rack), 10 bars
//
// build( { style = 'tree', loaded = true, bars = 'mixed', weights, load, detail = 'high', finish } )
//   loaded   false = empty rack
//   bars     'mixed' | 'straight' | 'ez' | 'split' | array of 5 types (tree, tier 1 = lowest first)
//            tree:  mixed = top 2 tiers EZ, lower 3 straight (every face); split = front straight, back EZ
//            wall:  mixed / split = front straight, back EZ ('mixed' load)
//   weights  tree only: 5 kg values, tier 1 (lowest) first (default 45 35 30 20 10)
//   load     wall only, single-sided option ('straight' | 'ez' | 'mixed' | 'none'); overrides loaded / bars
// userData.anchors.saddles  seats (tree 20, wall 10), tier 1 = lowest; anchors.saddleFrame(name)
// checkFits()               fit reports of both styles (tools/check-fit.mjs, BARS group)
import meta from './meta.json';
import { initFinish } from '../../core/finish.js';
import { buildTree, checkFitsTree, TREE, seatList, seatFrame, resolveTreeLoad, tierTypes, cornerY, WEIGHTS_DEFAULT } from './tree.js';
import { buildWall, checkFitsWall, RACK, LOAD, contactY, saddleList, saddleFrame, resolveLoad } from './wall.js';

export { TREE, seatList, seatFrame, resolveTreeLoad, tierTypes, cornerY, WEIGHTS_DEFAULT };
export { RACK, LOAD, contactY, saddleList, saddleFrame, resolveLoad };

const isFalse = ( v ) => v === false || v === 'false' || v === 0;

/** Load string for the wall style from the shared options. */
function wallLoad( o ) {

	if ( o.load !== undefined ) return o.load;
	if ( isFalse( o.loaded ) ) return 'none';
	if ( o.bars === 'ez' ) return 'ez';
	if ( o.bars === 'straight' ) return 'straight';
	return 'mixed';

}

export function build( options = {} ) {

	const style = options.style === 'wall' ? 'wall' : 'tree';
	const root = style === 'wall'
		? buildWall( { load: wallLoad( options ), detail: options.detail } )
		: buildTree( { loaded: ! isFalse( options.loaded ), bars: options.bars ?? 'mixed', weights: options.weights, detail: options.detail } );
	let tris = 0, draws = 0;
	root.traverse( ( o ) => {

		if ( ! o.isMesh ) return;
		draws ++;
		tris += ( o.geometry.index.count / 3 ) * ( o.isInstancedMesh ? o.count : 1 );

	} );
	let frameTris = 0;
	for ( const m of root.children ) if ( m.isMesh ) frameTris += m.geometry.index.count / 3;
	root.userData.stats = { tris, draws, frameTris };
	return initFinish( root, meta, options.finish );

}

export async function checkFits() {

	const tree = await checkFitsTree( build );
	const wall = ( await checkFitsWall( build ) ).map( ( c ) => ( { ...c, name: `wall: ${c.name}` } ) );
	return [ ...tree, ...wall ];

}
