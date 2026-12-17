import {
  HEAD_LAB_RECIPE_STORAGE_KEY,
  animeHeroineHeadRecipe,
  comicStylizedHeadRecipe,
  createDollHeadRecipe,
  headRecipeSchema,
  neutralHumanHeadRecipe,
  parseHeadRecipe,
  serializeHeadRecipe,
  type HeadRecipe,
} from '../engine/head/headRecipe';
import {
  analyzeCharacterSheet,
  type CharacterSheetAnalysis,
} from '../engine/reference/sheetAnalyzer';

export interface HeadEditorAPI {
  getRecipe: () => HeadRecipe;
  getSheetAnalysis: () => CharacterSheetAnalysis | null;
  commit: (next: HeadRecipe, pushUndo?: boolean) => boolean;
  previewDraft: (next: HeadRecipe) => void;
  beginDrag: () => void;
  endDrag: (finalRecipe: HeadRecipe) => void;
}

const SLIDER_GROUPS: Array<{
  title: string;
  items: Array<[keyof HeadRecipe, string, number, number, number]>;
}> = [
  {
    title: 'Cranium & Occiput',
    items: [
      ['craniumWidth', 'Cranium Width', 0.55, 1.05, 0.01],
      ['craniumDepth', 'Cranium Depth', 0.60, 1.15, 0.01],
      ['occiputBulge', 'Occiput Bulge', 0.65, 1.25, 0.01],
      ['foreheadSlope', 'Forehead Slope', -0.18, 0.18, 0.01],
      ['browProjection', 'Brow Depth', 0.55, 1.05, 0.01],
    ],
  },
  {
    title: 'Face Planes, Eye Socket & Nose',
    items: [
      ['facePlaneWidth', 'Face Plane W', 0.35, 0.85, 0.01],
      ['eyeSocketDepth', 'Socket Recess', 0.0, 0.16, 0.005],
      ['cheekboneWidth', 'Cheekbone W', 0.45, 0.90, 0.01],
      ['cheekDepth', 'Cheek Depth', 0.40, 0.90, 0.01],
      ['noseBridge', 'Nose Bridge', 0.0, 0.22, 0.005],
      ['noseTipForward', 'Nose Tip Out', 0.02, 0.28, 0.005],
      ['noseTipY', 'Nose Tip Y', -0.55, -0.15, 0.01],
    ],
  },
  {
    title: 'Jaw, Lips & Chin',
    items: [
      ['lipProjection', 'Lip Muzzle', -0.04, 0.14, 0.005],
      ['jawWidth', 'Jaw Width', 0.25, 0.72, 0.01],
      ['jawCornerY', 'Jaw Corner Y', -0.75, -0.32, 0.01],
      ['jawAngleZ', 'Jaw Corner Z', -0.15, 0.35, 0.01],
      ['chinWidth', 'Chin Width', 0.06, 0.32, 0.005],
      ['chinForward', 'Chin Depth', 0.42, 0.85, 0.01],
      ['chinPoint', 'Chin Point', -0.08, 0.12, 0.005],
    ],
  },
  {
    title: 'Ears & Normals',
    items: [
      ['earScale', 'Ear Scale', 0.4, 1.6, 0.02],
      ['creaseAngleDeg', 'Crease Angle', 0, 180, 2],
    ],
  },
];

async function decodeImageToSheetData(file: File): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = url;
    });
    const maxSide = 720;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(16, Math.round(img.naturalWidth * scale));
    const h = Math.max(16, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    const id = ctx.getImageData(0, 0, w, h);
    return { width: w, height: h, data: id.data };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function mountHeadEditor(
  host: HTMLElement,
  onChange: (recipe: HeadRecipe, sheet?: CharacterSheetAnalysis | null) => void,
): HeadEditorAPI {
  let recipe: HeadRecipe = neutralHumanHeadRecipe();
  try {
    const saved = localStorage.getItem(HEAD_LAB_RECIPE_STORAGE_KEY);
    if (saved) recipe = parseHeadRecipe(saved);
  } catch {
    // Keep Regular Human head preset
  }

  const undo: HeadRecipe[] = [];
  const redo: HeadRecipe[] = [];
  let dragBaseline: HeadRecipe | null = null;
  let sheetResult: CharacterSheetAnalysis | null = null;
  let statusText = '';
  let statusError = false;

  const persist = () => {
    try {
      localStorage.setItem(HEAD_LAB_RECIPE_STORAGE_KEY, serializeHeadRecipe(recipe));
    } catch {
      statusText = 'Local save unavailable — export JSON to keep edits.';
      statusError = true;
    }
  };

  const commit = (next: HeadRecipe, pushUndo = true): boolean => {
    const parsed = headRecipeSchema.safeParse(next);
    if (!parsed.success) {
      statusText = parsed.error.issues[0]?.message ?? 'Invalid head parameter.';
      statusError = true;
      render();
      return false;
    }
    if (pushUndo) {
      undo.push(structuredClone(recipe));
      if (undo.length > 40) undo.shift();
      redo.length = 0;
    }
    recipe = parsed.data;
    statusText = '';
    statusError = false;
    persist();
    render();
    onChange(recipe, sheetResult);
    return true;
  };

  const previewDraft = (next: HeadRecipe) => {
    const parsed = headRecipeSchema.safeParse(next);
    if (!parsed.success) return;
    recipe = parsed.data;
    onChange(recipe, sheetResult);
  };

  const beginDrag = () => {
    dragBaseline = structuredClone(recipe);
  };

  const endDrag = (finalRecipe: HeadRecipe) => {
    const parsed = headRecipeSchema.safeParse(finalRecipe);
    if (!parsed.success) {
      if (dragBaseline) recipe = dragBaseline;
      dragBaseline = null;
      render();
      onChange(recipe, sheetResult);
      return;
    }
    if (dragBaseline) {
      undo.push(dragBaseline);
      if (undo.length > 40) undo.shift();
      redo.length = 0;
    }
    dragBaseline = null;
    recipe = parsed.data;
    persist();
    render();
    onChange(recipe, sheetResult);
  };

  const drawPanelPreviews = () => {
    if (!sheetResult) return;
    sheetResult.panels.slice(0, 2).forEach((panel, i) => {
      const canvas = host.querySelector<HTMLCanvasElement>(`[data-panel-canvas="${i}"]`);
      if (!canvas) return;
      canvas.width = panel.silhouettePreview.width;
      canvas.height = panel.silhouettePreview.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const imgData = new ImageData(
        new Uint8ClampedArray(panel.silhouettePreview.data),
        panel.silhouettePreview.width,
        panel.silhouettePreview.height,
      );
      ctx.putImageData(imgData, 0, 0);
      // Draw detected landmark guide lines (chin, shoulder, waist, hip)
      ctx.lineWidth = Math.max(1, Math.round(panel.box.height / 140));
      const drawLine = (yNorm: number, color: string) => {
        const y = Math.round(yNorm * panel.box.height);
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(panel.box.width, y);
        ctx.stroke();
      };
      drawLine(panel.landmarksY.chin, '#f0a64b');
      drawLine(panel.landmarksY.shoulder, '#5dbdb3');
      drawLine(panel.landmarksY.waist, '#f472b6');
      drawLine(panel.landmarksY.hip, '#a78bfa');
    });
  };

  const render = () => {
    host.innerHTML = `
      <div class="card">
        <div class="card-head">
          <h2>Presets & History</h2>
          <span class="topbar-meta">${recipe.id}</span>
        </div>
        <div class="btn-row">
          <button type="button" class="btn ${recipe.style === 'stylized_human' ? 'accent' : ''}" data-preset="human">Regular Human</button>
          <button type="button" class="btn ${recipe.style === 'anime' ? 'accent' : ''}" data-preset="anime">Anime Heroine</button>
          <button type="button" class="btn ${recipe.style === 'doll' ? 'accent' : ''}" data-preset="doll">Doll</button>
          <button type="button" class="btn ${recipe.style === 'comic' ? 'accent' : ''}" data-preset="comic">Comic</button>
        </div>
        <div class="btn-row">
          <button type="button" class="btn" data-action="undo" ${undo.length ? '' : 'disabled'}>Undo (${undo.length})</button>
          <button type="button" class="btn" data-action="redo" ${redo.length ? '' : 'disabled'}>Redo (${redo.length})</button>
          <button type="button" class="btn" data-action="reset-points" ${Object.keys(recipe.controlOffsets ?? {}).length ? '' : 'disabled'}>Reset Points</button>
          <label class="check-row"><input type="checkbox" data-toggle-ears ${recipe.showEars ? 'checked' : ''} /> Ears</label>
        </div>
        ${statusText ? `<p class="status-msg ${statusError ? 'error' : ''}" role="status">${statusText}</p>` : ''}
      </div>

      <div class="card">
        <div class="card-head">
          <h2>Character Sheet Analyzer</h2>
        </div>
        <label class="btn" style="text-align:center;">
          Upload Turnaround / Character Sheet
          <input type="file" accept="image/*" data-sheet-file hidden />
        </label>
        ${sheetResult ? `
          <p class="topbar-meta">
            Detected ${sheetResult.panels.length} panel(s) ·
            ${sheetResult.panels[0] ? `${sheetResult.panels[0].headsPerBody.toFixed(1)} heads tall` : ''}
          </p>
          <div class="sheet-previews">
            ${sheetResult.panels.slice(0, 2).map((p, i) => `
              <div class="sheet-panel-box">
                <canvas data-panel-canvas="${i}"></canvas>
                <div>${p.kind.toUpperCase()} (${p.facing})</div>
              </div>
            `).join('')}
          </div>
          <div class="swatch-row">
            <span class="topbar-meta">Palette:</span>
            ${Object.entries(sheetResult.palette).map(([k, hex]) => `
              <span class="swatch" title="${k}: ${hex}" style="background:${hex};"></span>
            `).join('')}
          </div>
          <button type="button" class="btn accent" data-action="apply-sheet-head">Fit Head Mesh from Sheet</button>
        ` : `<p class="topbar-meta">Drop a single view or a Front + Side character sheet to detect head silhouette, nose/jaw depth, head-to-body ratio, and palette.</p>`}
      </div>

      ${SLIDER_GROUPS.map((g) => `
        <div class="card">
          <div class="card-head"><h2>${g.title}</h2></div>
          ${g.items.map(([key, label, min, max, step]) => {
            const val = Number(recipe[key]);
            return `
              <label class="slider-row">
                <span>${label}</span>
                <input type="range" data-param="${String(key)}" min="${min}" max="${max}" step="${step}" value="${val}" />
                <span data-val="${String(key)}">${val.toFixed(step >= 1 ? 0 : 3)}</span>
              </label>
            `;
          }).join('')}
        </div>
      `).join('')}

      <details class="card">
        <summary style="cursor:pointer;font-size:11px;font-weight:700;color:#f0a64b;">Head Recipe JSON</summary>
        <div class="btn-row" style="margin-top:8px;">
          <button type="button" class="btn accent" data-action="download-json">Download .head.json</button>
          <label class="btn">
            Import JSON
            <input type="file" accept=".json,application/json" data-import-json hidden />
          </label>
        </div>
        <textarea class="json-box" rows="6" data-json-text>${serializeHeadRecipe(recipe)}</textarea>
        <button type="button" class="btn" data-action="apply-json">Apply JSON</button>
      </details>
    `;

    drawPanelPreviews();
    bindEvents();
  };

  const bindEvents = () => {
    host.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.preset;
        const next = kind === 'doll'
          ? createDollHeadRecipe()
          : kind === 'comic'
            ? comicStylizedHeadRecipe()
            : kind === 'human'
              ? neutralHumanHeadRecipe()
              : animeHeroineHeadRecipe();
        commit(next, true);
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.action;
        if (act === 'undo' && undo.length) {
          redo.push(structuredClone(recipe));
          recipe = undo.pop()!;
          persist();
          render();
          onChange(recipe, sheetResult);
        } else if (act === 'redo' && redo.length) {
          undo.push(structuredClone(recipe));
          recipe = redo.pop()!;
          persist();
          render();
          onChange(recipe, sheetResult);
        } else if (act === 'reset-points') {
          const next = structuredClone(recipe);
          next.controlOffsets = {};
          commit(next, true);
        } else if (act === 'apply-sheet-head' && sheetResult) {
          commit(sheetResult.headRecipe, true);
        } else if (act === 'download-json') {
          const blob = new Blob([serializeHeadRecipe(recipe)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${recipe.id}.head.json`;
          a.click();
          URL.revokeObjectURL(url);
        } else if (act === 'apply-json') {
          const ta = host.querySelector<HTMLTextAreaElement>('[data-json-text]');
          if (!ta) return;
          try {
            commit(parseHeadRecipe(ta.value), true);
          } catch (err) {
            statusText = err instanceof Error ? err.message : 'Invalid head JSON.';
            statusError = true;
            render();
          }
        }
      });
    });

    host.querySelector<HTMLInputElement>('[data-toggle-ears]')?.addEventListener('change', (e) => {
      const next = structuredClone(recipe);
      next.showEars = (e.currentTarget as HTMLInputElement).checked;
      commit(next, true);
    });

    host.querySelectorAll<HTMLInputElement>('[data-param]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.param as keyof HeadRecipe;
        const val = input.valueAsNumber;
        const next = structuredClone(recipe);
        (next as unknown as Record<string, unknown>)[key] = val;
        const valEl = host.querySelector(`[data-val="${key}"]`);
        if (valEl) valEl.textContent = val.toFixed(Number(input.step) >= 1 ? 0 : 3);
        const parsed = headRecipeSchema.safeParse(next);
        if (parsed.success) {
          recipe = parsed.data;
          onChange(recipe, sheetResult);
        }
      });
      input.addEventListener('change', () => {
        commit(recipe, true);
      });
    });

    host.querySelector<HTMLInputElement>('[data-sheet-file]')?.addEventListener('change', async (e) => {
      const input = e.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        const img = await decodeImageToSheetData(file);
        sheetResult = analyzeCharacterSheet(img);
        statusText = `Analyzed ${sheetResult.panels.length} panel(s).`;
        statusError = false;
        render();
        onChange(recipe, sheetResult);
      } catch (err) {
        statusText = err instanceof Error ? err.message : 'Failed to analyze character sheet.';
        statusError = true;
        render();
      }
    });

    host.querySelector<HTMLInputElement>('[data-import-json]')?.addEventListener('change', async (e) => {
      const input = e.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        commit(parseHeadRecipe(await file.text()), true);
      } catch (err) {
        statusText = err instanceof Error ? err.message : 'Invalid head JSON file.';
        statusError = true;
        render();
      }
    });
  };

  render();
  onChange(recipe, sheetResult);

  return {
    getRecipe: () => recipe,
    getSheetAnalysis: () => sheetResult,
    commit,
    previewDraft,
    beginDrag,
    endDrag,
  };
}
