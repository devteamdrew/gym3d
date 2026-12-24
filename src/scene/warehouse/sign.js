// GYM3D lettering for the building: one block alphabet drawn as polygons (5.6 x 7 units, 1.55 strokes, cut corners),
// used for the raised wall signs and the light they throw on the board; plus painted numbers for columns and turf.
import * as THREE from 'three';

const H = 7, W = 5.6, S = 1.55, C = 1.15, K = 0.4, MW = 6.9, GAP = 0.85, F = H - S;
const GLYPHS = {
	G: { w: W, p: [ [ C, 0 ], [ W - C, 0 ], [ W, C ], [ W, 3.9 ], [ 2.85, 3.9 ], [ 2.85, 2.6 ], [ W - S, 2.6 ], [ W - S, S + K ], [ W - S - K, S ], [ S + K, S ], [ S, S + K ], [ S, F - K ], [ S + K, F ], [ W - S - K, F ], [ W - S, F - K ], [ W - S, F - K - 0.3 ], [ W, F - K - 0.3 ], [ W, H - C ], [ W - C, H ], [ C, H ], [ 0, H - C ], [ 0, C ] ] },
	Y: { w: W, p: [ [ W / 2 - S / 2, 0 ], [ W / 2 + S / 2, 0 ], [ W / 2 + S / 2, 2.8 ], [ W, H ], [ W - 1.7, H ], [ W / 2, 4.35 ], [ 1.7, H ], [ 0, H ], [ W / 2 - S / 2, 2.8 ] ] },
	M: { w: MW, p: [ [ 0, 0 ], [ S, 0 ], [ S, 4.25 ], [ MW / 2, 1.75 ], [ MW - S, 4.25 ], [ MW - S, 0 ], [ MW, 0 ], [ MW, H ], [ MW - 1.45, H ], [ MW / 2, 4.05 ], [ 1.45, H ], [ 0, H ] ] },
	3: { w: W, p: [ [ C, 0 ], [ W - C, 0 ], [ W, C ], [ W, 2.95 ], [ W - 0.55, 3.5 ], [ W, 4.05 ], [ W, H - C ], [ W - C, H ], [ C, H ], [ 0, H - C ], [ 0, F - K - 0.3 ], [ S, F - K - 0.3 ], [ S, F - K ], [ S + K, F ], [ W - S - K, F ], [ W - S, F - K ], [ W - S, 4.2 + K ], [ W - S - K, 4.2 ], [ 1.9, 4.2 ], [ 1.9, 2.8 ], [ W - S - K, 2.8 ], [ W - S, 2.8 - K ], [ W - S, S + K ], [ W - S - K, S ], [ S + K, S ], [ S, S + K ], [ S, S + K + 0.3 ], [ 0, S + K + 0.3 ], [ 0, C ] ] },
	D: { w: W, p: [ [ 0, 0 ], [ W - 1.5, 0 ], [ W, 1.5 ], [ W, H - 1.5 ], [ W - 1.5, H ], [ 0, H ] ], hole: [ [ S, S ], [ S, F ], [ W - S - 0.65, F ], [ W - S, F - 0.65 ], [ W - S, S + 0.65 ], [ W - S - 0.65, S ] ] },
};
const TEXT = [ 'G', 'Y', 'M', '3', 'D' ];
const isRed = ( i ) => i > 2;

const starts = () => {

	let x = 0;
	return TEXT.map( ( c ) => {

		const at = x;
		x += GLYPHS[ c ].w + GAP;
		return at;

	} );

};

export const signWidth = ( height ) => ( TEXT.reduce( ( s, c ) => s + GLYPHS[ c ].w + GAP, 0 ) - GAP ) * height / H;

export function signLetters( height, depth ) {

	const k = height / H, at = starts();
	return TEXT.map( ( char, i ) => {

		const g = GLYPHS[ char ], shape = new THREE.Shape( g.p.map( ( [ x, y ] ) => new THREE.Vector2( x * k, y * k ) ) );
		if ( g.hole ) shape.holes.push( new THREE.Path( g.hole.map( ( [ x, y ] ) => new THREE.Vector2( x * k, y * k ) ) ) );
		return { char, red: isRed( i ), x: at[ i ] * k, geometry: new THREE.ExtrudeGeometry( shape, { depth, bevelEnabled: false } ) };

	} );

}

const canvasTexture = ( c ) => {

	const t = new THREE.CanvasTexture( c );
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 8;
	return t;

};

/** Light the letters throw back on their board: their own outline, blurred, in their own colour. */
export function haloTexture( height, bw, bh ) {

	const c = document.createElement( 'canvas' ), px = 2048 / bw;
	c.width = 2048;
	c.height = Math.round( bh * px );
	const g = c.getContext( '2d' ), k = height / H * px, x0 = c.width / 2 - signWidth( height ) * px / 2, y0 = c.height / 2 + height * px / 2;
	g.fillStyle = '#000';
	g.fillRect( 0, 0, c.width, c.height );
	const at = starts();
	g.globalCompositeOperation = 'lighter';
	for ( const [ blur, a ] of [ [ 60, 0.5 ], [ 22, 0.55 ] ] ) TEXT.forEach( ( char, i ) => {

		g.filter = `blur(${blur}px)`;
		g.fillStyle = isRed( i ) ? `rgba(235, 12, 20, ${a})` : `rgba(255, 244, 230, ${a})`;
		g.beginPath();
		for ( const poly of [ GLYPHS[ char ].p, GLYPHS[ char ].hole ] ) if ( poly ) {

			poly.forEach( ( [ x, y ], j ) => g[ j ? 'lineTo' : 'moveTo' ]( x0 + ( at[ i ] + x ) * k, y0 - y * k ) );
			g.closePath();

		}

		g.fill( 'evenodd' );

	} );
	return canvasTexture( c );

}

/** White painted number; on a colour, or on nothing (transparent) when bg is null. */
export function numberTexture( text, aspect, bg ) {

	const c = document.createElement( 'canvas' );
	c.height = 512;
	c.width = Math.round( 512 * aspect );
	const g = c.getContext( '2d' );
	if ( bg ) {

		g.fillStyle = bg;
		g.fillRect( 0, 0, c.width, c.height );

	}

	g.fillStyle = '#f1efe9';
	g.font = `700 ${bg ? 270 : 500}px Bahnschrift, "Arial Narrow", Arial, sans-serif`;
	g.textAlign = 'center';
	g.textBaseline = 'alphabetic';
	const m = g.measureText( text ), h = m.actualBoundingBoxAscent - m.actualBoundingBoxDescent;
	g.fillText( text, c.width / 2, c.height / 2 + h / 2 );
	return canvasTexture( c );

}
