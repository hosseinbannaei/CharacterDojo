export const PHYSICS_DEFAULTS = {
  gravity: -26,
  jumpVelocity: 9.6,
  maxFallSpeed: -32,
  coyoteTime: 0.12,
  jumpBufferTime: 0.12,
  groundEpsilon: 0.015,
} as const;

export interface CharacterPhysicsState {
  y: number;
  vy: number;
  isGrounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  airTime: number;
  justJumped: boolean;
  landedThisFrame: boolean;
  landingImpact: number;
}

export interface CharacterPhysicsOptions {
  gravity?: number;
  jumpVelocity?: number;
  maxFallSpeed?: number;
  coyoteTime?: number;
  jumpBufferTime?: number;
  groundEpsilon?: number;
  minY?: number;
}

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
}

export interface HorizontalClampResult {
  x: number;
  z: number;
  collided: boolean;
}

const MAX_DT = 0.05;

export function createCharacterPhysicsState(startY = 0): CharacterPhysicsState {
  return {
    y: startY,
    vy: 0,
    isGrounded: true,
    coyoteTimer: PHYSICS_DEFAULTS.coyoteTime,
    jumpBufferTimer: 0,
    airTime: 0,
    justJumped: false,
    landedThisFrame: false,
    landingImpact: 0,
  };
}

export function requestJump(
  state: CharacterPhysicsState,
  bufferTime: number = PHYSICS_DEFAULTS.jumpBufferTime,
): CharacterPhysicsState {
  const nextBuffer = Number.isFinite(bufferTime) ? Math.max(0, bufferTime) : PHYSICS_DEFAULTS.jumpBufferTime;
  return {
    ...state,
    jumpBufferTimer: Math.max(state.jumpBufferTimer, nextBuffer),
  };
}

export function stepCharacterPhysics(
  state: CharacterPhysicsState,
  dt: number,
  floorHeight: number,
  options: CharacterPhysicsOptions = {},
): CharacterPhysicsState {
  const safeDt = Number.isFinite(dt) ? Math.min(MAX_DT, Math.max(0, dt)) : 0;
  const gravity = options.gravity ?? PHYSICS_DEFAULTS.gravity;
  const jumpVelocity = options.jumpVelocity ?? PHYSICS_DEFAULTS.jumpVelocity;
  const maxFallSpeed = options.maxFallSpeed ?? PHYSICS_DEFAULTS.maxFallSpeed;
  const coyoteTime = options.coyoteTime ?? PHYSICS_DEFAULTS.coyoteTime;
  const groundEpsilon = options.groundEpsilon ?? PHYSICS_DEFAULTS.groundEpsilon;
  const groundY = options.minY !== undefined ? Math.max(floorHeight, options.minY) : floorHeight;

  let y = state.y;
  let vy = state.vy;
  const wasGrounded = state.isGrounded;
  let isGrounded = wasGrounded;
  let coyoteTimer = wasGrounded ? coyoteTime : Math.max(0, state.coyoteTimer - safeDt);
  let jumpBufferTimer = Math.max(0, state.jumpBufferTimer - safeDt);
  let airTime = state.airTime;
  let justJumped = false;
  let landedThisFrame = false;
  let landingImpact = 0;

  // Check if we walked off a ledge without jumping
  if (wasGrounded && y > groundY + groundEpsilon) {
    isGrounded = false;
    coyoteTimer = coyoteTime;
  }

  // Trigger jump if buffered and within grounded/coyote window
  if (jumpBufferTimer > 0 && (isGrounded || coyoteTimer > 0)) {
    vy = jumpVelocity;
    isGrounded = false;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    justJumped = true;
    airTime = 0;
  }

  if (!isGrounded || vy > 0) {
    const prevVy = vy;
    vy = Math.max(maxFallSpeed, vy + gravity * safeDt);
    y += vy * safeDt;
    airTime += safeDt;

    if (y <= groundY && vy <= 0) {
      y = groundY;
      vy = 0;
      isGrounded = true;
      coyoteTimer = coyoteTime;
      airTime = 0;
      if (!wasGrounded) {
        landedThisFrame = true;
        const speedRef = Math.abs(maxFallSpeed) > 0 ? Math.abs(maxFallSpeed) : 1;
        landingImpact = Math.min(1, Math.max(0, Math.abs(prevVy) / speedRef));
      }
      // Execute buffered jump immediately on landing
      if (jumpBufferTimer > 0) {
        vy = jumpVelocity;
        isGrounded = false;
        coyoteTimer = 0;
        jumpBufferTimer = 0;
        justJumped = true;
      }
    }
  } else {
    // Grounded: snap cleanly to floor
    y = groundY;
    vy = 0;
    coyoteTimer = coyoteTime;
    airTime = 0;
  }

  // Final safety clamp so actor never sinks below floorHeight/minY
  if (y < groundY) {
    y = groundY;
    if (vy < 0) vy = 0;
    isGrounded = true;
  }

  return {
    y,
    vy,
    isGrounded,
    coyoteTimer,
    jumpBufferTimer,
    airTime,
    justJumped,
    landedThisFrame,
    landingImpact,
  };
}

export function clampHorizontalToBounds(
  x: number,
  z: number,
  maxRadius: number,
  obstacleCircles?: ObstacleCircle[],
): HorizontalClampResult {
  let outX = x;
  let outZ = z;
  let collided = false;

  if (obstacleCircles && obstacleCircles.length > 0) {
    for (const circle of obstacleCircles) {
      if (circle.radius <= 0) continue;
      const dx = outX - circle.x;
      const dz = outZ - circle.z;
      const distSq = dx * dx + dz * dz;
      const minDist = circle.radius;
      if (distSq < minDist * minDist) {
        collided = true;
        if (distSq > 1e-12) {
          const dist = Math.sqrt(distSq);
          const scale = minDist / dist;
          outX = circle.x + dx * scale;
          outZ = circle.z + dz * scale;
        } else {
          // Exact center overlap: push out deterministically along +X
          outX = circle.x + minDist;
          outZ = circle.z;
        }
      }
    }
  }

  if (maxRadius > 0) {
    const distSq = outX * outX + outZ * outZ;
    if (distSq > maxRadius * maxRadius) {
      collided = true;
      const dist = Math.sqrt(distSq);
      const scale = maxRadius / dist;
      outX *= scale;
      outZ *= scale;
    }
  }

  return { x: outX, z: outZ, collided };
}
