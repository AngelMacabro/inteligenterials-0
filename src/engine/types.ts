export type SeamlessMode = 'quilting' | 'crossfade' | 'mirror';
export type SeamlessAxis = 'xy' | 'y' | 'x';
export type HeightSource = 'luminance' | 'red' | 'green' | 'blue' | 'saturation';
export type NormalFormat = 'opengl' | 'directx';
export type MetallicMode = 'uniform' | 'luminance' | 'chroma_split';
export type EmissiveMode = 'luminance' | 'color_key';

export interface PreprocessParams {
  rotation90: 0 | 90 | 180 | 270;
  rotationAngle: number;
  flipX: boolean;
  flipY: boolean;
  cylindricalUnwrap: number;
  helicalShear: number;
  seamlessEnabled: boolean;
  seamlessMode: SeamlessMode;
  seamlessAxis: SeamlessAxis;
  seamlessBlend: number;
  delightStrength: number;
  delightRadius: number;
  hue: number;
  saturation: number;
  brightness: number;
  contrast: number;
  tintColor: string;
  tintStrength: number;
}

export interface HeightParams {
  source: HeightSource;
  invert: boolean;
  contrast: number;
  brightness: number;
  blur: number;
  detailBalance: number;
  aiDepthBlend: number;
  aiDetailPreserve: number;
  aiFlatness: number;
}

export interface NormalParams {
  strength: number;
  detailSharpness: number;
  mediumWeight: number;
  largeWeight: number;
  format: NormalFormat;
  invertX: boolean;
}

export interface AoParams {
  intensity: number;
  radius: number;
  contrast: number;
  albedoBake: number;
}

export interface RoughnessParams {
  baseMin: number;
  baseMax: number;
  invert: boolean;
  contrast: number;
  varianceBoost: number;
  cavityRoughness: number;
}

export interface MetallicParams {
  mode: MetallicMode;
  baseValue: number;
  threshold: number;
  softness: number;
  invert: boolean;
  rustDesaturation: number;
}

export interface EmissiveParams {
  enabled: boolean;
  mode: EmissiveMode;
  threshold: number;
  softness: number;
  targetColor: string;
  colorTolerance: number;
  useSourceColor: boolean;
  tintColor: string;
  intensity: number;
}

export interface SmartLayerParams {
  edgeWearAmount: number;
  edgeWearColor: string;
  edgeWearMetallic: number;
  edgeWearRoughness: number;
  cavityDirtAmount: number;
  cavityDirtColor: string;
  cavityDirtRoughness: number;
  mossAmount: number;
  mossColor: string;
  mossHeightBias: number;
  wetnessAmount: number;
  wetnessLevel: number;
  wetnessPorosity: number;
  scratchAmount: number;
  scratchAngle: number;
  scratchScale: number;
  microDetailStrength: number;
  microDetailScale: number;
  useMeshGeometry: boolean;
  meshCurvatureWeight: number;
  meshUpMossWeight: number;
  meshBaseDirtWeight: number;
}

export interface MaterialParams {
  preprocess: PreprocessParams;
  height: HeightParams;
  normal: NormalParams;
  ao: AoParams;
  roughness: RoughnessParams;
  metallic: MetallicParams;
  emissive: EmissiveParams;
  smart: SmartLayerParams;
}

export type MapChannel =
  | 'source'
  | 'albedo'
  | 'normal'
  | 'height'
  | 'roughness'
  | 'metallic'
  | 'ao'
  | 'curvature'
  | 'orm'
  | 'emissive';

export interface GeneratedMaps {
  width: number;
  height: number;
  source: Uint8ClampedArray;
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  heightMap: Uint8ClampedArray;
  height16?: Uint16Array;
  roughness: Uint8ClampedArray;
  metallic: Uint8ClampedArray;
  ao: Uint8ClampedArray;
  curvature: Uint8ClampedArray;
  orm: Uint8ClampedArray;
  emissive: Uint8ClampedArray;
  hasAlpha?: boolean;
  hasEmissive?: boolean;
}

export type MaskOutputMode = 'fill' | 'alpha';

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PresetCategory = 'dielectric' | 'metal' | 'organic' | 'architectural';

export interface MaterialPreset {
  id: string;
  name: string;
  description: string;
  category: PresetCategory;
  isCustom?: boolean;
  translationKey?:
    | 'standard'
    | 'brick'
    | 'wood'
    | 'brushedMetal'
    | 'rustedMetal'
    | 'concrete'
    | 'stone'
    | 'ceramic'
    | 'fabric'
    | 'leather'
    | 'rope';
  params: MaterialParams;
}

export type PreviewMeshType = 'sphere' | 'box' | 'plane' | 'cylinder' | 'torusKnot' | 'rope' | 'custom';
export type EnvironmentPreset = 'studio' | 'daylight' | 'sunset' | 'dramatic';
export type ViewMode = '3d' | 'split' | '2d';
export type BlenderProjectionMode = 'box' | 'cylindrical' | 'uv';
export type BlenderAxis = 'Z' | 'Y' | 'X';
export type ComputeEngineMode = 'gpu' | 'cpu';
export type WorkResolution = 256 | 512 | 1024 | 2048;

export interface MeshAnalysis {
  name: string;
  vertexCount: number;
  triangleCount: number;
  size: { x: number; y: number; z: number };
  dominantAxis: BlenderAxis;
  slenderness: number;
  isTubular: boolean;
  hasUvs: boolean;
  uvOutOfBounds: boolean;
  metersPerU: number;
  metersPerV: number;
  uvAspectRatio: number;
  recommendedProjection: BlenderProjectionMode;
  recommendedAxis: BlenderAxis;
  recommendedRealWorldScale: number;
  recommendedUvScaleU: number;
  recommendedUvScaleV: number;
  recommendedSeamlessAxis: SeamlessAxis;
}

export interface MeshBakeInput {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface AiDepthStatus {
  state: 'idle' | 'loading' | 'running' | 'ready' | 'error';
  progress: number;
  backend: 'webgpu' | 'wasm' | null;
  message?: string;
}

export interface ExportMapSelection {
  albedo: boolean;
  normal: boolean;
  height: boolean;
  roughness: boolean;
  metallic: boolean;
  ao: boolean;
  orm: boolean;
  emissive: boolean;
}

export interface ExportOptions {
  materialName: string;
  resolution: 512 | 1024 | 2048 | 4096;
  format: 'png' | 'webp';
  height16Bit: boolean;
  normalFormat: NormalFormat;
  godotUseOrm: boolean;
  includeMaps: ExportMapSelection;
  blenderProjection: BlenderProjectionMode;
  blenderAxis: BlenderAxis;
  blenderRealWorldScale: number;
  blenderBoxBlend: number;
  blenderMacroAntiTile: boolean;
  uvScaleU: number;
  uvScaleV: number;
  uvRotationDeg: number;
  blenderHelicalTwist: number;
  materialSheen: number;
  blenderAutoFitMesh: boolean;
  blenderMeshMasking: boolean;
}
