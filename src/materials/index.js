// Material kit. Every factory returns a custom-shader THREE material whose plain
// MeshStandard/Physical twin is available via getFallback(material).
export { createPowderCoatMaterial } from './powderCoat.js';
export { createPaintedSteelMaterial } from './paintedSteel.js';
export { createChromeMaterial, createZincMaterial } from './metal.js';
export { createRubberMaterial } from './rubber.js';
export { createUHMWMaterial } from './uhmw.js';
export { createKnurlMaterial } from './knurl.js';
export { createGymFloorMaterial } from './floor.js';
export { createSurfaceMaterial } from './surface.js';
export { createUpholsteryMaterial } from './upholstery.js';
export { createGripTapeMaterial } from './gripTape.js';
export { createTurnedMetalMaterial } from './metal.js';
export { createBarbellShaftMaterial } from './knurl.js';
export { createCableMaterial } from './cable.js';
export { setFallbackMode, cloneForExport, getFallback, isCustomMaterial } from './fallback.js';
