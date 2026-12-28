import type {
  HairMeshAnchor,
  HairMeshCurve,
  HairMeshProfileModifier,
  HairMeshProject,
  HairMeshWall,
  Vec3,
} from './schema';

export function createEmptyHairMeshProject(): HairMeshProject {
  return {
    version: 1,
    id: 'custom_empty',
    name: 'Untitled HairMesh',
    headRef: 'blender_generic',
    headCenter: [0, 0.012, -0.008],
    scalpCap: {
      enabled: true,
      offset: 0.0014,
      frontCutY: 0.068,
      backCutY: -0.052,
      color: '#0e1422',
    },
    groups: [
      {
        id: 'locks',
        name: 'Main Locks',
        visible: true,
        color: '#151b2a',
        symmetryX: true,
        loopStep: 0.020,
        relaxIterations: 1,
        faceting: 0.08,
        weldThreshold: 0.0004,
      },
    ],
    anchors: [],
    curves: [],
    walls: [],
    profiles: [],
  };
}

function createBuilder() {
  const anchors: HairMeshAnchor[] = [];
  const curves: HairMeshCurve[] = [];
  const walls: HairMeshWall[] = [];
  const profiles: HairMeshProfileModifier[] = [];
  let aid = 0;

  const addAnchor = (prefix: string, pos: Vec3, smooth = 1): string => {
    const id = `${prefix}_${++aid}`;
    anchors.push({ id, pos, smooth });
    return id;
  };

  const addCurve = (
    id: string,
    groupId: string,
    anchorIds: string[],
    roundness = 1,
  ): HairMeshCurve => {
    const c: HairMeshCurve = {
      id,
      groupId,
      anchorIds,
      roundness,
      closed: false,
      isConnector: false,
    };
    curves.push(c);
    return c;
  };

  const addWall = (
    id: string,
    groupId: string,
    curveAId: string,
    curveBId: string,
    bulge: number,
    widthSegments = 3,
    endTaper = 0.25,
    flipNormal = false,
  ) => {
    walls.push({
      id,
      groupId,
      curveAId,
      curveBId,
      surface: {
        bulge,
        widthSegments,
        flipNormal,
        endTaper,
        spread: 0,
      },
      capEnds: false,
      lengthSegmentsOverride: 0,
    });
  };

  const addProfile = (mod: HairMeshProfileModifier) => {
    profiles.push(mod);
  };

  return { anchors, curves, walls, profiles, addAnchor, addCurve, addWall, addProfile };
}

/**
 * Shared seamless bob shell builder wrapping cleanly around the Blender CC0 head:
 * X in [-0.086, +0.086], Y in [-0.117, +0.117], Z in [-0.112, +0.112].
 * Uses ONE smooth apex (zero gap!) slightly flattened onto the skull curve so there is no tuft!
 */
function addSeamlessShell(
  b: ReturnType<typeof createBuilder>,
  groupId: string,
  hemY = -0.112,
  flareOut = 0.0,
) {
  const apex = b.addAnchor(`${groupId}_apex`, [0, 0.123, -0.008], 1);
  const spines: Array<{ id: string; pts: Vec3[] }> = [
    {
      id: `${groupId}_s0`,
      pts: [
        [0, 0.114, -0.068],
        [0, 0.056, -0.124],
        [0, -0.018, -0.130 - flareOut * 0.4],
        [0, -0.082, -0.106 - flareOut * 0.2],
        [0, hemY + 0.008, -0.072],
      ],
    },
    {
      id: `${groupId}_s1`,
      pts: [
        [0.042, 0.112, -0.060],
        [0.070, 0.054, -0.108],
        [0.080 + flareOut * 0.4, -0.018, -0.112 - flareOut * 0.2],
        [0.074 + flareOut * 0.2, -0.082, -0.088],
        [0.058, hemY + 0.006, -0.058],
      ],
    },
    {
      id: `${groupId}_s2`,
      pts: [
        [0.068, 0.106, -0.036],
        [0.098, 0.048, -0.068],
        [0.108 + flareOut * 0.6, -0.022, -0.070],
        [0.100 + flareOut * 0.4, -0.088, -0.048],
        [0.080, hemY + 0.002, -0.022],
      ],
    },
    {
      id: `${groupId}_s3`,
      pts: [
        [0.074, 0.102, 0.004],
        [0.104, 0.042, -0.012],
        [0.112 + flareOut * 0.6, -0.026, -0.010],
        [0.102 + flareOut * 0.4, -0.092, 0.006],
        [0.084, hemY, 0.024],
      ],
    },
    {
      id: `${groupId}_s4`,
      pts: [
        [0.066, 0.098, 0.044],
        [0.096, 0.040, 0.042],
        [0.100 + flareOut * 0.4, -0.026, 0.042],
        [0.090 + flareOut * 0.2, -0.090, 0.048],
        [0.074, hemY - 0.004, 0.058],
      ],
    },
    {
      id: `${groupId}_s5`,
      pts: [
        [0.056, 0.094, 0.068],
        [0.078, 0.038, 0.074],
        [0.084, -0.024, 0.070],
        [0.078, -0.084, 0.064],
        [0.064, hemY - 0.004, 0.062],
      ],
    },
  ];
  const ids: string[] = [];
  for (const s of spines) {
    ids.push(b.addCurve(s.id, groupId, [apex, ...s.pts.map((p) => b.addAnchor(s.id, p, 1))], 1).id);
  }
  for (let i = 0; i < ids.length - 1; i++) {
    b.addWall(`${groupId}_w${i}`, groupId, ids[i], ids[i + 1], 0.0038, 3, 0.22);
  }
  return apex;
}

/**
 * Adds a sleek layered fringe curtain across the forehead using wide overlapping
 * flat curves (smooth brows, subtle gentle tips — NO sawtooth triangles!).
 */
function addSmoothFringe(
  b: ReturnType<typeof createBuilder>,
  groupId: string,
  crownRoot: string,
  sweepRight = 0.0,
) {
  const s = sweepRight;
  const strips: Array<{ id: string; a: Vec3[]; b: Vec3[]; bulge: number }> = [
    // Continuous forehead veil (smooth gentle curved hem right above brow)
    {
      id: `${groupId}_veil_l`,
      a: [[-0.064, 0.096, 0.058], [-0.082, 0.048, 0.072], [-0.078, 0.012, 0.082]],
      b: [[-0.012 + s, 0.098, 0.086], [-0.016 + s * 1.4, 0.054, 0.100], [-0.018 + s * 1.6, 0.026, 0.096]],
      bulge: 0.0030,
    },
    {
      id: `${groupId}_veil_c`,
      a: [[-0.020 + s, 0.098, 0.086], [-0.022 + s * 1.4, 0.054, 0.102], [-0.020 + s * 1.6, 0.024, 0.098]],
      b: [[0.022 + s, 0.098, 0.086], [0.026 + s * 1.4, 0.054, 0.102], [0.026 + s * 1.6, 0.022, 0.098]],
      bulge: 0.0028,
    },
    {
      id: `${groupId}_veil_r`,
      a: [[0.016 + s, 0.098, 0.086], [0.022 + s * 1.4, 0.054, 0.100], [0.024 + s * 1.6, 0.024, 0.096]],
      b: [[0.066, 0.095, 0.058], [0.082, 0.048, 0.072], [0.078, 0.010, 0.082]],
      bulge: 0.0030,
    },
    // Outer soft cheek-framing curtain wisps (left + right, slightly longer)
    {
      id: `${groupId}_wisp_l`,
      a: [[-0.072, 0.094, 0.046], [-0.092, 0.042, 0.062], [-0.086, -0.020, 0.074]],
      b: [[-0.054, 0.095, 0.066], [-0.072, 0.046, 0.084], [-0.068, 0.002, 0.088]],
      bulge: 0.0032,
    },
    {
      id: `${groupId}_wisp_r`,
      a: [[0.054, 0.095, 0.066], [0.072, 0.046, 0.084], [0.068, 0.002, 0.088]],
      b: [[0.072, 0.094, 0.046], [0.092, 0.042, 0.062], [0.086, -0.020, 0.074]],
      bulge: 0.0032,
    },
  ];
  for (const st of strips) {
    const cA = b.addCurve(`${st.id}_a`, groupId, [crownRoot, ...st.a.map((p) => b.addAnchor(`${st.id}_a`, p, 1))]);
    const cB = b.addCurve(`${st.id}_b`, groupId, [crownRoot, ...st.b.map((p) => b.addAnchor(`${st.id}_b`, p, 1))]);
    b.addWall(`${st.id}_w`, groupId, cA.id, cB.id, st.bulge, 3, 0.28);
  }
}

/**
 * 1. Vesper Noir Bob (R10/R11) — lifted crown, softer tapered cheek-framing S-curves,
 *    and layered slender feathery asymmetrical swept locks over a smooth curved under-fringe
 *    veil seated cleanly on the scalp (viewer-right eye & brow stay legible).
 */
export function createVesperBobHairMeshProject(): HairMeshProject {
  const b = createBuilder();
  // Slightly softer flareOut keeps the bob shell from reading like a blunt solid cone
  const apex = addSeamlessShell(b, 'bob_shell', -0.106, 0.010);
  const apexAnchor = b.anchors.find((a) => a.id === apex);
  if (apexAnchor) {
    apexAnchor.pos = [0, 0.121, -0.012];
  }

  // Smoother curved under-fringe veil seated cleanly across forehead & temples
  const underFringe = [
    { a: [-0.068, 0.096, 0.064], mid: [-0.062, 0.052, 0.086], tip: [-0.052, 0.018, 0.084] },
    { a: [-0.036, 0.103, 0.082], mid: [-0.026, 0.054, 0.094], tip: [-0.016, 0.024, 0.091] },
    { a: [-0.002, 0.105, 0.086], mid: [0.008, 0.055, 0.096], tip: [0.020, 0.026, 0.092] },
    { a: [0.032, 0.103, 0.082], mid: [0.044, 0.053, 0.093], tip: [0.056, 0.022, 0.088] },
    { a: [0.060, 0.097, 0.070], mid: [0.072, 0.049, 0.084], tip: [0.078, 0.016, 0.078] },
  ] as Array<{ a: Vec3; mid: Vec3; tip: Vec3 }>;
  for (let i = 0; i < underFringe.length - 1; i++) {
    const s0 = underFringe[i];
    const s1 = underFringe[i + 1];
    const cA = b.addCurve(`ves_uf_${i}_a`, 'bob_bangs', [apex, b.addAnchor(`ufa_${i}`, s0.a, 1), b.addAnchor(`ufm_${i}`, s0.mid, 1), b.addAnchor(`uft_${i}`, s0.tip, 1)], 1);
    const cB = b.addCurve(`ves_uf_${i}_b`, 'bob_bangs', [apex, b.addAnchor(`ufb_${i}`, s1.a, 1), b.addAnchor(`ufn_${i}`, s1.mid, 1), b.addAnchor(`ufu_${i}`, s1.tip, 1)], 1);
    b.addWall(`ves_uf_${i}_w`, 'bob_bangs', cA.id, cB.id, 0.0024, 4, 0.42);
  }

  // Layered slender feathery asymmetrical swept locks (parted left-of-center; viewer-right eye/brow clear)
  const sweptLocks: Array<{ id: string; a: Vec3[]; b: Vec3[]; bulge: number; taper: number }> = [
    // Swept right curtain lock grazing outer temple (leaves viewer-right eye & brow open)
    {
      id: 'ves_sweep_r1',
      a: [[0.008, 0.106, 0.087], [0.038, 0.054, 0.099], [0.064, 0.014, 0.092], [0.075, -0.030, 0.079]],
      b: [[0.028, 0.103, 0.082], [0.058, 0.048, 0.093], [0.078, 0.006, 0.084], [0.083, -0.044, 0.070]],
      bulge: 0.0034,
      taper: 0.90,
    },
    // Slender inner feathered wisp arching gently toward the brow peak
    {
      id: 'ves_sweep_r2',
      a: [[-0.008, 0.105, 0.087], [0.010, 0.054, 0.098], [0.028, 0.020, 0.094]],
      b: [[0.008, 0.104, 0.086], [0.026, 0.050, 0.096], [0.042, 0.012, 0.091]],
      bulge: 0.0030,
      taper: 0.92,
    },
    // Fine outer temple feather wisp on viewer-right
    {
      id: 'ves_feather_r',
      a: [[0.044, 0.100, 0.076], [0.070, 0.048, 0.088], [0.084, -0.004, 0.078], [0.086, -0.056, 0.064]],
      b: [[0.058, 0.096, 0.068], [0.082, 0.042, 0.079], [0.092, -0.012, 0.070], [0.092, -0.066, 0.056]],
      bulge: 0.0028,
      taper: 0.88,
    },
    // Left parted slender lock sweeping across left temple
    {
      id: 'ves_sweep_l1',
      a: [[-0.060, 0.099, 0.066], [-0.082, 0.046, 0.079], [-0.086, -0.008, 0.079], [-0.079, -0.060, 0.071]],
      b: [[-0.036, 0.103, 0.082], [-0.056, 0.052, 0.094], [-0.064, 0.008, 0.090], [-0.068, -0.040, 0.080]],
      bulge: 0.0034,
      taper: 0.90,
    },
    // Short feathered lock right beside the part (dynamic asymmetry)
    {
      id: 'ves_sweep_l2',
      a: [[-0.036, 0.104, 0.084], [-0.040, 0.054, 0.096], [-0.030, 0.014, 0.092]],
      b: [[-0.018, 0.105, 0.087], [-0.018, 0.055, 0.098], [-0.012, 0.022, 0.094]],
      bulge: 0.0029,
      taper: 0.92,
    },
    // Delicate left temple feather strand
    {
      id: 'ves_feather_l',
      a: [[-0.072, 0.092, 0.054], [-0.092, 0.038, 0.066], [-0.094, -0.018, 0.066], [-0.088, -0.072, 0.058]],
      b: [[-0.058, 0.096, 0.066], [-0.078, 0.044, 0.078], [-0.082, -0.010, 0.076], [-0.078, -0.062, 0.066]],
      bulge: 0.0028,
      taper: 0.88,
    },
    // Softer tapered cheek-framing S-curve tips flanking jaw (left & right)
    {
      id: 'ves_flip_l',
      a: [[-0.076, 0.086, 0.048], [-0.094, 0.022, 0.058], [-0.086, -0.054, 0.062], [-0.094, -0.104, 0.054]],
      b: [[-0.064, 0.092, 0.060], [-0.079, 0.028, 0.071], [-0.073, -0.048, 0.073], [-0.080, -0.098, 0.063]],
      bulge: 0.0034,
      taper: 0.78,
    },
    {
      id: 'ves_flip_r',
      a: [[0.064, 0.092, 0.060], [0.079, 0.028, 0.071], [0.073, -0.048, 0.073], [0.080, -0.098, 0.063]],
      b: [[0.076, 0.086, 0.048], [0.094, 0.022, 0.058], [0.086, -0.054, 0.062], [0.094, -0.104, 0.054]],
      bulge: 0.0034,
      taper: 0.78,
    },
  ];
  for (const lk of sweptLocks) {
    const cA = b.addCurve(`${lk.id}_a`, 'bob_bangs', [apex, ...lk.a.map((p) => b.addAnchor(`${lk.id}_a`, p, 1))], 1);
    const cB = b.addCurve(`${lk.id}_b`, 'bob_bangs', [apex, ...lk.b.map((p) => b.addAnchor(`${lk.id}_b`, p, 1))], 1);
    b.addWall(`${lk.id}_w`, 'bob_bangs', cA.id, cB.id, lk.bulge, 4, lk.taper);
  }

  return {
    version: 1,
    id: 'vesper_bob_hairmesh_v4',
    name: 'Vesper Swept Bob (Editable HairMesh)',
    headRef: 'blender_generic',
    headCenter: [0, 0.012, -0.008],
    scalpCap: {
      enabled: true,
      offset: 0.0014,
      frontCutY: 0.066,
      backCutY: -0.052,
      color: '#101018',
    },
    groups: [
      {
        id: 'bob_shell',
        name: 'Wavy Bob Shell',
        visible: true,
        color: '#141a2a',
        symmetryX: true,
        loopStep: 0.010,
        relaxIterations: 3,
        faceting: 0.0,
        weldThreshold: 0.0005,
      },
      {
        id: 'bob_bangs',
        name: 'Swept Tapered Locks',
        visible: true,
        color: '#182034',
        symmetryX: false,
        loopStep: 0.009,
        relaxIterations: 1,
        faceting: 0.0,
        weldThreshold: 0.0003,
      },
    ],
    anchors: b.anchors,
    curves: b.curves,
    walls: b.walls,
    profiles: b.profiles,
  };
}

/**
 * 2. Dramatic Asymmetrical Swept Side Bob (inspired by ink.png!) — full bob shell
 *    with slight flared hem + dramatic diagonal sweeping eye-curtain bang!
 */
export function createSweptSideBobPreset(): HairMeshProject {
  const b = createBuilder();
  const apex = addSeamlessShell(b, 'side_shell', -0.104, 0.022);
  addSmoothFringe(b, 'side_base_fringe', apex, 0.016);

  // Signature ink.png sweeping diagonal curtain lock across the viewer's right eye
  const sweepA = b.addCurve('sweep_curtain_a', 'side_sweep', [
    apex,
    b.addAnchor('swa', [-0.018, 0.098, 0.086], 1),
    b.addAnchor('swa', [0.018, 0.048, 0.106], 1),
    b.addAnchor('swa', [0.046, -0.006, 0.098], 1),
    b.addAnchor('swa', [0.056, -0.050, 0.082], 0.8),
  ]);
  const sweepB = b.addCurve('sweep_curtain_b', 'side_sweep', [
    apex,
    b.addAnchor('swb', [0.044, 0.096, 0.078], 1),
    b.addAnchor('swb', [0.072, 0.042, 0.092], 1),
    b.addAnchor('swb', [0.082, -0.014, 0.084], 1),
    b.addAnchor('swb', [0.070, -0.056, 0.074], 0.8),
  ]);
  b.addWall('wall_sweep_curtain', 'side_sweep', sweepA.id, sweepB.id, 0.0055, 4, 0.35);

  return {
    version: 1,
    id: 'swept_side_bob_v3',
    name: 'Swept Side Bob (Ink Style)',
    headRef: 'blender_generic',
    headCenter: [0, 0.012, -0.008],
    scalpCap: {
      enabled: true,
      offset: 0.0014,
      frontCutY: 0.066,
      backCutY: -0.052,
      color: '#101522',
    },
    groups: [
      {
        id: 'side_shell',
        name: 'Flared Bob Shell',
        visible: true,
        color: '#13222f',
        symmetryX: true,
        loopStep: 0.020,
        relaxIterations: 2,
        faceting: 0.06,
        weldThreshold: 0.0005,
      },
      {
        id: 'side_base_fringe',
        name: 'Under-Fringe',
        visible: true,
        color: '#152736',
        symmetryX: false,
        loopStep: 0.018,
        relaxIterations: 1,
        faceting: 0.06,
        weldThreshold: 0.0003,
      },
      {
        id: 'side_sweep',
        name: 'Diagonal Sweep Lock',
        visible: true,
        color: '#183142',
        symmetryX: false,
        loopStep: 0.016,
        relaxIterations: 1,
        faceting: 0.04,
        weldThreshold: 0.0003,
      },
    ],
    anchors: b.anchors,
    curves: b.curves,
    walls: b.walls,
    profiles: b.profiles,
  };
}

/**
 * 3. Sleek Twin Tails with Custom 2D Profile Cross-Sections — full fitted cropped cap
 *    + smooth bangs + two graceful curved symmetric twin tails!
 */
export function createTwinTailsPreset(): HairMeshProject {
  const b = createBuilder();
  const apex = addSeamlessShell(b, 'tt_cap', -0.060, -0.006);
  addSmoothFringe(b, 'tt_bangs', apex, 0.0);

  const tailCurve = b.addCurve('tail_r', 'tt_tails', [
    b.addAnchor('ttr', [0.088, 0.070, -0.018], 1),
    b.addAnchor('ttr', [0.132, 0.062, -0.032], 1),
    b.addAnchor('ttr', [0.162, -0.010, -0.048], 1),
    b.addAnchor('ttr', [0.168, -0.102, -0.056], 1),
    b.addAnchor('ttr', [0.152, -0.205, -0.044], 1),
    b.addAnchor('ttr', [0.128, -0.290, -0.020], 0.8),
  ]);

  b.addProfile({
    id: 'tail_profile_r',
    groupId: 'tt_tails',
    curveId: tailCurve.id,
    enabled: true,
    shape: 'quad',
    customProfile: [
      [0.0, 1.0],
      [-0.78, 0.42],
      [-0.98, -0.28],
      [-0.36, -0.82],
      [0.36, -0.82],
      [0.98, -0.28],
      [0.78, 0.42],
    ],
    startRadius: 0.018,
    midRadius: 0.028,
    endRadius: 0.004,
    aspect: 1.25,
    startRotDeg: 0,
    midRotDeg: 10,
    endRotDeg: 22,
    collapseTip: true,
    curlAmp: 0.010,
    curlFreq: 1.5,
    twistDeg: 18,
    lengthSegmentsOverride: 16,
  });

  return {
    version: 1,
    id: 'twin_tails_hairmesh_v3',
    name: 'Sleek Twin Tails (Custom Profile)',
    headRef: 'blender_generic',
    headCenter: [0, 0.012, -0.008],
    scalpCap: {
      enabled: true,
      offset: 0.0014,
      frontCutY: 0.066,
      backCutY: -0.052,
      color: '#101522',
    },
    groups: [
      {
        id: 'tt_cap',
        name: 'Fitted Crown Cap',
        visible: true,
        color: '#141a2a',
        symmetryX: true,
        loopStep: 0.020,
        relaxIterations: 2,
        faceting: 0.04,
        weldThreshold: 0.0005,
      },
      {
        id: 'tt_bangs',
        name: 'Smooth Bangs',
        visible: true,
        color: '#182034',
        symmetryX: false,
        loopStep: 0.018,
        relaxIterations: 1,
        faceting: 0.04,
        weldThreshold: 0.0003,
      },
      {
        id: 'tt_tails',
        name: 'Curved Twin Tails',
        visible: true,
        color: '#161f33',
        symmetryX: true,
        loopStep: 0.018,
        relaxIterations: 0,
        faceting: 0.06,
        weldThreshold: 0.0004,
      },
    ],
    anchors: b.anchors,
    curves: b.curves,
    walls: b.walls,
    profiles: b.profiles,
  };
}

/**
 * 4. Violet Harlequin Twin Tails (R2) — fitted dark crown cap, bold ivory-white
 *    face-framing front locks splitting from the center part, and high tied
 *    voluminous sweeping twin tails with flared wispy ends!
 */
export function createVioletTwinTailsHairMeshProject(): HairMeshProject {
  const b = createBuilder();
  const apex = addSeamlessShell(b, 'vh_cap', -0.056, -0.004);

  // Signature stark white face-framing forelocks parting sharply at the brow (R2!)
  const whiteLocks: Array<{ id: string; a: Vec3[]; b: Vec3[] }> = [
    {
      id: 'vh_fore_r',
      a: [[0.008, 0.106, 0.088], [0.032, 0.052, 0.104], [0.056, -0.018, 0.092], [0.066, -0.086, 0.066]],
      b: [[0.032, 0.102, 0.080], [0.062, 0.044, 0.092], [0.082, -0.024, 0.080], [0.080, -0.092, 0.056]],
    },
    {
      id: 'vh_fore_mid_r',
      a: [[0.018, 0.104, 0.086], [0.046, 0.048, 0.100], [0.068, -0.030, 0.088], [0.068, -0.105, 0.060]],
      b: [[0.040, 0.098, 0.078], [0.072, 0.036, 0.086], [0.090, -0.042, 0.072], [0.084, -0.112, 0.048]],
    },
  ];
  for (const lk of whiteLocks) {
    const cA = b.addCurve(`${lk.id}_a`, 'vh_white_locks', [apex, ...lk.a.map((p) => b.addAnchor(`${lk.id}_a`, p, 1))]);
    const cB = b.addCurve(`${lk.id}_b`, 'vh_white_locks', [apex, ...lk.b.map((p) => b.addAnchor(`${lk.id}_b`, p, 1))]);
    b.addWall(`${lk.id}_w`, 'vh_white_locks', cA.id, cB.id, 0.0046, 3, 0.36);
  }

  // High tied sweeping primary twin tail + secondary fanned flare strands (mirrored by symmetryX!)
  const mainTail = b.addCurve('vh_tail_main', 'vh_tails', [
    b.addAnchor('vht', [0.086, 0.092, -0.014], 1),
    b.addAnchor('vht', [0.138, 0.128, -0.028], 1),
    b.addAnchor('vht', [0.194, 0.084, -0.048], 1),
    b.addAnchor('vht', [0.222, -0.028, -0.062], 1),
    b.addAnchor('vht', [0.205, -0.168, -0.056], 1),
    b.addAnchor('vht', [0.168, -0.295, -0.030], 0.8),
  ]);
  b.addProfile({
    id: 'vh_tail_main_prof',
    groupId: 'vh_tails',
    curveId: mainTail.id,
    enabled: true,
    shape: 'quad',
    customProfile: [
      [0.0, 1.0],
      [-0.82, 0.45],
      [-1.0, -0.26],
      [-0.38, -0.84],
      [0.38, -0.84],
      [1.0, -0.26],
      [0.82, 0.45],
    ],
    startRadius: 0.022,
    midRadius: 0.038,
    endRadius: 0.004,
    aspect: 1.32,
    startRotDeg: 0,
    midRotDeg: 14,
    endRotDeg: 32,
    collapseTip: true,
    curlAmp: 0.016,
    curlFreq: 1.8,
    twistDeg: 26,
    lengthSegmentsOverride: 18,
  });

  // High spiky crown flick for energetic jester silhouette!
  const sideTail = b.addCurve('vh_tail_flick', 'vh_tails', [
    b.addAnchor('vhf', [0.092, 0.094, -0.018], 1),
    b.addAnchor('vhf', [0.156, 0.145, -0.042], 1),
    b.addAnchor('vhf', [0.226, 0.118, -0.072], 1),
    b.addAnchor('vhf', [0.258, 0.018, -0.088], 1),
    b.addAnchor('vhf', [0.242, -0.105, -0.078], 0.8),
  ]);
  b.addProfile({
    id: 'vh_tail_flick_prof',
    groupId: 'vh_tails',
    curveId: sideTail.id,
    enabled: true,
    shape: 'quad',
    startRadius: 0.014,
    midRadius: 0.022,
    endRadius: 0.003,
    aspect: 1.15,
    startRotDeg: 0,
    midRotDeg: -10,
    endRotDeg: -20,
    collapseTip: true,
    curlAmp: 0.010,
    curlFreq: 1.4,
    twistDeg: -16,
    lengthSegmentsOverride: 12,
  });

  // Violet elastic hair ties marking the high twin-tail roots
  const tie = b.addCurve('vh_tie', 'vh_ties', [
    b.addAnchor('vhtie', [0.084, 0.088, -0.014], 1),
    b.addAnchor('vhtie', [0.102, 0.102, -0.020], 1),
  ]);
  b.addProfile({
    id: 'vh_tie_prof',
    groupId: 'vh_ties',
    curveId: tie.id,
    enabled: true,
    shape: 'circle',
    startRadius: 0.024,
    midRadius: 0.026,
    endRadius: 0.024,
    aspect: 1.0,
    startRotDeg: 0,
    midRotDeg: 0,
    endRotDeg: 0,
    collapseTip: false,
    curlAmp: 0,
    curlFreq: 0,
    twistDeg: 0,
    lengthSegmentsOverride: 4,
  });

  return {
    version: 1,
    id: 'violet_twin_tails_v1',
    name: 'Violet Harlequin Twin Tails',
    headRef: 'blender_generic',
    headCenter: [0, 0.012, -0.008],
    scalpCap: {
      enabled: true,
      offset: 0.0014,
      frontCutY: 0.068,
      backCutY: -0.052,
      color: '#101016',
    },
    groups: [
      {
        id: 'vh_cap',
        name: 'Dark Crown Cap',
        visible: true,
        color: '#111117',
        symmetryX: true,
        loopStep: 0.020,
        relaxIterations: 2,
        faceting: 0.04,
        weldThreshold: 0.0005,
      },
      {
        id: 'vh_white_locks',
        name: 'Ivory Forelocks',
        visible: true,
        color: '#ececf2',
        symmetryX: true,
        loopStep: 0.007,
        relaxIterations: 2,
        faceting: 0.0,
        weldThreshold: 0.0003,
      },
      {
        id: 'vh_tails',
        name: 'Sweeping Twin Tails',
        visible: true,
        color: '#14131c',
        symmetryX: true,
        loopStep: 0.010,
        relaxIterations: 1,
        faceting: 0.0,
        weldThreshold: 0.0004,
      },
      {
        id: 'vh_ties',
        name: 'Violet Hair Ties',
        visible: true,
        color: '#7c3aed',
        symmetryX: true,
        loopStep: 0.016,
        relaxIterations: 0,
        faceting: 0.04,
        weldThreshold: 0.0003,
      },
    ],
    anchors: b.anchors,
    curves: b.curves,
    walls: b.walls,
    profiles: b.profiles,
  };
}
