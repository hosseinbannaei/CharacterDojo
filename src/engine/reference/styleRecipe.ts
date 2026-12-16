import { z } from 'zod';
import {
  CharacterProjectV1Schema, ProportionsSchema, RuffleCostumeSchema, type CharacterProjectV1,
} from '../schema/characterSchema';

const color = z.string().regex(/^#[a-f\d]{6}$/i);
const looks = z.object({
  face: z.enum(['eyes', 'visor', 'grin', 'blank']).optional(),
  profile: z.enum(['neutral', 'vanguard', 'specter', 'hourglass']).optional(),
  hair: z.enum(['none', 'crest', 'swept', 'twin-tails']).optional(),
  hairLength: z.number().min(0.4).max(1.6).optional(),
  hairSpread: z.number().min(.65).max(1.4).optional(),
  hairFlow: z.number().min(0).max(1).optional(),
  hairSheen: z.number().min(0).max(1).optional(),
  fringeColor: color.optional(),
  costume: RuffleCostumeSchema.nullable().optional(),
}).strict();

const colors = z.object({
  primaryColor: color.optional(),
  secondaryColor: color.optional(),
  accentColor: color.optional(),
  rimColor: color.optional(),
  faceColor: color.optional(),
}).strict();

export const ReferenceStyleSchema = z.object({
  format: z.literal('wrench.reference-style'),
  version: z.literal(1),
  name: z.string().trim().min(1).max(64),
  proportions: ProportionsSchema.partial().optional(),
  look: looks.optional(),
  colors: colors.optional(),
  evidence: z.array(z.object({
    feature: z.string().trim().min(1).max(100),
    status: z.enum(['observed', 'inferred', 'unsupported']),
  }).strict()).max(32).default([]),
}).strict();
export type ReferenceStyle = z.infer<typeof ReferenceStyleSchema>;

/** An original interpretation with reusable construction parameters. */
export const SHADOW_HARLEQUIN: ReferenceStyle = ReferenceStyleSchema.parse({
  format: 'wrench.reference-style',
  version: 1,
  name: 'Shadow Harlequin',
  proportions: { bulk: .87, shoulderWidth: .88, hipWidth: 1.13, torsoBulk: .89, armThickness: .75,
    legThickness: .83, legLength: 1.08, headScale: 1.10, handScale: .85, footScale: .85 },
  look: { face: 'grin', profile: 'hourglass', hair: 'twin-tails', hairLength: 1.16, hairFlow: .76,
    hairSpread: 1.08, hairSheen: .72, fringeColor: '#f2e9f7',
    costume: { ruff: 1.16, skirt: 1.2, diamonds: 5, contrastGlove: true } },
  colors: { primaryColor: '#342b3d', secondaryColor: '#44364e', accentColor: '#aa59f4',
    rimColor: '#ad82e7', faceColor: '#b66aff' },
  evidence: [
    { feature: 'Violet crossed eyes and jagged ivory grin', status: 'observed' },
    { feature: 'High twin tails, pale fringe, and split-color gloves', status: 'observed' },
    { feature: 'Sharp throat ruff, puff sleeves, pleated skirt, and diamond tights', status: 'observed' },
    { feature: 'Depth and joint proportions adapted to the game rig', status: 'inferred' },
  ],
});

export function applyReferenceStyle(project: CharacterProjectV1, input: unknown): CharacterProjectV1 {
  const style = ReferenceStyleSchema.parse(input);
  const { costume, ...look } = style.look ?? {};
  const { faceColor, ...palette } = style.colors ?? {};
  return CharacterProjectV1Schema.parse({
    ...project,
    name: style.name,
    buildMode: 'procedural',
    proportions: { ...project.proportions, ...style.proportions },
    proceduralBody: {
      ...project.proceduralBody, ...look, correction: undefined,
      costume: costume === null ? undefined : costume ?? project.proceduralBody.costume,
    },
    material: { ...project.material, ...palette },
    faceMask: { ...project.faceMask, ...(faceColor ? { color: faceColor } : {}) },
  });
}

export function makeShadowHarlequin(project: CharacterProjectV1): CharacterProjectV1 {
  const styled = applyReferenceStyle(project, SHADOW_HARLEQUIN);
  return {
    ...styled,
    id: 'shadow_harlequin',
    proceduralBody: { ...styled.proceduralBody, topology: 'continuous', detail: 'smooth', armor: false, cape: false },
    parts: { weapon: 'weapon/none' },
    faceMask: { ...styled.faceMask, scale: 1, tilt: 0, offsetY: .02, emissiveIntensity: 1.4 },
    material: { ...styled.material, ps1Snap: .04, rimIntensity: 1.22, outlineWidth: .008 },
  };
}
