import React from 'react';
import { createRoot } from 'react-dom/client';
import type { WrenchProjectDocument } from '../engine/project/projectSchema';
import { createReferenceShowcaseProject } from '../engine/project/referenceProject';
import { PlayerApp, type PlayerManifest } from './PlayerApp';

async function bootstrap(): Promise<void> {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Missing #root element for standalone player.');
  }

  let manifest: PlayerManifest | undefined;
  let project: WrenchProjectDocument | undefined;
  let notice: string | null = null;

  try {
    const manifestRes = await fetch('./manifest.json');
    if (manifestRes.ok) {
      manifest = (await manifestRes.json()) as PlayerManifest;
    }
  } catch {
    // Manifest missing in dev is handled below.
  }

  try {
    const packRes = await fetch('./project.pack.json');
    if (packRes.ok) {
      project = (await packRes.json()) as WrenchProjectDocument;
    }
  } catch {
    // Pack missing in dev falls back to reference showcase project.
  }

  if (!project) {
    project = createReferenceShowcaseProject();
    notice = 'Dev fallback: loaded reference showcase project (project.pack.json not found).';
  }

  const root = createRoot(rootEl);
  root.render(
    React.createElement(
      React.StrictMode,
      null,
      React.createElement(PlayerApp, {
        initialProject: project,
        initialManifest: manifest,
        wsUrl: manifest?.wsUrl,
        standaloneMode: true,
        notice,
      }),
    ),
  );
}

void bootstrap();
