import { describe, expect, it } from 'vitest';
import { createFixedLoop } from '../fixedLoop';
import {
  DEFAULT_ACTION_MOVES,
  DEFAULT_FIGHTER_OPPONENTS,
  createCombatSim,
  resetCombatSim,
  stepCombatSim,
  swapOpponent,
} from '../combatSim';

describe('createFixedLoop', () => {
  it('produces identical tick counts and sim outcomes across 30/60/144 Hz frame rates', () => {
    const runAtFps = (fps: number) => {
      const loop = createFixedLoop(20, 5);
      const sim = createCombatSim({
        mode: 'action',
        tickHz: 20,
        ringRadius: 6,
        enemyId: 'sentinel',
      });
      const dt = 1 / fps;
      const totalSeconds = 2;
      const frames = Math.round(totalSeconds * fps);

      for (let i = 0; i < frames; i += 1) {
        loop.step(dt, (_tickDt, tickIndex) => {
          stepCombatSim(sim, { moveX: 1, light: tickIndex % 10 === 1 }, {});
        });
      }

      return {
        ticks: loop.getTickCount(),
        tickDt: loop.getTickDt(),
        playerX: Number(sim.player.x.toFixed(4)),
        enemyHp: sim.enemy.hp,
      };
    };

    const r30 = runAtFps(30);
    const r60 = runAtFps(60);
    const r144 = runAtFps(144);

    expect(r30.tickDt).toBeCloseTo(0.05, 6);
    expect(r30.ticks).toBe(40);
    expect(r60.ticks).toBe(40);
    expect(r144.ticks).toBe(40);
    expect(r30.enemyHp).toBe(r60.enemyHp);
    expect(r60.enemyHp).toBe(r144.enemyHp);
  });
});

describe('combatSim', () => {
  it('prevents damage during dodge i-frames', () => {
    const sim = createCombatSim({
      mode: 'duel',
      tickHz: 20,
      ringRadius: 6,
      enemyId: 'sentinel',
    });
    sim.player.x = 0;
    sim.enemy.x = 1.5;

    // Player starts dodge (i-frames ticks 1..6), enemy starts light (active tick 2..3)
    stepCombatSim(sim, { dodge: true }, { light: true });
    for (let i = 0; i < 4; i += 1) {
      stepCombatSim(sim, {}, {});
    }

    expect(sim.player.hp).toBe(100);
    expect(sim.events.some((e) => e.type === 'dodge' && e.defender === 'player')).toBe(true);
  });

  it('chains a 3-hit combo (light -> combo2 -> combo3)', () => {
    const sim = createCombatSim({
      mode: 'action',
      tickHz: 20,
      ringRadius: 6,
      enemyId: 'brawler',
    });
    sim.player.x = 0;
    sim.enemy.x = 1.4;

    const movesSeen = new Set<string>();
    for (let i = 0; i < 36; i += 1) {
      const pressLight = i === 0 || i === 8 || i === 18;
      stepCombatSim(sim, { light: pressLight }, {});
      if (sim.player.activeMove) {
        movesSeen.add(sim.player.activeMove);
      }
    }

    expect(movesSeen.has('light')).toBe(true);
    expect(movesSeen.has('combo2')).toBe(true);
    expect(movesSeen.has('combo3')).toBe(true);
    const expectedMinDamage =
      DEFAULT_ACTION_MOVES.light.damage +
      DEFAULT_ACTION_MOVES.combo2.damage +
      DEFAULT_ACTION_MOVES.combo3.damage;
    expect(sim.enemy.maxHp - sim.enemy.hp).toBeGreaterThanOrEqual(expectedMinDamage);
  });

  it('applies chip damage on guard and stuns attacker on counter/parry window', () => {
    // Guard chip damage
    const guardSim = createCombatSim({
      mode: 'duel',
      tickHz: 20,
      ringRadius: 6,
      enemyId: 'sentinel',
    });
    guardSim.player.x = 0;
    guardSim.enemy.x = 1.5;

    stepCombatSim(guardSim, { guard: true }, { light: true });
    for (let i = 0; i < 5; i += 1) {
      stepCombatSim(guardSim, { guard: true }, {});
    }

    expect(guardSim.player.hp).toBe(100 - DEFAULT_ACTION_MOVES.light.chipDamage);
    expect(guardSim.events.some((e) => e.type === 'hit' && e.guarded)).toBe(true);

    // Counter/parry stun
    const counterSim = createCombatSim({
      mode: 'duel',
      tickHz: 20,
      ringRadius: 6,
      enemyId: 'sentinel',
    });
    counterSim.player.x = 0;
    counterSim.enemy.x = 1.5;

    stepCombatSim(counterSim, { counter: true }, { light: true });
    for (let i = 0; i < 4; i += 1) {
      stepCombatSim(counterSim, {}, {});
    }

    expect(counterSim.player.hp).toBe(100);
    expect(counterSim.enemy.stunTicks).toBeGreaterThan(0);
    expect(counterSim.events.some((e) => e.type === 'counter' && e.attacker === 'enemy')).toBe(true);
  });

  it('clamps fighters to the ring boundary', () => {
    const sim = createCombatSim({
      mode: 'action',
      tickHz: 20,
      ringRadius: 4,
      enemyId: 'duelist',
    });

    for (let i = 0; i < 60; i += 1) {
      stepCombatSim(sim, { moveX: 1, moveZ: 0.5 }, { moveX: -1, moveZ: -0.5 });
    }

    expect(Math.hypot(sim.player.x, sim.player.z)).toBeLessThanOrEqual(4.0001);
    expect(Math.hypot(sim.enemy.x, sim.enemy.z)).toBeLessThanOrEqual(4.0001);
  });

  it('supports hit, defeat, reset, and once-only reward emission', () => {
    const sim = createCombatSim({
      mode: 'action',
      tickHz: 20,
      ringRadius: 6,
      enemyId: 'duelist',
      rewardResultId: 'dojo_first_win',
      maxRounds: 1,
    });
    sim.player.x = 0;
    sim.enemy.x = 1.4;
    sim.enemy.hp = 10;

    for (let i = 0; i < 10; i += 1) {
      stepCombatSim(sim, { light: i === 0 }, {});
    }

    expect(sim.enemy.defeated).toBe(true);
    expect(sim.phase).toBe('match_over');
    expect(sim.outcome).toBe('player_win');
    expect(sim.rewardGranted).toBe(true);
    expect(sim.events.filter((e) => e.type === 'reward')).toHaveLength(1);

    // Stepping after match_over or winning again after reset must not emit a second reward
    stepCombatSim(sim, { light: true }, {});
    resetCombatSim(sim);
    sim.player.x = 0;
    sim.enemy.x = 1.4;
    sim.enemy.hp = 10;
    for (let i = 0; i < 10; i += 1) {
      stepCombatSim(sim, { light: i === 0 }, {});
    }

    expect(sim.outcome).toBe('player_win');
    expect(sim.rewardGranted).toBe(true);
    expect(sim.events.filter((e) => e.type === 'reward')).toHaveLength(0);
  });

  it('swaps opponents and resets match state', () => {
    const sim = createCombatSim({
      mode: 'duel',
      tickHz: 20,
      ringRadius: 6,
      enemyId: 'sentinel',
    });

    stepCombatSim(sim, { moveX: 1 }, {});
    swapOpponent(sim, 'brawler');

    expect(sim.config.enemyId).toBe('brawler');
    expect(sim.enemy.maxHp).toBe(DEFAULT_FIGHTER_OPPONENTS.brawler.maxHp);
    expect(sim.tick).toBe(0);
    expect(sim.phase).toBe('active');
  });

  it('fires soft-lock gun, emits shot event, consumes ammo, and respects cooldown', () => {
    const sim = createCombatSim({
      mode: 'action',
      tickHz: 20,
      ringRadius: 12,
      enemyId: 'sentinel',
    });
    sim.player.x = 0;
    sim.player.z = 0;
    sim.enemy.x = 6;
    sim.enemy.z = 4; // within 12m, off-axis to verify soft-lock auto-aim

    const startHp = sim.enemy.hp;
    stepCombatSim(sim, { shoot: true }, {});

    expect(sim.player.ammo).toBe(5);
    expect(sim.player.gunCooldownTicks).toBe(6);
    expect(sim.enemy.hp).toBe(startHp - 12);
    expect(sim.enemy.hitFlashTicks).toBe(5);
    expect(sim.enemy.stunTicks).toBe(3);

    const shotEvents = sim.events.filter((e) => e.type === 'shot');
    expect(shotEvents).toHaveLength(1);
    expect(shotEvents[0]).toMatchObject({
      type: 'shot',
      attacker: 'player',
      defender: 'enemy',
      hit: true,
      damage: 12,
      guarded: false,
    });

    // Attempting to fire during cooldown does not consume ammo or emit another shot
    stepCombatSim(sim, { shoot: true }, {});
    stepCombatSim(sim, { shoot: true }, {});
    expect(sim.player.ammo).toBe(5);
    expect(sim.events.filter((e) => e.type === 'shot')).toHaveLength(1);
  });

  it('restores ammo on melee hit and heals HP on combo3 hit', () => {
    const sim = createCombatSim({
      mode: 'action',
      tickHz: 20,
      ringRadius: 6,
      enemyId: 'brawler',
    });
    sim.player.x = 0;
    sim.enemy.x = 1.4;
    sim.player.ammo = 2;
    sim.player.hp = 80;

    for (let i = 0; i < 36; i += 1) {
      const pressLight = i === 0 || i === 8 || i === 18;
      stepCombatSim(sim, { light: pressLight }, {});
    }

    // 3 melee hits refund +3 ammo (2 + 3 = 5, plus any regen capped at 6)
    expect(sim.player.ammo).toBeGreaterThanOrEqual(5);
    expect(sim.player.ammo).toBeLessThanOrEqual(sim.player.maxAmmo);
    // combo3 heals +6 HP
    expect(sim.player.hp).toBe(86);
  });
});
