import JSZip from 'jszip';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { encodeGray16PngBlob } from './png16';
import type {
  BlenderAxis,
  BlenderProjectionMode,
  ExportOptions,
  GeneratedMaps,
  MaterialParams,
  NormalFormat,
  PreviewMeshType,
} from './types';

export function sanitizeMaterialName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'smart_pbr_material';
}

export interface GodotTresOptions {
  ext: 'png' | 'webp';
  useOrm: boolean;
  includeHeight: boolean;
  includeAo?: boolean;
  includeEmissive?: boolean;
  emissiveIntensity?: number;
  hasAlpha?: boolean;
  normalScale?: number;
  uvScale?: number;
  uvScaleU?: number;
  uvScaleV?: number;
  sheen?: number;
  resourceBasePath?: string;
}

/**
 * Generates a ready-to-import Godot 4 StandardMaterial3D .tres file (format=3).
 */
export function generateGodotTres(materialName: string, options: GodotTresOptions): string {
  const safeName = sanitizeMaterialName(materialName);
  const basePath = (options.resourceBasePath ?? './').replace(/\/?$/, '/');
  const ext = options.ext;
  const normalScale = options.normalScale ?? 1.0;
  const uvScaleU = options.uvScaleU ?? options.uvScale ?? 1.0;
  const uvScaleV = options.uvScaleV ?? options.uvScale ?? 1.0;
  const sheen = options.sheen ?? 0.0;
  const includeAo = options.includeAo ?? true;

  const resources: Array<{ id: string; file: string }> = [
    { id: '1_albedo', file: `${safeName}_albedo.${ext}` },
    { id: '2_normal', file: `${safeName}_normal.${ext}` },
  ];

  if (options.useOrm) {
    resources.push({ id: '3_orm', file: `${safeName}_orm.${ext}` });
  } else {
    resources.push({ id: '3_roughness', file: `${safeName}_roughness.${ext}` });
    resources.push({ id: '4_metallic', file: `${safeName}_metallic.${ext}` });
    if (includeAo) {
      resources.push({ id: '5_ao', file: `${safeName}_ao.${ext}` });
    }
  }

  if (options.includeHeight) {
    resources.push({ id: '6_height', file: `${safeName}_height.${ext}` });
  }

  if (options.includeEmissive) {
    resources.push({ id: '7_emission', file: `${safeName}_emissive.${ext}` });
  }

  const loadSteps = resources.length + 1;
  const lines: string[] = [
    `[gd_resource type="StandardMaterial3D" load_steps=${loadSteps} format=3]`,
    '',
  ];

  for (const res of resources) {
    lines.push(`[ext_resource type="Texture2D" path="${basePath}${res.file}" id="${res.id}"]`);
  }

  lines.push('');
  lines.push('[resource]');
  lines.push(`resource_name = "${safeName}"`);
  if (options.hasAlpha) {
    lines.push('transparency = 2');
    lines.push('alpha_scissor_threshold = 0.5');
  }
  lines.push('albedo_texture = ExtResource("1_albedo")');

  if (options.useOrm) {
    lines.push('metallic = 1.0');
    lines.push('metallic_texture = ExtResource("3_orm")');
    lines.push('metallic_texture_channel = 2');
    lines.push('roughness = 1.0');
    lines.push('roughness_texture = ExtResource("3_orm")');
    lines.push('roughness_texture_channel = 1');
    lines.push('ao_enabled = true');
    lines.push('ao_texture = ExtResource("3_orm")');
    lines.push('ao_texture_channel = 0');
  } else {
    lines.push('metallic = 1.0');
    lines.push('metallic_texture = ExtResource("4_metallic")');
    lines.push('roughness = 1.0');
    lines.push('roughness_texture = ExtResource("3_roughness")');
    if (includeAo) {
      lines.push('ao_enabled = true');
      lines.push('ao_texture = ExtResource("5_ao")');
    }
  }

  lines.push('normal_enabled = true');
  lines.push(`normal_scale = ${normalScale.toFixed(2)}`);
  lines.push('normal_texture = ExtResource("2_normal")');

  if (options.includeHeight) {
    lines.push('heightmap_enabled = true');
    lines.push('heightmap_scale = 5.0');
    lines.push('heightmap_deep_parallax = true');
    lines.push('heightmap_min_layers = 8');
    lines.push('heightmap_max_layers = 32');
    lines.push('heightmap_texture = ExtResource("6_height")');
  }

  if (Math.abs(uvScaleU - 1.0) > 0.001 || Math.abs(uvScaleV - 1.0) > 0.001) {
    lines.push(`uv1_scale = Vector3(${uvScaleU.toFixed(2)}, ${uvScaleV.toFixed(2)}, 1)`);
  }

  if (sheen > 0.01) {
    lines.push('rim_enabled = true');
    lines.push(`rim = ${sheen.toFixed(2)}`);
    lines.push('rim_tint = 0.35');
  }

  if (options.includeEmissive) {
    const eEnergy = Math.max(0, options.emissiveIntensity ?? 1.5);
    lines.push('emission_enabled = true');
    lines.push('emission = Color(0, 0, 0, 1)');
    lines.push(`emission_energy_multiplier = ${eEnergy.toFixed(2)}`);
    lines.push('emission_operator = 0');
    lines.push('emission_texture = ExtResource("7_emission")');
  }

  lines.push('texture_filter = 5');
  lines.push('');

  return lines.join('\n');
}

/**
 * Generates a Godot 4 Spatial Shader (.gdshader) supporting non-destructive UV rotation,
 * anisotropic UV scale, ORM or separate maps, normal strength, emission, and alpha scissor.
 */
export function generateGodotRotatedShader(
  materialName: string,
  options: GodotTresOptions & { uvRotationDeg: number }
): string {
  const safeName = sanitizeMaterialName(materialName);
  const uvScaleU = options.uvScaleU ?? options.uvScale ?? 1.0;
  const uvScaleV = options.uvScaleV ?? options.uvScale ?? 1.0;
  const normalScale = options.normalScale ?? 1.0;
  const rotDeg = ((options.uvRotationDeg % 360) + 360) % 360;
  const includeAo = options.includeAo ?? true;
  const eEnergy = Math.max(0, options.emissiveIntensity ?? 1.5);

  const lines: string[] = [
    `// Inteligenterials Smart PBR Shader for Godot 4 (${safeName})`,
    'shader_type spatial;',
    'render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;',
    '',
    `uniform vec2 uv_scale = vec2(${uvScaleU.toFixed(3)}, ${uvScaleV.toFixed(3)});`,
    `uniform float uv_rotation_deg = ${rotDeg.toFixed(2)};`,
    `uniform float normal_strength : hint_range(0.0, 4.0) = ${normalScale.toFixed(2)};`,
    'uniform sampler2D texture_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;',
    'uniform sampler2D texture_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;',
  ];

  if (options.useOrm) {
    lines.push('uniform sampler2D texture_orm : filter_linear_mipmap_anisotropic, repeat_enable;');
  } else {
    lines.push('uniform sampler2D texture_roughness : filter_linear_mipmap_anisotropic, repeat_enable;');
    lines.push('uniform sampler2D texture_metallic : filter_linear_mipmap_anisotropic, repeat_enable;');
    if (includeAo) {
      lines.push('uniform sampler2D texture_ao : filter_linear_mipmap_anisotropic, repeat_enable;');
    }
  }

  if (options.includeEmissive) {
    lines.push('uniform sampler2D texture_emissive : source_color, filter_linear_mipmap_anisotropic, repeat_enable;');
    lines.push(`uniform float emission_energy = ${eEnergy.toFixed(2)};`);
  }

  lines.push('');
  lines.push('vec2 rotate_uv(vec2 uv, vec2 scale, float deg) {');
  lines.push('    vec2 scaled = uv * scale - vec2(0.5);');
  lines.push('    float rad = radians(deg);');
  lines.push('    float c = cos(rad);');
  lines.push('    float s = sin(rad);');
  lines.push('    return vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c) + vec2(0.5);');
  lines.push('}');
  lines.push('');
  lines.push('void fragment() {');
  lines.push('    vec2 r_uv = rotate_uv(UV, uv_scale, uv_rotation_deg);');
  lines.push('    vec4 alb = texture(texture_albedo, r_uv);');
  lines.push('    ALBEDO = alb.rgb;');
  if (options.hasAlpha) {
    lines.push('    ALPHA = alb.a;');
    lines.push('    ALPHA_SCISSOR_THRESHOLD = 0.5;');
  }
  lines.push('    NORMAL_MAP = texture(texture_normal, r_uv).rgb;');
  lines.push('    NORMAL_MAP_DEPTH = normal_strength;');
  if (options.useOrm) {
    lines.push('    vec3 orm = texture(texture_orm, r_uv).rgb;');
    lines.push('    AO = orm.r;');
    lines.push('    ROUGHNESS = orm.g;');
    lines.push('    METALLIC = orm.b;');
  } else {
    lines.push('    ROUGHNESS = texture(texture_roughness, r_uv).r;');
    lines.push('    METALLIC = texture(texture_metallic, r_uv).r;');
    if (includeAo) {
      lines.push('    AO = texture(texture_ao, r_uv).r;');
    }
  }
  if (options.includeEmissive) {
    lines.push('    EMISSION = texture(texture_emissive, r_uv).rgb * emission_energy;');
  }
  lines.push('}');
  lines.push('');

  return lines.join('\n');
}

export interface BlenderScriptOptions {
  ext: 'png' | 'webp';
  includeHeight: boolean;
  includeAo: boolean;
  includeEmissive?: boolean;
  emissiveIntensity?: number;
  hasAlpha?: boolean;
  projection?: BlenderProjectionMode;
  axis?: BlenderAxis;
  realWorldScale?: number;
  boxBlend?: number;
  macroAntiTile?: boolean;
  uvScaleU?: number;
  uvScaleV?: number;
  uvRotationDeg?: number;
  helicalTwist?: number;
  sheen?: number;
  autoFitMesh?: boolean;
  meshMasking?: boolean;
}

/**
 * Generates a Blender 3.6–4.x Python script that builds and connects a full Principled BSDF node graph
 * with Smart Object-Space projections (Triplanar/Box, Cylindrical Z/Y/X Axis, or Classic UV),
 * master material controls, and optional Object-Space Macro Anti-Tiling.
 */
export function generateBlenderScript(
  materialName: string,
  options: BlenderScriptOptions
): string {
  const safeName = sanitizeMaterialName(materialName);
  const ext = options.ext;
  const projection: BlenderProjectionMode = options.projection ?? 'box';
  const axis: BlenderAxis = options.axis ?? 'Z';
  const realWorldScale = Math.max(0.05, options.realWorldScale ?? 1.0);
  const boxBlend = Math.max(0, Math.min(1, options.boxBlend ?? 0.2));
  const macroAntiTile = options.macroAntiTile ?? true;
  const uvScaleU = Math.max(0.05, options.uvScaleU ?? 1.0);
  const uvScaleV = Math.max(0.05, options.uvScaleV ?? 1.0);
  const uvRotationDeg = options.uvRotationDeg ?? 0.0;
  const helicalTwist = options.helicalTwist ?? 0.0;
  const sheen = Math.max(0, Math.min(1, options.sheen ?? 0.0));
  const includeEmissive = Boolean(options.includeEmissive);
  const emissionStrength = Math.max(0, options.emissiveIntensity ?? 1.5);
  const autoFitMesh = Boolean(options.autoFitMesh);
  const meshMasking = Boolean(options.meshMasking);
  const useHeightBump = projection !== 'uv';
  const defaultRelief = useHeightBump ? 0.65 : 1.0;

  return `"""
Inteligenterials — Blender Smart PBR Material Importer
Material: ${safeName}
Projection Mode: ${projection.toUpperCase()}${projection === 'cylindrical' ? ` (${axis}-Axis)` : ''}
Compatible with Blender 3.6+ and 4.x

Usage:
1. Extract this script and the texture files into the same folder.
2. In Blender, open Scripting workspace -> Open this .py file -> Run Script.
3. The material "${safeName}" will be created and assigned to the active object (if selected).
4. Adjust master sliders inside the "Inteligenterials Smart Controls" frame in the Shader Editor.
"""

import math
import os
import bpy


MATERIAL_NAME = "${safeName}"
EXT = "${ext}"
PROJECTION_MODE = "${projection}"  # "box", "cylindrical", or "uv"
CYLINDRICAL_AXIS = "${axis}"       # "Z", "Y", or "X"
REAL_WORLD_SCALE = ${realWorldScale.toFixed(3)}
BOX_BLEND = ${boxBlend.toFixed(3)}
MACRO_ANTI_TILE = ${macroAntiTile ? 'True' : 'False'}
INCLUDE_AO = ${options.includeAo ? 'True' : 'False'}
INCLUDE_HEIGHT = ${options.includeHeight || useHeightBump ? 'True' : 'False'}
INCLUDE_EMISSIVE = ${includeEmissive ? 'True' : 'False'}
EMISSION_STRENGTH = ${emissionStrength.toFixed(3)}
HAS_ALPHA = ${options.hasAlpha ? 'True' : 'False'}
UV_SCALE_U = ${uvScaleU.toFixed(3)}
UV_SCALE_V = ${uvScaleV.toFixed(3)}
UV_ROTATION_DEG = ${uvRotationDeg.toFixed(2)}
HELICAL_TWIST = ${helicalTwist.toFixed(3)}
MATERIAL_SHEEN = ${sheen.toFixed(3)}
AUTO_FIT_ACTIVE_MESH = ${autoFitMesh ? 'True' : 'False'}
MESH_GEOMETRY_MASKING = ${meshMasking ? 'True' : 'False'}


def get_texture_dir():
    candidates = []

    def add_candidate(raw_path):
        if not raw_path:
            return
        try:
            abs_path = bpy.path.abspath(raw_path)
        except Exception:
            abs_path = raw_path
        folder = abs_path if os.path.isdir(abs_path) else os.path.dirname(abs_path)
        if folder and folder not in candidates:
            candidates.append(folder)

    # 1. Active Blender Text Editor datablock
    try:
        space = getattr(bpy.context, "space_data", None)
        text_block = getattr(space, "text", None) if space else None
        if text_block and getattr(text_block, "filepath", ""):
            add_candidate(text_block.filepath)
    except Exception:
        pass

    # 2. Matching script datablock in bpy.data.texts
    expected_script = f"import_{MATERIAL_NAME}_blender.py"
    try:
        for txt in bpy.data.texts:
            fp = getattr(txt, "filepath", "")
            if fp and (
                txt.name == expected_script
                or os.path.basename(fp) == expected_script
                or MATERIAL_NAME in fp
            ):
                add_candidate(fp)
    except Exception:
        pass

    # 3. __file__ (when run via CLI or external script runner)
    try:
        add_candidate(os.path.abspath(__file__))
    except NameError:
        pass

    # 4. Saved .blend directory
    if bpy.data.filepath:
        add_candidate(bpy.data.filepath)

    # 5. Current working directory
    add_candidate(os.getcwd())

    albedo_file = f"{MATERIAL_NAME}_albedo.{EXT}"
    for folder in candidates:
        if os.path.isfile(os.path.join(folder, albedo_file)):
            return folder

    print(f"[Inteligenterials] Warning: '{albedo_file}' not found in checked folders: {candidates}")
    for folder in candidates:
        if os.path.isdir(folder):
            return folder
    return os.getcwd()


def load_image(tex_dir, suffix, colorspace="Non-Color"):
    filename = f"{MATERIAL_NAME}_{suffix}.{EXT}"
    filepath = os.path.join(tex_dir, filename)
    if not os.path.exists(filepath):
        print(f"[Inteligenterials] Info: optional texture not found: {filepath}")
        return None
    img = bpy.data.images.load(filepath, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def make_multiply_node(nodes, links, factor_socket_or_val, color_a_out, color_b_out, location, label="Multiply"):
    try:
        mix_node = nodes.new(type="ShaderNodeMix")
        mix_node.data_type = "RGBA"
        mix_node.blend_type = "MULTIPLY"
        mix_node.label = label
        mix_node.location = location
        if isinstance(factor_socket_or_val, (int, float)):
            mix_node.inputs[0].default_value = float(factor_socket_or_val)
        else:
            links.new(factor_socket_or_val, mix_node.inputs[0])
        links.new(color_a_out, mix_node.inputs[6])
        links.new(color_b_out, mix_node.inputs[7])
        return mix_node, mix_node.outputs[2]
    except Exception:
        mix_rgb = nodes.new(type="ShaderNodeMixRGB")
        mix_rgb.blend_type = "MULTIPLY"
        mix_rgb.label = label
        mix_rgb.location = location
        if isinstance(factor_socket_or_val, (int, float)):
            mix_rgb.inputs["Fac"].default_value = float(factor_socket_or_val)
        else:
            links.new(factor_socket_or_val, mix_rgb.inputs["Fac"])
        links.new(color_a_out, mix_rgb.inputs[1])
        links.new(color_b_out, mix_rgb.inputs[2])
        return mix_rgb, mix_rgb.outputs["Color"]


def get_or_create_cylindrical_group(axis="Z"):
    group_name = f"Inteligenterials_Cylindrical_{axis}"
    existing = bpy.data.node_groups.get(group_name)
    if existing is not None:
        return existing

    ng = bpy.data.node_groups.new(name=group_name, type="ShaderNodeTree")

    # Blender 4.x interface API with Blender 3.x fallback
    try:
        in_vec = ng.interface.new_socket(name="Vector", in_out="INPUT", socket_type="NodeSocketVector")
        in_rep = ng.interface.new_socket(name="Radial Repeat", in_out="INPUT", socket_type="NodeSocketFloat")
        in_rep.default_value = 1.0
        in_rep.min_value = 0.05
        in_scale = ng.interface.new_socket(name="Axis Scale", in_out="INPUT", socket_type="NodeSocketFloat")
        in_scale.default_value = 1.0
        in_twist = ng.interface.new_socket(name="Twist", in_out="INPUT", socket_type="NodeSocketFloat")
        in_twist.default_value = 0.0
        ng.interface.new_socket(name="Vector", in_out="OUTPUT", socket_type="NodeSocketVector")
    except Exception:
        in_vec = ng.inputs.new("NodeSocketVector", "Vector")
        in_rep = ng.inputs.new("NodeSocketFloat", "Radial Repeat")
        in_rep.default_value = 1.0
        in_scale = ng.inputs.new("NodeSocketFloat", "Axis Scale")
        in_scale.default_value = 1.0
        in_twist = ng.inputs.new("NodeSocketFloat", "Twist")
        in_twist.default_value = 0.0
        ng.outputs.new("NodeSocketVector", "Vector")

    g_in = ng.nodes.new("NodeGroupInput")
    g_in.location = (-700, 0)
    g_out = ng.nodes.new("NodeGroupOutput")
    g_out.location = (680, 0)

    sep = ng.nodes.new("ShaderNodeSeparateXYZ")
    sep.location = (-480, 0)
    ng.links.new(g_in.outputs["Vector"], sep.inputs["Vector"])

    # Map longitudinal axis + radial plane
    if axis == "Y":
        rad_a, rad_b, long_out = sep.outputs["X"], sep.outputs["Z"], sep.outputs["Y"]
    elif axis == "X":
        rad_a, rad_b, long_out = sep.outputs["Y"], sep.outputs["Z"], sep.outputs["X"]
    else:
        rad_a, rad_b, long_out = sep.outputs["X"], sep.outputs["Y"], sep.outputs["Z"]

    atan2_node = ng.nodes.new("ShaderNodeMath")
    atan2_node.operation = "ARCTAN2"
    atan2_node.location = (-260, 140)
    ng.links.new(rad_b, atan2_node.inputs[0])
    ng.links.new(rad_a, atan2_node.inputs[1])

    div_2pi = ng.nodes.new("ShaderNodeMath")
    div_2pi.operation = "DIVIDE"
    div_2pi.location = (-80, 140)
    ng.links.new(atan2_node.outputs["Value"], div_2pi.inputs[0])
    div_2pi.inputs[1].default_value = 2.0 * math.pi

    add_half = ng.nodes.new("ShaderNodeMath")
    add_half.operation = "ADD"
    add_half.location = (90, 140)
    ng.links.new(div_2pi.outputs["Value"], add_half.inputs[0])
    add_half.inputs[1].default_value = 0.5

    mul_rep = ng.nodes.new("ShaderNodeMath")
    mul_rep.operation = "MULTIPLY"
    mul_rep.location = (240, 140)
    ng.links.new(add_half.outputs["Value"], mul_rep.inputs[0])
    ng.links.new(g_in.outputs["Radial Repeat"], mul_rep.inputs[1])

    mul_twist = ng.nodes.new("ShaderNodeMath")
    mul_twist.operation = "MULTIPLY"
    mul_twist.location = (240, -10)
    ng.links.new(long_out, mul_twist.inputs[0])
    ng.links.new(g_in.outputs["Twist"], mul_twist.inputs[1])

    add_twist = ng.nodes.new("ShaderNodeMath")
    add_twist.operation = "ADD"
    add_twist.location = (380, 100)
    ng.links.new(mul_rep.outputs["Value"], add_twist.inputs[0])
    ng.links.new(mul_twist.outputs["Value"], add_twist.inputs[1])

    mul_axis = ng.nodes.new("ShaderNodeMath")
    mul_axis.operation = "MULTIPLY"
    mul_axis.location = (90, -140)
    ng.links.new(long_out, mul_axis.inputs[0])
    ng.links.new(g_in.outputs["Axis Scale"], mul_axis.inputs[1])

    comb = ng.nodes.new("ShaderNodeCombineXYZ")
    comb.location = (520, 0)
    ng.links.new(add_twist.outputs["Value"], comb.inputs["X"])
    ng.links.new(mul_axis.outputs["Value"], comb.inputs["Y"])
    comb.inputs["Z"].default_value = 0.0

    ng.links.new(comb.outputs["Vector"], g_out.inputs["Vector"])
    return ng


def build_material():
    tex_dir = get_texture_dir()

    mat = bpy.data.materials.get(MATERIAL_NAME)
    if mat is None:
        mat = bpy.data.materials.new(name=MATERIAL_NAME)
    mat.use_nodes = True

    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    output = nodes.new(type="ShaderNodeOutputMaterial")
    output.location = (1020, 0)

    bsdf = nodes.new(type="ShaderNodeBsdfPrincipled")
    bsdf.location = (660, 0)
    links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    # --- Master Controls Frame ---
    ctrl_frame = nodes.new(type="NodeFrame")
    ctrl_frame.label = "Inteligenterials Smart Controls"
    ctrl_frame.use_custom_color = True
    ctrl_frame.color = (0.12, 0.22, 0.34)

    val_tile = nodes.new(type="ShaderNodeValue")
    val_tile.label = "RealWorld_Tile_Meters"
    val_tile.outputs[0].default_value = REAL_WORLD_SCALE
    val_tile.location = (-1520, 260)
    val_tile.parent = ctrl_frame

    val_relief = nodes.new(type="ShaderNodeValue")
    val_relief.label = "Relief_Strength"
    val_relief.outputs[0].default_value = ${defaultRelief.toFixed(2)}
    val_relief.location = (-1520, 100)
    val_relief.parent = ctrl_frame

    val_ao = nodes.new(type="ShaderNodeValue")
    val_ao.label = "AO_Strength"
    val_ao.outputs[0].default_value = 0.65
    val_ao.location = (-1520, -40)
    val_ao.parent = ctrl_frame

    val_rough_off = nodes.new(type="ShaderNodeValue")
    val_rough_off.label = "Roughness_Offset"
    val_rough_off.outputs[0].default_value = 0.0
    val_rough_off.location = (-1520, -180)
    val_rough_off.parent = ctrl_frame

    val_scale_u = nodes.new(type="ShaderNodeValue")
    val_scale_u.label = "UV_Scale_U"
    val_scale_u.outputs[0].default_value = UV_SCALE_U
    val_scale_u.location = (-1520, -320)
    val_scale_u.parent = ctrl_frame

    val_scale_v = nodes.new(type="ShaderNodeValue")
    val_scale_v.label = "UV_Scale_V"
    val_scale_v.outputs[0].default_value = UV_SCALE_V
    val_scale_v.location = (-1520, -440)
    val_scale_v.parent = ctrl_frame

    target_axis = CYLINDRICAL_AXIS
    if AUTO_FIT_ACTIVE_MESH:
        active_obj = getattr(bpy.context, "active_object", None)
        if active_obj is not None and active_obj.type == "MESH":
            dims = [max(1e-4, float(d)) for d in active_obj.dimensions]
            axes = [("X", dims[0]), ("Y", dims[1]), ("Z", dims[2])]
            axes.sort(key=lambda item: item[1], reverse=True)
            target_axis = axes[0][0]
            max_d, mid_d = axes[0][1], axes[1][1]
            slenderness = max_d / max(1e-4, mid_d)
            if PROJECTION_MODE == "cylindrical":
                val_tile.outputs[0].default_value = max(0.05, min(4.0, round(mid_d * math.pi, 3)))
                val_scale_u.outputs[0].default_value = 1.0
                val_scale_v.outputs[0].default_value = max(1.0, min(20.0, round(slenderness / math.pi, 2)))
            else:
                avg_d = max(0.05, min(4.0, round((dims[0] * dims[1] * dims[2]) ** (1.0 / 3.0), 3)))
                val_tile.outputs[0].default_value = avg_d

    val_emissive = None
    if INCLUDE_EMISSIVE:
        val_emissive = nodes.new(type="ShaderNodeValue")
        val_emissive.label = "Emission_Strength"
        val_emissive.outputs[0].default_value = EMISSION_STRENGTH
        val_emissive.location = (-1520, -560)
        val_emissive.parent = ctrl_frame

    val_rot_deg = nodes.new(type="ShaderNodeValue")
    val_rot_deg.label = "UV_Rotation_Deg"
    val_rot_deg.outputs[0].default_value = UV_ROTATION_DEG
    val_rot_deg.location = (-1520, -680)
    val_rot_deg.parent = ctrl_frame

    rot_rad = nodes.new(type="ShaderNodeMath")
    rot_rad.operation = "RADIANS"
    rot_rad.label = "Deg -> Rad"
    rot_rad.location = (-1300, -680)
    rot_rad.parent = ctrl_frame
    links.new(val_rot_deg.outputs[0], rot_rad.inputs[0])

    rot_vec = nodes.new(type="ShaderNodeCombineXYZ")
    rot_vec.label = "UV_Rotation_Vec"
    rot_vec.location = (-1120, -680)
    rot_vec.parent = ctrl_frame
    links.new(rot_rad.outputs[0], rot_vec.inputs["Z"])

    safe_tile = nodes.new(type="ShaderNodeMath")
    safe_tile.operation = "MAXIMUM"
    safe_tile.location = (-1300, 260)
    safe_tile.parent = ctrl_frame
    links.new(val_tile.outputs[0], safe_tile.inputs[0])
    safe_tile.inputs[1].default_value = 0.01

    inv_tile = nodes.new(type="ShaderNodeMath")
    inv_tile.operation = "DIVIDE"
    inv_tile.label = "Scale = 1 / Meters"
    inv_tile.location = (-1120, 260)
    inv_tile.parent = ctrl_frame
    inv_tile.inputs[0].default_value = 1.0
    links.new(safe_tile.outputs[0], inv_tile.inputs[1])

    scale_u_mul = nodes.new(type="ShaderNodeMath")
    scale_u_mul.operation = "MULTIPLY"
    scale_u_mul.location = (-1120, -320)
    scale_u_mul.parent = ctrl_frame
    links.new(inv_tile.outputs[0], scale_u_mul.inputs[0])
    links.new(val_scale_u.outputs[0], scale_u_mul.inputs[1])

    scale_v_mul = nodes.new(type="ShaderNodeMath")
    scale_v_mul.operation = "MULTIPLY"
    scale_v_mul.location = (-1120, -440)
    scale_v_mul.parent = ctrl_frame
    links.new(inv_tile.outputs[0], scale_v_mul.inputs[0])
    links.new(val_scale_v.outputs[0], scale_v_mul.inputs[1])

    uv_scale_vec = nodes.new(type="ShaderNodeCombineXYZ")
    uv_scale_vec.location = (-940, -380)
    uv_scale_vec.parent = ctrl_frame
    links.new(scale_u_mul.outputs[0], uv_scale_vec.inputs["X"])
    links.new(scale_v_mul.outputs[0], uv_scale_vec.inputs["Y"])
    links.new(inv_tile.outputs[0], uv_scale_vec.inputs["Z"])

    # --- Coordinate & Projection Setup ---
    tex_coord = nodes.new(type="ShaderNodeTexCoord")
    tex_coord.location = (-920, -140)

    mapping = nodes.new(type="ShaderNodeMapping")
    mapping.location = (-540, -120)
    links.new(rot_vec.outputs["Vector"], mapping.inputs["Rotation"])

    if PROJECTION_MODE == "box":
        links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])
        links.new(uv_scale_vec.outputs["Vector"], mapping.inputs["Scale"])
    elif PROJECTION_MODE == "cylindrical":
        cyl_group = get_or_create_cylindrical_group(target_axis)
        cyl_node = nodes.new(type="ShaderNodeGroup")
        cyl_node.node_tree = cyl_group
        cyl_node.label = f"Cylindrical ({target_axis} = Axis)"
        cyl_node.location = (-720, -140)
        links.new(tex_coord.outputs["Object"], cyl_node.inputs["Vector"])
        links.new(val_scale_u.outputs[0], cyl_node.inputs["Radial Repeat"])
        links.new(scale_v_mul.outputs[0], cyl_node.inputs["Axis Scale"])
        cyl_node.inputs["Twist"].default_value = HELICAL_TWIST
        links.new(cyl_node.outputs["Vector"], mapping.inputs["Vector"])
    else:
        links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])
        links.new(uv_scale_vec.outputs["Vector"], mapping.inputs["Scale"])

    def add_tex_node(suffix, colorspace, loc_y):
        img = load_image(tex_dir, suffix, colorspace)
        node = nodes.new(type="ShaderNodeTexImage")
        node.label = suffix.capitalize()
        node.location = (-260, loc_y)
        if PROJECTION_MODE == "box":
            node.projection = "BOX"
            node.projection_blend = BOX_BLEND
        else:
            node.projection = "FLAT"
        if img is not None:
            node.image = img
        links.new(mapping.outputs["Vector"], node.inputs["Vector"])
        return node

    albedo_node = add_tex_node("albedo", "sRGB", 420)
    ao_node = add_tex_node("ao", "Non-Color", 160) if INCLUDE_AO else None
    roughness_node = add_tex_node("roughness", "Non-Color", -100)
    metallic_node = add_tex_node("metallic", "Non-Color", -360)
    normal_tex_node = add_tex_node("normal", "Non-Color", -620)
    height_node = add_tex_node("height", "Non-Color", -880) if INCLUDE_HEIGHT else None
    emissive_node = add_tex_node("emissive", "sRGB", -1140) if INCLUDE_EMISSIVE else None

    # --- Base Color (Albedo * AO) ---
    color_out = albedo_node.outputs["Color"]
    if ao_node is not None:
        _, color_out = make_multiply_node(
            nodes,
            links,
            val_ao.outputs[0],
            color_out,
            ao_node.outputs["Color"],
            (80, 320),
            label="AO Multiply",
        )

    # --- Roughness Chain ---
    rough_out = roughness_node.outputs["Color"]

    # --- Optional Macro Anti-Tiling (Object Space Noise) ---
    if MACRO_ANTI_TILE:
        anti_frame = nodes.new(type="NodeFrame")
        anti_frame.label = "Macro Anti-Tiling (Object Space)"
        anti_frame.use_custom_color = True
        anti_frame.color = (0.24, 0.2, 0.12)

        macro_noise = nodes.new(type="ShaderNodeTexNoise")
        macro_noise.location = (-260, 740)
        macro_noise.inputs["Scale"].default_value = 0.35 / REAL_WORLD_SCALE
        macro_noise.inputs["Detail"].default_value = 3.0
        macro_noise.inputs["Roughness"].default_value = 0.6
        macro_noise.parent = anti_frame
        links.new(tex_coord.outputs["Object"], macro_noise.inputs["Vector"])

        albedo_range = nodes.new(type="ShaderNodeMapRange")
        albedo_range.location = (-20, 780)
        albedo_range.inputs["From Min"].default_value = 0.25
        albedo_range.inputs["From Max"].default_value = 0.75
        albedo_range.inputs["To Min"].default_value = 0.88
        albedo_range.inputs["To Max"].default_value = 1.12
        albedo_range.parent = anti_frame
        links.new(macro_noise.outputs["Fac"], albedo_range.inputs["Value"])

        _, color_out = make_multiply_node(
            nodes,
            links,
            1.0,
            color_out,
            albedo_range.outputs["Result"],
            (300, 420),
            label="Macro Albedo Breakup",
        )

        rough_range = nodes.new(type="ShaderNodeMapRange")
        rough_range.location = (-20, 560)
        rough_range.inputs["From Min"].default_value = 0.25
        rough_range.inputs["From Max"].default_value = 0.75
        rough_range.inputs["To Min"].default_value = -0.08
        rough_range.inputs["To Max"].default_value = 0.08
        rough_range.parent = anti_frame
        links.new(macro_noise.outputs["Fac"], rough_range.inputs["Value"])

        rough_var = nodes.new(type="ShaderNodeMath")
        rough_var.operation = "ADD"
        rough_var.location = (100, -40)
        links.new(rough_out, rough_var.inputs[0])
        links.new(rough_range.outputs["Result"], rough_var.inputs[1])
        rough_out = rough_var.outputs["Value"]

    if MESH_GEOMETRY_MASKING:
        geom_frame = nodes.new(type="NodeFrame")
        geom_frame.label = "Mesh Geometry Masks (Pointiness & Normal.Z)"
        geom_frame.use_custom_color = True
        geom_frame.color = (0.14, 0.24, 0.18)

        geom_node = nodes.new(type="ShaderNodeNewGeometry")
        geom_node.location = (-260, 1020)
        geom_node.parent = geom_frame

        point_range = nodes.new(type="ShaderNodeMapRange")
        point_range.location = (-20, 1080)
        point_range.inputs["From Min"].default_value = 0.50
        point_range.inputs["From Max"].default_value = 0.62
        point_range.inputs["To Min"].default_value = 0.0
        point_range.inputs["To Max"].default_value = 0.35
        point_range.parent = geom_frame
        links.new(geom_node.outputs["Pointiness"], point_range.inputs["Value"])

        try:
            edge_mix = nodes.new(type="ShaderNodeMix")
            edge_mix.data_type = "RGBA"
            edge_mix.blend_type = "SCREEN"
            edge_mix.label = "Mesh Edge Highlight"
            edge_mix.location = (340, 620)
            links.new(point_range.outputs["Result"], edge_mix.inputs[0])
            links.new(color_out, edge_mix.inputs[6])
            edge_mix.inputs[7].default_value = (0.85, 0.85, 0.88, 1.0)
            color_out = edge_mix.outputs[2]
        except Exception:
            edge_mix_rgb = nodes.new(type="ShaderNodeMixRGB")
            edge_mix_rgb.blend_type = "SCREEN"
            edge_mix_rgb.label = "Mesh Edge Highlight"
            edge_mix_rgb.location = (340, 620)
            links.new(point_range.outputs["Result"], edge_mix_rgb.inputs["Fac"])
            links.new(color_out, edge_mix_rgb.inputs[1])
            edge_mix_rgb.inputs[2].default_value = (0.85, 0.85, 0.88, 1.0)
            color_out = edge_mix_rgb.outputs["Color"]

        sep_n = nodes.new(type="ShaderNodeSeparateXYZ")
        sep_n.location = (-20, 900)
        sep_n.parent = geom_frame
        links.new(geom_node.outputs["Normal"], sep_n.inputs["Vector"])

        up_range = nodes.new(type="ShaderNodeMapRange")
        up_range.location = (180, 900)
        up_range.inputs["From Min"].default_value = 0.35
        up_range.inputs["From Max"].default_value = 0.85
        up_range.inputs["To Min"].default_value = 0.0
        up_range.inputs["To Max"].default_value = 0.18
        up_range.parent = geom_frame
        links.new(sep_n.outputs["Z"], up_range.inputs["Value"])

        top_rough_add = nodes.new(type="ShaderNodeMath")
        top_rough_add.operation = "ADD"
        top_rough_add.location = (220, -40)
        links.new(rough_out, top_rough_add.inputs[0])
        links.new(up_range.outputs["Result"], top_rough_add.inputs[1])
        rough_out = top_rough_add.outputs["Value"]

    links.new(color_out, bsdf.inputs["Base Color"])
    if HAS_ALPHA:
        links.new(albedo_node.outputs["Alpha"], bsdf.inputs["Alpha"])

    rough_clamp = nodes.new(type="ShaderNodeMath")
    rough_clamp.operation = "ADD"
    rough_clamp.use_clamp = True
    rough_clamp.label = "Roughness + Offset"
    rough_clamp.location = (320, -100)
    links.new(rough_out, rough_clamp.inputs[0])
    links.new(val_rough_off.outputs[0], rough_clamp.inputs[1])
    links.new(rough_clamp.outputs["Value"], bsdf.inputs["Roughness"])

    links.new(metallic_node.outputs["Color"], bsdf.inputs["Metallic"])

    if MATERIAL_SHEEN > 0.001:
        try:
            bsdf.inputs["Sheen Weight"].default_value = MATERIAL_SHEEN
            bsdf.inputs["Sheen Roughness"].default_value = 0.65
        except Exception:
            try:
                bsdf.inputs["Sheen"].default_value = MATERIAL_SHEEN
            except Exception:
                pass

    if emissive_node is not None and val_emissive is not None:
        try:
            links.new(emissive_node.outputs["Color"], bsdf.inputs["Emission Color"])
        except Exception:
            try:
                links.new(emissive_node.outputs["Color"], bsdf.inputs["Emission"])
            except Exception:
                pass
        try:
            links.new(val_emissive.outputs[0], bsdf.inputs["Emission Strength"])
        except Exception:
            pass

    # --- Normal / Bump Mapping ---
    # In Object Space projections ("box" / "cylindrical"), Height -> Bump avoids UV tangent seams.
    if PROJECTION_MODE in ("box", "cylindrical") and height_node is not None:
        bump_node = nodes.new(type="ShaderNodeBump")
        bump_node.location = (320, -640)
        bump_node.inputs["Distance"].default_value = 0.04
        links.new(val_relief.outputs[0], bump_node.inputs["Strength"])
        links.new(height_node.outputs["Color"], bump_node.inputs["Height"])
        links.new(bump_node.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        normal_map = nodes.new(type="ShaderNodeNormalMap")
        normal_map.location = (320, -600)
        links.new(val_relief.outputs[0], normal_map.inputs["Strength"])
        links.new(normal_tex_node.outputs["Color"], normal_map.inputs["Color"])
        links.new(normal_map.outputs["Normal"], bsdf.inputs["Normal"])

    # --- True Displacement (UV mode or Cycles adaptive subdivision) ---
    if PROJECTION_MODE == "uv" and height_node is not None:
        disp_node = nodes.new(type="ShaderNodeDisplacement")
        disp_node.location = (660, -440)
        disp_node.inputs["Scale"].default_value = 0.08
        disp_node.inputs["Midlevel"].default_value = 0.5
        links.new(height_node.outputs["Color"], disp_node.inputs["Height"])
        links.new(disp_node.outputs["Displacement"], output.inputs["Displacement"])

    obj = bpy.context.active_object
    if obj is not None and obj.type == "MESH":
        if len(obj.data.materials) == 0:
            obj.data.materials.append(mat)
        else:
            obj.data.materials[0] = mat

    print(f"[Inteligenterials] Material '{MATERIAL_NAME}' ready (mode={PROJECTION_MODE}).")
    return mat


if __name__ == "__main__":
    build_material()
`;
}

export function rgbaToCanvas(rgba: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create 2D canvas context');
  const imgData = new ImageData(new Uint8ClampedArray(rgba), w, h);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export function rgbaToBlob(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  format: 'png' | 'webp' = 'png'
): Promise<Blob> {
  const canvas = rgbaToCanvas(rgba, w, h);
  const mime = format === 'webp' ? 'image/webp' : 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode texture blob'));
          return;
        }
        resolve(blob);
      },
      mime,
      0.95
    );
  });
}

export interface GlbUvTransform {
  scaleU: number;
  scaleV: number;
  rotationDeg: number;
}

/**
 * Ensures normal RGBA buffer follows glTF 2.0 mandatory OpenGL (+Y) tangent-space convention.
 */
export function convertNormalRgbaToOpenGl(
  normalRgba: Uint8ClampedArray,
  format: NormalFormat
): Uint8ClampedArray {
  if (format !== 'directx') {
    return normalRgba;
  }
  const out = new Uint8ClampedArray(normalRgba);
  for (let i = 1; i < out.length; i += 4) {
    out[i] = 255 - out[i];
  }
  return out;
}

/**
 * Bakes Three.js DataTexture UV transforms (flipY=true, center=(0.5,0.5), rotation then repeat)
 * directly into glTF 2.0 TEXCOORD_0/1 (flipY=false) so Blender/Godot match Viewport3D pixel-for-pixel.
 */
export function bakeUvTransformForGltf(
  geometry: THREE.BufferGeometry,
  uvTransform?: GlbUvTransform
): THREE.BufferGeometry {
  const geo = geometry.clone();
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  if (geo.getAttribute('tangent')) {
    geo.deleteAttribute('tangent');
  }

  const uv = geo.getAttribute('uv');
  if (uv) {
    const repU = uvTransform?.scaleU ?? 1;
    const repV = uvTransform?.scaleV ?? 1;
    const rotRad = ((uvTransform?.rotationDeg ?? 0) * Math.PI) / 180;
    const uvMat = new THREE.Matrix3().setUvTransform(0, 0, repU, repV, rotRad, 0.5, 0.5);
    const baked = new Float32Array(uv.count * 2);
    const pt = new THREE.Vector2();

    for (let i = 0; i < uv.count; i++) {
      pt.set(uv.getX(i), uv.getY(i)).applyMatrix3(uvMat);
      baked[i * 2] = pt.x;
      baked[i * 2 + 1] = 1.0 - pt.y;
    }

    const bakedAttr = new THREE.BufferAttribute(baked, 2);
    geo.setAttribute('uv', bakedAttr);
    geo.setAttribute('uv1', bakedAttr.clone());
  }

  return geo;
}

function buildExportGeometry(
  meshType: PreviewMeshType,
  customGeometry?: THREE.BufferGeometry | null
): THREE.BufferGeometry {
  if (meshType === 'custom' && customGeometry) {
    const geo = customGeometry.clone();
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    const uv = geo.getAttribute('uv');
    if (uv && !geo.getAttribute('uv1')) {
      geo.setAttribute('uv1', uv.clone());
    }
    return geo;
  }
  let geo: THREE.BufferGeometry;
  switch (meshType) {
    case 'box':
      geo = new RoundedBoxGeometry(1.5, 1.5, 1.5, 6, 0.14);
      break;
    case 'plane':
      geo = new THREE.PlaneGeometry(2.1, 2.1, 64, 64);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.82, 0.82, 1.7, 64, 32);
      break;
    case 'rope': {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.18, -1.28, 0.08),
        new THREE.Vector3(0.18, -0.45, -0.06),
        new THREE.Vector3(-0.16, 0.42, -0.04),
        new THREE.Vector3(0.18, 1.28, 0.08),
      ]);
      geo = new THREE.TubeGeometry(curve, 180, 0.24, 36, false);
      const tubeUv = geo.getAttribute('uv');
      if (tubeUv) {
        for (let i = 0; i < tubeUv.count; i++) {
          const u = tubeUv.getX(i);
          const v = tubeUv.getY(i);
          tubeUv.setXY(i, v, u);
        }
        tubeUv.needsUpdate = true;
      }
      break;
    }
    case 'torusKnot':
      geo = new THREE.TorusKnotGeometry(0.62, 0.22, 160, 32);
      break;
    case 'sphere':
    default:
      geo = new THREE.SphereGeometry(1.0, 96, 64);
      break;
  }
  const uv = geo.getAttribute('uv');
  if (uv && !geo.getAttribute('uv1')) {
    geo.setAttribute('uv1', uv.clone());
  }
  return geo;
}

export async function generateGlbBlob(
  materialName: string,
  maps: GeneratedMaps,
  meshType: PreviewMeshType = 'sphere',
  emissiveIntensity = 1.0,
  customGeometry?: THREE.BufferGeometry | null,
  uvTransform?: GlbUvTransform,
  normalFormat: NormalFormat = 'opengl'
): Promise<Blob> {
  const safeName = sanitizeMaterialName(materialName);
  const w = maps.width;
  const h = maps.height;

  const configureTex = (tex: THREE.CanvasTexture, srgb: boolean) => {
    tex.flipY = false;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    tex.offset.set(0, 0);
    tex.rotation = 0;
    tex.needsUpdate = true;
    return tex;
  };

  const openGlNormal = convertNormalRgbaToOpenGl(maps.normal, normalFormat);
  const albedoTex = configureTex(new THREE.CanvasTexture(rgbaToCanvas(maps.albedo, w, h)), true);
  const normalTex = configureTex(new THREE.CanvasTexture(rgbaToCanvas(openGlNormal, w, h)), false);
  const ormTex = configureTex(new THREE.CanvasTexture(rgbaToCanvas(maps.orm, w, h)), false);

  let emissiveTex: THREE.CanvasTexture | null = null;
  if (maps.hasEmissive && maps.emissive) {
    emissiveTex = configureTex(new THREE.CanvasTexture(rgbaToCanvas(maps.emissive, w, h)), true);
  }

  const material = new THREE.MeshStandardMaterial({
    name: safeName,
    map: albedoTex,
    normalMap: normalTex,
    roughnessMap: ormTex,
    metalnessMap: ormTex,
    aoMap: ormTex,
    roughness: 1.0,
    metalness: 1.0,
    aoMapIntensity: 1.0,
    side: THREE.DoubleSide,
    alphaTest: maps.hasAlpha ? 0.5 : 0,
    ...(emissiveTex
      ? {
          emissive: new THREE.Color(0xffffff),
          emissiveMap: emissiveTex,
          emissiveIntensity,
        }
      : {}),
  });

  const baseGeo = buildExportGeometry(meshType, customGeometry);
  const geometry = bakeUvTransformForGltf(baseGeo, uvTransform);
  baseGeo.dispose();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${safeName}_preview`;

  const scene = new THREE.Scene();
  scene.name = `${safeName}_scene`;
  scene.add(mesh);

  const exporter = new GLTFExporter();

  try {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        scene,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error('Expected binary ArrayBuffer from GLTFExporter'));
          }
        },
        (error) => reject(error),
        { binary: true }
      );
    });
    return new Blob([buffer], { type: 'model/gltf-binary' });
  } finally {
    geometry.dispose();
    material.dispose();
    albedoTex.dispose();
    normalTex.dispose();
    ormTex.dispose();
    emissiveTex?.dispose();
  }
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ExportBundleType = 'pbr' | 'godot' | 'blender' | 'glb' | 'all';

export async function exportBundle(
  bundleType: ExportBundleType,
  maps: GeneratedMaps,
  params: MaterialParams,
  options: ExportOptions,
  meshType: PreviewMeshType,
  customGeometry?: THREE.BufferGeometry | null
): Promise<void> {
  const safeName = sanitizeMaterialName(options.materialName);
  const ext = options.format;

  const uvTransform: GlbUvTransform = {
    scaleU: options.uvScaleU,
    scaleV: options.uvScaleV,
    rotationDeg: options.uvRotationDeg ?? 0,
  };

  if (bundleType === 'glb') {
    const glb = await generateGlbBlob(
      safeName,
      maps,
      meshType,
      params.emissive.intensity,
      customGeometry,
      uvTransform,
      options.normalFormat
    );
    triggerDownload(glb, `${safeName}.glb`);
    return;
  }

  const zip = new JSZip();
  const w = maps.width;
  const h = maps.height;
  const use16BitHeight = Boolean(ext === 'png' && options.height16Bit && maps.height16);
  const includeEmissive = Boolean(maps.hasEmissive && options.includeMaps.emissive && maps.emissive);

  const addTexture = async (suffix: string, buffer: Uint8ClampedArray) => {
    const blob = await rgbaToBlob(buffer, w, h, ext);
    zip.file(`${safeName}_${suffix}.${ext}`, blob);
  };

  const addHeightTexture = async () => {
    if (use16BitHeight && maps.height16) {
      const blob = await encodeGray16PngBlob(maps.height16, w, h);
      zip.file(`${safeName}_height.png`, blob);
    } else {
      await addTexture('height', maps.heightMap);
    }
  };

  if (bundleType === 'pbr' || bundleType === 'all') {
    if (options.includeMaps.albedo) await addTexture('albedo', maps.albedo);
    if (options.includeMaps.normal) await addTexture('normal', maps.normal);
    if (options.includeMaps.height) await addHeightTexture();
    if (options.includeMaps.roughness) await addTexture('roughness', maps.roughness);
    if (options.includeMaps.metallic) await addTexture('metallic', maps.metallic);
    if (options.includeMaps.ao) await addTexture('ao', maps.ao);
    if (options.includeMaps.orm) await addTexture('orm', maps.orm);
    if (includeEmissive) await addTexture('emissive', maps.emissive);

    zip.file(
      `${safeName}_metadata.json`,
      JSON.stringify(
        {
          generator: 'Inteligenterials Smart PBR Studio',
          materialName: safeName,
          resolution: w,
          format: ext,
          heightBitDepth: use16BitHeight ? 16 : 8,
          hasEmissive: includeEmissive,
          uvRotationDeg: options.uvRotationDeg ?? 0,
          normalConvention: options.normalFormat,
          ormChannels: { r: 'ao', g: 'roughness', b: 'metallic' },
          params,
        },
        null,
        2
      )
    );
  }

  if (bundleType === 'godot') {
    await addTexture('albedo', maps.albedo);
    await addTexture('normal', maps.normal);
    if (options.godotUseOrm) {
      await addTexture('orm', maps.orm);
    } else {
      await addTexture('roughness', maps.roughness);
      await addTexture('metallic', maps.metallic);
      if (options.includeMaps.ao) await addTexture('ao', maps.ao);
    }
    if (options.includeMaps.height) {
      await addHeightTexture();
    }
    if (includeEmissive) {
      await addTexture('emissive', maps.emissive);
    }
  }

  if (bundleType === 'godot' || bundleType === 'all') {
    const tres = generateGodotTres(safeName, {
      ext,
      useOrm: options.godotUseOrm,
      includeHeight: options.includeMaps.height,
      includeAo: options.includeMaps.ao,
      includeEmissive,
      emissiveIntensity: params.emissive.intensity,
      hasAlpha: Boolean(maps.hasAlpha),
      uvScaleU: options.uvScaleU,
      uvScaleV: options.uvScaleV,
      sheen: options.materialSheen,
    });
    zip.file(`${safeName}.tres`, tres);
    if (Math.abs((options.uvRotationDeg ?? 0) % 360) > 0.01) {
      const shaderSrc = generateGodotRotatedShader(safeName, {
        ext,
        useOrm: options.godotUseOrm,
        includeHeight: options.includeMaps.height,
        includeAo: options.includeMaps.ao,
        includeEmissive,
        emissiveIntensity: params.emissive.intensity,
        hasAlpha: Boolean(maps.hasAlpha),
        uvScaleU: options.uvScaleU,
        uvScaleV: options.uvScaleV,
        uvRotationDeg: options.uvRotationDeg ?? 0,
      });
      zip.file(`${safeName}_uv_rotate.gdshader`, shaderSrc);
    }
  }

  const needsHeightForBlender =
    options.includeMaps.height || options.blenderProjection !== 'uv';

  if (bundleType === 'blender') {
    await addTexture('albedo', maps.albedo);
    await addTexture('normal', maps.normal);
    await addTexture('roughness', maps.roughness);
    await addTexture('metallic', maps.metallic);
    if (options.includeMaps.ao) await addTexture('ao', maps.ao);
    if (needsHeightForBlender) await addHeightTexture();
    if (includeEmissive) await addTexture('emissive', maps.emissive);
  }

  if (bundleType === 'all' && needsHeightForBlender && !options.includeMaps.height) {
    await addHeightTexture();
  }

  if (bundleType === 'blender' || bundleType === 'all') {
    const pyScript = generateBlenderScript(safeName, {
      ext,
      includeHeight: needsHeightForBlender,
      includeAo: options.includeMaps.ao,
      includeEmissive,
      emissiveIntensity: params.emissive.intensity,
      hasAlpha: Boolean(maps.hasAlpha),
      projection: options.blenderProjection,
      axis: options.blenderAxis,
      realWorldScale: options.blenderRealWorldScale,
      boxBlend: options.blenderBoxBlend,
      macroAntiTile: options.blenderMacroAntiTile,
      uvScaleU: options.uvScaleU,
      uvScaleV: options.uvScaleV,
      uvRotationDeg: options.uvRotationDeg ?? 0,
      helicalTwist: options.blenderHelicalTwist,
      sheen: options.materialSheen,
      autoFitMesh: options.blenderAutoFitMesh,
      meshMasking: options.blenderMeshMasking,
    });
    zip.file(`import_${safeName}_blender.py`, pyScript);
  }

  if (bundleType === 'all') {
    const glb = await generateGlbBlob(
      safeName,
      maps,
      meshType,
      params.emissive.intensity,
      customGeometry,
      uvTransform,
      options.normalFormat
    );
    zip.file(`${safeName}.glb`, glb);
  }

  const readme = [
    `Inteligenterials Smart PBR Material: ${safeName}`,
    `Resolution: ${w}x${h} | Format: ${ext.toUpperCase()} | Height: ${use16BitHeight ? '16-bit PNG' : '8-bit'} | Normal: ${options.normalFormat.toUpperCase()}`,
    '',
    '- Godot 4: Copy all files into your project res://materials/ folder and drag the .tres onto your MeshInstance3D.',
    '- Blender: Open Scripting -> Load import_' + safeName + '_blender.py -> Run Script.',
    '- GLB: Drag ' + safeName + '.glb directly into Blender, Godot, Unreal, or any WebGL viewer.',
  ].join('\n');
  zip.file('README.txt', readme);

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const suffix = bundleType === 'all' ? 'studio_bundle' : bundleType;
  triggerDownload(zipBlob, `${safeName}_${suffix}.zip`);
}
