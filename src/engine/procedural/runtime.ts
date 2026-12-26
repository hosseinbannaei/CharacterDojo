import type { BodyCompileOptions } from '../body/compiler';
import { evaluateProceduralMotion } from '../motion/proceduralMotion';
import { createCanonicalRig } from '../rig/canonicalRig';
import type { MotionState } from '../schema/characterSchema';
import {
  createStylizedMaterialBundle,
  type StylizedMaterialEnhancements,
  type ViewportLightingMode,
} from '../shaders/noirToonMaterial';
import {
  assembleProceduralCharacter,
  RECOMMENDED_HAIR_SHADING,
  type ProceduralHairOptions,
} from './assemble';
export { RECOMMENDED_HAIR_SHADING };
export type { ProceduralHairOptions };
import { readCharacterDocument } from './document';
import type { ProceduralFaceOptions } from './face';

export { makeCharacterDocument, readCharacterDocument, ProceduralCharacterDocumentSchema } from './document';
export type { ProceduralCharacterDocument } from './document';
export {
  DOLL_VARIANT_PRESETS,
  DollVariantPresetSchema,
  DollVariantOverridesSchema,
  DollHairOverridesSchema,
  createDollProject,
  createDollVariantProject,
  createFloatingDollProject,
} from './dollProject';
export type { DollVariantPreset, DollVariantOverrides, CreateDollProjectOptions } from './dollProject';
export {
  createMidnightDuchessBodyRecipe,
  createMidnightDuchessWardrobe,
  createMidnightDuchessProject,
} from './midnightDuchessProject';
export type { CreateMidnightDuchessOptions } from './midnightDuchessProject';
export {
  createLowPolyMidnightDuchessBodyRecipe,
  createLowPolyMidnightDuchessWardrobe,
  createLowPolyMidnightDuchessProject,
  createGothicGunwomanBodyRecipe,
  createGothicGunwomanWardrobe,
  createGothicGunwomanProject,
} from './lowPolyProjects';
export type { CreateLowPolyPresetOptions } from './lowPolyProjects';

export const RECOMMENDED_BODY_OPTIONS: BodyCompileOptions = {
  continuousKnees: 'both',
  continuousElbows: 'both',
  sculptedFeet: true,
};

export interface ProceduralActorOptions {
  face?: ProceduralFaceOptions;
  body?: BodyCompileOptions;
  materialEnhancements?: StylizedMaterialEnhancements;
  hair?: ProceduralHairOptions;
}

/** Consume a native character document in a Three scene without React, loaders, or DOM. */
export function createProceduralActor(
  data: unknown,
  lighting?: ViewportLightingMode,
  options?: ProceduralActorOptions,
) {
  const { project } = readCharacterDocument(data);
  if (project.buildMode !== 'procedural') throw new Error('This project uses a legacy body. Choose Procedural before exporting it for the runtime.');
  const rig = createCanonicalRig();
  rig.helper.visible = false;
  const bundle = createStylizedMaterialBundle(project.material, options?.materialEnhancements);
  if (lighting) bundle.update(project.material, lighting);
  const actor = assembleProceduralCharacter(
    rig,
    project,
    bundle,
    false,
    options?.face,
    options?.body,
    options?.hair,
  );
  let elapsed = 0;
  return {
    object: rig.rootGroup,
    rig,
    face: actor.face,
    update(delta: number, motion: MotionState = project.motion.activeState) {
      if (!Number.isFinite(delta) || delta < 0) return;
      elapsed += delta;
      evaluateProceduralMotion(rig, { ...project.motion, activeState: motion }, elapsed);
      const baseElev = project.proceduralBody.rootElevation ?? 0;
      if (baseElev > 0) {
        const floatBob = Math.sin(elapsed * 2.0) * 0.045;
        rig.bones.root.position.y = (baseElev + floatBob) / Math.max(0.5, project.proportions.height);
      }
      actor.update(delta);
    },
    restartMotion() {
      elapsed = 0;
    },
    setLighting(mode: ViewportLightingMode) {
      bundle.update(project.material, mode);
      actor.syncLighting();
    },
    dispose() {
      rig.rootGroup.removeFromParent();
      actor.dispose();
      bundle.dispose();
      rig.helper.dispose();
      rig.skeleton.dispose();
    },
  };
}
