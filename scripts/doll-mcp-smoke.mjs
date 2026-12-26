import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createProceduralActor, readCharacterDocument } from '../dist-runtime/runtime.js';

const reviewDir = process.argv[2];
const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'doll-mcp-smoke-'));

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.resolve('scripts/doll-mcp.mjs'), tmpDir],
});

const client = new Client({ name: 'doll-mcp-smoke-client', version: '1.0.0' });

try {
  await client.connect(transport);

  const presets = ['scout', 'heavy', 'specter'];
  const createdDocs = {};

  // 1. Create all three variants and verify saved documents + read_character
  for (const preset of presets) {
    const id = `doll_${preset}_smoke`;
    const createRes = await client.callTool({
      name: 'create_doll_variant',
      arguments: {
        id,
        name: `Smoke ${preset}`,
        seed: 777,
        preset,
      },
    });
    assert.equal(
      createRes.isError ?? false,
      false,
      `create_doll_variant failed for ${preset}: ${createRes.content?.[0]?.text}`,
    );
    const created = readCharacterDocument(JSON.parse(createRes.content[0].text));
    createdDocs[preset] = created;

    const readRes = await client.callTool({
      name: 'read_character',
      arguments: { id },
    });
    assert.equal(readRes.isError ?? false, false, `read_character failed for ${preset}`);
    const loaded = readCharacterDocument(JSON.parse(readRes.content[0].text));
    assert.deepEqual(loaded, created, `read_character mismatch for ${preset}`);

    // Compile actor and step idle/walk/action
    const actor = createProceduralActor(loaded);
    actor.update(0.016, 'idle');
    actor.update(0.016, 'walk');
    actor.restartMotion();
    actor.update(0.12, preset === 'scout' ? 'ranged' : preset === 'heavy' ? 'cast' : 'melee');
    assert.equal(loaded.project.proceduralBody.face, 'blank');
    assert.ok(actor.object.getObjectByName('doll_skirt'));
    actor.dispose();
  }

  assert.notEqual(createdDocs.scout.project.proportions.shoulderWidth, createdDocs.heavy.project.proportions.shoulderWidth);
  assert.notDeepEqual(
    createdDocs.heavy.project.proceduralBody.hairRecipe.guides,
    createdDocs.specter.project.proceduralBody.hairRecipe.guides,
  );

  // 2. Verify determinism (same preset + seed => identical project)
  const detRes = await client.callTool({
    name: 'create_doll_variant',
    arguments: {
      id: 'doll_scout_det',
      name: 'Smoke scout',
      seed: 777,
      preset: 'scout',
    },
  });
  assert.equal(detRes.isError ?? false, false);
  const detDoc = readCharacterDocument(JSON.parse(detRes.content[0].text));
  assert.deepEqual(
    { ...detDoc.project, id: createdDocs.scout.project.id },
    createdDocs.scout.project,
    'Determinism check failed for scout',
  );

  // 3. Verify duplicate collision report
  const dupRes = await client.callTool({
    name: 'create_doll_variant',
    arguments: {
      id: 'doll_scout_smoke',
      preset: 'scout',
    },
  });
  assert.equal(dupRes.isError, true, 'Duplicate ID should return isError: true');
  const dupBody = JSON.parse(dupRes.content[0].text);
  assert.equal(dupBody.error, 'collision');

  // 4. Verify invalid input rejection (path traversal ID)
  let invalidRejected = false;
  try {
    const badRes = await client.callTool({
      name: 'create_doll_variant',
      arguments: {
        id: '../escape',
        preset: 'scout',
      },
    });
    if (badRes.isError) invalidRejected = true;
  } catch {
    invalidRejected = true;
  }
  assert.equal(invalidRejected, true, 'Invalid ID should be rejected');

  if (reviewDir) {
    for (const preset of presets) {
      const filename = 'doll_' + preset + '_smoke.character.json';
      await fs.copyFile(path.join(tmpDir, filename), path.resolve(reviewDir, filename), constants.COPYFILE_EXCL);
    }
  }
  console.log('Doll MCP smoke passed for Scout, Heavy and Specter.');
} finally {
  await client.close();
  await fs.rm(tmpDir, { recursive: true, force: true });
}
