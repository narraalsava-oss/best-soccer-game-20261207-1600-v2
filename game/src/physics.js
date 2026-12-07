// GARUDA STREET CUP 3D — physics.js
// One clear job: the moving bodies. The ball is a free body with real height:
// gravity pulls it down, it bounces off the ground and the posts, and it never
// snaps to a foot. Players have momentum — they accelerate in, decelerate out,
// and turn wider the faster they run.

import { BALL, PITCH, PLAYER } from './config.js';

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist2(ax, az, bx, bz) {
  const dx = ax - bx, dz = az - bz;
  return dx * dx + dz * dz;
}

// ---- the ball: x, z on the ground plane, y is height, vy is vertical speed ----
export function makeBall() {
  return {
    x: 0, z: 0, y: BALL.r,
    vx: 0, vz: 0, vy: 0,
    swerve: 0, // sideways acceleration while airborne (curled shots)
    lastTouch: null, // 'home' | 'away' | null
    rolling: true,
  };
}

export function ballSpeed(b) {
  return Math.hypot(b.vx, b.vy, b.vz);
}

// One fixed step of ball physics. Returns 'goal-home' | 'goal-away' | null.
export function stepBall(b, dt, rng) {
  // Swerve only matters while the ball is in the air.
  if (b.y > BALL.r + 0.02) {
    b.vx += b.swerve * dt;
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  b.y += b.vy * dt;

  // Gravity and the ground.
  if (b.y > BALL.r || b.vy > 0) {
    b.vy -= BALL.gravity * dt;
  }
  if (b.y < BALL.r) {
    b.y = BALL.r;
    if (Math.abs(b.vy) > 1.2) {
      b.vy = -b.vy * BALL.bounce;
      b.vx *= 0.94; b.vz *= 0.94;
    } else {
      b.vy = 0;
      b.rolling = true;
    }
  }

  // Rolling friction on the grass, air drag in flight.
  const sp = Math.hypot(b.vx, b.vz);
  if (sp > 0) {
    const dec = (b.rolling ? BALL.groundFriction : BALL.airDrag) * dt;
    const ns = Math.max(0, sp - dec);
    b.vx *= ns / sp; b.vz *= ns / sp;
  }
  if (sp > BALL.maxSpeed) {
    b.vx *= BALL.maxSpeed / sp; b.vz *= BALL.maxSpeed / sp;
  }

  const halfL = PITCH.length / 2, halfW = PITCH.width / 2;
  const mouth = PITCH.goalMouth / 2;

  // Goal mouths: the ball crosses the line inside the posts and under the bar.
  if (b.x < -halfL && Math.abs(b.z) < mouth && b.y < PITCH.goalHeight) return 'goal-away';
  if (b.x > halfL && Math.abs(b.z) < mouth && b.y < PITCH.goalHeight) return 'goal-home';

  // Goal frame: posts and crossbar bounce the ball back.
  const postR = 0.09;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * halfL, pz = sz * mouth;
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d < BALL.r + postR && b.y < PITCH.goalHeight + 0.3) {
        const nx = (b.x - px) / (d || 1), nz = (b.z - pz) / (d || 1);
        const dot = b.vx * nx + b.vz * nz;
        if (dot < 0) {
          b.vx -= 2 * dot * nx * BALL.postBounce;
          b.vz -= 2 * dot * nz * BALL.postBounce;
          b.x = px + nx * (BALL.r + postR + 0.01);
          b.z = pz + nz * (BALL.r + postR + 0.01);
        }
      }
    }
    // Crossbar.
    if (Math.abs(b.x - sx * halfL) < BALL.r + postR && Math.abs(b.z) < mouth) {
      const dy = b.y - PITCH.goalHeight;
      if (Math.abs(dy) < BALL.r + postR && b.vy !== 0) {
        b.vy = -b.vy * BALL.postBounce;
        b.y = PITCH.goalHeight + (dy > 0 ? 1 : -1) * (BALL.r + postR + 0.01);
      }
    }
  }

  // End walls behind the goals and the touchlines: the ball stays in play,
  // bouncing softly off the boards (street court, no throw-ins).
  if (b.x < -halfL - PITCH.goalDepth) { b.x = -halfL - PITCH.goalDepth; b.vx = Math.abs(b.vx) * BALL.wallBounce; }
  if (b.x > halfL + PITCH.goalDepth) { b.x = halfL + PITCH.goalDepth; b.vx = -Math.abs(b.vx) * BALL.wallBounce; }
  if (b.z < -halfW) { b.z = -halfW; b.vz = Math.abs(b.vz) * BALL.wallBounce; }
  if (b.z > halfW) { b.z = halfW; b.vz = -Math.abs(b.vz) * BALL.wallBounce; }
  return null;
}

// Kick the ball from a point, with speed, ground direction, and launch angle.
export function kickBall(b, dirX, dirZ, speed, loft, swerve, team) {
  const len = Math.hypot(dirX, dirZ) || 1;
  const dx = dirX / len, dz = dirZ / len;
  const flat = Math.cos(loft) * speed;
  b.vx = dx * flat;
  b.vz = dz * flat;
  b.vy = Math.sin(loft) * speed;
  b.swerve = swerve;
  b.rolling = false;
  b.lastTouch = team;
  b.y = Math.max(b.y, BALL.r + 0.01);
}

// ---- players: x, z, facing angle, velocity, stamina ----
export function makePlayerBody(x, z, facing) {
  return {
    x, z, facing,
    vx: 0, vz: 0,
    speed: 0,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    sliding: 0, // seconds left of a slide
    slideRecover: 0, // seconds left flat on the ground
    slideCooldown: 0,
    kickAnim: 0, // seconds left of the kick follow-through
    touchCooldown: 0,
    moving: false,
  };
}

// Steer a body toward a desired move direction. Returns nothing; mutates body.
// Turning is rate-limited, so a full-speed 180 costs time — that is the point.
export function stepPlayer(body, moveX, moveZ, wantSprint, dt, paceMult) {
  if (body.slideRecover > 0) {
    body.slideRecover -= dt;
    body.vx *= 0.9; body.vz *= 0.9;
    return;
  }
  if (body.sliding > 0) {
    body.sliding -= dt;
    if (body.sliding <= 0) body.slideRecover = PLAYER.slideRecover;
    body.x += body.vx * dt;
    body.z += body.vz * dt;
    return;
  }
  const mag = Math.hypot(moveX, moveZ);
  body.moving = mag > 0.05;
  const want = body.moving ? Math.atan2(moveZ, moveX) : body.facing;
  // Turn toward the wanted heading, slower when running fast.
  let diff = want - body.facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const turnRate = PLAYER.turnRate / (1 + body.speed * 0.14);
  const turn = clamp(diff, -turnRate * dt, turnRate * dt);
  body.facing += turn;

  const canSprint = body.stamina > PLAYER.staminaSprintMin || body.sprinting;
  body.sprinting = wantSprint && canSprint && body.moving;
  if (body.sprinting) body.stamina = Math.max(0, body.stamina - PLAYER.staminaDrain * dt);
  else body.stamina = Math.min(PLAYER.staminaMax, body.stamina + PLAYER.staminaRegen * dt);

  const top = PLAYER.topSpeed * paceMult * (body.sprinting ? PLAYER.sprintMult : 1);
  // Accelerate along the facing, not the stick: a hard cut bleeds speed.
  const align = Math.cos(diff);
  const target = top * (body.moving ? Math.max(0.25, align) : 0);
  const rate = body.moving ? PLAYER.accel : PLAYER.decel;
  body.speed += clamp(target - body.speed, -PLAYER.decel * dt, rate * dt);
  body.speed = Math.max(0, body.speed);
  body.vx = Math.cos(body.facing) * body.speed;
  body.vz = Math.sin(body.facing) * body.speed;
  body.x += body.vx * dt;
  body.z += body.vz * dt;

  // Keep bodies inside the court (plus a step behind each goal).
  const halfL = PITCH.length / 2 + 1.2, halfW = PITCH.width / 2 - 0.4;
  body.x = clamp(body.x, -halfL, halfL);
  body.z = clamp(body.z, -halfW, halfW);
  if (body.touchCooldown > 0) body.touchCooldown -= dt;
  if (body.kickAnim > 0) body.kickAnim -= dt;
  if (body.slideCooldown > 0) body.slideCooldown -= dt;
}

// Soft dribble touch: the ball keeps its own velocity, we only nudge it.
// When the carrier is standing still, they trap the ball instead — it stays
// at their feet (so a charged shot can be wound up without the ball rolling
// away), and only a moving carrier pushes it ahead.
export function dribbleTouch(ball, body, dt, rng) {
  if (body.touchCooldown > 0) return false;
  const d2 = dist2(ball.x, ball.z, body.x, body.z);
  if (d2 > BALL.touchRadius * BALL.touchRadius) return false;
  if (ball.y > BALL.r + 0.35) return false; // cannot dribble a ball in the air
  if (body.speed < 4) {
    // Trap: kill the ball's roll and keep it tucked at the feet. Slow
    // dribbling is close control; only a fast run pushes the ball ahead.
    ball.vx *= Math.max(0, 1 - 10 * dt);
    ball.vz *= Math.max(0, 1 - 10 * dt);
    const d = Math.sqrt(d2) || 1;
    if (d > 0.55) {
      ball.x = body.x + ((ball.x - body.x) / d) * 0.55;
      ball.z = body.z + ((ball.z - body.z) / d) * 0.55;
    }
    ball.y = BALL.r;
    ball.vy = 0;
    body.touchCooldown = BALL.touchInterval;
    return true;
  }
  const heavy = body.sprinting ? BALL.heavyTouchBonus : 1;
  const imp = BALL.touchImpulse * heavy;
  const wob = BALL.firstTouchError * (0.4 + ballSpeed(ball) * 0.03);
  ball.vx += Math.cos(body.facing) * imp + (rng() - 0.5) * wob;
  ball.vz += Math.sin(body.facing) * imp + (rng() - 0.5) * wob;
  ball.y = BALL.r;
  ball.vy = 0;
  body.touchCooldown = BALL.touchInterval;
  return true;
}

// A defender's body check on the ball: a slide that connects knocks it loose.
export function slideTackle(body, ball, rng) {
  if (body.slideCooldown > 0 || body.sliding > 0 || body.slideRecover > 0) return false;
  body.sliding = PLAYER.slideTime;
  body.slideCooldown = PLAYER.slideCooldown;
  body.vx = Math.cos(body.facing) * PLAYER.slideSpeed;
  body.vz = Math.sin(body.facing) * PLAYER.slideSpeed;
  return true;
}
