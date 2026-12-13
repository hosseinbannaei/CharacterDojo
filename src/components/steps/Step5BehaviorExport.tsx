import React, { useState } from 'react';
import { Download, FileJson, Box, CheckCircle2 } from 'lucide-react';
import type { CanonicalRig } from '../../engine/rig/canonicalRig';
import { exportCharacterGlb, exportCharacterJson } from '../../engine/export/glbExporter';
import type { BehaviorConfig } from '../../engine/schema/characterSchema';
import { readCharacterDocument } from '../../engine/procedural/document';
import { useCharacterStore } from '../../store/useCharacterStore';

interface Step5Props {
  rig: CanonicalRig | null;
}

export const Step5BehaviorExport: React.FC<Step5Props> = ({ rig }) => {
  const project = useCharacterStore((s) => s.project);
  const setProjectName = useCharacterStore((s) => s.setProjectName);
  const updateBehavior = useCharacterStore((s) => s.updateBehavior);
  const loadProject = useCharacterStore((s) => s.loadProject);
  const [importError, setImportError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const handleExportGlb = async () => {
    if (!rig) return;
    setExportStatus('Exporting GLB...');
    try {
      await exportCharacterGlb(rig.rootGroup, project);
      setExportStatus('Exported .glb');
    } catch {
      setExportStatus('Could not export GLB. The character project can still be saved as JSON.');
    }
  };

  const handleExportJson = () => {
    exportCharacterJson(project);
    setExportStatus('Exported .character.json!');
    setTimeout(() => setExportStatus(null), 2500);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label className="block text-xs text-zinc-300">
          Open character JSON
          <input type="file" accept=".json,application/json"
            className="mt-1 block w-full text-xs text-zinc-400"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!file) return;
              try {
                if (file.size > 10_000_000) throw new Error('Select a character file under 10 MB.');
                const data: unknown = JSON.parse(await file.text());
                loadProject(readCharacterDocument(data).project);
                setImportError(null);
              } catch (error) {
                setImportError(error instanceof Error ? error.message : 'The character could not be opened.');
              }
            }} />
        </label>
        {importError && <p role="alert" className="text-xs text-red-300">{importError}</p>}
      </div>
      {/* Identity */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">Character Name</label>
          <input
            type="text"
            value={project.name}
            onChange={(e) => setProjectName(e.target.value)}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">Archetype</label>
          <select
            value={project.behavior.archetype}
            onChange={(e) =>
              updateBehavior({ archetype: e.target.value as BehaviorConfig['archetype'] })
            }
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
          >
            <option value="assassin">Assassin</option>
            <option value="juggernaut">Juggernaut</option>
            <option value="mage">Mage</option>
            <option value="ranger">Ranger</option>
            <option value="support">Support</option>
          </select>
        </div>
      </div>

      {/* Gameplay Stats */}
      <div className="grid grid-cols-2 gap-2.5 border-t border-zinc-800/80 pt-3">
        {(
          [
            ['moveSpeed', 'Move Speed'],
            ['turnRate', 'Turn Rate'],
            ['attackRange', 'Attack Range'],
            ['attackRate', 'Attack Rate'],
            ['hitboxRadius', 'Hitbox Radius'],
            ['castPoint', 'Cast Point (s)'],
          ] as const
        ).map(([key, label]) => (
          <div key={key}>
            <label className="mb-1 block text-[11px] text-zinc-400">{label}</label>
            <input
              type="number"
              step="0.1"
              value={project.behavior[key]}
              onChange={(e) =>
                updateBehavior({ [key]: parseFloat(e.target.value) || 0 })
              }
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>
        ))}
      </div>

      {/* Live JSON Preview */}
      <div className="border-t border-zinc-800/80 pt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Behavior & Rig JSON
          </span>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
            Zod Validated
          </span>
        </div>
        <pre className="max-h-36 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[10px] leading-relaxed text-zinc-400">
          {JSON.stringify(
            {
              id: project.id,
              name: project.name,
              skeleton: project.skeleton,
              behavior: project.behavior,
              motion: { activeState: project.motion.activeState, quantizeHz: project.motion.quantizeHz },
            },
            null,
            2,
          )}
        </pre>
      </div>

      {/* Export Buttons */}
      <div className="space-y-2 border-t border-zinc-800/80 pt-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleExportGlb}
            className="flex items-center justify-center gap-2 rounded-lg bg-amber-500 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <Box className="h-4 w-4" />
            Export .GLB
          </button>
          <button
            onClick={handleExportJson}
            className="flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800 py-2.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
          >
            <FileJson className="h-4 w-4 text-sky-400" />
            Export .JSON
          </button>
        </div>

        <button
          onClick={async () => {
            await handleExportGlb();
            handleExportJson();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 py-2 text-xs font-medium text-zinc-300 ring-1 ring-zinc-700 hover:bg-zinc-800"
        >
          <Download className="h-3.5 w-3.5" />
          Download Full Character Bundle (.GLB + .JSON)
        </button>

        {exportStatus && (
          <div className="flex items-center justify-center gap-1.5 pt-1 text-xs text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {exportStatus}
          </div>
        )}
      </div>
    </div>
  );
};
