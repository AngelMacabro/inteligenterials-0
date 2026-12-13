export type Language = 'es' | 'en';

export interface TranslationDict {
  app: {
    name: string;
    subtitle: string;
    uploadImage: string;
    samples: string;
    exportBtn: string;
    undo: string;
    redo: string;
    resetAll: string;
    computing: string;
    resolution: string;
    view3d: string;
    viewSplit: string;
    view2d: string;
    pasteHint: string;
    engineGpu: string;
    engineCpu: string;
    engineTooltip: string;
  };
  samples: {
    brick: string;
    rustedSteel: string;
    oakWood: string;
    cobblestone: string;
  };
  left: {
    sourceImage: string;
    dropHere: string;
    dropHint: string;
    quickSeamless: string;
    presetsTitle: string;
    customPresetsTitle: string;
    savePreset: string;
    importPreset: string;
    exportPreset: string;
    presetNamePrompt: string;
    noCustomPresets: string;
    mapsTitle: string;
    clickToInspect: string;
    customBadge: string;
    aiDepthTitle: string;
    aiDepthBtn: string;
    aiDepthRecompute: string;
    aiDepthClear: string;
    aiDepthLoading: string;
    aiDepthRunning: string;
    aiDepthReady: string;
    aiDepthHint: string;
    aiDepthStaleHint: string;
    cropMaskBtn: string;
    regionActiveBadge: string;
    resetRegionBtn: string;
  };
  maskModal: {
    title: string;
    subtitle: string;
    toolRect: string;
    toolBrush: string;
    toolEraser: string;
    toolPolygon: string;
    toolPan: string;
    lockSquare: string;
    rotation: string;
    brushSize: string;
    feather: string;
    invertMask: string;
    clearMask: string;
    closePolygon: string;
    polygonHint: string;
    outputModeTitle: string;
    modeFill: string;
    modeFillDesc: string;
    modeAlpha: string;
    modeAlphaDesc: string;
    previewLabel: string;
    apply: string;
    cancel: string;
    resetAll: string;
    stripRepeat: string;
    stripRepeatDesc: string;
  };
  presets: {
    standard: { name: string; desc: string };
    brick: { name: string; desc: string };
    wood: { name: string; desc: string };
    brushedMetal: { name: string; desc: string };
    rustedMetal: { name: string; desc: string };
    concrete: { name: string; desc: string };
    stone: { name: string; desc: string };
    ceramic: { name: string; desc: string };
    fabric: { name: string; desc: string };
    leather: { name: string; desc: string };
    rope: { name: string; desc: string };
  };
  tabs: {
    adapt: string;
    pbr: string;
    smart: string;
  };
  params: {
    orientationSection: string;
    rotation90: string;
    rotationAngle: string;
    flipX: string;
    flipY: string;
    cylindricalUnwrap: string;
    helicalShear: string;
    seamlessSection: string;
    seamlessEnabled: string;
    seamlessMode: string;
    seamlessAxis: string;
    axisXY: string;
    axisY: string;
    axisX: string;
    modeQuilting: string;
    modeCrossfade: string;
    modeMirror: string;
    seamlessBlend: string;
    delightSection: string;
    delightStrength: string;
    delightRadius: string;
    colorSection: string;
    hue: string;
    saturation: string;
    brightness: string;
    contrast: string;
    tintColor: string;
    tintStrength: string;
    heightSection: string;
    heightSource: string;
    srcLuminance: string;
    srcRed: string;
    srcGreen: string;
    srcBlue: string;
    srcSaturation: string;
    invert: string;
    blur: string;
    detailBalance: string;
    aiDepthBlend: string;
    aiDetailPreserve: string;
    aiFlatness: string;
    normalSection: string;
    strength: string;
    detailSharpness: string;
    mediumWeight: string;
    largeWeight: string;
    normalFormat: string;
    invertX: string;
    aoSection: string;
    intensity: string;
    radius: string;
    albedoBake: string;
    roughnessSection: string;
    baseMin: string;
    baseMax: string;
    varianceBoost: string;
    cavityRoughness: string;
    metallicSection: string;
    metallicMode: string;
    modeUniform: string;
    modeLuminance: string;
    modeChromaSplit: string;
    baseValue: string;
    threshold: string;
    softness: string;
    rustDesaturation: string;
    emissiveSection: string;
    emissiveEnabled: string;
    emissiveMode: string;
    modeColorKey: string;
    targetColor: string;
    colorTolerance: string;
    useSourceColor: string;
    emissiveTint: string;
    emissiveIntensity: string;
    edgeWearSection: string;
    edgeWearAmount: string;
    edgeWearColor: string;
    edgeWearMetallic: string;
    edgeWearRoughness: string;
    cavityDirtSection: string;
    cavityDirtAmount: string;
    cavityDirtColor: string;
    cavityDirtRoughness: string;
    mossSection: string;
    mossAmount: string;
    mossColor: string;
    mossHeightBias: string;
    wetnessSection: string;
    wetnessAmount: string;
    wetnessLevel: string;
    wetnessPorosity: string;
    scratchSection: string;
    scratchAmount: string;
    scratchAngle: string;
    scratchScale: string;
    microDetailSection: string;
    microDetailStrength: string;
    microDetailScale: string;
    meshSmartSection: string;
    useMeshGeometry: string;
    meshCurvatureWeight: string;
    meshUpMossWeight: string;
    meshBaseDirtWeight: string;
    meshSmartEmptyHint: string;
    meshSmartLoadBtn: string;
    resetHint: string;
  };
  maps: {
    source: string;
    albedo: string;
    normal: string;
    height: string;
    roughness: string;
    metallic: string;
    ao: string;
    curvature: string;
    orm: string;
    ormHint: string;
    emissive: string;
  };
  viewport: {
    mesh: string;
    sphere: string;
    box: string;
    plane: string;
    cylinder: string;
    torusKnot: string;
    rope: string;
    customMesh: string;
    loadMesh: string;
    clearMesh: string;
    meshAutoAdapt: string;
    meshStatsUvOk: string;
    meshStatsNoUv: string;
    meshTubularTag: string;
    meshVolumeTag: string;
    meshTriangles: string;
    environment: string;
    envStudio: string;
    envDaylight: string;
    envSunset: string;
    envDramatic: string;
    uvRepeat: string;
    uvRepeatU: string;
    uvRepeatV: string;
    uvRotation: string;
    displacement: string;
    lightRotation: string;
    autoRotate: string;
    resetCamera: string;
    tileCheck: string;
    seamGuide: string;
    zoomFit: string;
    downloadMap: string;
    loadHdri: string;
    clearHdri: string;
    showHdriBg: string;
    exposure: string;
    hdriLoading: string;
  };
  exportModal: {
    title: string;
    subtitle: string;
    materialName: string;
    sanitizedId: string;
    resolution: string;
    format: string;
    height16Bit: string;
    height16BitHint: string;
    height16BitWebpNote: string;
    normalConvention: string;
    godotUseOrm: string;
    godotUseOrmHint: string;
    blenderSettingsTitle: string;
    blenderProjection: string;
    projBox: string;
    projCylindrical: string;
    projUv: string;
    projBoxHint: string;
    projCylindricalHint: string;
    projUvHint: string;
    blenderAxis: string;
    blenderScaleMeters: string;
    blenderBoxBlend: string;
    blenderAntiTile: string;
    blenderAntiTileHint: string;
    uvScaleU: string;
    uvScaleV: string;
    uvRotationDeg: string;
    uvRotationGodotHint: string;
    blenderTwist: string;
    materialSheen: string;
    materialSheenHint: string;
    blenderAutoFitMesh: string;
    blenderAutoFitMeshHint: string;
    blenderMeshMasking: string;
    blenderMeshMaskingHint: string;
    glbCustomMeshNote: string;
    includedMaps: string;
    actionsTitle: string;
    exporting: string;
    allTitle: string;
    allDesc: string;
    godotTitle: string;
    godotDesc: string;
    blenderTitle: string;
    blenderDesc: string;
    glbTitle: string;
    glbDesc: string;
    pbrTitle: string;
    pbrDesc: string;
    close: string;
  };
  toasts: {
    imageLoaded: string;
    presetApplied: string;
    presetSaved: string;
    presetImported: string;
    presetImportError: string;
    exportSuccess: string;
    exportError: string;
    invalidImage: string;
    aiDepthDone: string;
    aiDepthError: string;
    gpuFallback: string;
    regionApplied: string;
    regionReset: string;
    hdriLoaded: string;
    hdriError: string;
    meshLoaded: string;
    meshError: string;
    meshAdapted: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationDict> = {
  es: {
    app: {
      name: 'Inteligenterials',
      subtitle: 'Estudio PBR Inteligente',
      uploadImage: 'Cargar Imagen',
      samples: 'Ejemplos',
      exportBtn: 'Exportar',
      undo: 'Deshacer',
      redo: 'Rehacer',
      resetAll: 'Restablecer',
      computing: 'Calculando',
      resolution: 'Resolución',
      view3d: '3D',
      viewSplit: 'Dividido',
      view2d: 'Grilla 2D',
      pasteHint: 'También puedes arrastrar o pegar (Ctrl+V) una imagen',
      engineGpu: 'GPU WebGL2',
      engineCpu: 'CPU Worker',
      engineTooltip: 'Alternar motor de render PBR entre WebGL2 GPU (2K/4K) y CPU Worker',
    },
    samples: {
      brick: 'Ladrillo Rojo',
      rustedSteel: 'Acero Oxidado',
      oakWood: 'Tablones de Roble',
      cobblestone: 'Adoquín de Piedra',
    },
    left: {
      sourceImage: 'Imagen Fuente',
      dropHere: 'Arrastra una imagen aquí',
      dropHint: 'PNG, JPG o WebP · o Ctrl+V',
      quickSeamless: 'Sin Costuras (Tileable)',
      presetsTitle: 'Presets Inteligentes',
      customPresetsTitle: 'Mis Presets',
      savePreset: 'Guardar',
      importPreset: 'Importar',
      exportPreset: 'JSON',
      presetNamePrompt: 'Nombre del nuevo preset:',
      noCustomPresets: 'Guarda tus ajustes como preset reutilizable.',
      mapsTitle: 'Mapas Generados',
      clickToInspect: 'Clic para inspeccionar',
      customBadge: 'Propio',
      aiDepthTitle: 'Altura por IA (Depth Anything V2)',
      aiDepthBtn: 'Estimar Altura con IA',
      aiDepthRecompute: 'Recalcular IA',
      aiDepthClear: 'Quitar',
      aiDepthLoading: 'Cargando modelo ONNX',
      aiDepthRunning: 'Infiriendo profundidad...',
      aiDepthReady: 'Altura IA activa',
      aiDepthHint: 'Separa relieve real de colores oscuros o sombras (se descarga 1 vez en caché).',
      aiDepthStaleHint: 'Cambiaste Seamless u orientación: pulsa Recalcular IA para realinear.',
      cropMaskBtn: 'Recortar / Enmascarar',
      regionActiveBadge: 'Región activa',
      resetRegionBtn: 'Imagen original',
    },
    maskModal: {
      title: 'Editor de Región y Máscara',
      subtitle: 'Aísla un sector de un PNG múltiple o atlas, o pinta una máscara libre para generar un material limpio.',
      toolRect: 'Rectángulo',
      toolBrush: 'Pincel',
      toolEraser: 'Borrador',
      toolPolygon: 'Polígono',
      toolPan: 'Mover',
      lockSquare: 'Cuadrado 1:1',
      rotation: 'Rotación',
      brushSize: 'Tamaño Pincel',
      feather: 'Suavizado Borde',
      invertMask: 'Invertir Máscara',
      clearMask: 'Limpiar Máscara',
      closePolygon: 'Cerrar Polígono',
      polygonHint: 'Haz clic para añadir vértices; doble clic o pulsa Cerrar para rellenar el área.',
      outputModeTitle: 'Modo de Salida PBR',
      modeFill: 'Material Continuo (Relleno Inteligente)',
      modeFillDesc: 'Rellena las zonas fuera de la máscara muestreando el interior para crear una textura PBR completa y tileable.',
      modeAlpha: 'Recorte con Transparencia (Alpha Cutout)',
      modeAlphaDesc: 'Conserva la silueta exacta con transparencia real en 3D, Godot 4, Blender y GLB.',
      previewLabel: 'Vista previa extraída',
      apply: 'Aplicar Región',
      cancel: 'Cancelar',
      resetAll: 'Restablecer Todo',
      stripRepeat: 'Franja Tubular (Repetir lateral sin estirar)',
      stripRepeatDesc: 'Mantiene proporción 1:1 en recortes alargados repitiendo la tira en el eje estrecho para no deformar las Normales.',
    },
    presets: {
      standard: {
        name: 'Dieléctrico Base',
        desc: 'Equilibrado para superficies mate o satinadas',
      },
      brick: {
        name: 'Ladrillo / Mampostería',
        desc: 'Relieve marcado, AO profundo en juntas y suciedad sutil',
      },
      wood: {
        name: 'Madera Natural',
        desc: 'Vetas suaves, baja rugosidad en fibras y relieve orgánico',
      },
      brushedMetal: {
        name: 'Metal Cepillado',
        desc: 'Alta metalicidad, micro-grano fino y reflejos definidos',
      },
      rustedMetal: {
        name: 'Metal Oxidado Inteligente',
        desc: 'Separa acero metálico de óxido por croma + desgaste de bordes',
      },
      concrete: {
        name: 'Hormigón / Asfalto',
        desc: 'Micro-rugosidad alta, porosidad fina y tono neutralizado',
      },
      stone: {
        name: 'Piedra y Roca',
        desc: 'Volumen multi-escala, grietas marcadas y musgo opcional',
      },
      ceramic: {
        name: 'Cerámica / Azulejo',
        desc: 'Superficie pulida brillante con juntas opacas',
      },
      fabric: {
        name: 'Tela y Tejido',
        desc: 'Alta rugosidad difusa, micro-trama y sin brillo metálico',
      },
      leather: {
        name: 'Cuero Envejecido',
        desc: 'Pátina en arrugas, brillos suaves y desgaste en crestas',
      },
      rope: {
        name: 'Cuerda / Fibra Trenzada',
        desc: 'AO profundo entre cabos, rugosidad mate fibrosa y micro-hebras direccionales',
      },
    },
    tabs: {
      adapt: 'Adaptar',
      pbr: 'Mapas PBR',
      smart: 'Capa Inteligente',
    },
    params: {
      orientationSection: 'Orientación y Des-curvado Tubular',
      rotation90: 'Rotación Base (Pre-Normal)',
      rotationAngle: 'Ángulo Libre (Pre-Normal)',
      flipX: 'Voltear Horizontal (X)',
      flipY: 'Voltear Vertical (Y)',
      cylindricalUnwrap: 'Des-curvado Cilíndrico',
      helicalShear: 'Empalme Helicoidal (Shear)',
      seamlessSection: 'Repetición Sin Costuras (Tileable)',
      seamlessEnabled: 'Activar Tileable',
      seamlessMode: 'Algoritmo de Unión',
      seamlessAxis: 'Ejes Tileable',
      axisXY: 'XY (2D)',
      axisY: 'Solo Y',
      axisX: 'Solo X',
      modeQuilting: 'Corte Mín. Error',
      modeCrossfade: 'Crossfade',
      modeMirror: 'Espejo 2×2',
      seamlessBlend: 'Suavizado de Borde',
      delightSection: 'Delighting (Eliminar Sombras)',
      delightStrength: 'Intensidad Delight',
      delightRadius: 'Radio de Luz',
      colorSection: 'Corrección de Color Albedo',
      hue: 'Matiz (Hue)',
      saturation: 'Saturación',
      brightness: 'Brillo',
      contrast: 'Contraste',
      tintColor: 'Color de Tinte',
      tintStrength: 'Fuerza de Tinte',
      heightSection: 'Mapa de Altura (Height)',
      heightSource: 'Canal Fuente',
      srcLuminance: 'Luminancia',
      srcRed: 'Canal Rojo',
      srcGreen: 'Canal Verde',
      srcBlue: 'Canal Azul',
      srcSaturation: 'Saturación',
      invert: 'Invertir',
      blur: 'Suavizado',
      detailBalance: 'Balance Detalle / Forma',
      aiDepthBlend: 'Mezcla Profundidad IA',
      aiDetailPreserve: 'Micro-Detalle Luminancia',
      aiFlatness: 'Nivelación Perspectiva IA',
      normalSection: 'Mapa Normal Multi-Escala',
      strength: 'Fuerza / Profundidad',
      detailSharpness: 'Micro-Detalles',
      mediumWeight: 'Frecuencia Media',
      largeWeight: 'Volumen Macro',
      normalFormat: 'Convención Eje Y',
      invertX: 'Invertir Eje X',
      aoSection: 'Oclusión Ambiental (AO)',
      intensity: 'Intensidad',
      radius: 'Radio',
      albedoBake: 'Hornear AO en Albedo',
      roughnessSection: 'Rugosidad (Roughness)',
      baseMin: 'Rugosidad Mínima',
      baseMax: 'Rugosidad Máxima',
      varianceBoost: 'Variación Micro-Relieve',
      cavityRoughness: 'Rugosidad en Cavidades',
      metallicSection: 'Metalicidad Inteligente',
      metallicMode: 'Detección de Metal',
      modeUniform: 'Uniforme',
      modeLuminance: 'Por Luminancia',
      modeChromaSplit: 'Croma (Metal vs Óxido)',
      baseValue: 'Nivel Metálico',
      threshold: 'Umbral',
      softness: 'Transición',
      rustDesaturation: 'Aislamiento Óxido / Pintura',
      emissiveSection: 'Emisivo / Brillo (Glow)',
      emissiveEnabled: 'Activar Mapa Emisivo',
      emissiveMode: 'Método de Extracción',
      modeColorKey: 'Color Clave (Key)',
      targetColor: 'Color Objetivo',
      colorTolerance: 'Tolerancia de Color',
      useSourceColor: 'Conservar Color Original',
      emissiveTint: 'Color de Emisión',
      emissiveIntensity: 'Intensidad Emisiva',
      edgeWearSection: 'Desgaste de Bordes (Edge Wear)',
      edgeWearAmount: 'Cantidad de Desgaste',
      edgeWearColor: 'Color de Aristas',
      edgeWearMetallic: 'Metalicidad de Borde',
      edgeWearRoughness: 'Rugosidad de Borde',
      cavityDirtSection: 'Suciedad en Cavidades',
      cavityDirtAmount: 'Cantidad de Suciedad',
      cavityDirtColor: 'Color de Suciedad',
      cavityDirtRoughness: 'Rugosidad de Suciedad',
      mossSection: 'Musgo / Intemperie Orgánica',
      mossAmount: 'Cantidad de Musgo',
      mossColor: 'Color de Musgo',
      mossHeightBias: 'Preferencia por Huecos',
      wetnessSection: 'Humedad y Charcos (Wetness)',
      wetnessAmount: 'Nivel de Humedad',
      wetnessLevel: 'Altura de Charcos',
      wetnessPorosity: 'Oscurecimiento Poroso',
      scratchSection: 'Rayaduras / Cepillado Anisotrópico',
      scratchAmount: 'Intensidad de Rayas',
      scratchAngle: 'Ángulo Direccional',
      scratchScale: 'Densidad / Escala',
      microDetailSection: 'Micro-Grano Procedural',
      microDetailStrength: 'Intensidad de Grano',
      microDetailScale: 'Escala de Frecuencia',
      meshSmartSection: 'Capa Inteligente según Mesh (UV Bake)',
      useMeshGeometry: 'Usar Geometría Real de Mesh',
      meshCurvatureWeight: 'Aristas Mesh -> Desgaste',
      meshUpMossWeight: 'Caras Superiores -> Musgo',
      meshBaseDirtWeight: 'Base / Altura -> Suciedad y Charcos',
      meshSmartEmptyHint: 'Carga un modelo .glb / .obj con UVs en el visor 3D para hornear sus aristas, dirección superior y altura real.',
      meshSmartLoadBtn: 'Cargar Mesh 3D',
      resetHint: 'Doble clic en un deslizador para restablecer su valor',
    },
    maps: {
      source: 'Fuente',
      albedo: 'Albedo',
      normal: 'Normal',
      height: 'Height',
      roughness: 'Roughness',
      metallic: 'Metallic',
      ao: 'AO',
      curvature: 'Curvatura',
      orm: 'ORM (R:AO G:Rgh B:Met)',
      ormHint: 'Empaquetado estándar Godot / Unreal',
      emissive: 'Emisivo',
    },
    viewport: {
      mesh: 'Geometría',
      sphere: 'Esfera',
      box: 'Cubo Biselado',
      plane: 'Plano',
      cylinder: 'Cilindro',
      torusKnot: 'Nudo Toroidal',
      rope: 'Cuerda',
      customMesh: 'Tu Mesh',
      loadMesh: 'Mesh .glb/.obj',
      clearMesh: 'Quitar mesh personalizada',
      meshAutoAdapt: 'Auto-Adaptar a Mesh',
      meshStatsUvOk: 'UVs válidas',
      meshStatsNoUv: 'Sin UVs',
      meshTubularTag: 'Tubular / Alargada',
      meshVolumeTag: 'Volumen',
      meshTriangles: 'triángulos',
      environment: 'Iluminación',
      envStudio: 'Estudio Neutro',
      envDaylight: 'Luz de Día',
      envSunset: 'Atardecer Cálido',
      envDramatic: 'Dramático',
      uvRepeat: 'Repetición UV',
      uvRepeatU: 'U',
      uvRepeatV: 'V',
      uvRotation: 'Rot. UV',
      displacement: 'Desplazamiento',
      lightRotation: 'Rotación Luz',
      autoRotate: 'Auto-Rotar',
      resetCamera: 'Centrar Cámara',
      tileCheck: 'Verificar Tile 2×2',
      seamGuide: 'Guía de Costura',
      zoomFit: 'Ajustar',
      downloadMap: 'Descargar Mapa',
      loadHdri: 'HDRI',
      clearHdri: 'Quitar HDRI personalizado',
      showHdriBg: 'Mostrar fondo HDRI',
      exposure: 'Exposición',
      hdriLoading: 'Cargando HDRI...',
    },
    exportModal: {
      title: 'Exportar Material PBR',
      subtitle: 'Genera paquetes listos para Godot 4, Blender, Unreal, Unity o web 3D.',
      materialName: 'Nombre del Material',
      sanitizedId: 'Identificador de archivo',
      resolution: 'Resolución de Exportación',
      format: 'Formato de Texturas',
      height16Bit: 'Heightmap PNG de 16 bits (Alta precisión)',
      height16BitHint: '65,536 niveles para desplazamiento limpio sin escalonamiento en Blender y Godot 4.',
      height16BitWebpNote: 'Cambia el formato de texturas a PNG para activar exportación de 16 bits.',
      normalConvention: 'Formato de Normal Map',
      godotUseOrm: 'Usar mapa ORM empaquetado en Godot (.tres)',
      godotUseOrmHint: 'Reduce memoria VRAM combinando AO (R), Roughness (G) y Metallic (B).',
      blenderSettingsTitle: 'Mapeo Inteligente en Blender (Adaptación al Objeto)',
      blenderProjection: 'Proyección de Coordenadas',
      projBox: 'Triplanar / Box',
      projCylindrical: 'Cilíndrico (Eje)',
      projUv: 'UV Clásico',
      projBoxHint: 'Usa Object Space + Box Projection + Bump (sin costuras ni UVs requeridas; escala física uniforme).',
      projCylindricalHint: 'Usa Object Space con eje longitudinal (Z/Y/X) y mapeo radial atan2 (ideal troncos, columnas, cables).',
      projUvHint: 'Usa el mapa UV del modelo con Normal Map en Tangent Space y desplazamiento.',
      blenderAxis: 'Eje Longitudinal',
      blenderScaleMeters: 'Tamaño Físico (m/tile)',
      blenderBoxBlend: 'Suavizado Box Blend',
      blenderAntiTile: 'Anti-Tiling Macro (Object Noise)',
      blenderAntiTileHint: 'Modula sutilmente Albedo y Roughness en Object Space para romper repeticiones en grandes superficies.',
      uvScaleU: 'Repetición Radial (U)',
      uvScaleV: 'Repetición Longitudinal (V)',
      uvRotationDeg: 'Rotación UV (No destructiva)',
      uvRotationGodotHint: 'En Godot 4 se incluirá un .gdshader listo para rotar UVs sin pérdida; para StandardMaterial3D usa Rotación Pre-Normal en Adaptar.',
      blenderTwist: 'Torsión Helicoidal (Twist)',
      materialSheen: 'Brillo de Fibras / Pelusa (Sheen)',
      materialSheenHint: 'Añade reflejo rasante tipo tela o cuerda de cáñamo en Blender y Godot.',
      blenderAutoFitMesh: 'Auto-Ajustar a Objeto Activo (Blender)',
      blenderAutoFitMeshHint: 'Mide obj.dimensions al ejecutar el script y configura eje dominante y repetición UV automáticamente.',
      blenderMeshMasking: 'Máscaras por Geometría (Pointiness & Normal.Z)',
      blenderMeshMaskingHint: 'Usa las aristas y caras superiores reales de la mesh de Blender para modular desgaste y rugosidad.',
      glbCustomMeshNote: 'Se exportará directamente sobre tu mesh personalizada cargada.',
      includedMaps: 'Mapas a Incluir en el Paquete',
      actionsTitle: 'Selecciona un Formato de Salida',
      exporting: 'Renderizando mapas en alta resolución...',
      allTitle: 'Paquete Completo de Estudio (.zip)',
      allDesc: 'Incluye todas las texturas + ORM + Godot .tres + Blender .py + modelo .glb',
      godotTitle: 'Godot 4 StandardMaterial3D (.zip)',
      godotDesc: 'Archivo .tres configurado (format=3) + texturas listas para arrastrar a res://',
      blenderTitle: 'Blender Principled BSDF (.zip)',
      blenderDesc: 'Script Python (.py) que construye y conecta todos los nodos automáticamente',
      glbTitle: 'Material Universal 3D (.glb)',
      glbDesc: 'Archivo binario glTF 2.0 con mapas PBR embebidos (Blender, Godot, Three.js)',
      pbrTitle: 'Pack de Texturas PBR (.zip)',
      pbrDesc: 'Mapas individuales limpios + ORM + metadatos JSON',
      close: 'Cerrar',
    },
    toasts: {
      imageLoaded: 'Imagen cargada correctamente',
      presetApplied: 'Preset aplicado',
      presetSaved: 'Preset personalizado guardado',
      presetImported: 'Preset importado correctamente',
      presetImportError: 'Archivo JSON de preset inválido',
      exportSuccess: 'Exportación completada',
      exportError: 'Error al exportar el material',
      invalidImage: 'El archivo seleccionado no es una imagen válida',
      aiDepthDone: 'Mapa de profundidad IA aplicado al relieve',
      aiDepthError: 'No se pudo ejecutar la estimación de profundidad por IA',
      gpuFallback: 'WebGL2 GPU no disponible para esta operación; usando CPU Worker',
      regionApplied: 'Región / máscara aplicada como fuente',
      regionReset: 'Imagen original restaurada',
      hdriLoaded: 'HDRI personalizado cargado en el visor 3D',
      hdriError: 'No se pudo cargar el archivo .hdr / .exr',
      meshLoaded: 'Mesh 3D cargada y analizada correctamente',
      meshError: 'No se pudo leer el archivo .glb / .gltf / .obj',
      meshAdapted: 'Repetición UV y ejes adaptados a las proporciones de la mesh',
    },
  },
  en: {
    app: {
      name: 'Inteligenterials',
      subtitle: 'Smart PBR Material Studio',
      uploadImage: 'Load Image',
      samples: 'Samples',
      exportBtn: 'Export',
      undo: 'Undo',
      redo: 'Redo',
      resetAll: 'Reset',
      computing: 'Computing',
      resolution: 'Resolution',
      view3d: '3D',
      viewSplit: 'Split',
      view2d: '2D Grid',
      pasteHint: 'You can also drag & drop or paste (Ctrl+V) an image',
      engineGpu: 'WebGL2 GPU',
      engineCpu: 'CPU Worker',
      engineTooltip: 'Switch PBR compute engine between WebGL2 GPU (2K/4K) and CPU Worker',
    },
    samples: {
      brick: 'Red Brick Wall',
      rustedSteel: 'Rusted Steel Plate',
      oakWood: 'Oak Wood Planks',
      cobblestone: 'Stone Cobblestone',
    },
    left: {
      sourceImage: 'Source Image',
      dropHere: 'Drop an image here',
      dropHint: 'PNG, JPG or WebP · or Ctrl+V',
      quickSeamless: 'Seamless (Tileable)',
      presetsTitle: 'Smart Presets',
      customPresetsTitle: 'My Presets',
      savePreset: 'Save',
      importPreset: 'Import',
      exportPreset: 'JSON',
      presetNamePrompt: 'New preset name:',
      noCustomPresets: 'Save your current tweaks as a reusable preset.',
      mapsTitle: 'Generated Maps',
      clickToInspect: 'Click to inspect',
      customBadge: 'Custom',
      aiDepthTitle: 'AI Height (Depth Anything V2)',
      aiDepthBtn: 'Estimate Height with AI',
      aiDepthRecompute: 'Recompute AI',
      aiDepthClear: 'Clear',
      aiDepthLoading: 'Loading ONNX model',
      aiDepthRunning: 'Estimating depth...',
      aiDepthReady: 'AI Height active',
      aiDepthHint: 'Separates real geometry relief from dark pigments/shadows (cached locally once).',
      aiDepthStaleHint: 'Seamless or orientation changed: click Recompute AI to realign.',
      cropMaskBtn: 'Crop / Mask Region',
      regionActiveBadge: 'Region active',
      resetRegionBtn: 'Reset to full',
    },
    maskModal: {
      title: 'Region & Mask Editor',
      subtitle: 'Isolate a sector from a texture atlas or multi-image PNG, or paint a freeform mask.',
      toolRect: 'Rectangle',
      toolBrush: 'Brush',
      toolEraser: 'Eraser',
      toolPolygon: 'Polygon',
      toolPan: 'Pan',
      lockSquare: '1:1 Square',
      rotation: 'Rotation',
      brushSize: 'Brush Size',
      feather: 'Edge Feather',
      invertMask: 'Invert Mask',
      clearMask: 'Clear Mask',
      closePolygon: 'Close Polygon',
      polygonHint: 'Click to place vertices; double-click or press Close to fill the mask area.',
      outputModeTitle: 'PBR Output Mode',
      modeFill: 'Continuous Material (Smart Patch Fill)',
      modeFillDesc: 'Fills exterior regions using valid interior patches to produce a full, seamlessly tileable PBR texture.',
      modeAlpha: 'Alpha Cutout (Transparency)',
      modeAlphaDesc: 'Keeps the exact masked silhouette with real transparency in 3D, Godot 4, Blender, and GLB.',
      previewLabel: 'Extracted Preview',
      apply: 'Apply Region',
      cancel: 'Cancel',
      resetAll: 'Reset All',
      stripRepeat: 'Tubular Strip (Tile narrow axis without stretching)',
      stripRepeatDesc: 'Preserves 1:1 pixel aspect on elongated crops by tiling the strip laterally so Normals stay undistorted.',
    },
    presets: {
      standard: {
        name: 'Standard Dielectric',
        desc: 'Balanced starting point for matte or satin surfaces',
      },
      brick: {
        name: 'Brick & Masonry',
        desc: 'Pronounced mortar relief, deep AO and subtle dirt',
      },
      wood: {
        name: 'Natural Wood',
        desc: 'Smooth wood fibers, organic grain and satin specular',
      },
      brushedMetal: {
        name: 'Brushed Metal',
        desc: 'High metallic response, fine micro-grain and crisp highlights',
      },
      rustedMetal: {
        name: 'Smart Rusted Metal',
        desc: 'Chroma-splits bare metal from oxide + metallic edge wear',
      },
      concrete: {
        name: 'Concrete & Asphalt',
        desc: 'High micro-roughness, porous grain and neutral delighting',
      },
      stone: {
        name: 'Stone & Rock',
        desc: 'Multi-scale volume, deep crevices and optional moss',
      },
      ceramic: {
        name: 'Ceramic & Tiles',
        desc: 'Glossy glazed surface with matte grout lines',
      },
      fabric: {
        name: 'Fabric & Cloth',
        desc: 'High diffuse roughness, fine weave and zero metallic',
      },
      leather: {
        name: 'Aged Leather',
        desc: 'Crease patina, soft sheen and subtle ridge wear',
      },
      rope: {
        name: 'Rope & Braided Fiber',
        desc: 'Deep strand AO, matte fiber roughness and directional micro-threads',
      },
    },
    tabs: {
      adapt: 'Adapt',
      pbr: 'PBR Maps',
      smart: 'Smart Layer',
    },
    params: {
      orientationSection: 'Orientation & Tubular Unwrap',
      rotation90: 'Base Rotation (Pre-Normal)',
      rotationAngle: 'Free Angle (Pre-Normal)',
      flipX: 'Flip Horizontal (X)',
      flipY: 'Flip Vertical (Y)',
      cylindricalUnwrap: 'Cylindrical Unwrap',
      helicalShear: 'Helical Strand Shear',
      seamlessSection: 'Seamless Tiling',
      seamlessEnabled: 'Enable Tileable',
      seamlessMode: 'Blending Mode',
      seamlessAxis: 'Tile Axes',
      axisXY: 'XY (2D)',
      axisY: 'Y Only',
      axisX: 'X Only',
      modeQuilting: 'Min-Error Cut',
      modeCrossfade: 'Crossfade',
      modeMirror: '2×2 Mirror',
      seamlessBlend: 'Edge Blend Width',
      delightSection: 'Delighting (Shadow Removal)',
      delightStrength: 'Delight Strength',
      delightRadius: 'Light Radius',
      colorSection: 'Albedo Color Grading',
      hue: 'Hue',
      saturation: 'Saturation',
      brightness: 'Brightness',
      contrast: 'Contrast',
      tintColor: 'Tint Color',
      tintStrength: 'Tint Strength',
      heightSection: 'Height Map',
      heightSource: 'Source Channel',
      srcLuminance: 'Luminance',
      srcRed: 'Red Channel',
      srcGreen: 'Green Channel',
      srcBlue: 'Blue Channel',
      srcSaturation: 'Saturation',
      invert: 'Invert',
      blur: 'Smoothing',
      detailBalance: 'Detail / Shape Balance',
      aiDepthBlend: 'AI Depth Blend',
      aiDetailPreserve: 'Preserve Fine Detail',
      aiFlatness: 'AI Perspective Leveling',
      normalSection: 'Multi-Scale Normal Map',
      strength: 'Strength / Depth',
      detailSharpness: 'Micro-Details',
      mediumWeight: 'Medium Frequency',
      largeWeight: 'Large Volume',
      normalFormat: 'Y-Axis Convention',
      invertX: 'Invert X Axis',
      aoSection: 'Ambient Occlusion (AO)',
      intensity: 'Intensity',
      radius: 'Radius',
      albedoBake: 'Bake AO into Albedo',
      roughnessSection: 'Roughness',
      baseMin: 'Min Roughness',
      baseMax: 'Max Roughness',
      varianceBoost: 'Micro-Relief Variance',
      cavityRoughness: 'Cavity Roughness',
      metallicSection: 'Smart Metallic',
      metallicMode: 'Metal Detection',
      modeUniform: 'Uniform',
      modeLuminance: 'Luminance Mask',
      modeChromaSplit: 'Chroma (Metal vs Rust)',
      baseValue: 'Metallic Level',
      threshold: 'Threshold',
      softness: 'Falloff Softness',
      rustDesaturation: 'Oxide / Paint Isolation',
      emissiveSection: 'Emissive / Glow',
      emissiveEnabled: 'Enable Emissive Map',
      emissiveMode: 'Extraction Method',
      modeColorKey: 'Target Color Key',
      targetColor: 'Target Color',
      colorTolerance: 'Color Tolerance',
      useSourceColor: 'Preserve Source Color',
      emissiveTint: 'Emission Tint Color',
      emissiveIntensity: 'Emission Strength',
      edgeWearSection: 'Edge Wear',
      edgeWearAmount: 'Wear Amount',
      edgeWearColor: 'Edge Color',
      edgeWearMetallic: 'Edge Metallic',
      edgeWearRoughness: 'Edge Roughness',
      cavityDirtSection: 'Cavity Dirt',
      cavityDirtAmount: 'Dirt Amount',
      cavityDirtColor: 'Dirt Color',
      cavityDirtRoughness: 'Dirt Roughness',
      mossSection: 'Moss / Organic Weathering',
      mossAmount: 'Moss Amount',
      mossColor: 'Moss Color',
      mossHeightBias: 'Crevice Bias',
      wetnessSection: 'Wetness & Puddles',
      wetnessAmount: 'Wetness Amount',
      wetnessLevel: 'Puddle Height Level',
      wetnessPorosity: 'Porosity Darkening',
      scratchSection: 'Scratches / Anisotropic Brush',
      scratchAmount: 'Scratch Amount',
      scratchAngle: 'Direction Angle',
      scratchScale: 'Frequency Scale',
      microDetailSection: 'Procedural Micro-Grain',
      microDetailStrength: 'Grain Strength',
      microDetailScale: 'Frequency Scale',
      meshSmartSection: 'Mesh-Aware Smart Layers (UV Bake)',
      useMeshGeometry: 'Drive Layers from Loaded Mesh',
      meshCurvatureWeight: 'Mesh Bevels -> Edge Wear',
      meshUpMossWeight: 'Upward Faces -> Moss',
      meshBaseDirtWeight: 'Mesh Base Height -> Dirt & Puddles',
      meshSmartEmptyHint: 'Load a .glb / .obj model with UVs in the 3D viewport to bake real edges, upward faces, and vertical height.',
      meshSmartLoadBtn: 'Load 3D Mesh',
      resetHint: 'Double-click any slider to reset to default',
    },
    maps: {
      source: 'Source',
      albedo: 'Albedo',
      normal: 'Normal',
      height: 'Height',
      roughness: 'Roughness',
      metallic: 'Metallic',
      ao: 'AO',
      curvature: 'Curvature',
      orm: 'ORM (R:AO G:Rgh B:Met)',
      ormHint: 'Standard Godot / Unreal packed texture',
      emissive: 'Emissive',
    },
    viewport: {
      mesh: 'Geometry',
      sphere: 'Sphere',
      box: 'Rounded Box',
      plane: 'Plane',
      cylinder: 'Cylinder',
      torusKnot: 'Torus Knot',
      rope: 'Rope',
      customMesh: 'Custom Mesh',
      loadMesh: 'Mesh .glb/.obj',
      clearMesh: 'Remove custom mesh',
      meshAutoAdapt: 'Auto-Adapt to Mesh',
      meshStatsUvOk: 'UVs OK',
      meshStatsNoUv: 'No UVs',
      meshTubularTag: 'Tubular / Elongated',
      meshVolumeTag: 'Volume',
      meshTriangles: 'triangles',
      environment: 'Environment',
      envStudio: 'Neutral Studio',
      envDaylight: 'Daylight',
      envSunset: 'Warm Sunset',
      envDramatic: 'Dramatic Rim',
      uvRepeat: 'UV Repeat',
      uvRepeatU: 'U',
      uvRepeatV: 'V',
      uvRotation: 'UV Rot',
      displacement: 'Displacement',
      lightRotation: 'Light Rotation',
      autoRotate: 'Auto-Rotate',
      resetCamera: 'Reset Camera',
      tileCheck: '2×2 Tile Check',
      seamGuide: 'Seam Guide',
      zoomFit: 'Fit',
      downloadMap: 'Download Map',
      loadHdri: 'HDRI',
      clearHdri: 'Remove custom HDRI',
      showHdriBg: 'Show HDRI background',
      exposure: 'Exposure',
      hdriLoading: 'Loading HDRI...',
    },
    exportModal: {
      title: 'Export PBR Material',
      subtitle: 'Generate ready-to-use packages for Godot 4, Blender, Unreal, Unity, or Web 3D.',
      materialName: 'Material Name',
      sanitizedId: 'Safe file identifier',
      resolution: 'Export Resolution',
      format: 'Texture Format',
      height16Bit: '16-bit PNG Heightmap (High precision)',
      height16BitHint: '65,536 levels for smooth Blender Cycles displacement & Godot 4 Deep Parallax without banding.',
      height16BitWebpNote: 'Switch texture format to PNG to enable 16-bit heightmap export.',
      normalConvention: 'Normal Map Format',
      godotUseOrm: 'Use packed ORM texture in Godot (.tres)',
      godotUseOrmHint: 'Saves VRAM by packing AO (R), Roughness (G), and Metallic (B).',
      blenderSettingsTitle: 'Blender Smart Mapping (Object Adaptation)',
      blenderProjection: 'Coordinate Projection',
      projBox: 'Triplanar / Box',
      projCylindrical: 'Cylindrical (Axis)',
      projUv: 'Classic UV',
      projBoxHint: 'Uses Object Space + Box Projection + Height Bump (zero seams, no UV unwrap needed, real-world scale).',
      projCylindricalHint: 'Uses Object Space longitudinal axis (Z/Y/X) + atan2 radial wrap (ideal for trunks, pillars, pipes).',
      projUvHint: 'Uses mesh UV coordinates with Tangent Space Normal Map and Displacement.',
      blenderAxis: 'Longitudinal Axis',
      blenderScaleMeters: 'Real-World Size (m/tile)',
      blenderBoxBlend: 'Box Projection Blend',
      blenderAntiTile: 'Macro Anti-Tiling (Object Noise)',
      blenderAntiTileHint: 'Subtly varies Albedo and Roughness in Object Space to break visible repetition on large surfaces.',
      uvScaleU: 'Radial Repeat (U)',
      uvScaleV: 'Length Repeat (V)',
      uvRotationDeg: 'UV Rotation (Non-destructive)',
      uvRotationGodotHint: 'Godot 4 export will include a ready-to-use .gdshader for lossless UV rotation; for StandardMaterial3D use Pre-Normal rotation in Adapt.',
      blenderTwist: 'Helical Twist',
      materialSheen: 'Fiber Sheen / Fuzz',
      materialSheenHint: 'Adds grazing-angle fiber sheen for rope, cloth, and hemp in Blender & Godot.',
      blenderAutoFitMesh: 'Auto-Fit to Active Mesh on Run',
      blenderAutoFitMeshHint: 'Reads obj.dimensions in Blender when executing the script to adapt axis and UV scale automatically.',
      blenderMeshMasking: 'Real Geometry Masks (Pointiness & Normal.Z)',
      blenderMeshMaskingHint: 'Uses Blender mesh bevels and upward normals to subtly modulate edge brightness and top roughness.',
      glbCustomMeshNote: 'Will export directly onto your loaded custom mesh.',
      includedMaps: 'Maps Included in Bundle',
      actionsTitle: 'Choose an Output Bundle',
      exporting: 'Rendering high-resolution maps...',
      allTitle: 'Complete Studio Bundle (.zip)',
      allDesc: 'Includes all textures + ORM + Godot .tres + Blender .py + .glb mesh',
      godotTitle: 'Godot 4 StandardMaterial3D (.zip)',
      godotDesc: 'Pre-configured .tres (format=3) + textures ready to drop into res://',
      blenderTitle: 'Blender Principled BSDF (.zip)',
      blenderDesc: 'Python script (.py) that builds and wires all shader nodes automatically',
      glbTitle: 'Universal 3D Material (.glb)',
      glbDesc: 'Binary glTF 2.0 file with embedded PBR maps (Blender, Godot, Three.js)',
      pbrTitle: 'Raw PBR Textures Pack (.zip)',
      pbrDesc: 'Clean individual textures + ORM + JSON metadata',
      close: 'Close',
    },
    toasts: {
      imageLoaded: 'Image loaded successfully',
      presetApplied: 'Preset applied',
      presetSaved: 'Custom preset saved',
      presetImported: 'Preset imported successfully',
      presetImportError: 'Invalid preset JSON file',
      exportSuccess: 'Export completed',
      exportError: 'Failed to export material',
      invalidImage: 'Selected file is not a valid image',
      aiDepthDone: 'AI depth map applied to height relief',
      aiDepthError: 'Failed to run browser AI depth estimation',
      gpuFallback: 'WebGL2 GPU unavailable for this step; falling back to CPU Worker',
      regionApplied: 'Region / mask applied as source',
      regionReset: 'Full original image restored',
      hdriLoaded: 'Custom HDRI loaded into 3D viewport',
      hdriError: 'Failed to load .hdr / .exr environment file',
      meshLoaded: '3D mesh loaded and analyzed',
      meshError: 'Failed to parse .glb / .gltf / .obj mesh file',
      meshAdapted: 'UV repeat and axes adapted to mesh proportions',
    },
  },
};
