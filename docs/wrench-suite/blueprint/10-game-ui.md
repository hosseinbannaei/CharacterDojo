# WrenchGUI: game-native UI system blueprint

## Product role

WrenchGUI should give games a coherent, playable interface language: authored panels, world-aware prompts, controller-first navigation, and feedback that feels like part of the game world. It should also offer a restrained studio mode for creator tools. It is a shared system of primitives and interaction contracts, not a theme pack that makes every game look alike. Visual direction must be original to Wrench projects; references below describe broad qualities, never layouts, marks, or distinctive compositions to copy.

The current package is already an ESM React library with a playground, component exports, CSS, theme store, input model, focus solver, and optional Three.js entry (`WrenchGUI/README.md`, `src/index.ts`, `package.json`). The blueprint is to consolidate and deepen those foundations rather than replace them.

## Current state and gaps

| Evidence | Current behavior | Gap to close |
| --- | --- | --- |
| `WrenchGUI/src/core/theme/themes.ts` | Five theme presets; some cite commercial games/products as inspiration. Tokens cover color, shape, font, motion, and scene colors. | Make the shipped art direction demonstrably original; add semantic state, density, contrast, and surface/material tokens. Inspiration metadata should be internal broad descriptors, not imitation promises. |
| `WrenchGUI/src/core/theme/themeSchema.ts`, `src/styles.css` | Theme schema and `--wg-*` CSS variables cover a small palette and geometry; global stylesheet has reusable controls and overlays. | Document stable token API, fallback/contrast behavior, scoped-theme guarantees, and layer/elevation rules. Current styles duplicate a mono font declaration and defaults differ from active themes. |
| `WrenchGUI/src/core/input/types.ts`, `src/components/GameUIProvider.tsx` | Logical actions, controller brand, keyboard arrows/Enter/Escape, `[]` tab shortcuts, F2 cursor-mode toggle, global mouse/touch tracking and gamepad polling. Provider has opt-out flags. | Explicit action mapping/context ownership, text-editing and pointer-lock rules, focus restoration, nested scopes, remapping, and lifecycle behavior. App-wide listeners need safe coexistence with game hotkeys. |
| `WrenchGUI/src/core/navigation/useFocusable.ts`, `focusStore.ts`, `spatialSolver.ts` | Spatial focus, explicit neighbors, hover activation, custom cursor and focus state. | Accessibility contract: native focus semantics, predictable Tab order, disabled/hidden removal, focus-visible distinction, dialogs, live regions, and reduced-motion/audio settings. |
| `WrenchGUI/src/components/*` | Button/panel/tabs/drawer/popup, form controls, cursor, prompt bar, HUD, gizmo, vector tools. | Audit each component against consistent states, sizes, semantics, input methods, and documented recipes; avoid look-only controls with no interaction contract. |
| `LimbMeshGenerator/src/editor/LimbStudio.tsx` | Uses GameUIProvider with cursor, global shortcuts, and gamepad polling disabled; imports buttons/panels/tabs and scopes theme when embedded. | Good reference for opt-in studio integration. Theme and UI packages currently do not provide documented contracts for embedding, hotkey handoff, and density. |
| `CharacterDojo/src/App.tsx`, `CharacterDojo/package.json`, `CharacterDojo/src/index.css` | Custom Tailwind wizard and direct canvas layout; no WrenchGUI dependency or provider. | Adopt tokens and selected primitives in stages; preserve the wizard's domain behavior, viewport controls, and project-specific identity. |

## Visual language: Field Instruments

Build an original visual vocabulary around **field instruments**: compact interfaces that appear engineered for an in-world task. The shell is calm and readable; action states carry the drama. Use a dark neutral or light neutral foundation per product, layered matte surfaces, fine edge lines, restrained signal colors, and a single clear primary action. Avoid ornamental sci-fi grids, copied game HUD frames, faux parchment, or decorative text that competes with the task.

* **Shape:** square-to-soft corners by default; allow a product to opt into clipped corners or a drawn edge motif. Never slant text or control hit areas to create a theme effect.
* **Color:** semantic roles (`canvas`, `panel`, `raised`, `overlay`, `line`, `text`, `muted`, `accent`, `success`, `warning`, `danger`, `focus`). Accent is not the only indication of state. Supply high-contrast pairings and a color-vision-safe status companion such as icon/label/pattern.
* **Type:** neutral, highly legible body face; optional distinctive display face only for short headings; tabular numerals for measured values; monospaced face only for IDs/code/value readouts.
* **Texture and light:** optional low-opacity grain, edge glow, or material tint as decoration, never behind small text. Theme animation is short and directional; reduced-motion removes scale, parallax, and nonessential transitions.
* **Density:** `comfortable` and `compact` scales alter spacing and control height while preserving minimum target sizes. The app chooses density; themes do not shrink controls.
* **Feedback:** consistent idle, hover, pressed, selected, disabled, busy, error, success, and focus-visible states. Sound is optional, quiet by default for creator tools, and never the sole feedback.

## Game screen composition

Use a stable hierarchy rather than force a single game layout:

1. **World / play surface** stays visually dominant. Overlay only the current objective, important status, and immediate controls.
2. **Context rail** groups navigation, inventory, or mode tabs into a persistent, low-noise edge region. Hide or collapse it when the game needs full-screen play.
3. **Task panel** presents one decision at a time with clear heading, concise help, grouped choices, and a visible commit/cancel action.
4. **Prompt layer** places contextual action prompts near the relevant object or screen edge; prompts use logical action labels and device glyphs and never depend on color alone.
5. **Modal layer** is reserved for blocking choices, settings, or confirmation. It traps focus, announces its title, closes on the documented back action, and restores focus to its opener.

Responsive behavior: on wide screens, panels may dock beside the world; on narrow screens they become a bottom sheet or full-screen task view. Keep the preview/world visible where the task permits. Provide explicit empty, loading, error, and success compositions instead of unexplained blank surfaces.

Use these reference compositions at 1440×900 and exercise them at 960×600 and 390×844. Brackets denote interactive focus scopes.

```text
CharacterDojo                              Isometric game scene
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ Character ▾              Undo  Save  │   │ Objective                   [Pause] │
├──────┬───────────────┬───────────────┤   │                                      │
│ Body │ [Generation]  │               │   │              Live world              │
│ Face │ [Proportions] │  Live stage   │   │                                      │
│ Gear │ [Part edits]  │               │   │  [Loadout or pause panel, when open] │
├──────┴───────────────┴───────────────┤   │                                      │
│ Focus action       [View] [Pose]     │   │ Status                      Prompts │
└──────────────────────────────────────┘   └──────────────────────────────────────┘
```

The first theme uses charcoal canvas `#101418`, matte panels `#1B232A`, raised controls `#29343D`, warm text `#EEF1E8`, cool muted text `#B2C0C5`, amber commit `#F5C06A`, and pale cyan focus `#9DE5EC`. Use a 4 px spacing base, 8/12/16/24 px component gaps, 16 px normal text, and 44 px primary touch targets. Render a two-pixel external focus outline. Hover changes surface tone. Pressed controls move one pixel when motion is allowed. Selected items get a left marker and a state label where text would otherwise be ambiguous. Validate token pairs on their actual surfaces. At narrow widths, keep the preview at the top and add persistent Back and Apply actions to the scrolling task sheet.

## Input, focus, and interaction contract

All controls expose logical actions (`confirm`, `back`, `secondary`, navigation, page/tab changes) independent of device. Input glyphs are resolved from the active device; if no asset exists, show a readable text label. Keyboard and controller navigation use the same focus graph, and changing device updates prompts without resetting current focus.

* Snap focus moves by nearest valid spatial target with deterministic tie-breaking; optional author-supplied neighbors override it. Wrap is opt-in per scope. A virtual cursor is a separate mode, explicitly indicated and switchable, not a hidden requirement.
* Pointer hover may update visual hover state but must not steal keyboard focus unexpectedly. Touch uses direct activation and does not hide essential controls behind hover.
* Each focus scope owns its back action and shortcuts. A modal/drawer scope takes precedence; closing returns to the invoking target. Game code can claim or release a logical action and inspect whether text editing, pointer lock, or a modal owns input.
* Native DOM controls remain keyboard-operable and expose accessible names, roles, values, and state. Focus rings remain visible for keyboard/controller users. Slider, scrubber, color picker, and viewport gizmo each document keyboard operation and numeric alternatives.
* Provide settings for navigation mode, cursor visibility, cue volume/mute, and reduced motion. Respect OS reduced-motion and contrast preferences; never globally hide the native cursor unless the custom cursor is active and visible.

## Public API and package shape

Keep the React package; define a small supported surface and version it. Candidate contract:

```tsx
<GameUIProvider
  theme="field-instruments"
  density="comfortable"
  inputProfile="game"
  hotkeys={{ back: "Escape" }}
  scopeId="pause-menu"
>
  <GameShell><GamePanel title="Loadout">...</GamePanel></GameShell>
</GameUIProvider>
```

Names are proposals, not commitments. Centralize CSS custom properties as public semantic tokens (`--wg-color-canvas`, `--wg-color-panel`, `--wg-color-focus`, `--wg-space-*`, `--wg-control-*`, `--wg-motion-*`, `--wg-font-*`, `--wg-layer-*`). Validate theme input, provide safe defaults, allow CSS-variable overrides, and scope variables to a provider/root so embedded tools never restyle the host page. Treat token names, logical actions, component props, and package exports as semver-governed API.

Organize exports by role without forcing extra peers: base UI and tokens from `wrench-gui`; optional 3D integrations from `wrench-gui/stage3d`; stylesheet as `wrench-gui/styles.css`. Keep React as peer, Three.js optional. Add recipes for game HUD, pause/settings, character creator, and embedded editor. The playground should show component states and input devices, and serve as the canonical visual/API reference.

## Integration blueprint

### CharacterDojo

The wizard in `CharacterDojo/src/App.tsx` already has a strong product structure: five-step rail, focused controls on the left, live 3D viewport on the right, and an Asset Manager mode. Preserve that composition. First add WrenchGUI as a dependency and import its stylesheet once in `src/main.tsx`; mount a scoped provider at the app shell. Move colors, borders, type, and spacing to semantic tokens; then replace high-value shared controls (step navigation, mode switch, buttons, panels, tabs, fields) while keeping domain-specific part cards and viewport controls local until their interaction semantics are mapped. Use a Dojo-specific original theme variant whose accent and character-art language remain distinct from Limb Forge. Keep 3D canvas hotkeys authoritative; opt out of global handlers or use explicit provider scopes and callbacks. Do not enable custom cursor until canvas pointer behavior and native cursor visibility are validated.

### LimbMeshGenerator

`LimbMeshGenerator/src/editor/LimbStudio.tsx` is the live integration example. Keep provider options disabling global shortcuts, gamepad polling, and custom cursor while the 3D editor owns viewport gestures. Continue using `themeTarget` for embedded mode, but document when the target is available and ensure theme application happens after mount. Replace local one-off inline styles and important utility overrides incrementally with tokens and component variants. Preserve editor-specific controls such as `CrossSectionPad`, `ProfileStrip2D`, and `Transform` interactions; add explicit keyboard/numeric alternatives where dragging is the only route. Package CSS must be included exactly once by the host.

### Future games

Start each game with a product profile: visual tone, primary accent, panel density, logical action map, focus scopes, viewport ownership, and accessibility needs. Compose shared primitives rather than fork them. Put game-specific art in theme assets/slots, not in the shared component implementation. New integrations must document their hotkey and input ownership table and show keyboard, controller, pointer, and touch states in the playground recipe.

## Accessibility and quality gates

Release criteria for each component and integration:

* Semantic HTML and accessible name/state/value; keyboard-only completion of the task; visible focus and no focus loss on mode/device change.
* Logical focus order, deterministic spatial navigation, modal trap/restore, escape/back behavior, and touch/pointer equivalence.
* Text and focus contrast checked against the supported palette; state remains understandable without color, sound, animation, or custom cursor.
* Reduced-motion, browser zoom/reflow, screen reader status announcement, disabled/busy/error states, and minimum target sizes reviewed.
* No global shortcut or cursor behavior outside its provider boundary; embedded theme variables remain isolated.

## Tests and migration gates

These are acceptance requirements for implementation; this blueprint does not add code or tests.

1. **Foundation gate:** token schema validates complete semantic roles; CSS fallback theme matches schema; scoped provider changes only its subtree; reduced-motion and high-contrast modes work.
2. **Interaction gate:** unit tests cover spatial tie-breaking, explicit neighbors, disabled/hidden nodes, scope precedence, action mapping, focus restoration, and listener cleanup. Component tests cover keyboard, pointer, touch semantics, ARIA state, and no duplicate activation.
3. **Visual gate:** playground snapshots/stories cover every primitive state and light/dark plus compact/comfortable variants at desktop and narrow widths. Verify no clipping at zoom/reflow.
4. **Integration gate:** LimbMeshGenerator build and interaction walkthrough pass with viewport shortcuts intact; embedded mode does not leak tokens. CharacterDojo build and wizard walkthrough pass across all five steps and Asset Manager; 3D controls and export behavior remain intact.
5. **Adoption gate:** migrate one surface at a time behind reviewable commits. Keep app-local fallback styling until equivalent interactions and responsive states are demonstrated. Remove duplicate styles only after both apps pass the integration gate. Publish a migration note for breaking tokens, shortcuts, provider defaults, or focus behavior.
