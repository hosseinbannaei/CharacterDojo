# 02 — Parametric Weapons

Goal: generate **any melee or ranged weapon** from numbers inside the LimbMeshGenerator package (name to change later), sharing the PartKit kernel. No textures, no imported meshes.

## 1. Design principles

- One descriptor → one merged geometry per material zone (plus sockets/colliders metadata).
- No CSG/booleans. Details are **inlays**, **bridges**, **bevels** and **trim strips**.
- Every part is authored in weapon-local space: `+Y` along the haft/blade, `+Z` edge/forward, `+X` right.
- Sockets are authored, not inferred: `grip.R`, `grip.L`, `muzzle`, `string`, `sling`.
- Colliders are analytic (capsule / OBB) and cooked at build time.
- Deterministic: seeded jitter only.

## 2. Descriptor

```ts
type WeaponClass =
  | 'dagger' | 'sword' | 'greatsword' | 'katana'
  | 'axe' | 'mace' | 'hammer'
  | 'spear' | 'halberd' | 'staff'
  | 'bow' | 'crossbow' | 'rifle' | 'pistol'
  | 'shield';

interface WeaponProfile {          // 2D cross-section in X/Z
  points: Array<[number, number]>; // CCW, resampled to even N
  bevel: number;                   // 0..1 of min half-extent
  chamfer: boolean;
}

interface WeaponSocket {
  id: string;
  position: [number, number, number];
  rotation: [number, number, number]; // degrees
  scale?: [number, number, number];
}

interface WeaponCollider {
  kind: 'capsule' | 'obb';
  a: [number, number, number];
  b?: [number, number, number];
  radius?: number;
  halfExtents?: [number, number, number];
  rotation?: [number, number, number];
}

type WeaponComponent =
  | {
      kind: 'sweep';
      id: string;
      zone: MaterialZone;
      spine: Array<[number, number, number]>;
      profile: WeaponProfile;
      sections: number;             // resampled rings along spine
      twistDeg?: number;
      capStart?: 'flat' | 'round' | 'open';
      capEnd?: 'flat' | 'round' | 'open';
      taper?: Array<[number, number]>; // per-section (x, z) scale
    }
  | {
      kind: 'extrude';
      id: string;
      zone: MaterialZone;
      outline: Array<[number, number]>; // X/Y silhouette
      thickness: number;
      bevel: number;
      bevelSegments: 1;                 // PS1: exactly one
      cap?: boolean;
    }
  | {
      kind: 'lathe';
      id: string;
      zone: MaterialZone;
      stations: Array<{ t: number; radius: number; offsetX?: number; offsetZ?: number }>;
      sides: number;                    // 6..12
      capStart?: boolean;
      capEnd?: boolean;
    }
  | {
      kind: 'plate';                    // shields, crossguards, inlays
      id: string;
      zone: MaterialZone;
      outline: Array<[number, number]>;
      thickness: number;
      curvature: number;                // 0 = flat, 0.02..0.12 = bowed
      bevel: number;
    };

interface WeaponDescriptor {
  version: 1;
  id: string;
  name: string;
  class: WeaponClass;
  length: number;                       // metres, grip-to-tip
  styleGen: 'gen1_ps1';
  components: WeaponComponent[];
  sockets: WeaponSocket[];
  colliders: WeaponCollider[];
  lod: { levels: 1 | 2 | 3; ratios: number[] }; // e.g. [1, 0.6, 0.35]
  tags: string[];
}
```

### Why these four ops are enough

| Op | Covers |
| --- | --- |
| `sweep` | blades (curved/straight), hafts, bow limbs, spear shafts, barrels with a circular profile |
| `extrude` | axe heads, crossguards, triggers, magazines, blade inlays, crossbow prods |
| `lathe` | grips, pommels, mace heads, scope bodies, staff finials |
| `plate` | shields, tassets, decorative face panels, curved armor plates |

Bolts, arrows, strings and scopes are combinations of the same four.

## 3. Core operations

1. **RMF sweep** — identical to the PartKit tube sweeper: parallel-transport frames, authored `sections`, optional twist, taper per section.
2. **Extrude 2D with one-segment bevel** — front/back caps from the inset outline, side band from the bevel. No boolean subtraction.
3. **Revolve/lathe** — stations along Y, even `sides`, pole-free caps.
4. **Face inlay** — duplicate a patch of the parent surface, offset outward by 1–2 mm, assign `accent`, and bridge the rim with a 1-triangle-wide skirt. This is the "no booleans" way to make runes, panels and inset gems.
5. **Trim strip** — a thin swept rectangle following a spine, used for blade fullers, crossguard ridges and stock lines.
6. **Silhouette taper** — scale rings toward the tip; never rely on geometry scaling after build.

## 4. Sockets and attachment

Authored sockets are relative to the weapon root. Standard ids:

| Socket | Use |
| --- | --- |
| `grip.R` | main hand (default) |
| `grip.L` | off hand on two-handers / shields |
| `muzzle` | projectile origin + flash |
| `string` | bow/crossbow string anchor |
| `sling` | shield back strap |

CharacterDojo attachment:

- One-handed: child of `hand.R` at `grip.R`, apply descriptor default rotation.
- Two-handed: main hand drives the weapon; off-hand target is solved by a 2-bone IK or a look-at constraint on `hand.L` toward `grip.L`. Never parent to both hands.
- Back/sheath sockets (`back`, `hip.L`) are rig sockets, not weapon sockets.

## 5. Colliders

Cooked from components, not from triangles:

- blades/hafts → `capsule` segments (2–4 per weapon);
- axe heads/shields/magazines → `obb`;
- mace heads → `obb` or sphere;
- total ≤ 4 colliders per weapon.

Store `userData.weapon = { sockets, colliders, class, length }` and export a JSON sidecar for engine-side physics.

## 6. Triangle budgets

| Class | LOD0 | LOD1 | LOD2 |
| --- | --- | --- | --- |
| Dagger, pistol | 200–350 | 120–200 | 70–110 |
| Sword, axe, mace, bow, shield | 350–650 | 200–380 | 110–200 |
| Greatsword, spear, halberd, staff, rifle, crossbow | 500–900 | 280–520 | 150–280 |

Budget breakdown for a 600-tri sword: blade 260, guard 90, grip 120, pommel 60, inlays/trim 70.

## 7. Worked example — curved sabre

```ts
const sabre: WeaponDescriptor = {
  version: 1,
  id: 'weapon/sabre_curved',
  name: 'Curved Sabre',
  class: 'sword',
  length: 0.92,
  styleGen: 'gen1_ps1',
  components: [
    {
      kind: 'sweep',
      id: 'blade',
      zone: 'primary',
      spine: [
        [0, 0.00, 0], [0, 0.18, 0.010], [0, 0.42, 0.040],
        [0, 0.66, 0.078], [0, 0.86, 0.110], [0, 0.98, 0.132],
      ],
      profile: {
        points: [[0.016, 0.004], [0.010, 0.020], [-0.010, 0.020], [-0.016, 0.004],
                 [-0.010, -0.006], [0.010, -0.006]],
        bevel: 0.4,
        chamfer: true,
      },
      sections: 9,
      taper: [[1, 1], [0.96, 0.92], [0.88, 0.8], [0.7, 0.55], [0.42, 0.3]],
      capEnd: 'flat',
    },
    {
      kind: 'extrude',
      id: 'guard',
      zone: 'secondary',
      outline: [[-0.075, 0], [-0.055, 0.018], [0.055, 0.018], [0.075, 0],
                [0.055, -0.014], [-0.055, -0.014]],
      thickness: 0.018,
      bevel: 0.5,
      bevelSegments: 1,
    },
    {
      kind: 'lathe',
      id: 'grip',
      zone: 'secondary',
      stations: [
        { t: 0, radius: 0.016 }, { t: 0.2, radius: 0.018 },
        { t: 0.8, radius: 0.018 }, { t: 1, radius: 0.015 },
      ],
      sides: 8,
    },
    { kind: 'lathe', id: 'pommel', zone: 'accent', stations: [{ t: 0.5, radius: 0.024 }], sides: 8 },
  ],
  sockets: [
    { id: 'grip.R', position: [0, -0.10, 0], rotation: [0, 0, 0] },
    { id: 'grip.L', position: [0, -0.23, 0], rotation: [0, 0, 0] },
  ],
  colliders: [
    { kind: 'capsule', a: [0, 0, 0], b: [0, 0.98, 0.132], radius: 0.02 },
    { kind: 'capsule', a: [0, -0.26, 0], b: [0, 0, 0], radius: 0.02 },
  ],
  lod: { levels: 3, ratios: [1, 0.6, 0.35] },
  tags: ['curved', 'one_hand'],
};
```

Component transforms (`position/rotation/scale`) are optional on each component and applied before merging; the example keeps them implicit for brevity.

## 8. Build output

```ts
interface BuiltWeaponResult {
  group: THREE.Group;                 // meshes per zone
  primaryGeometry: THREE.BufferGeometry;
  secondaryGeometry: THREE.BufferGeometry | null;
  accentGeometry: THREE.BufferGeometry | null;
  sockets: THREE.Object3D[];          // named children
  colliders: WeaponCollider[];
  stats: { triangles: number; vertices: number };
}
```

Reuse `compileTriangles` for welded crease normals, `_outlineNormal`, UVs and `zone`. Weapon UVs: `u` around the section, `v` along the spine, so toon bands and edge highlights are procedural.

## 9. Presets to ship first

1. Dagger (straight, curved, punch).
2. Arming sword, greatsword, katana.
3. Battle axe, war hammer, mace.
4. Spear, halberd, quarterstaff.
5. Bow, crossbow.
6. Rifle, pistol.
7. Kite shield, round shield.

Each preset is a plain object parsed by zod; the studio can later expose sliders for the numeric fields.

## 10. Implementation order

1. `weaponSchema.ts` (zod + types).
2. `weaponKernel.ts` (sweep, extrude, lathe, plate, merge, sockets).
3. `weaponPresets.ts` (7–10 presets).
4. `buildWeaponMesh()` public API + tests (volume closure per component, budgets, sockets).
5. CharacterDojo integration: replace `proceduralWeapons.ts` primitives, attach at `grip.R` / `grip.L`.
6. Collider cooking + JSON sidecar.
7. LOD ladder.
