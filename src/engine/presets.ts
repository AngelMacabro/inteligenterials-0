import type { MaterialParams, MaterialPreset } from './types';

export const DEFAULT_PARAMS: MaterialParams = {
  preprocess: {
    rotation90: 0,
    rotationAngle: 0,
    flipX: false,
    flipY: false,
    cylindricalUnwrap: 0,
    helicalShear: 0,
    seamlessEnabled: true,
    seamlessMode: 'quilting',
    seamlessAxis: 'xy',
    seamlessBlend: 0.2,
    delightStrength: 0.25,
    delightRadius: 32,
    hue: 0,
    saturation: 0,
    brightness: 0,
    contrast: 0,
    tintColor: '#ffffff',
    tintStrength: 0,
  },
  height: {
    source: 'luminance',
    invert: false,
    contrast: 1.15,
    brightness: 0,
    blur: 0.5,
    detailBalance: 0.55,
    aiDepthBlend: 0.8,
    aiDetailPreserve: 0.45,
    aiFlatness: 0.35,
  },
  normal: {
    strength: 2.4,
    detailSharpness: 0.65,
    mediumWeight: 0.45,
    largeWeight: 0.35,
    format: 'opengl',
    invertX: false,
  },
  ao: {
    intensity: 1.0,
    radius: 8,
    contrast: 1.25,
    albedoBake: 0.15,
  },
  roughness: {
    baseMin: 0.3,
    baseMax: 0.85,
    invert: true,
    contrast: 1.1,
    varianceBoost: 0.35,
    cavityRoughness: 0.3,
  },
  metallic: {
    mode: 'uniform',
    baseValue: 0,
    threshold: 0.5,
    softness: 0.15,
    invert: false,
    rustDesaturation: 0.5,
  },
  emissive: {
    enabled: false,
    mode: 'luminance',
    threshold: 0.72,
    softness: 0.12,
    targetColor: '#ff6a00',
    colorTolerance: 0.28,
    useSourceColor: true,
    tintColor: '#ff8c2b',
    intensity: 1.8,
  },
  smart: {
    edgeWearAmount: 0,
    edgeWearColor: '#d4d8df',
    edgeWearMetallic: 0.85,
    edgeWearRoughness: 0.28,
    cavityDirtAmount: 0,
    cavityDirtColor: '#2d251e',
    cavityDirtRoughness: 0.92,
    mossAmount: 0,
    mossColor: '#3f5d2a',
    mossHeightBias: 0.7,
    wetnessAmount: 0,
    wetnessLevel: 0.45,
    wetnessPorosity: 0.65,
    scratchAmount: 0,
    scratchAngle: 15,
    scratchScale: 18,
    microDetailStrength: 0.15,
    microDetailScale: 18,
    useMeshGeometry: false,
    meshCurvatureWeight: 0.7,
    meshUpMossWeight: 0.75,
    meshBaseDirtWeight: 0.65,
  },
};

export function cloneParams(params: MaterialParams): MaterialParams {
  return JSON.parse(JSON.stringify(params)) as MaterialParams;
}

function mergeParams(
  overrides: Partial<{
    preprocess: Partial<MaterialParams['preprocess']>;
    height: Partial<MaterialParams['height']>;
    normal: Partial<MaterialParams['normal']>;
    ao: Partial<MaterialParams['ao']>;
    roughness: Partial<MaterialParams['roughness']>;
    metallic: Partial<MaterialParams['metallic']>;
    emissive: Partial<MaterialParams['emissive']>;
    smart: Partial<MaterialParams['smart']>;
  }>
): MaterialParams {
  return {
    preprocess: { ...DEFAULT_PARAMS.preprocess, ...overrides.preprocess },
    height: { ...DEFAULT_PARAMS.height, ...overrides.height },
    normal: { ...DEFAULT_PARAMS.normal, ...overrides.normal },
    ao: { ...DEFAULT_PARAMS.ao, ...overrides.ao },
    roughness: { ...DEFAULT_PARAMS.roughness, ...overrides.roughness },
    metallic: { ...DEFAULT_PARAMS.metallic, ...overrides.metallic },
    emissive: { ...DEFAULT_PARAMS.emissive, ...overrides.emissive },
    smart: { ...DEFAULT_PARAMS.smart, ...overrides.smart },
  };
}

export const BUILTIN_PRESETS: MaterialPreset[] = [
  {
    id: 'standard',
    name: 'Standard Dielectric',
    description: 'Balanced starting point for matte or satin surfaces',
    category: 'dielectric',
    translationKey: 'standard',
    params: cloneParams(DEFAULT_PARAMS),
  },
  {
    id: 'brick',
    name: 'Brick & Masonry',
    description: 'Pronounced mortar relief, deep AO and subtle dirt',
    category: 'architectural',
    translationKey: 'brick',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.35, contrast: 0.06 },
      height: { source: 'luminance', contrast: 1.45, detailBalance: 0.45, blur: 0.4 },
      normal: { strength: 3.4, detailSharpness: 0.65, mediumWeight: 0.55, largeWeight: 0.55 },
      ao: { intensity: 1.35, radius: 11, contrast: 1.35, albedoBake: 0.22 },
      roughness: { baseMin: 0.58, baseMax: 0.94, invert: true, varianceBoost: 0.45, cavityRoughness: 0.4 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        edgeWearAmount: 0.14,
        edgeWearColor: '#d19d88',
        edgeWearMetallic: 0,
        edgeWearRoughness: 0.85,
        cavityDirtAmount: 0.28,
        cavityDirtColor: '#29221d',
        cavityDirtRoughness: 0.95,
        microDetailStrength: 0.25,
        microDetailScale: 24,
      },
    }),
  },
  {
    id: 'wood',
    name: 'Natural Wood',
    description: 'Smooth wood fibers, organic grain and satin specular',
    category: 'organic',
    translationKey: 'wood',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.3 },
      height: { source: 'luminance', contrast: 1.25, detailBalance: 0.65, blur: 0.3 },
      normal: { strength: 1.9, detailSharpness: 0.75, mediumWeight: 0.35, largeWeight: 0.25 },
      ao: { intensity: 0.95, radius: 7, contrast: 1.2, albedoBake: 0.14 },
      roughness: { baseMin: 0.34, baseMax: 0.76, invert: true, varianceBoost: 0.4, cavityRoughness: 0.35 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        cavityDirtAmount: 0.15,
        cavityDirtColor: '#261b12',
        microDetailStrength: 0.18,
        microDetailScale: 28,
      },
    }),
  },
  {
    id: 'brushed-metal',
    name: 'Brushed Metal',
    description: 'High metallic response, fine micro-grain and crisp highlights',
    category: 'metal',
    translationKey: 'brushedMetal',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.4, saturation: -0.15 },
      height: { source: 'luminance', contrast: 1.1, detailBalance: 0.8, blur: 0 },
      normal: { strength: 1.25, detailSharpness: 0.9, mediumWeight: 0.2, largeWeight: 0.1 },
      ao: { intensity: 0.65, radius: 5, contrast: 1.15, albedoBake: 0.08 },
      roughness: { baseMin: 0.14, baseMax: 0.44, invert: true, contrast: 1.25, varianceBoost: 0.55 },
      metallic: { mode: 'luminance', baseValue: 0.96, threshold: 0.2, softness: 0.18 },
      smart: {
        edgeWearAmount: 0.2,
        edgeWearColor: '#e5ebf2',
        edgeWearMetallic: 1.0,
        edgeWearRoughness: 0.16,
        scratchAmount: 0.45,
        scratchAngle: 0,
        scratchScale: 28,
        microDetailStrength: 0.22,
        microDetailScale: 34,
      },
    }),
  },
  {
    id: 'rusted-metal',
    name: 'Smart Rusted Metal',
    description: 'Chroma-splits bare metal from oxide + metallic edge wear',
    category: 'metal',
    translationKey: 'rustedMetal',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.35, contrast: 0.08 },
      height: { source: 'luminance', contrast: 1.35, detailBalance: 0.6, blur: 0.3 },
      normal: { strength: 2.8, detailSharpness: 0.7, mediumWeight: 0.5, largeWeight: 0.35 },
      ao: { intensity: 1.15, radius: 9, contrast: 1.3, albedoBake: 0.18 },
      roughness: { baseMin: 0.22, baseMax: 0.88, invert: true, contrast: 1.35, varianceBoost: 0.5, cavityRoughness: 0.45 },
      metallic: {
        mode: 'chroma_split',
        baseValue: 0.94,
        threshold: 0.35,
        softness: 0.18,
        invert: false,
        rustDesaturation: 0.72,
      },
      smart: {
        edgeWearAmount: 0.38,
        edgeWearColor: '#c9d2dc',
        edgeWearMetallic: 0.96,
        edgeWearRoughness: 0.2,
        cavityDirtAmount: 0.3,
        cavityDirtColor: '#3a2214',
        cavityDirtRoughness: 0.94,
        scratchAmount: 0.22,
        scratchAngle: 25,
        scratchScale: 20,
        microDetailStrength: 0.28,
        microDetailScale: 24,
      },
    }),
  },
  {
    id: 'concrete',
    name: 'Concrete & Asphalt',
    description: 'High micro-roughness, porous grain and neutral delighting',
    category: 'architectural',
    translationKey: 'concrete',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.48, saturation: -0.1 },
      height: { source: 'luminance', contrast: 1.25, detailBalance: 0.62, blur: 0.4 },
      normal: { strength: 2.3, detailSharpness: 0.78, mediumWeight: 0.45, largeWeight: 0.3 },
      ao: { intensity: 1.05, radius: 8, contrast: 1.25, albedoBake: 0.18 },
      roughness: { baseMin: 0.65, baseMax: 0.96, invert: true, varianceBoost: 0.5, cavityRoughness: 0.4 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        cavityDirtAmount: 0.22,
        cavityDirtColor: '#252629',
        microDetailStrength: 0.35,
        microDetailScale: 30,
      },
    }),
  },
  {
    id: 'stone',
    name: 'Stone & Rock',
    description: 'Multi-scale volume, deep crevices and optional moss',
    category: 'organic',
    translationKey: 'stone',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.35 },
      height: { source: 'luminance', contrast: 1.5, detailBalance: 0.4, blur: 0.5 },
      normal: { strength: 3.6, detailSharpness: 0.6, mediumWeight: 0.6, largeWeight: 0.65 },
      ao: { intensity: 1.4, radius: 12, contrast: 1.4, albedoBake: 0.24 },
      roughness: { baseMin: 0.52, baseMax: 0.92, invert: true, varianceBoost: 0.42, cavityRoughness: 0.45 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        edgeWearAmount: 0.16,
        edgeWearColor: '#b7b9bd',
        edgeWearMetallic: 0,
        edgeWearRoughness: 0.65,
        cavityDirtAmount: 0.25,
        cavityDirtColor: '#24211c',
        mossAmount: 0.22,
        mossColor: '#3f5e2c',
        mossHeightBias: 0.78,
        microDetailStrength: 0.26,
        microDetailScale: 20,
      },
    }),
  },
  {
    id: 'ceramic',
    name: 'Ceramic & Tiles',
    description: 'Glossy glazed surface with matte grout lines',
    category: 'architectural',
    translationKey: 'ceramic',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.3 },
      height: { source: 'luminance', contrast: 1.35, detailBalance: 0.5, blur: 0.8 },
      normal: { strength: 2.2, detailSharpness: 0.5, mediumWeight: 0.55, largeWeight: 0.45 },
      ao: { intensity: 1.15, radius: 7, contrast: 1.3, albedoBake: 0.15 },
      roughness: { baseMin: 0.06, baseMax: 0.68, invert: true, contrast: 1.65, varianceBoost: 0.15, cavityRoughness: 0.7 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        cavityDirtAmount: 0.2,
        cavityDirtColor: '#363532',
        cavityDirtRoughness: 0.9,
        microDetailStrength: 0.04,
      },
    }),
  },
  {
    id: 'fabric',
    name: 'Fabric & Cloth',
    description: 'High diffuse roughness, fine weave and zero metallic',
    category: 'dielectric',
    translationKey: 'fabric',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.4 },
      height: { source: 'luminance', contrast: 1.2, detailBalance: 0.85, blur: 0 },
      normal: { strength: 1.8, detailSharpness: 0.95, mediumWeight: 0.2, largeWeight: 0.1 },
      ao: { intensity: 0.9, radius: 4, contrast: 1.2, albedoBake: 0.12 },
      roughness: { baseMin: 0.74, baseMax: 0.98, invert: true, varianceBoost: 0.35 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        microDetailStrength: 0.32,
        microDetailScale: 40,
      },
    }),
  },
  {
    id: 'leather',
    name: 'Aged Leather',
    description: 'Crease patina, soft sheen and subtle ridge wear',
    category: 'organic',
    translationKey: 'leather',
    params: mergeParams({
      preprocess: { seamlessEnabled: true, delightStrength: 0.3, contrast: 0.08 },
      height: { source: 'luminance', contrast: 1.3, detailBalance: 0.65, blur: 0.4 },
      normal: { strength: 2.1, detailSharpness: 0.75, mediumWeight: 0.45, largeWeight: 0.25 },
      ao: { intensity: 1.05, radius: 6, contrast: 1.25, albedoBake: 0.16 },
      roughness: { baseMin: 0.28, baseMax: 0.72, invert: true, contrast: 1.25, varianceBoost: 0.38, cavityRoughness: 0.4 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        edgeWearAmount: 0.25,
        edgeWearColor: '#a8764e',
        edgeWearMetallic: 0,
        edgeWearRoughness: 0.42,
        cavityDirtAmount: 0.22,
        cavityDirtColor: '#21150e',
        microDetailStrength: 0.16,
        microDetailScale: 26,
      },
    }),
  },
  {
    id: 'rope',
    name: 'Rope & Braided Fiber',
    description: 'Deep strand AO, matte fiber roughness and directional micro-threads',
    category: 'organic',
    translationKey: 'rope',
    params: mergeParams({
      preprocess: {
        seamlessEnabled: true,
        seamlessMode: 'quilting',
        seamlessAxis: 'y',
        delightStrength: 0.35,
      },
      height: { source: 'luminance', contrast: 1.5, detailBalance: 0.55, blur: 0.3 },
      normal: { strength: 3.5, detailSharpness: 0.8, mediumWeight: 0.55, largeWeight: 0.45 },
      ao: { intensity: 1.45, radius: 10, contrast: 1.35, albedoBake: 0.25 },
      roughness: { baseMin: 0.72, baseMax: 0.96, invert: true, varianceBoost: 0.45, cavityRoughness: 0.45 },
      metallic: { mode: 'uniform', baseValue: 0 },
      smart: {
        cavityDirtAmount: 0.22,
        cavityDirtColor: '#261e16',
        scratchAmount: 0.32,
        scratchAngle: 25,
        scratchScale: 32,
        microDetailStrength: 0.35,
        microDetailScale: 36,
      },
    }),
  },
];

const CUSTOM_PRESETS_KEY = 'inteligenterials_custom_presets_v1';

export function loadCustomPresets(): MaterialPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is MaterialPreset =>
          Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && item.params)
      )
      .map((item) => ({
        ...item,
        params: mergeParams(item.params),
      }));
  } catch {
    return [];
  }
}

export function saveCustomPreset(name: string, params: MaterialParams): MaterialPreset[] {
  const existing = loadCustomPresets();
  const nextPreset: MaterialPreset = {
    id: `custom-${Date.now()}`,
    name: name.trim() || 'Custom Preset',
    description: '',
    category: 'dielectric',
    isCustom: true,
    params: cloneParams(params),
  };
  const updated = [nextPreset, ...existing];
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function deleteCustomPreset(id: string): MaterialPreset[] {
  const existing = loadCustomPresets();
  const updated = existing.filter((p) => p.id !== id);
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
  return updated;
}

export function serializePresetJson(name: string, params: MaterialParams): string {
  return JSON.stringify(
    {
      schema: 'inteligenterials-preset/v1',
      name,
      params,
    },
    null,
    2
  );
}

export function parsePresetJson(rawJson: string): { name: string; params: MaterialParams } {
  const parsed = JSON.parse(rawJson) as {
    name?: unknown;
    params?: Partial<MaterialParams>;
  };
  if (!parsed || typeof parsed !== 'object' || !parsed.params || typeof parsed.params !== 'object') {
    throw new Error('Invalid preset JSON structure');
  }
  const merged = mergeParams(parsed.params);
  const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Imported Preset';
  return { name, params: merged };
}
