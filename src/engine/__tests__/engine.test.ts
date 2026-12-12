import { describe, it, expect } from 'vitest';
import {
  generatePbrMaps,
  runGeometryStage,
  runPreprocessStage,
} from '../pbrPipeline';
import {
  cloneParams,
  DEFAULT_PARAMS,
  parsePresetJson,
  serializePresetJson,
} from '../presets';
import {
  generateBlenderScript,
  generateGodotTres,
  sanitizeMaterialName,
} from '../exporters';

function makeGradientRgba(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const val = Math.round((x / Math.max(1, w - 1)) * 220 + 20);
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeBumpPatternRgba(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const inSquare = x > w * 0.25 && x < w * 0.75 && y > h * 0.25 && y < h * 0.75;
      const v = inSquare ? 220 : 40;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

describe('Smart PBR Processing Engine', () => {
  it('seamless crossfade and mirror reduce horizontal border discontinuity', () => {
    const w = 64;
    const h = 64;
    const raw = makeGradientRgba(w, h);

    // Without seamless: left col (x=0) vs right col (x=w-1) differ drastically
    const noTile = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
    });
    const rawSeamDiff = Math.abs(noTile.lum[0] - noTile.lum[w - 1]);
    expect(rawSeamDiff).toBeGreaterThan(0.7);

    // Crossfade seamless
    const crossfade = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: true,
      seamlessMode: 'crossfade',
      seamlessBlend: 0.25,
      delightStrength: 0,
    });
    const crossfadeSeamDiff = Math.abs(crossfade.lum[0] - crossfade.lum[w - 1]);
    expect(crossfadeSeamDiff).toBeLessThan(0.05);

    // Mirror seamless
    const mirror = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: true,
      seamlessMode: 'mirror',
      delightStrength: 0,
    });
    const mirrorSeamDiff = Math.abs(mirror.lum[0] - mirror.lum[w - 1]);
    expect(mirrorSeamDiff).toBeLessThan(0.05);
  });

  it('delighting flattens synthetic illumination gradients', () => {
    const w = 64;
    const h = 64;
    const raw = makeGradientRgba(w, h);

    const noDelight = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
    });
    const delighted = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 1.0,
      delightRadius: 24,
    });

    const spreadBefore = Math.abs(noDelight.lum[w - 16] - noDelight.lum[16]);
    const spreadAfter = Math.abs(delighted.lum[w - 16] - delighted.lum[16]);
    expect(spreadAfter).toBeLessThan(spreadBefore * 0.25);
  });

  it('generates unit-length normal vectors and flips G channel between OpenGL and DirectX', () => {
    const w = 48;
    const h = 48;
    const bump = makeBumpPatternRgba(w, h);
    const pre = runPreprocessStage(bump, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
    });

    const glGeo = runGeometryStage(
      pre,
      DEFAULT_PARAMS.height,
      { ...DEFAULT_PARAMS.normal, format: 'opengl', strength: 3.0 },
      DEFAULT_PARAMS.ao,
      0,
      16
    );
    const dxGeo = runGeometryStage(
      pre,
      DEFAULT_PARAMS.height,
      { ...DEFAULT_PARAMS.normal, format: 'directx', strength: 3.0 },
      DEFAULT_PARAMS.ao,
      0,
      16
    );

    // Check unit length and Y-flip at a top edge pixel (x=24, y=12)
    const idx = 12 * w + 24;
    const len = Math.hypot(
      glGeo.normalX[idx],
      glGeo.normalY[idx],
      glGeo.normalZ[idx]
    );
    expect(len).toBeCloseTo(1.0, 4);
    expect(Math.abs(glGeo.normalY[idx])).toBeGreaterThan(0.05);
    expect(dxGeo.normalY[idx]).toBeCloseTo(-glGeo.normalY[idx], 4);
  });

  it('packs ORM channels cleanly as R=AO, G=Roughness, B=Metallic', () => {
    const w = 32;
    const h = 32;
    const bump = makeBumpPatternRgba(w, h);
    const params = cloneParams(DEFAULT_PARAMS);
    params.metallic.mode = 'uniform';
    params.metallic.baseValue = 0.75;

    const maps = generatePbrMaps(bump, w, h, params);
    expect(maps.orm.length).toBe(w * h * 4);

    for (let i = 0; i < w * h; i++) {
      const i4 = i * 4;
      expect(maps.orm[i4]).toBe(maps.ao[i4]);
      expect(maps.orm[i4 + 1]).toBe(maps.roughness[i4]);
      expect(maps.orm[i4 + 2]).toBe(maps.metallic[i4]);
      expect(maps.orm[i4 + 3]).toBe(255);
    }
  });

  it('smart edge wear & cavity dirt alter metallic/roughness/albedo in expected regions', () => {
    const w = 48;
    const h = 48;
    const bump = makeBumpPatternRgba(w, h);

    const baseParams = cloneParams(DEFAULT_PARAMS);
    baseParams.preprocess.seamlessEnabled = false;
    baseParams.preprocess.delightStrength = 0;
    baseParams.metallic.mode = 'uniform';
    baseParams.metallic.baseValue = 0;

    const smartParams = cloneParams(baseParams);
    smartParams.smart.edgeWearAmount = 1.0;
    smartParams.smart.edgeWearMetallic = 1.0;
    smartParams.smart.cavityDirtAmount = 1.0;
    smartParams.smart.cavityDirtRoughness = 0.98;

    const baseMaps = generatePbrMaps(bump, w, h, baseParams);
    const smartMaps = generatePbrMaps(bump, w, h, smartParams);

    // Check convex border inside square increases metallic via edge wear
    let maxSmartMetallic = 0;
    for (let i = 0; i < w * h; i++) {
      if (smartMaps.metallic[i * 4] > maxSmartMetallic) {
        maxSmartMetallic = smartMaps.metallic[i * 4];
      }
    }
    expect(maxSmartMetallic).toBeGreaterThan(50);

    // Verify outputs differ meaningfully
    expect(smartMaps.albedo).not.toEqual(baseMaps.albedo);
  });
});

describe('Exporters & Preset Serialization', () => {
  it('sanitizes material names safely', () => {
    expect(sanitizeMaterialName('  Brick Wall #01! ')).toBe('brick_wall_01');
    expect(sanitizeMaterialName('   ')).toBe('smart_pbr_material');
  });

  it('generates valid Godot 4 StandardMaterial3D .tres in ORM and separate-map modes', () => {
    const ormTres = generateGodotTres('Rusted Steel', {
      ext: 'png',
      useOrm: true,
      includeHeight: true,
    });
    expect(ormTres).toContain('[gd_resource type="StandardMaterial3D" load_steps=5 format=3]');
    expect(ormTres).toContain('rusted_steel_orm.png');
    expect(ormTres).toContain('metallic_texture_channel = 2');
    expect(ormTres).toContain('roughness_texture_channel = 1');
    expect(ormTres).toContain('ao_texture_channel = 0');
    expect(ormTres).toContain('heightmap_texture = ExtResource("6_height")');

    const sepTres = generateGodotTres('Oak Wood', {
      ext: 'webp',
      useOrm: false,
      includeHeight: false,
      includeAo: true,
    });
    expect(sepTres).toContain('[gd_resource type="StandardMaterial3D" load_steps=6 format=3]');
    expect(sepTres).toContain('oak_wood_roughness.webp');
    expect(sepTres).toContain('oak_wood_metallic.webp');
    expect(sepTres).toContain('oak_wood_ao.webp');
    expect(sepTres).not.toContain('heightmap_enabled = true');
  });

  it('generates Blender Principled BSDF script for Box, Cylindrical, and UV modes', () => {
    const boxPy = generateBlenderScript('Cobblestone', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      projection: 'box',
      realWorldScale: 1.5,
      boxBlend: 0.25,
      macroAntiTile: true,
    });
    expect(boxPy).toContain('MATERIAL_NAME = "cobblestone"');
    expect(boxPy).toContain('PROJECTION_MODE = "box"');
    expect(boxPy).toContain('node.projection = "BOX"');
    expect(boxPy).toContain('node.projection_blend = BOX_BLEND');
    expect(boxPy).toContain('tex_coord.outputs["Object"]');
    expect(boxPy).toContain('ShaderNodeBump');
    expect(boxPy).toContain('RealWorld_Tile_Meters');
    expect(boxPy).toContain('ShaderNodeTexNoise');
    expect(boxPy).toContain('bpy.data.texts');
    expect(boxPy).toContain('space_data');
    expect(boxPy).toContain('links.new(val_rough_off.outputs[0], rough_clamp.inputs[1])');
    expect(boxPy).toContain('links.new(val_relief.outputs[0], bump_node.inputs["Strength"])');
    expect(boxPy).not.toContain('ao_node.image is not None');
    expect(boxPy).not.toContain('roughness_node.image is not None');

    const cylPy = generateBlenderScript('Oak Trunk', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      projection: 'cylindrical',
      axis: 'Z',
      macroAntiTile: false,
    });
    expect(cylPy).toContain('PROJECTION_MODE = "cylindrical"');
    expect(cylPy).toContain('CYLINDRICAL_AXIS = "Z"');
    expect(cylPy).toContain('Inteligenterials_Cylindrical_');
    expect(cylPy).toContain('ARCTAN2');
    expect(cylPy).toContain('ShaderNodeBump');
    expect(cylPy).toContain('MACRO_ANTI_TILE = False');

    const uvPy = generateBlenderScript('Painted Crate', {
      ext: 'webp',
      includeHeight: true,
      includeAo: false,
      projection: 'uv',
      macroAntiTile: false,
    });
    expect(uvPy).toContain('PROJECTION_MODE = "uv"');
    expect(uvPy).toContain('tex_coord.outputs["UV"]');
    expect(uvPy).toContain('ShaderNodeNormalMap');
    expect(uvPy).toContain('ShaderNodeDisplacement');
    expect(uvPy).toContain('add_tex_node("albedo", "sRGB"');
  });

  it('round-trips preset JSON serialization cleanly', () => {
    const custom = cloneParams(DEFAULT_PARAMS);
    custom.normal.strength = 4.2;
    custom.smart.mossAmount = 0.65;
    const json = serializePresetJson('Mossy Rock', custom);
    const parsed = parsePresetJson(json);
    expect(parsed.name).toBe('Mossy Rock');
    expect(parsed.params.normal.strength).toBeCloseTo(4.2, 4);
    expect(parsed.params.smart.mossAmount).toBeCloseTo(0.65, 4);
  });
});
