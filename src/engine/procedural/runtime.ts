import { evaluateProceduralMotion } from '../motion/proceduralMotion';
import { createCanonicalRig } from '../rig/canonicalRig';
import type { MotionState } from '../schema/characterSchema';
import { createStylizedMaterialBundle, type ViewportLightingMode } from '../shaders/noirToonMaterial';
import { assembleProceduralCharacter } from './assemble';
import { readCharacterDocument } from './document';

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

/** Consume a native character document in a Three scene without React, loaders, or DOM. */
export function createProceduralActor(data: unknown, lighting?: ViewportLightingMode) {
  const { project } = readCharacterDocument(data);
  if (project.buildMode !== 'procedural') throw new Error('This project uses a legacy body. Choose Procedural before exporting it for the runtime.');
  const rig = createCanonicalRig();
  rig.helper.visible = false;
  const bundle = createStylizedMaterialBundle(project.material);
  if (lighting) bundle.update(project.material, lighting);
  const actor = assembleProceduralCharacter(rig, project, bundle);
  let elapsed = 0;
  return {
    object: rig.rootGroup,
    rig,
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
    dispose() {
      rig.rootGroup.removeFromParent();
      actor.dispose();
      bundle.dispose();
      rig.helper.dispose();
      rig.skeleton.dispose();
    },
  };
}
