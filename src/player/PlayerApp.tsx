import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GameButton,
  GameInput,
  GamePanel,
  GameSegmented,
  GameSelect,
  GameShell,
  GameSlider,
  GameToggle,
  GameUIProvider,
  THEMES,
  useThemeStore,
  type ThemeTokens,
} from 'wrench-gui';
import 'wrench-gui/styles.css';

const PLAYER_THEME: ThemeTokens = {
  ...THEMES['field-instruments'],
  id: 'wrench-player',
  name: 'Wrench Player',
  inspiration: 'Workshop steel, warm resin, and pale cyan focus',
  description: 'Dark high-contrast player HUD theme matching CharacterDojo.',
  colors: {
    ...THEMES['field-instruments'].colors,
    bg: '#11151a',
    surface: '#1a2026',
    surfaceElevated: '#252d34',
    border: '#414c54',
    accent: '#f0a64b',
    accentSecondary: '#5dbdb3',
    onAccent: '#171a1e',
    text: '#ede8dd',
    muted: '#aeb8b8',
    danger: '#dc7369',
    glow: '#f0a64b',
  },
  scene3d: {
    primaryColor: '#f0a64b',
    wireframeColor: '#5dbdb3',
    rimColor: '#f0a64b',
    fogColor: '#11151a',
  },
};
import type { PlaytestCameraMode } from '../components/playtestCamera';
import type { PersonalityId } from '../engine/motion/responsiveMotion';
import type {
  SaveDocument,
  WrenchProjectDocument,
} from '../engine/project/projectSchema';
import type { OpponentId } from '../engine/sim/combatSim';
import {
  createDefaultSaveForProject,
  createPlayerGame,
  type PlayerDiagnostics,
  type PlayerGameHandle,
  type PlayerHudSnapshot,
  type QualityTier,
} from './playerGame';
import { FloatingDamageNumbers, PlayerActionHud, PlayerCrosshair } from './PlayerCrosshair';
import './player.css';

export interface PlayerManifest {
  buildId?: string;
  title?: string;
  version?: string;
  generatorVersion?: string;
  wsUrl?: string;
}

export interface PlayerAppProps {
  initialProject?: WrenchProjectDocument;
  initialManifest?: PlayerManifest;
  wsUrl?: string;
  onExit?: () => void;
  isPlaytest?: boolean;
  standaloneMode?: boolean;
  notice?: string | null;
}

const PRIMARY_ZONES = [
  { id: 'hub', label: 'Hub' },
  { id: 'action_yard', label: 'Combat' },
] as const;

const PARKED_ZONES = [
  { id: 'duel_ring', label: 'Duel' },
  { id: 'crypt_hall', label: 'Crypt' },
  { id: 'high_road', label: 'High Road' },
  { id: 'circuit_loop', label: 'Circuit' },
] as const;

const OPPONENT_OPTIONS: Array<{ value: OpponentId; label: string }> = [
  { value: 'sentinel', label: 'Sentinel' },
  { value: 'duelist', label: 'Duelist' },
  { value: 'brawler', label: 'Brawler' },
];

const PERSONALITY_OPTIONS: Array<{ value: PersonalityId; label: string }> = [
  { value: 'poised', label: 'Poised' },
  { value: 'spry', label: 'Spry' },
  { value: 'stoic', label: 'Stoic' },
];

const CAMERA_OPTIONS: Array<{ value: PlaytestCameraMode; label: string }> = [
  { value: 'third-person', label: '3rd Person' },
  { value: 'isometric', label: 'Isometric' },
];

function formatMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(2).padStart(5, '0');
  return `${mins}:${secs}`;
}

function getContextualPrompt(hud: PlayerHudSnapshot): string {
  if (hud.paused) return 'Paused — press Esc or Resume to continue';
  if (hud.activeStorySceneId) return 'Story active — press Skip to restore controls';
  if (hud.zoneKind === 'circuit') return 'W/S Throttle • A/D Steer • Space Brake • Shift Boost';
  if (hud.zoneKind === 'duel' || hud.zoneKind === 'action') {
    return 'WASD Move • Space Jump • Shift Dash • L-Click/J Slash • R-Click/Q Shoot • Click Lock / Esc Free';
  }
  return 'WASD Move • Space Jump • Shift Dash • Click Lock Mouse / Esc Free • E Interact';
}

export function PlayerApp({
  initialProject,
  initialManifest,
  wsUrl,
  onExit,
  isPlaytest = false,
  standaloneMode = true,
  notice = null,
}: PlayerAppProps): React.ReactElement {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<PlayerGameHandle | null>(null);

  const [hud, setHud] = useState<PlayerHudSnapshot | null>(null);
  const [diag, setDiag] = useState<PlayerDiagnostics | null>(null);
  const [saveData, setSaveData] = useState<SaveDocument | null>(() =>
    initialProject ? createDefaultSaveForProject(initialProject, initialManifest?.buildId) : null,
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showPause, setShowPause] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showParkedZones, setShowParkedZones] = useState(false);
  const [enhancedPreview, setEnhancedPreview] = useState(true);
  const [inviteCode, setInviteCode] = useState('');
  const [createdInvite, setCreatedInvite] = useState<string | null>(null);
  const [readyState, setReadyState] = useState(false);
  const [saveJsonText, setSaveJsonText] = useState('');
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [uiScale, setUiScale] = useState(1);
  const [themeTarget, setThemeTarget] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const themes = useThemeStore.getState();
    themes.registerTheme(PLAYER_THEME);
    themes.setTheme(PLAYER_THEME.id);
  }, []);

  const effectiveWsUrl = useMemo(() => {
    if (wsUrl) return wsUrl;
    if (initialManifest?.wsUrl) return initialManifest.wsUrl;
    if (typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)) {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}/ws`;
    }
    return undefined;
  }, [wsUrl, initialManifest?.wsUrl]);

  useEffect(() => {
    if (!initialProject) {
      setValidationError('No project pack loaded. Cannot start player runtime.');
      return;
    }
    const host = hostRef.current;
    if (!host) return;

    setValidationError(null);
    let mounted = true;
    try {
      const handle = createPlayerGame(host, {
        project: initialProject,
        buildId: initialManifest?.buildId ?? 'local_build',
        wsUrl: effectiveWsUrl,
        enhancedPreview,
        onHudUpdate: (nextHud) => {
          if (mounted) {
            setHud(nextHud);
            setShowPause(nextHud.paused);
          }
        },
        onSaveChange: (nextSave) => {
          if (mounted) setSaveData(nextSave);
        },
        onExit,
      });
      gameRef.current = handle;
      setHud(handle.getHudSnapshot());
      setDiag(handle.getDiagnostics());
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Failed to initialize player runtime.');
    }

    return () => {
      mounted = false;
      gameRef.current?.dispose();
      gameRef.current = null;
    };
  }, [initialProject, initialManifest?.buildId, effectiveWsUrl, enhancedPreview, onExit, themeTarget]);

  useEffect(() => {
    if (!showDiagnostics) return;
    const timer = window.setInterval(() => {
      const handle = gameRef.current;
      if (handle) {
        setDiag(handle.getDiagnostics());
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [showDiagnostics]);

  const handleZoneSwitch = (zoneId: string) => {
    gameRef.current?.setZone(zoneId);
  };

  const handleTogglePause = (next: boolean) => {
    setShowPause(next);
    gameRef.current?.setPaused(next);
  };

  const handleSkipStory = () => {
    gameRef.current?.skipStory();
  };

  const handleCreateCoop = () => {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    setCreatedInvite(code);
    setInviteCode(code);
    gameRef.current?.joinMultiplayer('coop', code);
  };

  const handleJoinRoom = () => {
    const code = inviteCode.trim().toUpperCase();
    if (!code) return;
    gameRef.current?.joinMultiplayer('coop', code);
  };

  const handleJoinHub = () => {
    gameRef.current?.joinMultiplayer('hub');
  };

  const handleToggleReady = () => {
    setReadyState((prev) => !prev);
    gameRef.current?.toggleReady();
  };

  const handleExportSave = () => {
    if (!saveData) return;
    const json = JSON.stringify(saveData, null, 2);
    setSaveJsonText(json);
    setSaveStatus('Save exported below.');
  };

  const handleImportSave = () => {
    try {
      const parsed = JSON.parse(saveJsonText) as SaveDocument;
      if (parsed.format !== 'wrench.save') {
        setSaveStatus('Invalid save format (expected wrench.save).');
        return;
      }
      setSaveData(parsed);
      gameRef.current?.setZone(parsed.zoneId);
      setSaveStatus('Save imported.');
    } catch {
      setSaveStatus('Invalid JSON.');
    }
  };

  const primaryZoneButtons = useMemo(() => {
    const availableIds = new Set(initialProject?.zones.map((z) => z.id) ?? []);
    return PRIMARY_ZONES.filter((z) => availableIds.size === 0 || availableIds.has(z.id));
  }, [initialProject]);

  const parkedZoneButtons = useMemo(() => {
    const availableIds = new Set(initialProject?.zones.map((z) => z.id) ?? []);
    return PARKED_ZONES.filter((z) => availableIds.size === 0 || availableIds.has(z.id));
  }, [initialProject]);

  const inventory = hud?.inventory ?? {};
  const questFlags = hud?.questFlags ?? {};
  const completedQuests = Object.values(questFlags).filter(Boolean).length;
  const totalQuests = Object.keys(questFlags).length;
  const keyCount = inventory.key ?? inventory.crypt_key ?? 0;
  const medkitCount = inventory.medkit ?? 0;
  const flareCount = inventory.flare ?? 0;

  return (
    <div ref={setThemeTarget} className="player-theme-root">
      {themeTarget && (
        <GameUIProvider
          enableCustomCursor={false}
          enableGlobalShortcuts={false}
          enableGamepad={false}
          themeTarget={themeTarget}
        >
          <GameShell prompts={hud ? getContextualPrompt(hud) : 'Initializing...'}>
        <div className={`player-root${hud?.reducedMotion ? ' player-reduced-motion' : ''}`}>
          <div ref={hostRef} className="player-canvas-host" data-testid="player-canvas-host" />

          <div className="player-hud-layer">
            {/* Top Bar: Focus Slice (Hub + Combat) + Parked Proofs Toggle */}
            <div className="player-top-bar">
              <div className="player-zone-strip player-hud-interactive">
                {primaryZoneButtons.map((z) => (
                  <GameButton
                    key={z.id}
                    id={`zone-${z.id}`}
                    variant={hud?.zoneId === z.id ? 'primary' : 'default'}
                    onActivate={() => handleZoneSwitch(z.id)}
                  >
                    {z.label}
                  </GameButton>
                ))}
                {parkedZoneButtons.length > 0 && (
                  <GameButton
                    id="toggle-more-modes"
                    variant={showParkedZones ? 'primary' : 'default'}
                    onActivate={() => setShowParkedZones((v) => !v)}
                  >
                    {showParkedZones ? 'Less' : 'More'}
                  </GameButton>
                )}
                {showParkedZones &&
                  parkedZoneButtons.map((z) => (
                    <GameButton
                      key={z.id}
                      id={`zone-${z.id}`}
                      variant={hud?.zoneId === z.id ? 'primary' : 'default'}
                      onActivate={() => handleZoneSwitch(z.id)}
                    >
                      {z.label}
                    </GameButton>
                  ))}
              </div>

              <div className="player-cluster player-hud-interactive">
                <GameButton
                  id="toggle-multiplayer"
                  variant={showMultiplayer ? 'primary' : 'default'}
                  onActivate={() => setShowMultiplayer((v) => !v)}
                >
                  Multiplayer{hud && hud.remotePlayerCount > 0 ? ` (${hud.remotePlayerCount + 1})` : ''}
                </GameButton>
                <GameButton
                  id="toggle-pause"
                  variant={showPause ? 'primary' : 'default'}
                  onActivate={() => handleTogglePause(!showPause)}
                >
                  {showPause ? 'Resume' : 'Pause'}
                </GameButton>
                {onExit && !standaloneMode && (
                  <GameButton id="exit-player" variant="default" onActivate={onExit}>
                    {isPlaytest ? 'Exit Playtest' : 'Exit'}
                  </GameButton>
                )}
              </div>
            </div>

            {/* Notices / Validation Errors (positioned bottom-right so it never overlaps the HP bar) */}
            {(notice || validationError) && (
              <div
                className="player-cluster player-hud-interactive"
                style={{
                  position: 'fixed',
                  bottom: 82,
                  right: 20,
                  zIndex: 45,
                  maxWidth: 420,
                }}
              >
                {notice && <div className="player-banner player-banner-notice">{notice}</div>}
                {validationError && <div className="player-banner">{validationError}</div>}
              </div>
            )}

            {/* Floating 3D-projected Combat Damage Numbers */}
            {hud && <FloatingDamageNumbers popups={hud.damagePopups} />}

            {/* Center WrenchGUI Crosshair Reticle */}
            {hud && (
              <PlayerCrosshair
                state={
                  hud.enemyTelegraphing
                    ? 'telegraph'
                    : hud.isFiring
                      ? 'firing'
                      : hud.softLockActive
                        ? 'locked'
                        : 'idle'
                }
                pointerLocked={hud.pointerLocked}
                visible={!showPause && hud.zoneKind !== 'circuit'}
              />
            )}

            {/* BloodRayne-style sleek Action HUD */}
            {hud && (
              <PlayerActionHud
                zoneName={hud.zoneName}
                isCombat={hud.zoneKind === 'action' || hud.zoneKind === 'duel'}
                isDuel={hud.zoneKind === 'duel'}
                playerHp={hud.playerHp}
                playerMaxHp={hud.playerMaxHp}
                playerStamina={hud.playerStamina}
                playerAmmo={hud.playerAmmo}
                playerMaxAmmo={hud.playerMaxAmmo}
                comboStep={hud.comboStep}
                enemyName={hud.enemyName ?? ''}
                enemyHp={hud.enemyHp}
                enemyMaxHp={hud.enemyMaxHp}
                enemyTelegraphing={hud.enemyTelegraphing}
                softLockActive={hud.softLockActive}
                pointerLocked={hud.pointerLocked}
                paused={showPause}
                round={hud.round}
                combatOutcome={hud.combatOutcome}
                opponentSelectNode={
                  hud.zoneKind === 'duel' ? (
                    <GameSelect
                      value={hud.duelOpponentId}
                      options={OPPONENT_OPTIONS}
                      onChange={(val: string) =>
                        gameRef.current?.swapDuelOpponent(val as OpponentId)
                      }
                    />
                  ) : undefined
                }
              />
            )}

            {/* Middle Row: Contextual Zone Card (Crypt/Road/Circuit/Notifications only) + Multiplayer Drawer Right */}
            <div className="player-mid-row">
              {hud && (hud.zoneKind === 'crypt' || hud.zoneKind === 'road' || hud.raceActive || showDiagnostics || hud.notification) ? (
                <div className="player-stats-card">
                  {(hud.zoneKind === 'crypt' || showDiagnostics) && (
                    <div>
                      Keys: {keyCount} • Medkits: {medkitCount} • Flares: {flareCount}
                    </div>
                  )}
                  {(hud.zoneKind === 'road' || showDiagnostics) && (
                    <div style={{ marginTop: 4 }}>
                      Quests: {completedQuests}/{totalQuests} • Chunks: {diag?.loadedChunks ?? 0}
                    </div>
                  )}
                  {hud.raceActive && (
                    <div style={{ marginTop: 6 }} className="player-hud-interactive">
                      <div>
                        Lap {hud.raceLap}/{hud.raceTotalLaps} • {formatMs(hud.raceCurrentLapMs)}
                      </div>
                      <div>
                        Best: {formatMs(hud.raceBestLapMs)} • Speed: {hud.raceSpeed}
                      </div>
                      {hud.raceFinished && <div><strong>Race Complete</strong></div>}
                      <div style={{ marginTop: 4 }}>
                        <GameButton
                          id="respawn-race"
                          variant="default"
                          onActivate={() => gameRef.current?.respawnRace()}
                        >
                          Respawn
                        </GameButton>
                      </div>
                    </div>
                  )}
                  {hud.notification && (
                    <div style={{ marginTop: 6, color: '#f0a64b' }}>{hud.notification}</div>
                  )}
                </div>
              ) : (
                <div />
              )}

              {/* Multiplayer Drawer */}
              {showMultiplayer && (
                <div className="player-drawer-card player-hud-interactive">
                  <GamePanel title="Multiplayer">
                    <div className="player-field-row">
                      <span>Status</span>
                      <strong>{hud?.netStatus ?? 'disconnected'}</strong>
                    </div>
                    <div className="player-field-row">
                      <span>Room</span>
                      <span>{hud?.roomId ?? createdInvite ?? 'None'}</span>
                    </div>
                    <div className="player-cluster" style={{ marginBottom: 8 }}>
                      <GameButton id="create-coop" variant="primary" onActivate={handleCreateCoop}>
                        Create 4p Co-op
                      </GameButton>
                      <GameButton id="join-hub" variant="default" onActivate={handleJoinHub}>
                        Join 16p Hub
                      </GameButton>
                    </div>
                    <div className="player-field-row">
                      <GameInput
                        value={inviteCode}
                        placeholder="Invite code"
                        onChange={(val: string) => setInviteCode(val)}
                      />
                      <GameButton id="join-room" variant="default" onActivate={handleJoinRoom}>
                        Join
                      </GameButton>
                    </div>
                    <div className="player-field-row">
                      <GameToggle
                        label="Ready"
                        checked={readyState}
                        onChange={handleToggleReady}
                      />
                      <GameButton
                        id="leave-room"
                        variant="default"
                        onActivate={() => gameRef.current?.leaveMultiplayer()}
                      >
                        Leave
                      </GameButton>
                    </div>
                  </GamePanel>
                </div>
              )}
            </div>

            {/* Bottom Bar: Story Subtitle */}
            <div className="player-bottom-bar">
              {hud?.activeStorySceneId && (
                <div className="player-story-bar player-hud-interactive">
                  <span>Scene: {hud.activeStorySceneId}</span>
                  <GameButton id="skip-story" variant="primary" onActivate={handleSkipStory}>
                    Skip
                  </GameButton>
                </div>
              )}
            </div>
          </div>

          {/* Diagnostics Overlay */}
          {showDiagnostics && diag && (
            <div className="player-diag-box">
              <div>FPS: {diag.fpsEstimate.toFixed(1)}</div>
              <div>Draw Calls: {diag.drawCalls}</div>
              <div>Triangles: {diag.triangles}</div>
              <div>Chunk: {diag.zoneId} ({diag.loadedChunks} loaded)</div>
              <div>Tick: {hud?.netStatus ?? 'local'}</div>
              <div>RTT: {diag.netConnected ? 'live' : 'offline'}</div>
            </div>
          )}

          {/* Pause / Settings Modal */}
          {showPause && (
            <div className="player-modal-backdrop">
              <div className="player-modal-card">
                <GamePanel title="Pause & Settings">
                  <div className="player-field-row">
                    <span>Camera</span>
                    <GameSegmented
                      options={CAMERA_OPTIONS}
                      value={hud?.cameraMode ?? 'third-person'}
                      onChange={(val: string) =>
                        gameRef.current?.setCameraMode(val as PlaytestCameraMode)
                      }
                    />
                  </div>
                  <div className="player-field-row">
                    <span>Personality</span>
                    <GameSegmented
                      options={PERSONALITY_OPTIONS}
                      value={hud?.personality ?? 'poised'}
                      onChange={(val: string) =>
                        gameRef.current?.setPersonality(val as PersonalityId)
                      }
                    />
                  </div>
                  <div className="player-field-row">
                    <span>Quality</span>
                    <GameSegmented
                      options={[
                        { value: 'standard', label: 'Standard' },
                        { value: 'low', label: 'Low' },
                      ]}
                      value={hud?.quality ?? 'standard'}
                      onChange={(val: string) =>
                        gameRef.current?.setQuality(val as QualityTier)
                      }
                    />
                  </div>
                  <div className="player-field-row">
                    <GameToggle
                      label="Enhanced Preview"
                      checked={enhancedPreview}
                      onChange={(checked: boolean) => setEnhancedPreview(checked)}
                    />
                    <GameToggle
                      label="Reduced Motion"
                      checked={hud?.reducedMotion ?? false}
                      onChange={(checked: boolean) =>
                        gameRef.current?.setReducedMotion(checked)
                      }
                    />
                  </div>
                  <div className="player-field-row">
                    <GameToggle
                      label="Translucent Hero"
                      checked={hud?.translucentHero ?? false}
                      onChange={(checked: boolean) =>
                        gameRef.current?.setTranslucentHero(checked)
                      }
                    />
                    <GameToggle
                      label="Mute Audio"
                      checked={hud?.muted ?? true}
                      onChange={(checked: boolean) => gameRef.current?.setMuted(checked)}
                    />
                  </div>
                  <div className="player-field-row">
                    <GameToggle
                      label="Diagnostics"
                      checked={showDiagnostics}
                      onChange={(checked: boolean) => setShowDiagnostics(checked)}
                    />
                    <span />
                  </div>
                  <div className="player-field-row">
                    <span>HUD Scale</span>
                    <GameSlider
                      min={0.8}
                      max={1.2}
                      step={0.05}
                      value={uiScale}
                      onChange={(v: number) => setUiScale(v)}
                    />
                  </div>

                  <div className="player-cluster" style={{ marginTop: 10, marginBottom: 10 }}>
                    <GameButton
                      id="pause-resume"
                      variant="primary"
                      onActivate={() => handleTogglePause(false)}
                    >
                      Resume
                    </GameButton>
                    <GameButton
                      id="pause-reset-zone"
                      variant="default"
                      onActivate={() => gameRef.current?.resetCurrentZone()}
                    >
                      Reset Zone
                    </GameButton>
                    <GameButton id="pause-export-save" variant="default" onActivate={handleExportSave}>
                      Export Save JSON
                    </GameButton>
                    <GameButton id="pause-import-save" variant="default" onActivate={handleImportSave}>
                      Import Save JSON
                    </GameButton>
                  </div>

                  <textarea
                    value={saveJsonText}
                    onChange={(e) => setSaveJsonText(e.target.value)}
                    placeholder="Paste save JSON here to import..."
                    rows={4}
                    style={{
                      width: '100%',
                      background: '#0d1117',
                      color: '#e6edf3',
                      border: '1px solid #414c54',
                      borderRadius: 4,
                      padding: 6,
                      fontSize: 11,
                      fontFamily: 'monospace',
                    }}
                  />
                  {saveStatus && (
                    <div style={{ marginTop: 4, fontSize: 11, color: '#f0a64b' }}>
                      {saveStatus}
                    </div>
                  )}
                </GamePanel>
              </div>
            </div>
          )}
        </div>
      </GameShell>
    </GameUIProvider>
      )}
    </div>
  );
}

export default PlayerApp;
