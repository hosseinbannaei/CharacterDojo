export type CombatMode = 'action' | 'duel';

export type MoveId = 'light' | 'combo2' | 'combo3' | 'heavy' | 'dodge' | 'guard' | 'counter';

export type OpponentId = 'sentinel' | 'brawler' | 'duelist';

export type AiState = 'pursue' | 'telegraph' | 'act' | 'recover' | 'stunned' | 'defeated';

export type CombatPhase = 'active' | 'round_over' | 'match_over';

export type CombatOutcome = 'none' | 'player_win' | 'enemy_win' | 'draw';

export interface FighterMoveDef {
  id: MoveId;
  startupTicks: number;
  activeTicks: number;
  recoveryTicks: number;
  damage: number;
  chipDamage: number;
  range: number;
  knockback: number;
  hitstopTicks: number;
  staminaCost: number;
  iframeStartTick?: number;
  iframeEndTick?: number;
  counterWindowStartTick?: number;
  counterWindowEndTick?: number;
  stunTicksOnCounter?: number;
  comboNext?: MoveId;
  lungeSpeed?: number;
}

export interface FighterOpponentDef {
  id: OpponentId;
  name: string;
  maxHp: number;
  moveSpeed: number;
  preferredRange: number;
  telegraphTicks: number;
  attackCooldownTicks: number;
  heavyChanceMod: number;
  guardChanceMod: number;
}

export const DEFAULT_ACTION_MOVES: Record<MoveId, FighterMoveDef> = {
  light: {
    id: 'light',
    startupTicks: 1,
    activeTicks: 2,
    recoveryTicks: 2,
    damage: 10,
    chipDamage: 2,
    range: 2.8,
    knockback: 0.4,
    hitstopTicks: 2,
    staminaCost: 8,
    comboNext: 'combo2',
    lungeSpeed: 3.6,
  },
  combo2: {
    id: 'combo2',
    startupTicks: 1,
    activeTicks: 2,
    recoveryTicks: 2,
    damage: 14,
    chipDamage: 3,
    range: 2.9,
    knockback: 0.6,
    hitstopTicks: 2,
    staminaCost: 10,
    comboNext: 'combo3',
    lungeSpeed: 4.2,
  },
  combo3: {
    id: 'combo3',
    startupTicks: 2,
    activeTicks: 3,
    recoveryTicks: 4,
    damage: 22,
    chipDamage: 5,
    range: 3.2,
    knockback: 1.4,
    hitstopTicks: 4,
    staminaCost: 14,
    lungeSpeed: 5.0,
  },
  heavy: {
    id: 'heavy',
    startupTicks: 5,
    activeTicks: 3,
    recoveryTicks: 6,
    damage: 28,
    chipDamage: 7,
    range: 3.2,
    knockback: 1.8,
    hitstopTicks: 5,
    staminaCost: 22,
    lungeSpeed: 2.2,
  },
  dodge: {
    id: 'dodge',
    startupTicks: 1,
    activeTicks: 6,
    recoveryTicks: 2,
    damage: 0,
    chipDamage: 0,
    range: 0,
    knockback: 0,
    hitstopTicks: 0,
    staminaCost: 10,
    iframeStartTick: 0,
    iframeEndTick: 7,
    lungeSpeed: 13.0,
  },
  guard: {
    id: 'guard',
    startupTicks: 1,
    activeTicks: 8,
    recoveryTicks: 2,
    damage: 0,
    chipDamage: 0,
    range: 0,
    knockback: 0,
    hitstopTicks: 0,
    staminaCost: 6,
  },
  counter: {
    id: 'counter',
    startupTicks: 1,
    activeTicks: 4,
    recoveryTicks: 5,
    damage: 0,
    chipDamage: 0,
    range: 2.2,
    knockback: 1.1,
    hitstopTicks: 4,
    staminaCost: 18,
    counterWindowStartTick: 1,
    counterWindowEndTick: 5,
    stunTicksOnCounter: 14,
  },
};

export const DEFAULT_FIGHTER_OPPONENTS: Record<OpponentId, FighterOpponentDef> = {
  sentinel: {
    id: 'sentinel',
    name: 'Sentinel',
    maxHp: 110,
    moveSpeed: 3.0,
    preferredRange: 1.9,
    telegraphTicks: 5,
    attackCooldownTicks: 10,
    heavyChanceMod: 0.25,
    guardChanceMod: 0.45,
  },
  brawler: {
    id: 'brawler',
    name: 'Brawler',
    maxHp: 130,
    moveSpeed: 3.8,
    preferredRange: 1.7,
    telegraphTicks: 4,
    attackCooldownTicks: 7,
    heavyChanceMod: 0.45,
    guardChanceMod: 0.15,
  },
  duelist: {
    id: 'duelist',
    name: 'Duelist',
    maxHp: 95,
    moveSpeed: 4.5,
    preferredRange: 2.0,
    telegraphTicks: 3,
    attackCooldownTicks: 6,
    heavyChanceMod: 0.3,
    guardChanceMod: 0.35,
  },
};

export interface CombatInput {
  moveX?: number;
  moveZ?: number;
  light?: boolean;
  heavy?: boolean;
  dodge?: boolean;
  guard?: boolean;
  counter?: boolean;
  shoot?: boolean;
}

export interface CombatFighterState {
  id: 'player' | 'enemy';
  x: number;
  z: number;
  vx: number;
  vz: number;
  facingX: number;
  facingZ: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  ammo: number;
  maxAmmo: number;
  ammoRegenTicks: number;
  gunCooldownTicks: number;
  activeMove: MoveId | null;
  moveTick: number;
  moveHitApplied: boolean;
  comboStep: 0 | 1 | 2 | 3;
  comboWindowTicks: number;
  stunTicks: number;
  iframeTicks: number;
  counterWindowTicks: number;
  guarding: boolean;
  bufferedAction: MoveId | null;
  bufferTicks: number;
  hitFlashTicks: number;
  defeated: boolean;
}

export type CombatEvent =
  | { type: 'hit'; tick: number; attacker: 'player' | 'enemy'; defender: 'player' | 'enemy'; move: MoveId; damage: number; guarded: boolean }
  | { type: 'shot'; tick: number; attacker: 'player' | 'enemy'; defender: 'player' | 'enemy'; fromX: number; fromZ: number; toX: number; toZ: number; hit: boolean; damage: number; guarded: boolean }
  | { type: 'dodge'; tick: number; defender: 'player' | 'enemy'; attacker: 'player' | 'enemy'; move: MoveId }
  | { type: 'counter'; tick: number; defender: 'player' | 'enemy'; attacker: 'player' | 'enemy'; stunTicks: number }
  | { type: 'defeat'; tick: number; fighter: 'player' | 'enemy' }
  | { type: 'round_end'; tick: number; round: number; outcome: CombatOutcome }
  | { type: 'match_end'; tick: number; outcome: CombatOutcome }
  | { type: 'reward'; tick: number; rewardResultId: string }
  | { type: 'opponent_swap'; tick: number; enemyId: OpponentId };

export interface CombatSimConfig {
  mode: CombatMode;
  tickHz: number;
  ringRadius: number;
  enemyId: OpponentId;
  rewardResultId?: string;
  maxRounds?: number;
}

export interface CombatSimState {
  config: CombatSimConfig;
  tick: number;
  round: number;
  playerWins: number;
  enemyWins: number;
  phase: CombatPhase;
  outcome: CombatOutcome;
  hitstopTicks: number;
  rewardGranted: boolean;
  aiState: AiState;
  aiTimerTicks: number;
  aiPlannedMove: MoveId;
  aiDecisionCount: number;
  player: CombatFighterState;
  enemy: CombatFighterState;
  events: CombatEvent[];
}

const INPUT_BUFFER_TICKS = 3;
const COMBO_WINDOW_TICKS = 10;
const PLAYER_MAX_HP = 100;
const FIGHTER_MAX_STAMINA = 100;
const FIGHTER_MAX_AMMO = 6;
const AMMO_REGEN_INTERVAL_TICKS = 18;
const GUN_COOLDOWN_TICKS = 6;
const GUN_RANGE = 12.0;
const GUN_DAMAGE = 12;
const GUN_CHIP_DAMAGE = 4;
const GUN_HIT_FLASH_TICKS = 5;
const GUN_STUN_TICKS = 3;
const GUN_HITSTOP_TICKS = 1;
const COMBO3_HEAL_HP = 6;
const DEFEAT_HEAL_HP = 15;
const PLAYER_MOVE_SPEED = 6.2;
const STAMINA_REGEN_PER_TICK = 1.5;
const KNOCKBACK_DAMPING = 0.72;

function createFighter(
  id: 'player' | 'enemy',
  x: number,
  z: number,
  facingX: number,
  facingZ: number,
  maxHp: number,
): CombatFighterState {
  return {
    id,
    x,
    z,
    vx: 0,
    vz: 0,
    facingX,
    facingZ,
    hp: maxHp,
    maxHp,
    stamina: FIGHTER_MAX_STAMINA,
    maxStamina: FIGHTER_MAX_STAMINA,
    ammo: FIGHTER_MAX_AMMO,
    maxAmmo: FIGHTER_MAX_AMMO,
    ammoRegenTicks: 0,
    gunCooldownTicks: 0,
    activeMove: null,
    moveTick: 0,
    moveHitApplied: false,
    comboStep: 0,
    comboWindowTicks: 0,
    stunTicks: 0,
    iframeTicks: 0,
    counterWindowTicks: 0,
    guarding: false,
    bufferedAction: null,
    bufferTicks: 0,
    hitFlashTicks: 0,
    defeated: false,
  };
}

function normalize2d(x: number, z: number): { x: number; z: number; len: number } {
  const len = Math.hypot(x, z);
  if (len <= 1e-6) return { x: 0, z: 0, len: 0 };
  return { x: x / len, z: z / len, len };
}

function clampToRing(fighter: CombatFighterState, ringRadius: number): void {
  const maxR = Math.max(0.5, ringRadius);
  const dist = Math.hypot(fighter.x, fighter.z);
  if (dist > maxR) {
    const scale = maxR / dist;
    fighter.x *= scale;
    fighter.z *= scale;
  }
}

function getMoveTotalTicks(move: FighterMoveDef): number {
  return move.startupTicks + move.activeTicks + move.recoveryTicks;
}

function getRequestedAction(input: CombatInput): MoveId | null {
  if (input.counter) return 'counter';
  if (input.dodge) return 'dodge';
  if (input.heavy) return 'heavy';
  if (input.light) return 'light';
  if (input.guard) return 'guard';
  return null;
}

function startMove(fighter: CombatFighterState, moveId: MoveId, moveX: number, moveZ: number): void {
  const def = DEFAULT_ACTION_MOVES[moveId];
  fighter.activeMove = moveId;
  fighter.moveTick = 0;
  fighter.moveHitApplied = false;
  fighter.stamina = Math.max(0, fighter.stamina - def.staminaCost);
  fighter.guarding = moveId === 'guard';
  fighter.bufferedAction = null;
  fighter.bufferTicks = 0;

  if (moveId === 'light') {
    fighter.comboStep = 1;
    fighter.comboWindowTicks = COMBO_WINDOW_TICKS;
  } else if (moveId === 'combo2') {
    fighter.comboStep = 2;
    fighter.comboWindowTicks = COMBO_WINDOW_TICKS;
  } else if (moveId === 'combo3') {
    fighter.comboStep = 3;
    fighter.comboWindowTicks = 0;
  } else {
    fighter.comboStep = 0;
    fighter.comboWindowTicks = 0;
  }

  if (def.lungeSpeed && def.lungeSpeed > 0) {
    const dir = normalize2d(moveX, moveZ);
    const fx = dir.len > 0 ? dir.x : fighter.facingX;
    const fz = dir.len > 0 ? dir.z : fighter.facingZ;
    fighter.facingX = fx;
    fighter.facingZ = fz;
    fighter.vx = fx * def.lungeSpeed;
    fighter.vz = fz * def.lungeSpeed;
  }
}

function resolveBufferedMove(fighter: CombatFighterState): MoveId | null {
  if (!fighter.bufferedAction || fighter.bufferTicks <= 0) return null;
  const req = fighter.bufferedAction;

  if (req === 'light' && fighter.activeMove === null && fighter.comboWindowTicks > 0) {
    if (fighter.comboStep === 1) return 'combo2';
    if (fighter.comboStep === 2) return 'combo3';
  }

  return req;
}

function resetPositionsForRound(state: CombatSimState): void {
  const opponent = DEFAULT_FIGHTER_OPPONENTS[state.config.enemyId];
  const spawnDist = Math.min(2.6, Math.max(1.2, state.config.ringRadius * 0.45));

  state.player = createFighter('player', -spawnDist, 0, 1, 0, PLAYER_MAX_HP);
  state.enemy = createFighter('enemy', spawnDist, 0, -1, 0, opponent.maxHp);
  state.hitstopTicks = 0;
  state.aiState = 'pursue';
  state.aiTimerTicks = 0;
  state.aiPlannedMove = 'light';
}

export function createCombatSim(config: CombatSimConfig): CombatSimState {
  const safeConfig: CombatSimConfig = {
    mode: config.mode,
    tickHz: config.tickHz > 0 ? config.tickHz : 20,
    ringRadius: config.ringRadius > 0 ? config.ringRadius : 6,
    enemyId: config.enemyId in DEFAULT_FIGHTER_OPPONENTS ? config.enemyId : 'sentinel',
    rewardResultId: config.rewardResultId,
    maxRounds: config.maxRounds && config.maxRounds >= 1 ? Math.floor(config.maxRounds) : 1,
  };

  const state: CombatSimState = {
    config: safeConfig,
    tick: 0,
    round: 1,
    playerWins: 0,
    enemyWins: 0,
    phase: 'active',
    outcome: 'none',
    hitstopTicks: 0,
    rewardGranted: false,
    aiState: 'pursue',
    aiTimerTicks: 0,
    aiPlannedMove: 'light',
    aiDecisionCount: 0,
    player: createFighter('player', -2, 0, 1, 0, PLAYER_MAX_HP),
    enemy: createFighter('enemy', 2, 0, -1, 0, DEFAULT_FIGHTER_OPPONENTS[safeConfig.enemyId].maxHp),
    events: [],
  };

  resetPositionsForRound(state);
  return state;
}

export function resetCombatSim(state: CombatSimState): CombatSimState {
  state.tick = 0;
  state.round = 1;
  state.playerWins = 0;
  state.enemyWins = 0;
  state.phase = 'active';
  state.outcome = 'none';
  state.events = [];
  state.aiDecisionCount = 0;
  resetPositionsForRound(state);
  return state;
}

export function swapOpponent(state: CombatSimState, enemyId: OpponentId): CombatSimState {
  if (!(enemyId in DEFAULT_FIGHTER_OPPONENTS)) return state;
  state.config.enemyId = enemyId;
  state.events.push({ type: 'opponent_swap', tick: state.tick, enemyId });
  resetCombatSim(state);
  return state;
}

export function computeAiCombatInput(state: CombatSimState): CombatInput {
  if (state.enemy.defeated || state.phase !== 'active') {
    state.aiState = 'defeated';
    return {};
  }

  if (state.enemy.stunTicks > 0) {
    state.aiState = 'stunned';
    return {};
  }

  const opponent = DEFAULT_FIGHTER_OPPONENTS[state.config.enemyId];
  const dx = state.player.x - state.enemy.x;
  const dz = state.player.z - state.enemy.z;
  const dir = normalize2d(dx, dz);

  if (state.enemy.activeMove !== null) {
    const def = DEFAULT_ACTION_MOVES[state.enemy.activeMove];
    if (state.enemy.moveTick < def.startupTicks) {
      state.aiState = 'telegraph';
    } else if (state.enemy.moveTick < def.startupTicks + def.activeTicks) {
      state.aiState = 'act';
    } else {
      state.aiState = 'recover';
    }
    return {};
  }

  if (state.aiState === 'telegraph') {
    state.aiTimerTicks -= 1;
    if (state.aiTimerTicks <= 0) {
      state.aiState = 'act';
      return {
        moveX: dir.x,
        moveZ: dir.z,
        light: state.aiPlannedMove === 'light',
        heavy: state.aiPlannedMove === 'heavy',
        guard: state.aiPlannedMove === 'guard',
      };
    }
    return {};
  }

  if (state.aiTimerTicks > 0) {
    state.aiTimerTicks -= 1;
    state.aiState = 'recover';
    return { moveX: -dir.x * 0.25, moveZ: -dir.z * 0.25 };
  }

  if (dir.len > opponent.preferredRange) {
    state.aiState = 'pursue';
    return { moveX: dir.x, moveZ: dir.z };
  }

  state.aiDecisionCount += 1;
  const roll = ((state.aiDecisionCount * 37 + state.tick * 13) % 100) / 100;
  if (roll < opponent.guardChanceMod && state.player.activeMove !== null) {
    state.aiPlannedMove = 'guard';
    state.aiState = 'telegraph';
    state.aiTimerTicks = 1;
  } else if (roll < opponent.guardChanceMod + opponent.heavyChanceMod) {
    state.aiPlannedMove = 'heavy';
    state.aiState = 'telegraph';
    state.aiTimerTicks = opponent.telegraphTicks;
  } else {
    state.aiPlannedMove = 'light';
    state.aiState = 'telegraph';
    state.aiTimerTicks = Math.max(2, opponent.telegraphTicks - 1);
  }

  return {};
}

function updateFighterPreMove(
  fighter: CombatFighterState,
  opponent: CombatFighterState,
  input: CombatInput,
  moveSpeed: number,
  tickDt: number,
): void {
  if (fighter.hitFlashTicks > 0) fighter.hitFlashTicks -= 1;
  if (fighter.iframeTicks > 0) fighter.iframeTicks -= 1;
  if (fighter.counterWindowTicks > 0) fighter.counterWindowTicks -= 1;
  if (fighter.gunCooldownTicks > 0) fighter.gunCooldownTicks -= 1;
  if (fighter.ammo < fighter.maxAmmo) {
    fighter.ammoRegenTicks += 1;
    if (fighter.ammoRegenTicks >= AMMO_REGEN_INTERVAL_TICKS) {
      fighter.ammo = Math.min(fighter.maxAmmo, fighter.ammo + 1);
      fighter.ammoRegenTicks = 0;
    }
  } else {
    fighter.ammoRegenTicks = 0;
  }
  if (fighter.comboWindowTicks > 0) {
    fighter.comboWindowTicks -= 1;
    if (fighter.comboWindowTicks === 0) fighter.comboStep = 0;
  }

  if (fighter.bufferTicks > 0) {
    fighter.bufferTicks -= 1;
    if (fighter.bufferTicks === 0) fighter.bufferedAction = null;
  }

  const req = getRequestedAction(input);
  if (req && !fighter.defeated) {
    fighter.bufferedAction = req;
    fighter.bufferTicks = INPUT_BUFFER_TICKS;
  }

  if (fighter.defeated) {
    fighter.activeMove = null;
    fighter.guarding = false;
    return;
  }

  if (fighter.stunTicks > 0) {
    fighter.stunTicks -= 1;
    fighter.activeMove = null;
    fighter.guarding = false;
    return;
  }

  if (fighter.activeMove === null) {
    fighter.guarding = Boolean(input.guard);
    fighter.stamina = Math.min(fighter.maxStamina, fighter.stamina + STAMINA_REGEN_PER_TICK);

    const buffered = resolveBufferedMove(fighter);
    if (buffered && fighter.stamina >= DEFAULT_ACTION_MOVES[buffered].staminaCost) {
      let mx = input.moveX ?? 0;
      let mz = input.moveZ ?? 0;
      const isMelee =
        buffered === 'light' ||
        buffered === 'combo2' ||
        buffered === 'combo3' ||
        buffered === 'heavy';
      if (isMelee && !opponent.defeated) {
        const toOpp = normalize2d(opponent.x - fighter.x, opponent.z - fighter.z);
        if (toOpp.len > 0 && toOpp.len <= 4.5) {
          fighter.facingX = toOpp.x;
          fighter.facingZ = toOpp.z;
          mx = toOpp.x;
          mz = toOpp.z;
        }
      }
      startMove(fighter, buffered, mx, mz);
      return;
    }

    const dir = normalize2d(input.moveX ?? 0, input.moveZ ?? 0);
    if (dir.len > 0) {
      fighter.facingX = dir.x;
      fighter.facingZ = dir.z;
      fighter.x += dir.x * moveSpeed * tickDt;
      fighter.z += dir.z * moveSpeed * tickDt;
    } else {
      const toOpp = normalize2d(opponent.x - fighter.x, opponent.z - fighter.z);
      if (toOpp.len > 0) {
        fighter.facingX = toOpp.x;
        fighter.facingZ = toOpp.z;
      }
    }
    return;
  }

  // BloodRayne dodge-cancel: allow Shift/dodge to immediately cancel attack recovery or guard
  if (
    fighter.id === 'player' &&
    input.dodge &&
    fighter.activeMove !== 'dodge' &&
    fighter.stamina >= DEFAULT_ACTION_MOVES.dodge.staminaCost
  ) {
    startMove(fighter, 'dodge', input.moveX ?? 0, input.moveZ ?? 0);
    fighter.iframeTicks = Math.max(fighter.iframeTicks, 1);
    return;
  }

  const def = DEFAULT_ACTION_MOVES[fighter.activeMove];
  fighter.moveTick += 1;

  if (
    def.iframeStartTick !== undefined &&
    def.iframeEndTick !== undefined &&
    fighter.moveTick >= def.iframeStartTick &&
    fighter.moveTick <= def.iframeEndTick
  ) {
    fighter.iframeTicks = Math.max(fighter.iframeTicks, 1);
  }

  if (
    def.counterWindowStartTick !== undefined &&
    def.counterWindowEndTick !== undefined &&
    fighter.moveTick >= def.counterWindowStartTick &&
    fighter.moveTick <= def.counterWindowEndTick
  ) {
    fighter.counterWindowTicks = Math.max(fighter.counterWindowTicks, 1);
  }

  const totalTicks = getMoveTotalTicks(def);
  if (fighter.moveTick >= totalTicks) {
    const canChainCombo =
      def.comboNext !== undefined &&
      fighter.bufferedAction === 'light' &&
      fighter.bufferTicks > 0;

    if (canChainCombo && def.comboNext) {
      const nextMove = def.comboNext;
      if (fighter.stamina >= DEFAULT_ACTION_MOVES[nextMove].staminaCost) {
        startMove(fighter, nextMove, input.moveX ?? 0, input.moveZ ?? 0);
        return;
      }
    }

    fighter.activeMove = null;
    fighter.moveTick = 0;
    fighter.moveHitApplied = false;
    fighter.guarding = false;
  }
}

function resolveHit(
  state: CombatSimState,
  attacker: CombatFighterState,
  defender: CombatFighterState,
): void {
  if (attacker.defeated || defender.defeated || attacker.activeMove === null || attacker.moveHitApplied) {
    return;
  }

  const def = DEFAULT_ACTION_MOVES[attacker.activeMove];
  if (def.damage <= 0) return;

  const inActiveWindow =
    attacker.moveTick >= def.startupTicks &&
    attacker.moveTick < def.startupTicks + def.activeTicks;
  if (!inActiveWindow) return;

  const dx = defender.x - attacker.x;
  const dz = defender.z - attacker.z;
  const dist = Math.hypot(dx, dz);
  if (dist > def.range) return;

  attacker.moveHitApplied = true;

  if (defender.iframeTicks > 0) {
    state.events.push({
      type: 'dodge',
      tick: state.tick,
      defender: defender.id,
      attacker: attacker.id,
      move: attacker.activeMove,
    });
    return;
  }

  if (defender.counterWindowTicks > 0) {
    const counterDef = DEFAULT_ACTION_MOVES.counter;
    const stunTicks = counterDef.stunTicksOnCounter ?? 14;
    attacker.stunTicks = stunTicks;
    attacker.activeMove = null;
    attacker.moveTick = 0;
    attacker.moveHitApplied = false;
    state.hitstopTicks = Math.max(state.hitstopTicks, counterDef.hitstopTicks);
    state.events.push({
      type: 'counter',
      tick: state.tick,
      defender: defender.id,
      attacker: attacker.id,
      stunTicks,
    });
    return;
  }

  const guarded = defender.guarding;
  const damage = guarded ? def.chipDamage : def.damage;
  defender.hp = Math.max(0, defender.hp - damage);
  defender.hitFlashTicks = 3;
  state.hitstopTicks = Math.max(state.hitstopTicks, def.hitstopTicks);

  // BloodRayne melee refund: melee hits refund +1 ammo
  attacker.ammo = Math.min(attacker.maxAmmo, attacker.ammo + 1);
  if (attacker.id === 'player' && attacker.activeMove === 'combo3') {
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + COMBO3_HEAL_HP);
  }

  const dir = normalize2d(dx, dz);
  const kx = dir.len > 0 ? dir.x : attacker.facingX;
  const kz = dir.len > 0 ? dir.z : attacker.facingZ;
  const kbScale = guarded ? 0.35 : 1.0;
  defender.vx += kx * def.knockback * kbScale * 10;
  defender.vz += kz * def.knockback * kbScale * 10;

  state.events.push({
    type: 'hit',
    tick: state.tick,
    attacker: attacker.id,
    defender: defender.id,
    move: attacker.activeMove,
    damage,
    guarded,
  });

  if (defender.hp <= 0) {
    defender.defeated = true;
    defender.activeMove = null;
    defender.guarding = false;
    if (defender.id === 'enemy' && attacker.id === 'player') {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + DEFEAT_HEAL_HP);
    }
    state.events.push({ type: 'defeat', tick: state.tick, fighter: defender.id });
  }
}

function resolveShot(
  state: CombatSimState,
  attacker: CombatFighterState,
  defender: CombatFighterState,
  input: CombatInput,
): void {
  if (!input.shoot || attacker.defeated || attacker.stunTicks > 0) return;
  if (attacker.ammo <= 0 || attacker.gunCooldownTicks > 0) return;

  attacker.ammo = Math.max(0, attacker.ammo - 1);
  attacker.gunCooldownTicks = GUN_COOLDOWN_TICKS;

  const dx = defender.x - attacker.x;
  const dz = defender.z - attacker.z;
  const dir = normalize2d(dx, dz);
  if (dir.len > 0) {
    attacker.facingX = dir.x;
    attacker.facingZ = dir.z;
  }

  const inRange = !defender.defeated && dir.len <= GUN_RANGE;
  let hit = false;
  let damage = 0;
  let guarded = false;

  if (inRange) {
    if (defender.iframeTicks > 0) {
      hit = false;
      damage = 0;
      guarded = false;
    } else {
      hit = true;
      guarded = defender.guarding;
      damage = guarded ? GUN_CHIP_DAMAGE : GUN_DAMAGE;
      defender.hp = Math.max(0, defender.hp - damage);
      if (!guarded) {
        defender.hitFlashTicks = Math.max(defender.hitFlashTicks, GUN_HIT_FLASH_TICKS);
        defender.stunTicks = Math.max(defender.stunTicks, GUN_STUN_TICKS);
      }
      state.hitstopTicks = Math.max(state.hitstopTicks, GUN_HITSTOP_TICKS);
    }
  }

  state.events.push({
    type: 'shot',
    tick: state.tick,
    attacker: attacker.id,
    defender: defender.id,
    fromX: attacker.x,
    fromZ: attacker.z,
    toX: inRange ? defender.x : attacker.x + attacker.facingX * GUN_RANGE,
    toZ: inRange ? defender.z : attacker.z + attacker.facingZ * GUN_RANGE,
    hit,
    damage,
    guarded,
  });

  if (inRange && defender.hp <= 0 && !defender.defeated) {
    defender.defeated = true;
    defender.activeMove = null;
    defender.guarding = false;
    if (defender.id === 'enemy' && attacker.id === 'player') {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + DEFEAT_HEAL_HP);
    }
    state.events.push({ type: 'defeat', tick: state.tick, fighter: defender.id });
  }
}

export function stepCombatSim(
  state: CombatSimState,
  playerInput: CombatInput,
  enemyInput?: CombatInput,
): CombatSimState {
  if (state.phase !== 'active') {
    return state;
  }

  state.tick += 1;

  if (state.hitstopTicks > 0) {
    const playerReq = getRequestedAction(playerInput);
    if (playerReq && !state.player.defeated) {
      state.player.bufferedAction = playerReq;
      state.player.bufferTicks = INPUT_BUFFER_TICKS;
    }
    const resolvedEnemyInput = enemyInput ?? computeAiCombatInput(state);
    const enemyReq = getRequestedAction(resolvedEnemyInput);
    if (enemyReq && !state.enemy.defeated) {
      state.enemy.bufferedAction = enemyReq;
      state.enemy.bufferTicks = INPUT_BUFFER_TICKS;
    }
    state.hitstopTicks -= 1;
    return state;
  }

  const tickDt = 1 / state.config.tickHz;
  const opponentDef = DEFAULT_FIGHTER_OPPONENTS[state.config.enemyId];
  const resolvedEnemyInput = enemyInput ?? computeAiCombatInput(state);

  updateFighterPreMove(state.player, state.enemy, playerInput, PLAYER_MOVE_SPEED, tickDt);
  updateFighterPreMove(state.enemy, state.player, resolvedEnemyInput, opponentDef.moveSpeed, tickDt);

  resolveShot(state, state.player, state.enemy, playerInput);
  resolveShot(state, state.enemy, state.player, resolvedEnemyInput);

  resolveHit(state, state.player, state.enemy);
  resolveHit(state, state.enemy, state.player);

  // Integrate velocity / knockback and clamp to ring
  for (const fighter of [state.player, state.enemy]) {
    fighter.x += fighter.vx * tickDt;
    fighter.z += fighter.vz * tickDt;
    fighter.vx *= KNOCKBACK_DAMPING;
    fighter.vz *= KNOCKBACK_DAMPING;
    if (Math.abs(fighter.vx) < 0.01) fighter.vx = 0;
    if (Math.abs(fighter.vz) < 0.01) fighter.vz = 0;
    clampToRing(fighter, state.config.ringRadius);
  }

  if (state.enemy.defeated || state.player.defeated) {
    const roundOutcome: CombatOutcome =
      state.enemy.defeated && state.player.defeated
        ? 'draw'
        : state.enemy.defeated
          ? 'player_win'
          : 'enemy_win';

    if (roundOutcome === 'player_win') state.playerWins += 1;
    if (roundOutcome === 'enemy_win') state.enemyWins += 1;

    state.events.push({
      type: 'round_end',
      tick: state.tick,
      round: state.round,
      outcome: roundOutcome,
    });

    const maxRounds = state.config.maxRounds ?? 1;
    const winsNeeded = Math.ceil(maxRounds / 2);

    if (
      state.playerWins >= winsNeeded ||
      state.enemyWins >= winsNeeded ||
      state.round >= maxRounds
    ) {
      state.phase = 'match_over';
      state.outcome =
        state.playerWins > state.enemyWins
          ? 'player_win'
          : state.enemyWins > state.playerWins
            ? 'enemy_win'
            : 'draw';
      state.aiState = state.enemy.defeated ? 'defeated' : state.aiState;
      state.events.push({
        type: 'match_end',
        tick: state.tick,
        outcome: state.outcome,
      });

      if (
        state.outcome === 'player_win' &&
        state.config.rewardResultId &&
        !state.rewardGranted
      ) {
        state.rewardGranted = true;
        state.events.push({
          type: 'reward',
          tick: state.tick,
          rewardResultId: state.config.rewardResultId,
        });
      }
    } else {
      state.round += 1;
      resetPositionsForRound(state);
    }
  }

  return state;
}
