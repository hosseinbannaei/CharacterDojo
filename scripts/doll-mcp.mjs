import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  createDollVariantProject,
  DollVariantOverridesSchema,
  DollVariantPresetSchema,
  makeCharacterDocument,
  readCharacterDocument,
} from '../dist-runtime/runtime.js';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const SafeIdSchema = z
  .string()
  .regex(SAFE_ID_REGEX, 'ID must be 1-64 chars of [a-zA-Z0-9_-] with no path separators.');

function resolveOutputDir() {
  const dirArg = process.argv[2];
  if (!dirArg) {
    console.error('Usage: node scripts/doll-mcp.mjs <existing-output-directory>');
    process.exit(1);
  }
  return path.resolve(dirArg);
}

async function assertExistingDirectory(dirPath) {
  let stat;
  try {
    stat = await fs.stat(dirPath);
  } catch {
    console.error(`Output directory does not exist: ${dirPath}`);
    process.exit(1);
  }
  if (!stat.isDirectory()) {
    console.error(`Output path is not a directory: ${dirPath}`);
    process.exit(1);
  }
}

function resolveCharacterFilePath(outputDir, id) {
  const validId = SafeIdSchema.parse(id);
  const target = path.resolve(outputDir, `${validId}.character.json`);
  const rel = path.relative(outputDir, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Resolved path escapes configured output directory.');
  }
  return target;
}

const outputDir = resolveOutputDir();
await assertExistingDirectory(outputDir);

const server = new McpServer({
  name: 'character-dojo-doll-mcp',
  version: '1.0.0',
});

server.registerTool(
  'create_doll_variant',
  {
    title: 'Create Doll Variant',
    description:
      'Create a deterministic Doll character variant (scout, heavy, specter) and save it to the configured output directory without overwriting.',
    inputSchema: {
      id: SafeIdSchema,
      name: z.string().min(1).max(80).optional(),
      seed: z.number().int().min(0).max(2147483647).optional(),
      preset: DollVariantPresetSchema,
      overrides: DollVariantOverridesSchema.optional(),
    },
  },
  async ({ id, name, seed, preset, overrides }) => {
    const filePath = resolveCharacterFilePath(outputDir, id);
    const project = createDollVariantProject(preset, {
      id,
      name,
      seed,
      overrides,
    });
    const doc = makeCharacterDocument(project);
    const validated = readCharacterDocument(doc);
    const payload = `${JSON.stringify(validated, null, 2)}\n`;

    const tempPath = path.join(outputDir, '.' + randomUUID() + '.tmp');
    try {
      await fs.writeFile(tempPath, payload, { encoding: 'utf8', flag: 'wx' });
      try {
        await fs.link(tempPath, filePath);
      } catch (error) {
        if (!['EPERM', 'EACCES', 'EXDEV', 'ENOTSUP', 'EOPNOTSUPP'].includes(error?.code)) throw error;
        await fs.copyFile(tempPath, filePath, constants.COPYFILE_EXCL);
      } finally {
        await fs.unlink(tempPath);
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'EEXIST') {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'collision',
                message: `Character '${id}' already exists at ${filePath}. Refusing to overwrite.`,
              }),
            },
          ],
        };
      }
      throw err;
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(validated),
        },
      ],
    };
  },
);

server.registerTool(
  'read_character',
  {
    title: 'Read Character',
    description: 'Read and validate a saved character document by ID from the configured output directory.',
    inputSchema: {
      id: SafeIdSchema,
    },
  },
  async ({ id }) => {
    const filePath = resolveCharacterFilePath(outputDir, id);
    let raw;
    try {
      raw = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'not_found',
                message: `Character '${id}' was not found in ${outputDir}.`,
              }),
            },
          ],
        };
      }
      throw err;
    }

    const validated = readCharacterDocument(JSON.parse(raw));
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(validated),
        },
      ],
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
