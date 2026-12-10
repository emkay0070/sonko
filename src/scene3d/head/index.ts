export * from './headTypes';
export * from './facialDna';
export {
  CANONICAL_NECK_CTRL_COUNT,
  CANONICAL_NECK_SEAM_COUNT,
  CANONICAL_NECK_Y,
  CANONICAL_NECK_CZ,
  CANONICAL_NECK_RX,
  CANONICAL_NECK_RZ,
  CANONICAL_EYE_X,
  CANONICAL_EYE_Y,
  CANONICAL_EYE_Z,
  CANONICAL_EYE_RADIUS,
  CANONICAL_MOUTH_Y,
  CANONICAL_MOUTH_Z,
  CANONICAL_TMJ_Y,
  CANONICAL_TMJ_Z,
  getCanonicalNeckCtrlPos,
  getCanonicalNeckSeamPositions,
  getCanonicalHeadBase,
} from './canonicalHeadBase';
export {
  buildProceduralHeadGeometry,
  computeHeadLocalJawRotationDelta,
  type BuiltHeadGeometryResult,
} from './headGeometryBuilder';
export {
  canonicalWorldToPeltUV,
  createHeadSkinTextures,
  type HeadSkinTextureBundle,
} from './headSkinTexture';
export {
  buildLandmarkEyesAndBrows,
  buildLandmarkHairstyle,
  buildLandmarkMouthAssembly,
  type LandmarkHairStyle,
} from './headFeaturesBuilder';
