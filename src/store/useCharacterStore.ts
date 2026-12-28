import { create } from 'zustand';
import {
  CharacterProjectV1Schema,
  ProportionsSchema,
  type BehaviorConfig,
  type CharacterProjectV1,
  type FaceMaskConfig,
  type MaterialStyleConfig,
  type ProceduralMotionConfig,
  type ProportionsConfig,
} from '../engine/schema/characterSchema';
import { MATERIAL_PRESETS, type ViewportLightingMode } from '../engine/shaders/noirToonMaterial';
import type { ReconstructedParts } from '../engine/silhouette/silhouetteTo3D';
import {
  createHairHistory,
  pushHairHistory,
  redoHairHistory,
  undoHairHistory,
  type HairHistoryState,
} from '../engine/hair/authoring';
import type { HairRecipe } from '../engine/hair/recipe';
import {
  createWardrobeHistory,
  pushWardrobeHistory,
  redoWardrobeHistory,
  undoWardrobeHistory,
  type WardrobeHistoryState,
} from '../engine/procedural/wardrobeAuthoring';
import type { WardrobeLayer } from '../engine/schema/characterSchema';
import { createNewHumanProject } from '../engine/anatomy/humanPreset';
import type { AnatomyConfig } from '../engine/anatomy/anatomySchema';
import type { FaceExpressionPreset } from '../engine/face/dynamicFaceSchema';
import type { FaceRegionId } from '../engine/head/faceCageTopology';
import type { FaceVertexDragAxis } from '../components/FaceVertexHandles';

export interface PartTransform {
  position: [number, number, number];
  rotation: [number, number, number]; // degrees
  scale: [number, number, number];
}

export interface PartEntry {
  id: string;
  name: string;
  displayName?: string;
  slot: string;
  file: string;
  thumbnail?: string;
  tags?: string[];
  defaultTransform?: PartTransform;
  isInstance?: boolean;
  verts: number;
  faces: number;
  skinMode?: 'auto' | 'rigid';
  coversSlots?: string[];
  jointBlend?: number;
}

export interface PartsManifest {
  slots: Record<string, PartEntry[]>;
  totalParts: number;
}

export function getCoveredSlotOwners(
  parts: Record<string, string | null>,
  manifest: PartsManifest | null,
): Record<string, string> {
  const covered: Record<string, string> = {};
  if (!manifest) return covered;
  for (const [slot, partId] of Object.entries(parts)) {
    if (!partId) continue;
    const entry = manifest.slots[slot]?.find((p) => p.id === partId);
    if (!entry?.coversSlots?.length) continue;
    const label = entry.displayName ?? entry.name;
    for (const target of entry.coversSlots) {
      covered[target] = label;
    }
  }
  return covered;
}

export type AppMode = 'forge' | 'assets';
export type AssetPoseMode = 'a_pose' | 'idle';
export type WizardStep = 1 | 2 | 3 | 4 | 5;
export type CameraPreset = 'isometric' | 'third_person' | 'front' | 'profile' | 'three_quarter' | 'hair' | 'face';

export interface ArchetypePreset {
  id: string;
  label: string;
  subtitle: string;
  patch: Partial<CharacterProjectV1>;
}

export const ARCHETYPE_PRESETS: ArchetypePreset[] = [
  {
    id: 'assassin',
    label: 'Shadow Assassin',
    subtitle: 'Agile melee, hooded silhouette',
    patch: {
      name: 'Shadow Warden',
      proportions: ProportionsSchema.parse({ height: 1.0, bulk: 0.92, shoulderWidth: 0.95, headScale: 1.0, weaponScale: 1.0, legLength: 1.06, armThickness: 0.9, legThickness: 0.9 }),
      faceMask: { presetId: 'hood_shadow', customSvg: '', color: '#38bdf8', emissiveIntensity: 1.6, scale: 1.0, offsetY: 0.02, tilt: 0 },
      material: { ...MATERIAL_PRESETS.noir_ps1, preset: 'noir_ps1' } as MaterialStyleConfig,
      behavior: {
        archetype: 'assassin',
        cameraProfile: 'isometric_moba',
        moveSpeed: 5.8,
        turnRate: 12,
        attackRange: 1.8,
        attackRate: 1.5,
        hitboxRadius: 0.48,
        castPoint: 0.18,
        abilities: [
          { id: 'q_blink', name: 'Phantom Strike', type: 'active', motionTrigger: 'melee', cooldown: 5, manaCost: 45, range: 6.5 },
          { id: 'r_veil', name: 'Noir Veil', type: 'active', motionTrigger: 'cast', cooldown: 14, manaCost: 75, range: 0 },
        ],
        customTags: ['melee', 'agile', 'stealth'],
      },
    },
  },
  {
    id: 'juggernaut',
    label: 'Iron Juggernaut',
    subtitle: 'Heavy tank, wide shoulders',
    patch: {
      name: 'Iron Vanguard',
      proportions: ProportionsSchema.parse({ height: 1.15, bulk: 1.38, shoulderWidth: 1.35, headScale: 0.88, weaponScale: 1.35, torsoLength: 1.06, armLength: 1.08, legLength: 0.96, hipWidth: 1.15, torsoBulk: 1.25, armThickness: 1.25, legThickness: 1.15, handScale: 1.25, footScale: 1.15 }),
      faceMask: { presetId: 'visor_slit', customSvg: '', color: '#fbbf24', emissiveIntensity: 1.4, scale: 1.05, offsetY: 0.0, tilt: 0 },
      material: { ...MATERIAL_PRESETS.bronze_knight, preset: 'bronze_knight' } as MaterialStyleConfig,
      behavior: {
        archetype: 'juggernaut',
        cameraProfile: 'isometric_moba',
        moveSpeed: 4.3,
        turnRate: 8,
        attackRange: 2.2,
        attackRate: 0.85,
        hitboxRadius: 0.78,
        castPoint: 0.35,
        abilities: [
          { id: 'q_slam', name: 'Titan Cleave', type: 'active', motionTrigger: 'melee', cooldown: 6, manaCost: 50, range: 2.8 },
        ],
        customTags: ['tank', 'frontline', 'heavy'],
      },
    },
  },
  {
    id: 'mage',
    label: 'Arcane Invoker',
    subtitle: 'Ranged caster, glowing sigil',
    patch: {
      name: 'Void Scholar',
      proportions: ProportionsSchema.parse({ height: 1.02, bulk: 0.88, shoulderWidth: 0.92, headScale: 1.04, weaponScale: 1.1, torsoLength: 1.04, armThickness: 0.85, legThickness: 0.85 }),
      faceMask: { presetId: 'arcane_sigil', customSvg: '', color: '#e879f9', emissiveIntensity: 1.8, scale: 1.0, offsetY: 0.02, tilt: 0 },
      material: { ...MATERIAL_PRESETS.arcane_rim, preset: 'arcane_rim' } as MaterialStyleConfig,
      behavior: {
        archetype: 'mage',
        cameraProfile: 'isometric_moba',
        moveSpeed: 4.9,
        turnRate: 10,
        attackRange: 7.5,
        attackRate: 1.0,
        hitboxRadius: 0.5,
        castPoint: 0.25,
        abilities: [
          { id: 'q_bolt', name: 'Void Lance', type: 'active', motionTrigger: 'cast', cooldown: 3.5, manaCost: 35, range: 9 },
        ],
        customTags: ['ranged', 'caster', 'arcane'],
      },
    },
  },
  {
    id: 'ranger',
    label: 'Noir Marksman',
    subtitle: 'Tab-target ranged DPS',
    patch: {
      name: 'Ash Marksman',
      proportions: ProportionsSchema.parse({ height: 1.0, bulk: 0.95, shoulderWidth: 1.0, headScale: 1.0, weaponScale: 1.05, legLength: 1.05, armThickness: 0.92 }),
      faceMask: { presetId: 'glowing_eyes', customSvg: '', color: '#fb7185', emissiveIntensity: 1.5, scale: 1.0, offsetY: 0.03, tilt: -6 },
      material: { ...MATERIAL_PRESETS.dota_grim, preset: 'dota_grim' } as MaterialStyleConfig,
      behavior: {
        archetype: 'ranger',
        cameraProfile: 'third_person_tab',
        moveSpeed: 5.4,
        turnRate: 11,
        attackRange: 9.0,
        attackRate: 1.4,
        hitboxRadius: 0.5,
        castPoint: 0.15,
        abilities: [
          { id: 'q_shot', name: 'Piercing Volley', type: 'active', motionTrigger: 'ranged', cooldown: 4, manaCost: 30, range: 11 },
        ],
        customTags: ['ranged', 'dps', 'marksman'],
      },
    },
  },
];

interface CharacterStore {
  project: CharacterProjectV1;
  appMode: AppMode;
  assetPoseMode: AssetPoseMode;
  selectedAssetId: string | null;
  selectedDollArm: 'L' | 'R' | null;
  manifestDirty: boolean;
  activeStep: WizardStep;
  cameraPreset: CameraPreset;
  portraitYaw: number;
  previousCameraPreset: CameraPreset | null;
  lightingMode: ViewportLightingMode;
  showSkeleton: boolean;
  wireframeMode: boolean;
  duchessPreview: boolean;
  expressionWeight: number;
  anatomyHairVisible: boolean;
  anatomyPreviewExpression: FaceExpressionPreset | null;
  anatomyGazePreview: { x: number; y: number };
  anatomyBlinkPreview: { left: number; right: number };
  anatomyDiagOverlay: boolean;
  faceVertexEditEnabled: boolean;
  faceVertexShowWireframe: boolean;
  faceVertexRegionFilter: FaceRegionId | 'all';
  faceVertexSelectedIds: number[];
  faceVertexDragAxis: FaceVertexDragAxis;
  faceVertexSoftRadiusMm: number;
  anatomyUndoStack: AnatomyConfig[];
  anatomyRedoStack: AnatomyConfig[];
  commandPaletteOpen: boolean;
  hairSelectedGuideId: string | null;
  hairDragPlane: 'front' | 'side' | 'depth';
  hairHistory: HairHistoryState;
  hairBaselineRecipe: HairRecipe | undefined;
  wardrobeSelectedLayerId: string | null;
  wardrobeSelectedRingId: string | null;
  wardrobeSelectedPointId: string | null;
  wardrobeDragPlane: 'front' | 'side' | 'depth';
  wardrobeRingEditMode: boolean;
  wardrobeHistory: WardrobeHistoryState;
  manifest: PartsManifest | null;
  silhouetteParts: ReconstructedParts | null;
  transitionSource: CharacterProjectV1 | null;
  transitionProgress: number;

  setAppMode: (mode: AppMode) => void;
  setAssetPoseMode: (mode: AssetPoseMode) => void;
  setSelectedAsset: (partId: string | null) => void;
  selectDollArm: (side: 'L' | 'R' | null) => void;
  setStep: (step: WizardStep) => void;
  setCameraPreset: (preset: CameraPreset, portraitYaw?: number) => void;
  toggleFaceCloseupCamera: () => void;
  restorePreviousCamera: () => void;
  setLightingMode: (mode: ViewportLightingMode) => void;
  setShowSkeleton: (v: boolean) => void;
  setWireframeMode: (v: boolean) => void;
  setDuchessPreview: (v: boolean) => void;
  setExpressionWeight: (weight: number) => void;
  setAnatomyHairVisible: (v: boolean) => void;
  setAnatomyPreviewExpression: (expr: FaceExpressionPreset | null) => void;
  setAnatomyGazePreview: (gaze: { x: number; y: number }) => void;
  setAnatomyBlinkPreview: (blink: { left: number; right: number }) => void;
  setAnatomyDiagOverlay: (v: boolean) => void;
  setFaceVertexEditEnabled: (v: boolean) => void;
  setFaceVertexShowWireframe: (v: boolean) => void;
  setFaceVertexRegionFilter: (region: FaceRegionId | 'all') => void;
  setFaceVertexSelectedIds: (ids: number[]) => void;
  setFaceVertexDragAxis: (axis: FaceVertexDragAxis) => void;
  setFaceVertexSoftRadiusMm: (mm: number) => void;
  resetAnatomyPreviewState: () => void;
  commitAnatomy: (next: AnatomyConfig, recordUndo?: boolean) => void;
  undoAnatomy: () => boolean;
  redoAnatomy: () => boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  setHairSelectedGuideId: (id: string | null) => void;
  setHairDragPlane: (plane: 'front' | 'side' | 'depth') => void;
  commitHairRecipe: (next: HairRecipe) => void;
  undoHairRecipe: () => boolean;
  redoHairRecipe: () => boolean;
  resetHairHistory: (baseline?: HairRecipe) => void;
  setWardrobeSelection: (selection: {
    layerId: string | null;
    ringId?: string | null;
    pointId?: string | null;
  }) => void;
  setWardrobeDragPlane: (plane: 'front' | 'side' | 'depth') => void;
  setWardrobeRingEditMode: (enabled: boolean) => void;
  commitWardrobe: (next: WardrobeLayer[]) => void;
  undoWardrobe: () => boolean;
  redoWardrobe: () => boolean;
  resetWardrobeHistory: () => void;
  setManifest: (m: PartsManifest) => void;
  setSilhouetteParts: (parts: ReconstructedParts | null) => void;

  updatePartMeta: (partId: string, patch: Partial<PartEntry>) => void;
  createPartInstance: (partId: string) => string | null;
  deletePartInstance: (partId: string) => void;
  saveManifest: () => Promise<boolean>;

  setPart: (slot: string, partId: string | null) => void;
  setBuildMode: (mode: CharacterProjectV1['buildMode']) => void;
  updateProceduralBody: (patch: Partial<CharacterProjectV1['proceduralBody']>) => void;
  loadProject: (project: CharacterProjectV1) => void;
  setTransitionSource: (project: CharacterProjectV1 | null) => void;
  setTransitionProgress: (progress: number) => void;
  updateProportions: (patch: Partial<ProportionsConfig>) => void;
  updateFaceMask: (patch: Partial<FaceMaskConfig>) => void;
  updateMaterial: (patch: Partial<MaterialStyleConfig>) => void;
  updateMotion: (patch: Partial<ProceduralMotionConfig>) => void;
  updateBehavior: (patch: Partial<BehaviorConfig>) => void;
  setProjectName: (name: string, id?: string) => void;
  applyArchetype: (presetId: string) => void;
  randomizeModularParts: () => void;
}

const DEFAULT_PROJECT: CharacterProjectV1 = createNewHumanProject();

export const useCharacterStore = create<CharacterStore>((set, get) => ({
  project: DEFAULT_PROJECT,
  appMode: 'forge',
  assetPoseMode: 'a_pose',
  selectedAssetId: null,
  selectedDollArm: null,
  manifestDirty: false,
  activeStep: 1,
  cameraPreset: 'isometric',
  portraitYaw: 0,
  previousCameraPreset: null,
  lightingMode: 'dusk_arena',
  showSkeleton: false,
  wireframeMode: false,
  duchessPreview: false,
  expressionWeight: 0,
  anatomyHairVisible: true,
  anatomyPreviewExpression: null,
  anatomyGazePreview: { x: 0, y: 0 },
  anatomyBlinkPreview: { left: 0, right: 0 },
  anatomyDiagOverlay: false,
  faceVertexEditEnabled: false,
  faceVertexShowWireframe: true,
  faceVertexRegionFilter: 'all',
  faceVertexSelectedIds: [277],
  faceVertexDragAxis: 'view',
  faceVertexSoftRadiusMm: 0,
  anatomyUndoStack: [],
  anatomyRedoStack: [],
  commandPaletteOpen: false,
  hairSelectedGuideId: null,
  hairDragPlane: 'front',
  hairHistory: createHairHistory(30),
  hairBaselineRecipe: undefined,
  wardrobeSelectedLayerId: null,
  wardrobeSelectedRingId: null,
  wardrobeSelectedPointId: null,
  wardrobeDragPlane: 'front',
  wardrobeRingEditMode: false,
  wardrobeHistory: createWardrobeHistory(50),
  manifest: null,
  silhouetteParts: null,
  transitionSource: null,
  transitionProgress: 1,

  setAppMode: (appMode) => set({ appMode, wardrobeRingEditMode: false }),
  setAssetPoseMode: (assetPoseMode) => set({ assetPoseMode }),
  setSelectedAsset: (selectedAssetId) => {
    if (!selectedAssetId) {
      set({ selectedAssetId: null });
      return;
    }
    const manifest = get().manifest;
    if (manifest) {
      for (const [slot, list] of Object.entries(manifest.slots)) {
        if (list.some((p) => p.id === selectedAssetId)) {
          set((s) => ({
            selectedAssetId,
            project: {
              ...s.project,
              buildMode: 'modular',
              parts: { ...s.project.parts, [slot]: selectedAssetId },
            },
          }));
          return;
        }
      }
    }
    set({ selectedAssetId });
  },
  selectDollArm: (selectedDollArm) => set({ selectedDollArm, activeStep: 1 }),
  setStep: (activeStep) => set({ activeStep, transitionProgress: 1, wardrobeRingEditMode: false }),
  setCameraPreset: (cameraPreset, portraitYaw = 0) =>
    set((s) => ({
      cameraPreset,
      portraitYaw,
      previousCameraPreset: cameraPreset === 'face' && s.cameraPreset !== 'face' ? s.cameraPreset : s.previousCameraPreset,
      wardrobeRingEditMode: cameraPreset === 'hair' ? false : s.wardrobeRingEditMode,
    })),
  toggleFaceCloseupCamera: () =>
    set((s) => {
      if (s.cameraPreset === 'face') {
        return {
          cameraPreset: s.previousCameraPreset ?? 'front',
          previousCameraPreset: null,
        };
      }
      return {
        previousCameraPreset: s.cameraPreset,
        cameraPreset: 'face',
        wardrobeRingEditMode: false,
      };
    }),
  restorePreviousCamera: () =>
    set((s) => ({
      cameraPreset: s.previousCameraPreset ?? 'front',
      previousCameraPreset: null,
    })),
  setLightingMode: (lightingMode) => set({ lightingMode }),
  setShowSkeleton: (showSkeleton) => set({ showSkeleton }),
  setWireframeMode: (wireframeMode) => set({ wireframeMode }),
  setDuchessPreview: (duchessPreview) => set({ duchessPreview, ...(duchessPreview ? {} : { expressionWeight: 0 }) }),
  setExpressionWeight: (weight) => set({ expressionWeight: Number.isFinite(weight) ? Math.max(0, Math.min(1, weight)) : 0 }),
  setAnatomyHairVisible: (anatomyHairVisible) => set({ anatomyHairVisible }),
  setAnatomyPreviewExpression: (anatomyPreviewExpression) => set({ anatomyPreviewExpression }),
  setAnatomyGazePreview: (anatomyGazePreview) => set({ anatomyGazePreview }),
  setAnatomyBlinkPreview: (anatomyBlinkPreview) => set({ anatomyBlinkPreview }),
  setAnatomyDiagOverlay: (anatomyDiagOverlay) => set({ anatomyDiagOverlay }),
  setFaceVertexEditEnabled: (faceVertexEditEnabled) => set({ faceVertexEditEnabled }),
  setFaceVertexShowWireframe: (faceVertexShowWireframe) => set({ faceVertexShowWireframe }),
  setFaceVertexRegionFilter: (faceVertexRegionFilter) => set({ faceVertexRegionFilter }),
  setFaceVertexSelectedIds: (faceVertexSelectedIds) => set({ faceVertexSelectedIds }),
  setFaceVertexDragAxis: (faceVertexDragAxis) => set({ faceVertexDragAxis }),
  setFaceVertexSoftRadiusMm: (faceVertexSoftRadiusMm) =>
    set({ faceVertexSoftRadiusMm: Math.max(0, Math.min(40, faceVertexSoftRadiusMm)) }),
  resetAnatomyPreviewState: () =>
    set({
      anatomyHairVisible: true,
      anatomyPreviewExpression: null,
      anatomyGazePreview: { x: 0, y: 0 },
      anatomyBlinkPreview: { left: 0, right: 0 },
      anatomyDiagOverlay: false,
    }),
  commitAnatomy: (next, recordUndo = true) =>
    set((s) => {
      const prev = s.project.anatomy;
      const undoStack =
        recordUndo && prev
          ? [...s.anatomyUndoStack.slice(-29), structuredClone(prev)]
          : s.anatomyUndoStack;
      return {
        anatomyUndoStack: undoStack,
        anatomyRedoStack: recordUndo ? [] : s.anatomyRedoStack,
        project: {
          ...s.project,
          anatomy: structuredClone(next),
        },
      };
    }),
  undoAnatomy: () => {
    const s = get();
    if (s.anatomyUndoStack.length === 0 || !s.project.anatomy) return false;
    const prev = s.anatomyUndoStack[s.anatomyUndoStack.length - 1];
    set({
      anatomyUndoStack: s.anatomyUndoStack.slice(0, -1),
      anatomyRedoStack: [...s.anatomyRedoStack.slice(-29), structuredClone(s.project.anatomy)],
      project: { ...s.project, anatomy: structuredClone(prev) },
    });
    return true;
  },
  redoAnatomy: () => {
    const s = get();
    if (s.anatomyRedoStack.length === 0 || !s.project.anatomy) return false;
    const next = s.anatomyRedoStack[s.anatomyRedoStack.length - 1];
    set({
      anatomyRedoStack: s.anatomyRedoStack.slice(0, -1),
      anatomyUndoStack: [...s.anatomyUndoStack.slice(-29), structuredClone(s.project.anatomy)],
      project: { ...s.project, anatomy: structuredClone(next) },
    });
    return true;
  },
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setHairSelectedGuideId: (hairSelectedGuideId) => set({ hairSelectedGuideId }),
  setHairDragPlane: (hairDragPlane) => set({ hairDragPlane }),
  commitHairRecipe: (next) =>
    set((s) => {
      const prev = s.project.proceduralBody.hairRecipe;
      return {
        hairHistory: prev ? pushHairHistory(s.hairHistory, prev) : s.hairHistory,
        project: {
          ...s.project,
          proceduralBody: { ...s.project.proceduralBody, hair: 'authored', hairRecipe: next },
        },
      };
    }),
  undoHairRecipe: () => {
    const s = get();
    const current = s.project.proceduralBody.hairRecipe;
    if (!current) return false;
    const result = undoHairHistory(s.hairHistory, current);
    if (!result) return false;
    set({
      hairHistory: result.state,
      project: {
        ...s.project,
        proceduralBody: { ...s.project.proceduralBody, hair: 'authored', hairRecipe: result.recipe },
      },
    });
    return true;
  },
  redoHairRecipe: () => {
    const s = get();
    const current = s.project.proceduralBody.hairRecipe;
    if (!current) return false;
    const result = redoHairHistory(s.hairHistory, current);
    if (!result) return false;
    set({
      hairHistory: result.state,
      project: {
        ...s.project,
        proceduralBody: { ...s.project.proceduralBody, hair: 'authored', hairRecipe: result.recipe },
      },
    });
    return true;
  },
  resetHairHistory: (baseline) =>
    set({
      hairHistory: createHairHistory(30),
      hairBaselineRecipe: baseline,
    }),
  setWardrobeSelection: (selection) =>
    set((s) => ({
      wardrobeSelectedLayerId: selection.layerId,
      wardrobeSelectedRingId: selection.ringId !== undefined ? selection.ringId : s.wardrobeSelectedRingId,
      wardrobeSelectedPointId: selection.pointId !== undefined ? selection.pointId : s.wardrobeSelectedPointId,
      wardrobeRingEditMode: selection.layerId ? s.wardrobeRingEditMode : false,
    })),
  setWardrobeDragPlane: (wardrobeDragPlane) => set({ wardrobeDragPlane }),
  setWardrobeRingEditMode: (wardrobeRingEditMode) => set({ wardrobeRingEditMode }),
  commitWardrobe: (next) =>
    set((s) => {
      const prev = s.project.proceduralBody.wardrobe ?? [];
      return {
        wardrobeHistory: pushWardrobeHistory(s.wardrobeHistory, prev),
        project: {
          ...s.project,
          proceduralBody: {
            ...s.project.proceduralBody,
            wardrobe: next.length ? next : undefined,
          },
        },
      };
    }),
  undoWardrobe: () => {
    const s = get();
    const current = s.project.proceduralBody.wardrobe ?? [];
    const res = undoWardrobeHistory(s.wardrobeHistory, current);
    if (!res.snapshot) return false;
    set({
      wardrobeHistory: res.history,
      project: {
        ...s.project,
        proceduralBody: {
          ...s.project.proceduralBody,
          wardrobe: res.snapshot.length ? res.snapshot : undefined,
        },
      },
    });
    return true;
  },
  redoWardrobe: () => {
    const s = get();
    const current = s.project.proceduralBody.wardrobe ?? [];
    const res = redoWardrobeHistory(s.wardrobeHistory, current);
    if (!res.snapshot) return false;
    set({
      wardrobeHistory: res.history,
      project: {
        ...s.project,
        proceduralBody: {
          ...s.project.proceduralBody,
          wardrobe: res.snapshot.length ? res.snapshot : undefined,
        },
      },
    });
    return true;
  },
  resetWardrobeHistory: () =>
    set({
      wardrobeHistory: createWardrobeHistory(50),
      wardrobeSelectedLayerId: null,
      wardrobeSelectedRingId: null,
      wardrobeSelectedPointId: null,
      wardrobeRingEditMode: false,
    }),

  updatePartMeta: (partId, patch) => {
    const manifest = get().manifest;
    if (!manifest) return;
    const nextSlots: Record<string, PartEntry[]> = {};
    for (const [slot, list] of Object.entries(manifest.slots)) {
      nextSlots[slot] = list.map((p) => (p.id === partId ? { ...p, ...patch } : p));
    }
    set({ manifest: { ...manifest, slots: nextSlots }, manifestDirty: true });
  },

  createPartInstance: (partId) => {
    const manifest = get().manifest;
    if (!manifest) return null;
    for (const [slot, list] of Object.entries(manifest.slots)) {
      const src = list.find((p) => p.id === partId);
      if (src) {
        const suffix = Math.random().toString(36).slice(2, 6);
        const newId = `${src.id}_inst_${suffix}`;
        const copy: PartEntry = {
          ...src,
          id: newId,
          name: `${src.name}_inst_${suffix}`,
          displayName: `${src.displayName ?? src.name} (Instance)`,
          isInstance: true,
          defaultTransform: src.defaultTransform
            ? {
                position: [...src.defaultTransform.position] as [number, number, number],
                rotation: [...src.defaultTransform.rotation] as [number, number, number],
                scale: [...src.defaultTransform.scale] as [number, number, number],
              }
            : { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        };
        const nextSlots = {
          ...manifest.slots,
          [slot]: [...list, copy],
        };
        set((s) => ({
          manifest: {
            slots: nextSlots,
            totalParts: manifest.totalParts + 1,
          },
          manifestDirty: true,
          selectedAssetId: newId,
          project: {
            ...s.project,
            parts: { ...s.project.parts, [slot]: newId },
          },
        }));
        return newId;
      }
    }
    return null;
  },

  deletePartInstance: (partId) => {
    const manifest = get().manifest;
    if (!manifest) return;
    const nextSlots: Record<string, PartEntry[]> = {};
    let removed = false;
    for (const [slot, list] of Object.entries(manifest.slots)) {
      const filtered = list.filter((p) => {
        if (p.id === partId && p.isInstance) {
          removed = true;
          return false;
        }
        return true;
      });
      nextSlots[slot] = filtered;
    }
    if (removed) {
      set({
        manifest: { slots: nextSlots, totalParts: manifest.totalParts - 1 },
        manifestDirty: true,
        selectedAssetId: null,
      });
    }
  },

  saveManifest: async () => {
    const manifest = get().manifest;
    if (!manifest) return false;
    try {
      localStorage.setItem('characterdojo_manifest_override', JSON.stringify(manifest));
    } catch {
      // ignore storage quota
    }
    try {
      const res = await fetch('/api/manifest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(manifest),
      });
      if (res.ok) {
        set({ manifestDirty: false });
        return true;
      }
    } catch {
      // offline/preview fallback already saved to localStorage
    }
    set({ manifestDirty: false });
    return true;
  },

  setManifest: (manifest) => {
    const cur = get().project.parts;
    const nextParts: Record<string, string | null> = { ...cur };
    const defaults: Record<string, number> = {
      head: 0,
      neck: 0,
      torso: 0,
      pelvis: 0,
      upperArm: 0,
      lowerArm: 0,
      hand: 0,
      upperLeg: 0,
      lowerLeg: 0,
      foot: 0,
      hair: 0,
    };
    for (const [slot, idx] of Object.entries(defaults)) {
      if (nextParts[slot] === undefined && manifest.slots[slot]?.length) {
        nextParts[slot] = manifest.slots[slot][Math.min(idx, manifest.slots[slot].length - 1)].id;
      }
    }
    set((s) => ({
      manifest,
      project: { ...s.project, parts: nextParts },
    }));
  },

  setSilhouetteParts: (silhouetteParts) =>
    set((s) => ({
      silhouetteParts,
      project: {
        ...s.project,
        buildMode: silhouetteParts ? 'silhouette' : 'modular',
      },
    })),

  setPart: (slot, partId) =>
    set((s) => ({
      project: {
        ...s.project,
        parts: { ...s.project.parts, [slot]: partId },
      },
    })),

  setBuildMode: (buildMode) =>
    set((s) => ({
      wardrobeRingEditMode: buildMode === 'procedural' ? s.wardrobeRingEditMode : false,
      project: { ...s.project, buildMode },
    })),

  updateProceduralBody: (patch) =>
    set((s) => ({
      project: { ...s.project, proceduralBody: { ...s.project.proceduralBody, ...patch } },
    })),

  loadProject: (project) => set({
    project: structuredClone(project),
    selectedDollArm: null,
    silhouetteParts: null,
    transitionSource: null,
    transitionProgress: 1,
    hairHistory: createHairHistory(30),
    hairBaselineRecipe: project.proceduralBody.hairRecipe,
    wardrobeHistory: createWardrobeHistory(50),
    wardrobeSelectedLayerId: null,
    wardrobeSelectedRingId: null,
    wardrobeSelectedPointId: null,
    wardrobeRingEditMode: false,
    anatomyHairVisible: true,
    anatomyPreviewExpression: null,
    anatomyGazePreview: { x: 0, y: 0 },
    anatomyBlinkPreview: { left: 0, right: 0 },
    anatomyDiagOverlay: false,
    faceVertexEditEnabled: false,
    faceVertexSelectedIds: [277],
    anatomyUndoStack: [],
    anatomyRedoStack: [],
  }),
  setTransitionSource: (transitionSource) => set({ transitionSource, transitionProgress: 1 }),
  setTransitionProgress: (transitionProgress) => set({
    transitionProgress: Math.max(0, Math.min(1, transitionProgress)),
  }),

  updateProportions: (patch) =>
    set((s) => ({
      project: {
        ...s.project,
        proportions: { ...s.project.proportions, ...patch },
      },
    })),

  updateFaceMask: (patch) =>
    set((s) => ({
      project: {
        ...s.project,
        faceMask: { ...s.project.faceMask, ...patch },
      },
    })),

  updateMaterial: (patch) =>
    set((s) => ({
      project: {
        ...s.project,
        material: { ...s.project.material, ...patch },
      },
    })),

  updateMotion: (patch) =>
    set((s) => ({
      project: {
        ...s.project,
        motion: { ...s.project.motion, ...patch },
      },
    })),

  updateBehavior: (patch) =>
    set((s) => ({
      project: {
        ...s.project,
        behavior: { ...s.project.behavior, ...patch },
      },
    })),

  setProjectName: (name, id) =>
    set((s) => ({
      project: {
        ...s.project,
        name,
        id: id ?? (name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'char_001'),
      },
    })),

  applyArchetype: (presetId) => {
    const preset = ARCHETYPE_PRESETS.find((a) => a.id === presetId);
    if (!preset) return;
    set((s) => ({
      wardrobeHistory: createWardrobeHistory(50),
      wardrobeSelectedLayerId: null,
      wardrobeSelectedRingId: null,
      wardrobeSelectedPointId: null,
      wardrobeRingEditMode: false,
      project: CharacterProjectV1Schema.parse({
        ...s.project,
        ...preset.patch,
        parts: {
          ...s.project.parts,
          weapon:
            presetId === 'mage'
              ? 'weapon/staff'
              : presetId === 'juggernaut'
                ? 'weapon/hammer'
                : presetId === 'ranger'
                  ? 'weapon/rifle'
                  : 'weapon/dagger',
        },
      }),
    }));
  },

  randomizeModularParts: () => {
    const manifest = get().manifest;
    if (!manifest) return;
    const nextParts: Record<string, string | null> = { ...get().project.parts };
    const pickSlots = ['head', 'neck', 'torso', 'pelvis', 'upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot', 'hair'];
    for (const slot of pickSlots) {
      const list = manifest.slots[slot];
      if (list && list.length > 0) {
        nextParts[slot] = list[Math.floor(Math.random() * list.length)].id;
      }
    }
    set((s) => ({
      project: { ...s.project, buildMode: 'modular', parts: nextParts },
    }));
  },

  getCoveredSlotOwners: (parts: Record<string, string>, manifest: PartsManifest | null) => {
    if (!manifest) return {};
    const coveredBy: Record<string, string> = {};
    for (const [slot, partId] of Object.entries(parts)) {
      if (!partId || partId === 'weapon/none') continue;
      const entry = manifest.slots[slot]?.find((e) => e.id === partId);
      if (entry?.coversSlots) {
        for (const coveredSlot of entry.coversSlots) {
          coveredBy[coveredSlot] = partId;
        }
      }
    }
    return coveredBy;
  },
}));
