// GARUDA STREET CUP 3D — ai.js
// One clear job: decisions for the players nobody controls. Teammates move to
// open space and make runs; opponents press the carrier and shoot when close;
// keepers stand on the ball-goal line and dive LATE — 150-250 ms after reading
// the shot — and guess the wrong side sometimes, like a human. No rubber
// banding, no ball magnetism, no scripted positioning.

import { PITCH, SHOT, KEEPER } from './config.js';
import { clamp, dist2 } from './physics.js';

// A decision tick runs every 0.12s per player; between ticks the last orders hold.
export const AI_TICK = 0.12;

export function makeAiState() {
  return {
    tick: Math.random() * AI_TICK,
    mx: 0, mz: 0, // desired move direction
    sprint: false,
    wantShoot: 0, // charge 0..1 when the AI decides to shoot
    wantPass: false,
    wantSlide: false,
    // keeper only
    dive: 0, // -1, 0, 1: dive direction (sign = side)
    diveT: 0, // seconds left of the dive
    diveX: 0, diveZ: 0, // dive velocity
    reaction: 0, // seconds until the dive starts after a shot
    pendingShot: null, // the shot the keeper is reacting to
  };
}

// Which goal a team attacks: home attacks +x, away attacks -x.
export function attackSign(team) {
  return team === 'home' ? 1 : -1;
}

function goalX(team, s) {
  return attackSign(team) * (PITCH.length / 2) * s;
}

// Aim at the far goal: pick a spot inside the mouth, favouring the corners.
function aimAtGoal(rng, team, fromX, fromZ) {
  const gx = attackSign(team) * PITCH.length / 2;
  const mouth = PITCH.goalMouth / 2 - 0.5;
  const tz = (rng() < 0.5 ? -1 : 1) * (0.4 + rng() * (mouth - 0.4));
  return { x: gx, z: tz };
}

// One AI tick for an outfield player.
export function decideField(ai, p, match, rng) {
  const ball = match.ball;
  const myGoal = -attackSign(p.team) * PITCH.length / 2;
  const theirGoal = attackSign(p.team) * PITCH.length / 2;
  const iHaveIt = match.carrier === p;
  const mateHasIt = match.carrier && match.carrier.team === p.team && match.carrier !== p;
  const loose = !match.carrier;

  ai.wantShoot = 0; ai.wantPass = false; ai.wantSlide = false;

  let tx, tz; // target point to run toward

  if (iHaveIt) {
    // Carry toward goal, but drift wide to open the shooting lane.
    const dGoal = Math.hypot(theirGoal - p.body.x, 0 - p.body.z);
    const lane = p.body.z > 0 ? -1 : 1;
    tx = theirGoal;
    tz = clamp(p.body.z + lane * 2.5, -PITCH.width / 2 + 3, PITCH.width / 2 - 3);
    // Shoot when close enough.
    if (dGoal < SHOT.aiShootRange * match.skill) {
      if (rng() < SHOT.aiShootChance) ai.wantShoot = 0.65 + rng() * 0.35;
    } else if (dGoal < SHOT.aiShootRange * 1.7 && rng() < 0.06) {
      ai.wantPass = true; // lay it off instead of forcing it
    }
    ai.sprint = dGoal > 14;
  } else if (mateHasIt) {
    // Support: run into space ahead of the carrier, staying goal-side open.
    const c = match.carrier.body;
    const ahead = attackSign(p.team) * 7;
    tx = clamp(c.x + ahead, -PITCH.length / 2 + 4, PITCH.length / 2 - 4);
    tz = clamp(-c.z * 0.7 + (p.body.z > 0 ? 6 : -6), -PITCH.width / 2 + 3, PITCH.width / 2 - 3);
    ai.sprint = false;
  } else {
    // Defending or chasing a loose ball.
    const ballDist = Math.hypot(ball.x - p.body.x, ball.z - p.body.z);
    const iAmClosest = match.closestChaser === p;
    if (loose && iAmClosest) {
      tx = ball.x + ball.vx * 0.25;
      tz = ball.z + ball.vz * 0.25;
      ai.sprint = ballDist > 6;
    } else if (loose) {
      // Second man: goal-side, between ball and our goal.
      tx = (ball.x + myGoal) / 2;
      tz = clamp(ball.z * 0.6, -14, 14);
      ai.sprint = false;
    } else {
      // Opponent has it: press if closest, else hold the shape.
      if (iAmClosest) {
        const c = match.carrier.body;
        tx = c.x + ball.vx * 0.2;
        tz = c.z + ball.vz * 0.2;
        ai.sprint = ballDist > 5;
        // Slide if right on top of the carrier and the ball is loose enough.
        if (ballDist < 1.6 && p.body.slideCooldown <= 0 && rng() < 0.35) ai.wantSlide = true;
      } else {
        tx = (ball.x + myGoal) / 2;
        tz = clamp(ball.z * 0.55, -14, 14);
        ai.sprint = false;
      }
    }
  }

  const dx = tx - p.body.x, dz = tz - p.body.z;
  const len = Math.hypot(dx, dz);
  if (len > 0.4) {
    ai.mx = dx / len; ai.mz = dz / len;
  } else {
    ai.mx = 0; ai.mz = 0;
  }
  return ai;
}

// One AI tick for a keeper.
export function decideKeeper(ai, p, match, rng) {
  const ball = match.ball;
  const myGoalX = -attackSign(p.team) * PITCH.length / 2;
  // Stand on the ball-goal line, a step off the line.
  const t = clamp((ball.z - 0) / (PITCH.goalMouth * 1.6), -1, 1);
  const tx = myGoalX + attackSign(p.team) * KEEPER.lineOffset;
  const tz = t * (PITCH.goalMouth / 2 + 0.6);
  const dx = tx - p.body.x, dz = tz - p.body.z;
  const len = Math.hypot(dx, dz);
  if (len > 0.25 && ai.diveT <= 0) {
    ai.mx = dx / len; ai.mz = dz / len;
    ai.sprint = len > 3;
  } else {
    ai.mx = 0; ai.mz = 0; ai.sprint = false;
  }
  return ai;
}

// Called when a shot is taken at this keeper's goal. The keeper does NOT dive
// instantly: the reaction delay is the whole point of the save mechanic.
export function keeperReadsShot(ai, p, ball, rng, skill) {
  const myGoalX = -attackSign(p.team) * PITCH.length / 2;
  const toGoal = Math.abs(ball.x - myGoalX);
  const speedX = Math.abs(ball.vx);
  if (speedX < 4) return;
  const timeToGoal = toGoal / speedX;
  const zAtGoal = ball.z + ball.vz * timeToGoal + 0.5 * ball.swerve * timeToGoal * timeToGoal;
  ai.pendingShot = { zAtGoal, timeToGoal };
  ai.reaction = (KEEPER.reactionMin + rng() * (KEEPER.reactionMax - KEEPER.reactionMin)) / skill;
}

// Advance the keeper's dive. Returns the dive side for animation, or 0.
export function stepKeeperDive(ai, p, rng, dt) {
  if (ai.pendingShot && ai.reaction > 0) {
    ai.reaction -= dt;
    if (ai.reaction <= 0) {
      // Commit: dive toward the predicted height, or the wrong side.
      let side = Math.sign(ai.pendingShot.zAtGoal - p.body.z) || 1;
      if (rng() < KEEPER.guessWrong) side = -side;
      ai.dive = side;
      ai.diveT = 0.55;
      ai.diveZ = side * KEEPER.diveSpeed;
      ai.diveX = -attackSign(p.team) * 1.2;
      ai.pendingShot = null;
    }
    return 0;
  }
  if (ai.diveT > 0) {
    ai.diveT -= dt;
    p.body.x += ai.diveX * dt;
    p.body.z += ai.diveZ * dt;
    if (ai.diveT <= 0) ai.dive = 0;
    return ai.dive;
  }
  return 0;
}

export { aimAtGoal };
