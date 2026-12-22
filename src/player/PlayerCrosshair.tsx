import React from 'react';
import { useThemeStore } from 'wrench-gui';

export type CrosshairState = 'idle' | 'locked' | 'firing' | 'telegraph';

export interface PlayerCrosshairProps {
  state: CrosshairState;
  pointerLocked: boolean;
  visible: boolean;
}

export interface DamagePopup {
  id: string;
  xPct: number;
  yPct: number;
  text: string;
  color: string;
  ageRatio: number;
}

export interface FloatingDamageNumbersProps {
  popups: DamagePopup[];
}

export interface PlayerActionHudProps {
  zoneName: string;
  isCombat: boolean;
  isDuel: boolean;
  playerHp: number;
  playerMaxHp: number;
  playerStamina: number;
  playerAmmo: number;
  playerMaxAmmo: number;
  comboStep: number;
  enemyName: string;
  enemyHp: number;
  enemyMaxHp: number;
  enemyTelegraphing: boolean;
  softLockActive: boolean;
  pointerLocked: boolean;
  paused: boolean;
  round: number;
  combatOutcome: string | null;
  opponentSelectNode?: React.ReactNode;
}

function useHudPalette() {
  const theme = useThemeStore((s) => (s as { activeTheme?: { colors?: Record<string, string> } }).activeTheme);
  const colors = theme?.colors ?? {};
  return {
    accent: colors.accent ?? '#f0a64b',
    text: colors.text ?? '#ede8dd',
    danger: colors.danger ?? '#dc7369',
    muted: colors.muted ?? '#aeb8b8',
  };
}

const KEYFRAMES_CSS = `
@keyframes cd-hud-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(1.08); }
}
@keyframes cd-hud-dodge {
  0%, 100% { opacity: 1; transform: skewX(-12deg) scale(1); }
  50% { opacity: 0.55; transform: skewX(-12deg) scale(1.06); }
}
`;

export function PlayerCrosshair({
  state,
  pointerLocked,
  visible,
}: PlayerCrosshairProps): React.ReactElement | null {
  const palette = useHudPalette();

  if (!visible) return null;

  const isFiring = state === 'firing';
  const isLocked = state === 'locked';
  const isTelegraph = state === 'telegraph';

  const radius = isFiring ? 16 : 11;
  const strokeColor = isTelegraph
    ? palette.danger
    : isLocked
      ? '#67e8f9'
      : palette.text;
  const baseOpacity = isLocked || isFiring || isTelegraph ? 0.78 : 0.5;
  const opacity = pointerLocked ? baseOpacity : Math.max(0.38, baseOpacity * 0.78);

  return (
    <div
      data-testid="player-crosshair"
      data-state={state}
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 40,
      }}
    >
      <style>{KEYFRAMES_CSS}</style>
      <svg
        width="68"
        height="68"
        viewBox="-34 -34 68 68"
        aria-hidden="true"
        style={{
          overflow: 'visible',
          opacity,
          transition: 'opacity 180ms ease, transform 140ms ease-out',
          transform: isFiring ? 'scale(1.04)' : 'scale(1)',
        }}
      >
        <defs>
          <filter id="cd-xhair-soft-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="1.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Subtle outer halo ring */}
        <circle
          cx="0"
          cy="0"
          r={radius + 3.2}
          fill="none"
          stroke={strokeColor}
          strokeWidth="0.9"
          opacity="0.24"
          style={{ transition: 'r 140ms ease-out, stroke 160ms ease' }}
        />

        {/* Minimal translucent primary circular ring */}
        <circle
          cx="0"
          cy="0"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={isLocked ? 1.5 : 1.15}
          opacity={isLocked ? 0.85 : 0.72}
          filter="url(#cd-xhair-soft-glow)"
          style={{ transition: 'r 140ms ease-out, stroke 160ms ease, opacity 180ms ease' }}
        />

        {/* Tiny soft center dot */}
        <circle
          cx="0"
          cy="0"
          r={1.8}
          fill={strokeColor}
          opacity={isFiring ? 0.92 : 0.78}
          filter="url(#cd-xhair-soft-glow)"
        />

        {/* Soft cyan-tinted lock arc on locked state */}
        {isLocked && (
          <path
            d="M -12 -10 A 15.6 15.6 0 0 1 12 -10"
            fill="none"
            stroke="#67e8f9"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.82"
          />
        )}

        {/* Pulsing soft crimson outer arc on telegraph */}
        {isTelegraph && (
          <circle
            cx="0"
            cy="0"
            r="21"
            fill="none"
            stroke={palette.danger}
            strokeWidth="1.8"
            strokeDasharray="24 42"
            strokeLinecap="round"
            opacity="0.85"
            style={{
              transformOrigin: '0px 0px',
              animation: 'cd-hud-pulse 0.42s ease-in-out infinite',
            }}
          />
        )}
      </svg>
    </div>
  );
}

export function FloatingDamageNumbers({
  popups,
}: FloatingDamageNumbersProps): React.ReactElement | null {
  if (!popups.length) return null;

  return (
    <div
      data-testid="floating-damage-numbers"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 35,
        overflow: 'hidden',
        userSelect: 'none',
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      }}
    >
      {popups.map((popup) => {
        const clampedAge = Math.max(0, Math.min(1, popup.ageRatio));
        const risePx = clampedAge * 44;
        const opacity = clampedAge < 0.7 ? 1 : Math.max(0, (1 - clampedAge) / 0.3);
        const isCrit = popup.text.includes('!');
        const scale = isCrit ? 1.18 - clampedAge * 0.12 : 1 - clampedAge * 0.08;

        return (
          <div
            key={popup.id}
            style={{
              position: 'absolute',
              left: `${popup.xPct}%`,
              top: `${popup.yPct}%`,
              transform: `translate(-50%, calc(-50% - ${risePx}px)) scale(${scale})`,
              opacity,
              color: popup.color,
              fontSize: isCrit ? 20 : 16,
              fontWeight: 900,
              letterSpacing: '0.02em',
              lineHeight: 1,
              whiteSpace: 'nowrap',
              textShadow: '0 2px 6px rgba(0,0,0,0.92), 0 0 10px rgba(0,0,0,0.55)',
              transition: 'opacity 80ms linear',
            }}
          >
            {popup.text}
          </div>
        );
      })}
    </div>
  );
}

export function PlayerActionHud({
  zoneName,
  isCombat,
  isDuel,
  playerHp,
  playerMaxHp,
  playerStamina,
  playerAmmo,
  playerMaxAmmo,
  comboStep,
  enemyName,
  enemyHp,
  enemyMaxHp,
  enemyTelegraphing,
  softLockActive,
  pointerLocked,
  paused,
  round,
  combatOutcome,
  opponentSelectNode,
}: PlayerActionHudProps): React.ReactElement {
  const palette = useHudPalette();

  const hpPct = playerMaxHp > 0 ? Math.max(0, Math.min(100, (playerHp / playerMaxHp) * 100)) : 0;
  const staminaPct = Math.max(0, Math.min(100, playerStamina));
  const enemyPct = enemyMaxHp > 0 ? Math.max(0, Math.min(100, (enemyHp / enemyMaxHp) * 100)) : 0;
  const showBossBar = isCombat && enemyMaxHp > 0;
  const showCombo = isCombat && comboStep > 0;
  const showUnlockChip = !pointerLocked && !paused;

  return (
    <div
      data-testid="player-action-hud"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 30,
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        color: palette.text,
        userSelect: 'none',
      }}
    >
      <style>{KEYFRAMES_CSS}</style>

      {/* Top-left: Zone + angled crimson HP, teal stamina, brass ammo pips */}
      <div
        style={{
          position: 'absolute',
          top: 98,
          left: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          minWidth: 228,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: palette.muted,
            textShadow: '0 1px 4px rgba(0,0,0,0.9)',
          }}
        >
          <span>{zoneName}</span>
          {isDuel && (
            <span style={{ color: palette.accent }}>• R{round}</span>
          )}
          {softLockActive && (
            <span style={{ color: palette.accent, fontSize: 10 }}>• LOCK</span>
          )}
        </div>

        {/* Angled crimson HP bar */}
        <div
          style={{
            width: 224,
            height: 11,
            transform: 'skewX(-18deg)',
            background: 'rgba(12, 8, 12, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            boxShadow: '0 2px 10px rgba(0,0,0,0.65)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${hpPct}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #7f1d1d 0%, #dc2626 65%, #f43f5e 100%)',
              transition: 'width 120ms ease-out',
            }}
          />
        </div>

        {/* Angled teal stamina bar */}
        <div
          style={{
            width: 184,
            height: 6,
            transform: 'skewX(-18deg)',
            background: 'rgba(8, 14, 18, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            boxShadow: '0 1px 6px rgba(0,0,0,0.6)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${staminaPct}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #0f766e 0%, #14b8a6 70%, #5eead4 100%)',
              transition: 'width 100ms ease-out',
            }}
          />
        </div>

        {/* Brass cartridge ammo pips (combat) */}
        {isCombat && playerMaxAmmo > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              marginTop: 2,
              paddingLeft: 2,
            }}
            aria-label={`Ammo ${playerAmmo} of ${playerMaxAmmo}`}
          >
            {Array.from({ length: playerMaxAmmo }).map((_, i) => {
              const filled = i < playerAmmo;
              return (
                <div
                  key={i}
                  style={{
                    width: 6,
                    height: 14,
                    transform: 'skewX(-14deg)',
                    borderRadius: 1,
                    background: filled
                      ? 'linear-gradient(180deg, #fde68a 0%, #d97706 70%, #92400e 100%)'
                      : 'rgba(20, 18, 16, 0.55)',
                    border: filled
                      ? '1px solid rgba(254, 243, 199, 0.55)'
                      : '1px solid rgba(255, 255, 255, 0.14)',
                    boxShadow: filled ? '0 0 6px rgba(217, 119, 6, 0.45)' : 'none',
                  }}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Top-center: Sleek rival boss bar + crimson pulsing DODGE! tag */}
      {showBossBar && (
        <div
          style={{
            position: 'absolute',
            top: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 340,
            maxWidth: '46vw',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <div
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              textShadow: '0 1px 6px rgba(0,0,0,0.95)',
            }}
          >
            <span>{enemyName}</span>
            {enemyTelegraphing && (
              <span
                style={{
                  padding: '2px 8px',
                  fontSize: 10,
                  fontWeight: 900,
                  letterSpacing: '0.18em',
                  color: '#fff',
                  background: palette.danger,
                  boxShadow: `0 0 12px ${palette.danger}`,
                  animation: 'cd-hud-dodge 0.32s ease-in-out infinite',
                }}
              >
                DODGE!
              </span>
            )}
          </div>
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: 9,
              transform: 'skewX(-18deg)',
              background: 'rgba(12, 6, 10, 0.82)',
              border: enemyTelegraphing
                ? `1px solid ${palette.danger}`
                : '1px solid rgba(255, 255, 255, 0.18)',
              boxShadow: '0 3px 14px rgba(0,0,0,0.75)',
              overflow: 'hidden',
            }}
          >
            {/* Lagging pale damage-trail drain bar */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                width: `${enemyPct}%`,
                height: '100%',
                background: 'rgba(255, 244, 236, 0.82)',
                transition: 'width 420ms ease-out',
              }}
            />
            <div
              style={{
                position: 'relative',
                width: `${enemyPct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #450a0a 0%, #991b1b 55%, #e11d48 100%)',
                transition: 'width 120ms ease-out',
              }}
            />
          </div>
        </div>
      )}

      {/* Optional opponent selector slot */}
      {opponentSelectNode && (
        <div
          style={{
            position: 'absolute',
            top: 84,
            right: 28,
            pointerEvents: 'auto',
          }}
        >
          {opponentSelectNode}
        </div>
      )}

      {/* Right-mid: Punchy COMBO xN badge */}
      {showCombo && (
        <div
          style={{
            position: 'absolute',
            right: 26,
            top: '44%',
            transform: 'skewX(-12deg)',
            textAlign: 'right',
            textShadow: `0 2px 10px rgba(0,0,0,0.9), 0 0 14px ${palette.accent}`,
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: '0.24em',
              color: palette.accent,
            }}
          >
            COMBO
          </div>
          <div
            style={{
              fontSize: 32,
              fontWeight: 900,
              lineHeight: 0.95,
              color: palette.text,
            }}
          >
            x{comboStep}
          </div>
        </div>
      )}

      {/* Outcome banner if resolved */}
      {combatOutcome && combatOutcome !== 'none' && (
        <div
          style={{
            position: 'absolute',
            top: '30%',
            left: '50%',
            transform: 'translateX(-50%) skewX(-10deg)',
            padding: '6px 20px',
            fontSize: 18,
            fontWeight: 900,
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            color: palette.text,
            background: 'rgba(10, 6, 10, 0.82)',
            borderLeft: `3px solid ${palette.accent}`,
            borderRight: `3px solid ${palette.accent}`,
            boxShadow: '0 6px 24px rgba(0,0,0,0.75)',
          }}
        >
          {combatOutcome.replace('_', ' ')}
        </div>
      )}

      {/* Subtle bottom-center mouse capture chip when unlocked & unpaused */}
      {showUnlockChip && (
        <div
          style={{
            position: 'absolute',
            bottom: 72,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '4px 12px',
            fontSize: 11,
            letterSpacing: '0.08em',
            color: 'rgba(241, 245, 249, 0.82)',
            background: 'rgba(8, 8, 12, 0.56)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: 999,
            whiteSpace: 'nowrap',
            textShadow: '0 1px 2px rgba(0,0,0,0.8)',
          }}
        >
          Click canvas to capture mouse • Esc frees cursor
        </div>
      )}
    </div>
  );
}
