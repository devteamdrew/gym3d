// Geometry kit. Every generator returns an indexed THREE.BufferGeometry in
// metres with explicit normals (crisp creases, smooth curves) and UVs in metres.
export { MeshBuilder, orientAxis } from './MeshBuilder.js';
export { createTubeGeometry, expandHoles, INCH } from './tube.js';
export { createPlateGeometry, createBevelBoxGeometry, roundedRectShape, polygonShape, ringShape, circlePath } from './plate.js';
export { revolveProfile, createChamferedCylinderGeometry, createSleeveGeometry } from './lathe.js';
export { createHexBoltHeadGeometry, createHexNutGeometry, createWasherGeometry, createEndCapGeometry, mergeAll } from './hardware.js';

/** Common North-American structural sizes (metres). */
export const GAUGE = { 7: 0.1793 * 0.0254, 11: 0.1196 * 0.0254, 12: 0.1046 * 0.0254, 14: 0.0747 * 0.0254 };
export { createSlottedTubeGeometry, TUBE_FACES } from './slottedTube.js';
export { stencilTextShapes, stencilTextWidth } from './stencil.js';
