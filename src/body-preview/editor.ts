import { BODY_JOINT_IDS, BODY_REGION_IDS, mirrorSideId, type BodyJointId, type BodyRegionId } from '../engine/body/frames';
import { ensureCCW, isSimplePolygon, type Vec2 } from '../engine/body/kernel';
import {
  BODY_LAB_RECIPE_STORAGE_KEY,
  BodyLabProportionsSnapshotSchema,
  bodyLabEnvelopeSchema,
  createArmSliceStarterRecipe,
  makePolygonPreset,
  mirrorJointRecord,
  mirrorRegionRecipe,
  parseBodyLabEnvelope,
  serializeBodyLabEnvelope,
  type BodyGuideRecipe,
  type BodyJointConfig,
  type BodyLabEnvelope,
  type BodyOverlay,
  type BodyRegionRecipe,
  type BodySection,
} from '../engine/body/recipe';
import {
  createBrokenShadowRecipe,
  createCrimsonAcademyPreset,
  createJointedDollRecipe,
  createPlainFigureRecipe,
  rerollBodyRecipe,
  type FullCharacterPreset,
} from '../engine/body/starters';
import type { ProportionsConfig } from '../engine/schema/characterSchema';

export interface BodyLabEditorState {
  envelope: BodyLabEnvelope;
  selectedRegion: BodyRegionId;
  selectedSectionIdx: number;
  selectedOverlayId: string | null;
  selectedJoint: BodyJointId;
  presetExtras: Pick<FullCharacterPreset, 'proceduralBody' | 'material' | 'faceMask'> | null;
}

export interface BodyLabEditorAPI {
  getState: () => BodyLabEditorState;
  commit: (nextEnvelope: BodyLabEnvelope, pushUndo?: boolean) => boolean;
  previewDraft: (nextEnvelope: BodyLabEnvelope) => void;
  beginDrag: () => void;
  endDrag: (finalEnvelope: BodyLabEnvelope) => void;
  render: () => void;
  setStatus: (msg: string, isError?: boolean) => void;
}

function defaultEnvelope(): BodyLabEnvelope {
  return bodyLabEnvelopeSchema.parse({
    format: 'wrench.body',
    version: 1,
    rig: 'canonical_19_v1',
    proportions: BodyLabProportionsSnapshotSchema.parse({}),
    guideRecipe: createArmSliceStarterRecipe(),
  });
}

export function mountBodyEditor(
  host: HTMLElement,
  onSceneUpdate: (state: BodyLabEditorState) => void,
): BodyLabEditorAPI {
  let envelope = defaultEnvelope();
  try {
    const saved = localStorage.getItem(BODY_LAB_RECIPE_STORAGE_KEY);
    if (saved) envelope = parseBodyLabEnvelope(saved);
  } catch {
    // Keep starter on unreadable storage
  }

  const undo: BodyLabEnvelope[] = [];
  const redo: BodyLabEnvelope[] = [];
  let dragBaseline: BodyLabEnvelope | null = null;

  const regionKeys = Object.keys(envelope.guideRecipe.regions) as BodyRegionId[];
  let selectedRegion: BodyRegionId = regionKeys.includes('lowerArm.L')
    ? 'lowerArm.L'
    : (regionKeys[0] ?? 'lowerArm.L');
  let selectedSectionIdx = 1;
  let selectedOverlayId: string | null =
    envelope.guideRecipe.regions[selectedRegion]?.overlays[0]?.id ?? null;
  let selectedJoint: BodyJointId = 'lowerArm.L';
  let statusText = '';
  let statusError = false;
  let presetExtras: BodyLabEditorState['presetExtras'] = null;

  const persist = () => {
    try {
      localStorage.setItem(BODY_LAB_RECIPE_STORAGE_KEY, serializeBodyLabEnvelope(envelope));
    } catch {
      statusText = 'Local save unavailable — export JSON to save your design.';
      statusError = true;
    }
  };

  const getState = (): BodyLabEditorState => ({
    envelope,
    selectedRegion,
    selectedSectionIdx,
    selectedOverlayId,
    selectedJoint,
    presetExtras,
  });

  const setStatus = (msg: string, isError = false) => {
    statusText = msg;
    statusError = isError;
    render();
  };

  const commit = (next: BodyLabEnvelope, pushUndo = true): boolean => {
    const parsed = bodyLabEnvelopeSchema.safeParse(next);
    if (!parsed.success) {
      statusText = parsed.error.issues[0]?.message ?? 'Invalid edit — kept previous valid state.';
      statusError = true;
      render();
      return false;
    }
    if (pushUndo) {
      undo.push(structuredClone(envelope));
      if (undo.length > 40) undo.shift();
      redo.length = 0;
    }
    envelope = parsed.data;
    statusText = '';
    statusError = false;
    persist();
    render();
    onSceneUpdate(getState());
    return true;
  };

  const previewDraft = (next: BodyLabEnvelope) => {
    const parsed = bodyLabEnvelopeSchema.safeParse(next);
    if (!parsed.success) return;
    envelope = parsed.data;
    onSceneUpdate(getState());
  };

  const beginDrag = () => {
    dragBaseline = structuredClone(envelope);
  };

  const endDrag = (finalEnvelope: BodyLabEnvelope) => {
    const parsed = bodyLabEnvelopeSchema.safeParse(finalEnvelope);
    if (!parsed.success) {
      if (dragBaseline) envelope = dragBaseline;
      dragBaseline = null;
      statusText = parsed.error.issues[0]?.message ?? 'Invalid drag edit.';
      statusError = true;
      render();
      onSceneUpdate(getState());
      return;
    }
    if (dragBaseline) {
      undo.push(dragBaseline);
      if (undo.length > 40) undo.shift();
      redo.length = 0;
    }
    dragBaseline = null;
    envelope = parsed.data;
    statusText = '';
    statusError = false;
    persist();
    render();
    onSceneUpdate(getState());
  };

  const mutate = (fn: (draft: BodyLabEnvelope) => void) => {
    const next = structuredClone(envelope);
    fn(next);
    commit(next, true);
  };

  const currentRegion = (): BodyRegionRecipe | undefined => envelope.guideRecipe.regions[selectedRegion];

  const renderSectionSvg = (sec: BodySection): string => {
    const w = 280;
    const h = 160;
    const scale = 54;
    const cx = w / 2;
    const cy = h / 2;
    const toSvg = (p: Vec2) => [cx + p.x * scale, cy - p.y * scale];
    const ptsAttr = sec.polygon.map((p) => toSvg(p).join(',')).join(' ');
    const handles = sec.polygon
      .map((p, idx) => {
        const [sx, sy] = toSvg(p);
        return `<circle data-poly-idx="${idx}" cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5" fill="#f0a64b" stroke="#11151a" stroke-width="1.5" />`;
      })
      .join('');
    return `
      <svg class="section-pad" viewBox="0 0 ${w} ${h}" data-section-pad>
        <line x1="${cx}" y1="0" x2="${cx}" y2="${h}" stroke="#27313d" stroke-dasharray="3 3" />
        <line x1="0" y1="${cy}" x2="${w}" y2="${cy}" stroke="#27313d" stroke-dasharray="3 3" />
        <polygon points="${ptsAttr}" fill="rgba(93,189,179,0.22)" stroke="#5dbdb3" stroke-width="2" />
        ${handles}
      </svg>
    `;
  };

  const render = () => {
    const reg = currentRegion();
    if (!reg) {
      const firstId = Object.keys(envelope.guideRecipe.regions)[0] as BodyRegionId | undefined;
      if (firstId) selectedRegion = firstId;
    }
    const activeReg = currentRegion();
    if (activeReg) {
      selectedSectionIdx = Math.max(0, Math.min(selectedSectionIdx, activeReg.sections.length - 1));
    }
    const activeSec = activeReg?.sections[selectedSectionIdx];
    const activeJoint: BodyJointConfig | undefined = envelope.guideRecipe.joints[selectedJoint];
    const activeOv = activeReg?.overlays.find((o) => o.id === selectedOverlayId) ?? activeReg?.overlays[0] ?? null;
    if (activeOv) selectedOverlayId = activeOv.id;
    else selectedOverlayId = null;

    const authoredRegionIds = Object.keys(envelope.guideRecipe.regions) as BodyRegionId[];
    const unauthoredIds = BODY_REGION_IDS.filter((id) => !authoredRegionIds.includes(id));

    const numInput = (label: string, field: string, value: number, min: number, max: number, step: number) => `
      <label class="field">
        <span>${label}</span>
        <input type="number" data-field="${field}" value="${Number(value.toFixed(3))}" min="${min}" max="${max}" step="${step}" />
      </label>
    `;

    host.innerHTML = `
      <div class="card">
        <div class="card-head">
          <h2>History & Recipe</h2>
          <span class="topbar-meta">${envelope.guideRecipe.id}</span>
        </div>
        <div class="btn-row">
          <button type="button" class="btn" data-action="undo" ${undo.length ? '' : 'disabled'}>Undo (${undo.length})</button>
          <button type="button" class="btn" data-action="redo" ${redo.length ? '' : 'disabled'}>Redo (${redo.length})</button>
          <button type="button" class="btn accent" data-action="mirror-arm">Mirror L → R</button>
          <button type="button" class="btn" data-action="reroll">Reroll (${envelope.guideRecipe.seed})</button>
        </div>
        <div class="btn-row">
          <button type="button" class="btn" data-starter="arm">Arm Slice</button>
          <button type="button" class="btn" data-starter="plain">Plain Figure</button>
          <button type="button" class="btn" data-starter="doll">Jointed Doll</button>
          <button type="button" class="btn" data-starter="shadow">Broken Shadow</button>
          <button type="button" class="btn accent" data-starter="crimson">Crimson Academy</button>
        </div>
        ${statusText ? `<p class="status-msg ${statusError ? 'error' : ''}" role="status">${statusText}</p>` : ''}
      </div>

      <div class="card">
        <div class="card-head">
          <h2>Region & Sections</h2>
          <span class="topbar-meta">${activeReg ? `${activeReg.sections.length} sections` : ''}</span>
        </div>
        <div class="grid-2">
          <label class="field">
            <span>Active Region</span>
            <select data-select="region">
              ${authoredRegionIds.map((id) => `<option value="${id}" ${id === selectedRegion ? 'selected' : ''}>${id}</option>`).join('')}
            </select>
          </label>
          <label class="field">
            <span>Add Unauthored Region</span>
            <select data-select="add-region">
              <option value="">+ Add region...</option>
              ${unauthoredIds.map((id) => `<option value="${id}">${id}</option>`).join('')}
            </select>
          </label>
        </div>

        ${activeReg && activeSec ? `
          <div class="btn-row">
            ${activeReg.sections.map((s, idx) => `
              <button type="button" class="btn ${idx === selectedSectionIdx ? 'accent' : ''}" data-select-sec="${idx}">
                ${s.id} (${s.t.toFixed(2)})
              </button>
            `).join('')}
          </div>
          <div class="btn-row">
            <button type="button" class="btn" data-action="add-section" ${activeReg.sections.length >= 12 ? 'disabled' : ''}>+ Section</button>
            <button type="button" class="btn danger" data-action="del-section" ${activeReg.sections.length <= 2 ? 'disabled' : ''}>Remove Section</button>
            ${selectedRegion.endsWith('.L') ? `<button type="button" class="btn" data-action="mirror-region">Mirror ${selectedRegion}</button>` : ''}
          </div>
          <div class="grid-3">
            ${numInput('t', 'sec.t', activeSec.t, 0, 1, 0.02)}
            ${numInput('Width ×', 'sec.widthRatio', activeSec.widthRatio, 0.2, 2.8, 0.02)}
            ${numInput('Depth ×', 'sec.depthRatio', activeSec.depthRatio, 0.2, 2.8, 0.02)}
            ${numInput('Offset U', 'sec.offsetU', activeSec.offsetU, -1.2, 1.2, 0.02)}
            ${numInput('Offset V', 'sec.offsetV', activeSec.offsetV, -1.2, 1.2, 0.02)}
            ${numInput('Roll °', 'sec.rollDeg', activeSec.rollDeg, -180, 180, 2)}
          </div>
          <div class="grid-2">
            <label class="field">
              <span>Quad Diagonal</span>
              <select data-field="reg.diagonal">
                ${(['auto', 'even', 'odd'] as const).map((d) => `<option value="${d}" ${activeReg.diagonal === d ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
            </label>
            ${numInput('Crease °', 'reg.creaseAngleDeg', activeReg.creaseAngleDeg, 0, 180, 2)}
          </div>
          ${renderSectionSvg(activeSec)}
        ` : ''}
      </div>

      <div class="card">
        <div class="card-head">
          <h2>Joints (Seam / Ball-Cup)</h2>
        </div>
        <div class="grid-2">
          <label class="field">
            <span>Joint Anchor</span>
            <select data-select="joint">
              ${BODY_JOINT_IDS.map((j) => `<option value="${j}" ${j === selectedJoint ? 'selected' : ''}>${j}</option>`).join('')}
            </select>
          </label>
          <label class="field">
            <span>Mode</span>
            <select data-field="joint.mode">
              <option value="seam" ${(activeJoint?.mode ?? 'seam') === 'seam' ? 'selected' : ''}>Seam</option>
              <option value="ballCup" ${activeJoint?.mode === 'ballCup' ? 'selected' : ''}>Ball & Cup</option>
            </select>
          </label>
        </div>
        ${activeJoint ? `
          <div class="grid-3">
            <label class="field">
              <span>Owner</span>
              <select data-field="joint.owner">
                <option value="parent" ${activeJoint.owner === 'parent' ? 'selected' : ''}>Parent</option>
                <option value="child" ${activeJoint.owner === 'child' ? 'selected' : ''}>Child</option>
              </select>
            </label>
            ${numInput('Ball Size', 'joint.sizeRatio', activeJoint.sizeRatio, 0.35, 1.4, 0.02)}
            ${numInput('Recess', 'joint.recess', activeJoint.recess, 0.05, 0.85, 0.02)}
          </div>
        ` : ''}
      </div>

      <div class="card">
        <div class="card-head">
          <h2>Layers (${activeReg?.overlays.length ?? 0} / 10)</h2>
        </div>
        ${activeReg ? `
          <div class="btn-row">
            <button type="button" class="btn" data-add-ov="shell" ${activeReg.overlays.length >= 10 ? 'disabled' : ''}>+ Shell</button>
            <button type="button" class="btn" data-add-ov="cuff" ${activeReg.overlays.length >= 10 ? 'disabled' : ''}>+ Cuff</button>
            <button type="button" class="btn" data-add-ov="addon" ${activeReg.overlays.length >= 10 ? 'disabled' : ''}>+ Sharp Fin</button>
            <button type="button" class="btn" data-add-ov="tentacle" ${activeReg.overlays.length >= 10 ? 'disabled' : ''}>+ Tentacle</button>
          </div>
          ${activeReg.overlays.map((ov, idx) => `
            <div class="list-item ${ov.id === selectedOverlayId ? 'active' : ''}">
              <button type="button" class="list-item-name" data-select-ov="${ov.id}">
                ${ov.visible ? '●' : '○'} ${ov.id} (${ov.type})
              </button>
              <button type="button" class="btn" data-ov-toggle="${ov.id}">${ov.visible ? 'Hide' : 'Show'}</button>
              <button type="button" class="btn" data-ov-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="btn" data-ov-down="${idx}" ${idx === activeReg.overlays.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" class="btn danger" data-ov-del="${ov.id}">×</button>
            </div>
          `).join('')}
          ${activeOv ? `
            <div class="grid-3">
              ${numInput('tStart', 'ov.tStart', activeOv.tStart, 0, 0.98, 0.02)}
              ${numInput('tEnd', 'ov.tEnd', activeOv.tEnd, 0.02, 1, 0.02)}
              ${numInput('Clearance', 'ov.clearance', activeOv.clearance, 0.001, 0.08, 0.001)}
              ${numInput('Thick', 'ov.thickness', activeOv.thickness, 0.002, 0.08, 0.001)}
              <label class="field">
                <span>Motif</span>
                <select data-field="ov.motif">
                  <option value="solid" ${activeOv.motif === 'solid' ? 'selected' : ''}>Solid</option>
                  <option value="diamond" ${activeOv.motif === 'diamond' ? 'selected' : ''}>Diamond</option>
                  <option value="stripe" ${activeOv.motif === 'stripe' ? 'selected' : ''}>Stripe</option>
                  <option value="hem_stripe" ${activeOv.motif === 'hem_stripe' ? 'selected' : ''}>Hem Stripe</option>
                  <option value="cross_lacing" ${activeOv.motif === 'cross_lacing' ? 'selected' : ''}>Cross Lacing</option>
                  <option value="rose" ${activeOv.motif === 'rose' ? 'selected' : ''}>Rose</option>
                  <option value="buttons" ${activeOv.motif === 'buttons' ? 'selected' : ''}>Buttons</option>
                </select>
              </label>
              ${numInput('Scale', 'ov.motifScale', activeOv.motifScale, 1, 16, 0.5)}
              <label class="field">
                <span>Value A</span>
                <input type="color" data-field="ov.valueA" value="${activeOv.valueA}" />
              </label>
              <label class="field">
                <span>Value B</span>
                <input type="color" data-field="ov.valueB" value="${activeOv.valueB}" />
              </label>
              ${numInput('Angle °', 'ov.angleDeg', activeOv.angleDeg, -180, 180, 5)}
            </div>
          ` : ''}
        ` : ''}
      </div>

      <div class="card">
        <div class="card-head"><h2>Proportions</h2></div>
        <div class="grid-3">
          ${numInput('Arm Len', 'prop.armLength', envelope.proportions.armLength, 0.7, 1.5, 0.02)}
          ${numInput('Arm Thick', 'prop.armThickness', envelope.proportions.armThickness, 0.55, 1.8, 0.02)}
          ${numInput('Shoulders', 'prop.shoulderWidth', envelope.proportions.shoulderWidth, 0.75, 1.5, 0.02)}
          ${numInput('Bulk', 'prop.bulk', envelope.proportions.bulk, 0.65, 1.6, 0.02)}
          ${numInput('Height', 'prop.height', envelope.proportions.height, 0.75, 1.4, 0.02)}
          ${numInput('Hand', 'prop.handScale', envelope.proportions.handScale, 0.7, 1.6, 0.02)}
        </div>
      </div>

      <details class="card">
        <summary style="cursor:pointer;font-size:12px;font-weight:700;color:#f0a64b;">Portable Body JSON</summary>
        <div class="btn-row" style="margin-top:8px;">
          <button type="button" class="btn accent" data-action="download-json">Download .body.json</button>
          <label class="btn" style="display:inline-flex;align-items:center;">
            Import JSON
            <input type="file" accept=".json,application/json" data-import-json hidden />
          </label>
        </div>
        <textarea class="json-box" rows="6" data-json-text>${serializeBodyLabEnvelope(envelope)}</textarea>
        <button type="button" class="btn" data-action="apply-json-text">Apply Pasted JSON</button>
      </details>
    `;

    bindEvents();
  };

  const bindEvents = () => {
    host.querySelectorAll<HTMLButtonElement>('[data-starter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.starter;
        if (kind === 'crimson') {
          const hero = createCrimsonAcademyPreset();
          presetExtras = {
            proceduralBody: hero.proceduralBody,
            material: hero.material,
            faceMask: hero.faceMask,
          };
          const next = structuredClone(envelope);
          next.proportions = hero.proportions;
          next.guideRecipe = hero.proceduralBody.guideRecipe!;
          commit(next, true);
          return;
        }
        presetExtras = null;
        const nextRecipe = kind === 'plain'
          ? createPlainFigureRecipe()
          : kind === 'doll'
            ? createJointedDollRecipe()
            : kind === 'shadow'
              ? createBrokenShadowRecipe()
              : createArmSliceStarterRecipe();
        mutate((d) => {
          d.guideRecipe = nextRecipe;
        });
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.action;
        if (act === 'undo' && undo.length) {
          redo.push(structuredClone(envelope));
          envelope = undo.pop()!;
          persist();
          render();
          onSceneUpdate(getState());
        } else if (act === 'redo' && redo.length) {
          undo.push(structuredClone(envelope));
          envelope = redo.pop()!;
          persist();
          render();
          onSceneUpdate(getState());
        } else if (act === 'reset-arm') {
          commit(defaultEnvelope(), true);
        } else if (act === 'reroll') {
          mutate((d) => {
            d.guideRecipe = rerollBodyRecipe(d.guideRecipe, d.guideRecipe.seed + 13);
          });
        } else if (act === 'mirror-region' && selectedRegion.endsWith('.L')) {
          mutate((d) => {
            const src = d.guideRecipe.regions[selectedRegion];
            if (!src) return;
            const target = mirrorSideId(selectedRegion);
            d.guideRecipe.regions[target] = mirrorRegionRecipe(src, target);
          });
        } else if (act === 'mirror-arm') {
          mutate((d) => {
            for (const id of ['shoulder.L', 'upperArm.L', 'lowerArm.L', 'hand.L'] as const) {
              const src = d.guideRecipe.regions[id];
              if (src) d.guideRecipe.regions[mirrorSideId(id)] = mirrorRegionRecipe(src, mirrorSideId(id));
            }
            for (const jid of ['upperArm.L', 'lowerArm.L', 'hand.L'] as const) {
              d.guideRecipe.joints = mirrorJointRecord(d.guideRecipe.joints, jid) as BodyGuideRecipe['joints'];
            }
          });
        } else if (act === 'add-section') {
          mutate((d) => {
            const reg = d.guideRecipe.regions[selectedRegion];
            if (!reg || reg.sections.length >= 12) return;
            const cur = reg.sections[selectedSectionIdx];
            const nxt = reg.sections[selectedSectionIdx + 1] ?? reg.sections[selectedSectionIdx - 1];
            const midT = Math.min(0.99, Math.max(0.01, (cur.t + nxt.t) * 0.5));
            const copy: BodySection = {
              ...structuredClone(cur),
              id: `sec_${Date.now().toString(36).slice(-4)}`,
              t: midT,
            };
            reg.sections.push(copy);
            reg.sections.sort((a, b) => a.t - b.t);
            selectedSectionIdx = reg.sections.findIndex((s) => s.id === copy.id);
          });
        } else if (act === 'del-section') {
          mutate((d) => {
            const reg = d.guideRecipe.regions[selectedRegion];
            if (!reg || reg.sections.length <= 2) return;
            reg.sections.splice(selectedSectionIdx, 1);
            selectedSectionIdx = Math.max(0, selectedSectionIdx - 1);
          });
        } else if (act === 'download-json') {
          const blob = new Blob([serializeBodyLabEnvelope(envelope)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${envelope.guideRecipe.id}.body.json`;
          a.click();
          URL.revokeObjectURL(url);
        } else if (act === 'apply-json-text') {
          const ta = host.querySelector<HTMLTextAreaElement>('[data-json-text]');
          if (!ta) return;
          try {
            const next = parseBodyLabEnvelope(ta.value);
            commit(next, true);
          } catch (err) {
            setStatus(err instanceof Error ? err.message : 'Invalid body JSON.', true);
          }
        }
      });
    });

    host.querySelector<HTMLSelectElement>('[data-select="region"]')?.addEventListener('change', (e) => {
      selectedRegion = (e.currentTarget as HTMLSelectElement).value as BodyRegionId;
      selectedSectionIdx = 0;
      selectedOverlayId = currentRegion()?.overlays[0]?.id ?? null;
      render();
      onSceneUpdate(getState());
    });

    host.querySelector<HTMLSelectElement>('[data-select="add-region"]')?.addEventListener('change', (e) => {
      const id = (e.currentTarget as HTMLSelectElement).value as BodyRegionId;
      if (!id) return;
      const poly = makePolygonPreset(id.startsWith('foot') ? 'boot' : id === 'chest' ? 'shield' : 'octagon');
      mutate((d) => {
        d.guideRecipe.regions[id] = {
          id,
          profileId: 'plain',
          diagonal: 'auto',
          creaseAngleDeg: 42,
          capStart: 'poleFree',
          capEnd: 'poleFree',
          locked: false,
          sections: [
            { id: 'start', t: 0, widthRatio: 1, depthRatio: 1, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: poly, creaseEdges: [] },
            { id: 'mid', t: 0.5, widthRatio: 1.05, depthRatio: 1.02, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: poly, creaseEdges: [] },
            { id: 'end', t: 1, widthRatio: 0.92, depthRatio: 0.92, offsetU: 0, offsetV: 0, rollDeg: 0, bevel: 0, polygon: poly, creaseEdges: [] },
          ],
          overlays: [],
        };
      });
      selectedRegion = id;
      selectedSectionIdx = 0;
      render();
      onSceneUpdate(getState());
    });

    host.querySelector<HTMLSelectElement>('[data-select="joint"]')?.addEventListener('change', (e) => {
      selectedJoint = (e.currentTarget as HTMLSelectElement).value as BodyJointId;
      render();
    });

    host.querySelectorAll<HTMLButtonElement>('[data-select-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSectionIdx = Number(btn.dataset.selectSec);
        render();
        onSceneUpdate(getState());
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-add-ov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.addOv as BodyOverlay['type'];
        mutate((d) => {
          const reg = d.guideRecipe.regions[selectedRegion];
          if (!reg || reg.overlays.length >= 10) return;
          const id = `${type}_${reg.overlays.length + 1}_${Date.now().toString(36).slice(-3)}`;
          reg.overlays.push({
            id,
            type,
            visible: true,
            tStart: type === 'cuff' ? 0.8 : 0.25,
            tEnd: type === 'cuff' ? 0.96 : 0.78,
            clearance: 0.005,
            thickness: type === 'tentacle' ? 0.022 : 0.012,
            motif: type === 'shell' ? 'diamond' : 'solid',
            valueA: '#2a3242',
            valueB: '#cbd5e1',
            motifScale: 5,
            seed: 17,
            addonShape: 'fin',
            angleDeg: 0,
            curl: 0.6,
            taper: 0.35,
          });
          selectedOverlayId = id;
        });
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-select-ov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedOverlayId = btn.dataset.selectOv ?? null;
        render();
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-ov-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ovToggle!;
        mutate((d) => {
          const ov = d.guideRecipe.regions[selectedRegion]?.overlays.find((o) => o.id === id);
          if (ov) ov.visible = !ov.visible;
        });
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-ov-up]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.ovUp);
        mutate((d) => {
          const list = d.guideRecipe.regions[selectedRegion]?.overlays;
          if (!list || idx <= 0) return;
          [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
        });
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-ov-down]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.ovDown);
        mutate((d) => {
          const list = d.guideRecipe.regions[selectedRegion]?.overlays;
          if (!list || idx >= list.length - 1) return;
          [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
        });
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-ov-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ovDel!;
        mutate((d) => {
          const reg = d.guideRecipe.regions[selectedRegion];
          if (!reg) return;
          reg.overlays = reg.overlays.filter((o) => o.id !== id);
        });
      });
    });

    host.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-field]').forEach((el) => {
      el.addEventListener('change', () => {
        const field = el.dataset.field!;
        const val = el instanceof HTMLInputElement && el.type === 'number' ? el.valueAsNumber : el.value;
        mutate((d) => {
          const reg = d.guideRecipe.regions[selectedRegion];
          const sec = reg?.sections[selectedSectionIdx];
          if (field.startsWith('sec.') && sec) {
            const key = field.slice(4) as keyof BodySection;
            (sec as unknown as Record<string, unknown>)[key] = val;
            if (key === 't' && reg) {
              reg.sections.sort((a, b) => a.t - b.t);
              selectedSectionIdx = reg.sections.findIndex((s) => s.id === sec.id);
            }
          } else if (field.startsWith('reg.') && reg) {
            const key = field.slice(4) as keyof BodyRegionRecipe;
            (reg as unknown as Record<string, unknown>)[key] = val;
          } else if (field.startsWith('joint.')) {
            const key = field.slice(6) as keyof BodyJointConfig;
            const cur = d.guideRecipe.joints[selectedJoint] ?? {
              mode: 'seam',
              owner: 'parent',
              sizeRatio: 0.84,
              recess: 0.36,
              inset: 0.82,
              clearance: 0.08,
            };
            (cur as unknown as Record<string, unknown>)[key] = val;
            d.guideRecipe.joints[selectedJoint] = cur;
          } else if (field.startsWith('ov.') && reg) {
            const ov = reg.overlays.find((o) => o.id === selectedOverlayId);
            if (ov) {
              const key = field.slice(3) as keyof BodyOverlay;
              (ov as unknown as Record<string, unknown>)[key] = val;
            }
          } else if (field.startsWith('prop.')) {
            const key = field.slice(5) as keyof ProportionsConfig;
            (d.proportions as unknown as Record<string, unknown>)[key] = val;
          }
        });
      });
    });

    host.querySelector<HTMLInputElement>('[data-import-json]')?.addEventListener('change', async (e) => {
      const input = e.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        const next = parseBodyLabEnvelope(await file.text());
        commit(next, true);
      } catch (err) {
        setStatus(err instanceof Error ? err.message : 'Invalid body JSON file.', true);
      }
    });

    // Interactive 2D polygon corner dragging (one drag = one undo step)
    const svg = host.querySelector<SVGSVGElement>('[data-section-pad]');
    if (svg) {
      let draggingIdx = -1;
      const toLocal = (ev: PointerEvent): Vec2 => {
        const rect = svg.getBoundingClientRect();
        const sx = ((ev.clientX - rect.left) / rect.width) * 280;
        const sy = ((ev.clientY - rect.top) / rect.height) * 160;
        return {
          x: Math.max(-1.8, Math.min(1.8, (sx - 140) / 54)),
          y: Math.max(-1.8, Math.min(1.8, (80 - sy) / 54)),
        };
      };

      svg.addEventListener('pointerdown', (ev) => {
        const target = ev.target as Element;
        const idxAttr = target.getAttribute('data-poly-idx');
        if (idxAttr === null) return;
        draggingIdx = Number(idxAttr);
        svg.setPointerCapture(ev.pointerId);
        beginDrag();
      });

      svg.addEventListener('pointermove', (ev) => {
        if (draggingIdx < 0) return;
        const pt = toLocal(ev);
        const next = structuredClone(envelope);
        const sec = next.guideRecipe.regions[selectedRegion]?.sections[selectedSectionIdx];
        if (!sec) return;
        const nextPoly = sec.polygon.map((p, i) => (i === draggingIdx ? pt : p));
        if (!isSimplePolygon(nextPoly)) return;
        sec.polygon = ensureCCW(nextPoly);
        previewDraft(next);
        // Update SVG vertex circle & polygon preview immediately without full DOM teardown
        const polyEl = svg.querySelector('polygon');
        if (polyEl) {
          polyEl.setAttribute(
            'points',
            sec.polygon.map((p) => `${(140 + p.x * 54).toFixed(1)},${(80 - p.y * 54).toFixed(1)}`).join(' '),
          );
        }
        const circleEl = svg.querySelector(`[data-poly-idx="${draggingIdx}"]`);
        if (circleEl) {
          circleEl.setAttribute('cx', (140 + pt.x * 54).toFixed(1));
          circleEl.setAttribute('cy', (80 - pt.y * 54).toFixed(1));
        }
      });

      const finish = (ev: PointerEvent) => {
        if (draggingIdx < 0) return;
        draggingIdx = -1;
        svg.releasePointerCapture(ev.pointerId);
        endDrag(envelope);
      };
      svg.addEventListener('pointerup', finish);
      svg.addEventListener('pointercancel', finish);
    }
  };

  render();
  onSceneUpdate(getState());

  return {
    getState,
    commit,
    previewDraft,
    beginDrag,
    endDrag,
    render,
    setStatus,
  };
}
