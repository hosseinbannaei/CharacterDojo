import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  GameButton,
  GameInput,
  GamePanel,
  GameSelect,
  GameSlider,
  GameTabs,
  GameToggle,
  GameUIProvider,
} from 'wrench-gui';
import type { CharacterProjectV1 } from '../engine/schema/characterSchema';
import type { WrenchProjectDocument, ZoneDef } from '../engine/project/projectSchema';
import {
  createReferenceShowcaseProject,
  createSecondTemplateProject,
} from '../engine/project/referenceProject';
import { createStorageAdapter } from '../engine/project/storageAdapter';
import type { CompiledChunk } from '../engine/world/worldCompiler';
import {
  buildChunkMesh,
  buildZoneStaticProps,
  disposeObject3D,
  LIGHTING_PRESETS,
} from '../engine/world/worldRenderer';
import {
  addDoorWithKey,
  computeExportSummary,
  createStudioHistory,
  duplicateTemplateVariant,
  pushStudioEdit,
  redoStudio,
  undoStudio,
  updateEncounterRule,
  updateEntityPosition,
  type StudioEntityType,
} from './studioState';

export interface WrenchStudioProps {
  onOpenCharacterForge?: (character: CharacterProjectV1) => void;
  onPlaytest?: (doc: WrenchProjectDocument) => void;
  activeCharacterProject?: CharacterProjectV1 | null;
}

type StudioTabId = 'projects' | 'world' | 'characters' | 'rules' | 'export';

interface SelectedEntityRef {
  type: StudioEntityType;
  id: string;
}

function downloadJsonFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function makePreviewChunk(zone: ZoneDef, seed: number): CompiledChunk {
  const size = 16;
  const stride = size + 1;
  const heightGrid = new Array<number>(stride * stride).fill(0);
  return {
    zoneId: zone.id,
    generatorVersion: '1.0.0',
    seed,
    cx: 0,
    cz: 0,
    size,
    heightGrid,
    placements: [],
    dressing: [],
    digest: `preview_${zone.id}_${seed}`,
  };
}

function WorldPreviewCanvas({
  zone,
  seed,
  topDown,
}: {
  zone: ZoneDef;
  seed: number;
  topDown: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = host.clientWidth || 560;
    const height = host.clientHeight || 320;
    const scene = new THREE.Scene();
    const preset = LIGHTING_PRESETS.daylight;
    scene.background = new THREE.Color(preset.background);
    scene.fog = new THREE.Fog(preset.fogColor, preset.fogNear, preset.fogFar);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    if (topDown) {
      camera.position.set(0, 38, 0.01);
      camera.lookAt(0, 0, 0);
    } else {
      camera.position.set(22, 18, 22);
      camera.lookAt(0, 1, 0);
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(preset.ambientColor, preset.ambientIntensity);
    const hemi = new THREE.HemisphereLight(
      preset.hemiSkyColor,
      preset.hemiGroundColor,
      preset.hemiIntensity,
    );
    const key = new THREE.DirectionalLight(preset.keyColor, preset.keyIntensity);
    key.position.set(...preset.keyPosition);
    scene.add(ambient, hemi, key);

    const chunkGroup = buildChunkMesh(makePreviewChunk(zone, seed), zone.kind);
    const propsGroup = buildZoneStaticProps(zone, [], []);
    scene.add(chunkGroup, propsGroup);

    renderer.render(scene, camera);

    return () => {
      disposeObject3D(chunkGroup);
      disposeObject3D(propsGroup);
      renderer.dispose();
      host.innerHTML = '';
    };
  }, [zone, seed, topDown]);

  return (
    <div
      ref={hostRef}
      style={{
        width: '100%',
        height: 320,
        borderRadius: 8,
        overflow: 'hidden',
        border: '1px solid rgba(255,255,255,0.12)',
      }}
    />
  );
}

export function WrenchStudio({
  onOpenCharacterForge,
  onPlaytest,
  activeCharacterProject,
}: WrenchStudioProps) {
  const storage = useMemo(
    () =>
      createStorageAdapter(
        typeof window !== 'undefined' && window.localStorage
          ? {
              getItem: (k) => window.localStorage.getItem(k),
              setItem: (k, v) => window.localStorage.setItem(k, v),
              removeItem: (k) => window.localStorage.removeItem(k),
            }
          : undefined,
      ),
    [],
  );

  const [history, setHistory] = useState(() =>
    createStudioHistory(createReferenceShowcaseProject(1337)),
  );
  const [activeTab, setActiveTab] = useState<StudioTabId>('projects');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('hub');
  const [entitySearch, setEntitySearch] = useState<string>('');
  const [selectedEntity, setSelectedEntity] = useState<SelectedEntityRef | null>(null);
  const [gridSnap, setGridSnap] = useState<number>(0.5);
  const [topDown, setTopDown] = useState<boolean>(false);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('');
  const [variantName, setVariantName] = useState<string>('Showcase Variant');
  const [statusMessage, setStatusMessage] = useState<string>('Ready.');
  const [encounterMeta, setEncounterMeta] = useState<{ hp: number; damage: number; telegraphMs: number }>({
    hp: 100,
    damage: 15,
    telegraphMs: 450,
  });
  const [raceMaxSpeed, setRaceMaxSpeed] = useState<number>(36);

  const doc = history.present;
  const currentZone = useMemo(
    () => doc.zones.find((z) => z.id === selectedZoneId) ?? doc.zones[0]!,
    [doc.zones, selectedZoneId],
  );

  const selectedCharacter = useMemo(
    () =>
      doc.characters.find((c) => c.id === selectedCharacterId) ??
      activeCharacterProject ??
      doc.characters[0] ??
      null,
    [doc.characters, selectedCharacterId, activeCharacterProject],
  );

  const exportSummary = useMemo(
    () => computeExportSummary(doc, `build_${doc.projectId}_r${doc.revision}`),
    [doc],
  );

  const commitEdit = (nextDoc: WrenchProjectDocument, label: string) => {
    setHistory((prev) => pushStudioEdit(prev, nextDoc, label));
    setStatusMessage(label);
  };

  const hierarchyItems = useMemo(() => {
    const q = entitySearch.trim().toLowerCase();
    const list: Array<{ type: StudioEntityType; id: string; label: string; pos: { x: number; y: number; z: number } }> = [
      ...currentZone.spawns.map((s) => ({ type: 'spawn' as const, id: s.id, label: `Spawn: ${s.id}`, pos: s.position })),
      ...currentZone.doors.map((d) => ({ type: 'door' as const, id: d.id, label: `Door: ${d.label}`, pos: d.position })),
      ...currentZone.npcs.map((n) => ({ type: 'npc' as const, id: n.id, label: `NPC: ${n.id}`, pos: n.position })),
      ...currentZone.portals.map((p) => ({ type: 'portal' as const, id: p.id, label: `Portal: ${p.id}`, pos: p.position })),
    ];
    if (!q) return list;
    return list.filter((item) => item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q));
  }, [currentZone, entitySearch]);

  const activeEntityItem = useMemo(() => {
    if (!selectedEntity) return null;
    return hierarchyItems.find((i) => i.type === selectedEntity.type && i.id === selectedEntity.id) ?? null;
  }, [hierarchyItems, selectedEntity]);

  const jumpToIssue = (path: string) => {
    if (path.startsWith('zones')) {
      setActiveTab('world');
    } else if (path.startsWith('characters')) {
      setActiveTab('characters');
    } else {
      setActiveTab('rules');
    }
    setStatusMessage(`Jumped to ${path}`);
  };

  return (
    <GameUIProvider>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16, minHeight: '100vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0 }}>{doc.name}</h2>
            <small>
              {doc.projectId} · rev {doc.revision} · {statusMessage}
            </small>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <GameButton id="studio-undo" onActivate={() => setHistory((h) => undoStudio(h))}>Undo</GameButton>
            <GameButton id="studio-redo" onActivate={() => setHistory((h) => redoStudio(h))}>Redo</GameButton>
            <GameButton id="studio-playtest" variant="primary" onActivate={() => onPlaytest?.(doc)}>Playtest</GameButton>
          </div>
        </div>

        <GameTabs
          activeTabId={activeTab}
          onChange={(tab: string) => setActiveTab(tab as StudioTabId)}
          tabs={[
            { id: 'projects', label: 'Projects' },
            { id: 'world', label: 'World' },
            { id: 'characters', label: 'Characters' },
            { id: 'rules', label: 'Rules & Story' },
            { id: 'export', label: 'Export' },
          ]}
        />

        {activeTab === 'projects' && (
          <GamePanel title="Projects & Drafts">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <GameButton
                id="proj-new-showcase"
                onActivate={() => {
                  const fresh = createReferenceShowcaseProject(1337);
                  setHistory(createStudioHistory(fresh));
                  setSelectedZoneId(fresh.startZoneId);
                  setStatusMessage('Created Reference Showcase project.');
                }}
              >
                New Reference Showcase
              </GameButton>
              <GameButton
                id="proj-new-second"
                onActivate={() => {
                  const fresh = createSecondTemplateProject();
                  setHistory(createStudioHistory(fresh));
                  setSelectedZoneId(fresh.startZoneId);
                  setStatusMessage('Created Second Template project.');
                }}
              >
                New Second Template
              </GameButton>
              <GameButton
                id="proj-save-draft"
                onActivate={() => {
                  storage.saveDraft(doc.projectId, doc);
                  setStatusMessage('Draft saved.');
                }}
              >
                Save Draft
              </GameButton>
              <GameButton
                id="proj-recover-draft"
                onActivate={() => {
                  const recovered = storage.recoverLatest(doc.projectId);
                  if (recovered) {
                    setHistory(createStudioHistory(recovered));
                    setStatusMessage(`Recovered draft rev ${recovered.revision}.`);
                  } else {
                    setStatusMessage('No draft found to recover.');
                  }
                }}
              >
                Recover Draft
              </GameButton>
              <GameButton
                id="proj-commit-rev"
                variant="primary"
                onActivate={() => {
                  const committed = storage.commitRevision(doc.projectId, doc);
                  setHistory(createStudioHistory(committed));
                  setStatusMessage(`Committed revision ${committed.revision}.`);
                }}
              >
                Commit Revision
              </GameButton>
              <GameButton
                id="proj-export-src"
                onActivate={() => {
                  downloadJsonFile(`${doc.projectId}.wrench.json`, storage.exportSourceJson(doc));
                  setStatusMessage('Exported .wrench.json source.');
                }}
              >
                Export .wrench.json
              </GameButton>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <span>Import .wrench.json</span>
                <input
                  type="file"
                  accept=".json,.wrench.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    file.text().then((text) => {
                      const imported = storage.importSourceJson(text);
                      setHistory(createStudioHistory(imported));
                      setSelectedZoneId(imported.startZoneId);
                      setStatusMessage(`Imported ${imported.name}.`);
                    });
                  }}
                />
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <GameInput
                value={variantName}
                onChange={(val: string) => setVariantName(val)}
                placeholder="Template variant name"
              />
              <GameButton
                id="proj-dup-variant"
                onActivate={() => {
                  const variant = duplicateTemplateVariant(doc, variantName || 'Variant');
                  setHistory(createStudioHistory(variant));
                  setStatusMessage(`Duplicated template variant "${variant.name}".`);
                }}
              >
                Duplicate Variant
              </GameButton>
            </div>
          </GamePanel>
        )}

        {activeTab === 'world' && (
          <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 280px', gap: 12 }}>
            <GamePanel title="Zone & Hierarchy">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <GameSelect
                  value={currentZone.id}
                  onChange={(val: string) => {
                    setSelectedZoneId(val);
                    setSelectedEntity(null);
                  }}
                  options={doc.zones.map((z) => ({ value: z.id, label: z.name }))}
                />
                <GameInput
                  value={entitySearch}
                  onChange={(val: string) => setEntitySearch(val)}
                  placeholder="Search entities..."
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  <GameButton
                    id="world-add-door"
                    onActivate={() => {
                      const id = `door_${Date.now().toString(36)}`;
                      const keyId = `key_${Date.now().toString(36)}`;
                      commitEdit(addDoorWithKey(doc, currentZone.id, id, keyId, { x: 0, y: 0, z: -6 }), 'Add door with key');
                    }}
                  >
                    + Door
                  </GameButton>
                  <GameButton
                    id="world-add-spawn"
                    onActivate={() => {
                      const next = JSON.parse(JSON.stringify(doc)) as WrenchProjectDocument;
                      const z = next.zones.find((item) => item.id === currentZone.id);
                      if (z) {
                        z.spawns.push({
                          id: `spawn_${Date.now().toString(36)}`,
                          position: { x: 0, y: 0, z: 0 },
                          rotationY: 0,
                        });
                        commitEdit(next, 'Add spawn');
                      }
                    }}
                  >
                    + Spawn
                  </GameButton>
                  <GameButton
                    id="world-add-npc"
                    onActivate={() => {
                      const next = JSON.parse(JSON.stringify(doc)) as WrenchProjectDocument;
                      const z = next.zones.find((item) => item.id === currentZone.id);
                      const charId = next.characters[0]?.id;
                      if (z && charId) {
                        z.npcs.push({
                          id: `npc_${Date.now().toString(36)}`,
                          characterId: charId,
                          position: { x: 2, y: 0, z: 2 },
                        });
                        commitEdit(next, 'Add NPC');
                      }
                    }}
                  >
                    + NPC
                  </GameButton>
                  <GameButton
                    id="world-add-pickup"
                    onActivate={() => {
                      const next = JSON.parse(JSON.stringify(doc)) as WrenchProjectDocument;
                      const z = next.zones.find((item) => item.id === currentZone.id);
                      const itemId = `pickup_${Date.now().toString(36)}`;
                      if (z) {
                        next.items.push({
                          id: itemId,
                          name: 'Pickup Item',
                          kind: 'consumable',
                          description: 'Authored pickup',
                          stackable: true,
                        });
                        z.itemIds.push(itemId);
                        commitEdit(next, 'Add pickup');
                      }
                    }}
                  >
                    + Pickup
                  </GameButton>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 240, overflowY: 'auto' }}>
                  {hierarchyItems.map((item) => (
                    <GameButton
                      key={`${item.type}:${item.id}`}
                      id={`entity-${item.type}-${item.id}`}
                      variant={
                        selectedEntity?.type === item.type && selectedEntity?.id === item.id
                          ? 'primary'
                          : 'ghost'
                      }
                      onActivate={() => setSelectedEntity({ type: item.type, id: item.id })}
                    >
                      {item.label}
                    </GameButton>
                  ))}
                </div>
              </div>
            </GamePanel>

            <GamePanel title={`Preview: ${currentZone.name}`}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
                <GameToggle checked={topDown} onChange={(val: boolean) => setTopDown(val)} label="Top-Down View" />
                <div style={{ width: 160 }}>
                  <GameSlider
                    label={`Grid Snap (${gridSnap}m)`}
                    min={0.25}
                    max={2}
                    step={0.25}
                    value={gridSnap}
                    onChange={(val: number) => setGridSnap(val)}
                  />
                </div>
              </div>
              <WorldPreviewCanvas zone={currentZone} seed={doc.seed} topDown={topDown} />
            </GamePanel>

            <GamePanel title="Inspector">
              {activeEntityItem ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong>{activeEntityItem.label}</strong>
                  <small>
                    Position: ({activeEntityItem.pos.x}, {activeEntityItem.pos.y}, {activeEntityItem.pos.z})
                  </small>
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <GameSlider
                      key={axis}
                      label={axis.toUpperCase()}
                      min={-32}
                      max={32}
                      step={gridSnap}
                      value={activeEntityItem.pos[axis]}
                      onChange={(val: number) => {
                        const nextPos = { ...activeEntityItem.pos, [axis]: val };
                        commitEdit(
                          updateEntityPosition(
                            doc,
                            currentZone.id,
                            activeEntityItem.type,
                            activeEntityItem.id,
                            nextPos,
                            gridSnap,
                          ),
                          `Move ${activeEntityItem.id} ${axis}`,
                        );
                      }}
                    />
                  ))}
                </div>
              ) : (
                <p>Select an entity in the hierarchy to inspect and move it.</p>
              )}
            </GamePanel>
          </div>
        )}

        {activeTab === 'characters' && (
          <GamePanel title="Actors & Personality">
            <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {doc.characters.map((ch) => (
                  <GameButton
                    key={ch.id}
                    id={`char-${ch.id}`}
                    variant={selectedCharacter?.id === ch.id ? 'primary' : 'default'}
                    onActivate={() => setSelectedCharacterId(ch.id)}
                  >
                    {ch.name}
                  </GameButton>
                ))}
              </div>
              <div>
                {selectedCharacter ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <h3 style={{ margin: 0 }}>{selectedCharacter.name}</h3>
                    <small>ID: {selectedCharacter.id} · Mode: {selectedCharacter.buildMode}</small>
                    <div>
                      <GameButton
                        id="char-open-forge"
                        variant="primary"
                        onActivate={() => onOpenCharacterForge?.(selectedCharacter)}
                      >
                        Edit in Dojo Forge
                      </GameButton>
                    </div>
                  </div>
                ) : (
                  <p>No characters in project.</p>
                )}
              </div>
            </div>
          </GamePanel>
        )}

        {activeTab === 'rules' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <GamePanel title="Encounter & Mode Rules">
              {doc.encounters.map((enc) => (
                <div key={enc.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                  <strong>{enc.name}</strong>
                  <GameSlider
                    label={`Waves (${enc.waves})`}
                    min={1}
                    max={10}
                    step={1}
                    value={enc.waves}
                    onChange={(val: number) =>
                      commitEdit(updateEncounterRule(doc, enc.id, { waves: val }), `Update ${enc.id} waves`)
                    }
                  />
                  <GameSlider
                    label={`HP (${encounterMeta.hp})`}
                    min={20}
                    max={500}
                    step={10}
                    value={encounterMeta.hp}
                    onChange={(val: number) => setEncounterMeta((m) => ({ ...m, hp: val }))}
                  />
                  <GameSlider
                    label={`Damage (${encounterMeta.damage})`}
                    min={5}
                    max={100}
                    step={5}
                    value={encounterMeta.damage}
                    onChange={(val: number) => setEncounterMeta((m) => ({ ...m, damage: val }))}
                  />
                  <GameSlider
                    label={`Telegraph (${encounterMeta.telegraphMs}ms)`}
                    min={150}
                    max={1200}
                    step={50}
                    value={encounterMeta.telegraphMs}
                    onChange={(val: number) => setEncounterMeta((m) => ({ ...m, telegraphMs: val }))}
                  />
                </div>
              ))}
              {doc.fighterRules.map((rule) => (
                <div key={rule.id} style={{ marginBottom: 12 }}>
                  <strong>Fighter: {rule.name}</strong>
                  <small> · Rounds: {rule.roundsToWin} · Time: {rule.roundTimeSec}s · Ring: {rule.ringRadius}m</small>
                </div>
              ))}
              {doc.raceCourses.map((course) => (
                <div key={course.id} style={{ marginBottom: 12 }}>
                  <strong>Race: {course.name}</strong>
                  <GameSlider
                    label={`Laps (${course.laps})`}
                    min={1}
                    max={10}
                    step={1}
                    value={course.laps}
                    onChange={(val: number) => {
                      const next = JSON.parse(JSON.stringify(doc)) as WrenchProjectDocument;
                      const c = next.raceCourses.find((r) => r.id === course.id);
                      if (c) {
                        c.laps = val;
                        commitEdit(next, `Update ${course.id} laps`);
                      }
                    }}
                  />
                  <GameSlider
                    label={`Max Speed (${raceMaxSpeed})`}
                    min={10}
                    max={80}
                    step={2}
                    value={raceMaxSpeed}
                    onChange={(val: number) => setRaceMaxSpeed(val)}
                  />
                </div>
              ))}
            </GamePanel>

            <GamePanel title="Quests, Dialogue & Validation">
              {doc.quests.map((quest) => (
                <div key={quest.id} style={{ marginBottom: 12 }}>
                  <strong>Quest: {quest.title}</strong>
                  <GameInput
                    value={quest.objectives[0] ?? ''}
                    onChange={(val: string) => {
                      const next = JSON.parse(JSON.stringify(doc)) as WrenchProjectDocument;
                      const q = next.quests.find((item) => item.id === quest.id);
                      if (q) {
                        q.objectives[0] = val;
                        commitEdit(next, `Update quest ${quest.id}`);
                      }
                    }}
                  />
                </div>
              ))}
              {doc.dialogue.map((node) => (
                <div key={node.id} style={{ marginBottom: 12 }}>
                  <strong>Dialogue: {node.id}</strong>
                  <GameInput
                    value={node.text}
                    onChange={(val: string) => {
                      const next = JSON.parse(JSON.stringify(doc)) as WrenchProjectDocument;
                      const d = next.dialogue.find((item) => item.id === node.id);
                      if (d) {
                        d.text = val;
                        commitEdit(next, `Update dialogue ${node.id}`);
                      }
                    }}
                  />
                </div>
              ))}
              <div style={{ marginTop: 12 }}>
                <strong>Event Trace Preview</strong>
                <pre style={{ fontSize: 11, opacity: 0.85 }}>
                  {history.past.slice(-5).map((cmd) => `• ${cmd.label}`).join('\n') || 'No edits yet.'}
                </pre>
              </div>
              <div>
                <strong>Live Validation ({exportSummary.issues.length} issues)</strong>
                {exportSummary.issues.map((issue, idx) => (
                  <div key={`${issue.path}:${idx}`}>
                    <GameButton
                      id={`issue-jump-${idx}`}
                      variant="danger"
                      onActivate={() => jumpToIssue(issue.path)}
                    >
                      {issue.path}: {issue.message}
                    </GameButton>
                  </div>
                ))}
              </div>
            </GamePanel>
          </div>
        )}

        {activeTab === 'export' && (
          <GamePanel title="Export & Release Gate">
            <p>
              Valid: <strong>{exportSummary.valid ? 'YES' : 'NO'}</strong> · Procedural-only gate:{' '}
              <strong>{exportSummary.bundleScan.ok ? 'PASS' : 'FAIL'}</strong> · Files:{' '}
              {exportSummary.bundleScan.fileCount} ({exportSummary.bundleScan.totalBytes} bytes)
            </p>
            {exportSummary.issues.length > 0 && (
              <ul>
                {exportSummary.issues.map((issue, idx) => (
                  <li key={`${issue.path}:${idx}`}>
                    {issue.path}: {issue.message}
                  </li>
                ))}
              </ul>
            )}
            {exportSummary.bundleScan.violations.length > 0 && (
              <ul>
                {exportSummary.bundleScan.violations.map((v, idx) => (
                  <li key={idx}>{v}</li>
                ))}
              </ul>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <GameButton
                id="export-download-all"
                variant="primary"
                onActivate={() => {
                  if (!exportSummary.valid) return;
                  downloadJsonFile('project.pack.json', exportSummary.packJson);
                  downloadJsonFile('manifest.json', JSON.stringify(exportSummary.manifest, null, 2));
                  downloadJsonFile(`${doc.projectId}.wrench.json`, exportSummary.sourceJson);
                  setStatusMessage(`Exported build ${exportSummary.buildId}.`);
                }}
              >
                Download Pack + Manifest + Source
              </GameButton>
            </div>
          </GamePanel>
        )}

        <div className="flex flex-wrap gap-3 text-xs text-zinc-400">
          <span>Ctrl+Z: Undo</span>
          <span>Ctrl+Y: Redo</span>
          <span>Snap: {gridSnap}m</span>
        </div>
      </div>
    </GameUIProvider>
  );
}
