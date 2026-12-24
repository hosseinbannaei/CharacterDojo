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
 * 1. Vesper Noir Bob — sleek full seamless bob with smooth overlapping forehead bangs.
 */
export function createVesperBobHairMeshProject(): HairMeshProject {
  const b = createBuilder();
  const apex = addSeamlessShell(b, 'bob_shell', -0.112, 0.0);
  addSmoothFringe(b, 'bob_bangs', apex, 0.004);

  return {
    version: 1,
    id: 'vesper_bob_hairmesh_v3',
    name: 'Vesper Noir Bob (Editable HairMesh)',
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
        id: 'bob_shell',
        name: 'Seamless Bob Shell',
        visible: true,
        color: '#141a2a',
        symmetryX: true,
        loopStep: 0.020,
        relaxIterations: 2,
        faceting: 0.04,
        weldThreshold: 0.0005,
      },
      {
        id: 'bob_bangs',
        name: 'Layered Smooth Bangs',
        visible: true,
        color: '#182034',
        symmetryX: false,
        loopStep: 0.018,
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
