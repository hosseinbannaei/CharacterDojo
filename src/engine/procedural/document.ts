import { z } from 'zod';
import { CharacterProjectV1Schema, type CharacterProjectV1 } from '../schema/characterSchema';

export const ProceduralCharacterDocumentSchema = z.object({
  format: z.literal('wrench.character'),
  version: z.literal(1),
  compiler: z.literal('wrench.procedural.v1'),
  units: z.literal('meters'),
  project: CharacterProjectV1Schema,
});

export type ProceduralCharacterDocument = z.infer<typeof ProceduralCharacterDocumentSchema>;

export function makeCharacterDocument(project: CharacterProjectV1): ProceduralCharacterDocument {
  return ProceduralCharacterDocumentSchema.parse({
    format: 'wrench.character', version: 1, compiler: 'wrench.procedural.v1', units: 'meters', project,
  });
}

export function readCharacterDocument(data: unknown): ProceduralCharacterDocument {
  if (!data || typeof data !== 'object') throw new Error('Select a saved CharacterDojo project.');
  if ('format' in data) return ProceduralCharacterDocumentSchema.parse(data);
  if ('version' in data && 'proportions' in data && 'buildMode' in data) {
    return makeCharacterDocument(CharacterProjectV1Schema.parse(data));
  }
  throw new Error('Select a saved CharacterDojo project.');
}
