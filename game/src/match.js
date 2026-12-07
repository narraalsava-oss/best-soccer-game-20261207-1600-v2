// GARUDA STREET CUP 3D — match.js
// One clear job: a single match. Kick-off, the clock, goals, saves, golden
// goal, and the stats. It owns the physics bodies and the AI orders, and it
// tells the renderer what happened (goal, save, whistle) through events.
// It never touches the DOM or three.js — the game layer renders its state.

import { PITCH, MATCH_SECONDS, SHOT, KEEPER, PLAYER, BALL, DT } from './config.js';
import {
  makeBall, stepBall, kickBall, makePlayerBody, stepPlayer,
  dribbleTouch, slideTackle, clamp, dist2,
} from './physics.js';
import {
  AI_TICK, makeAiState, decideField, decideKeeper, keeperReadsShot,
  stepKeeperDive, aimAtGoal, attackSign,
} from './ai.js';
import { range } from './random.js';

function formation(team, kicking) {
  const s = attackSign(team);
  return [
    { role: 'keeper', num: 1, x: -s * 32, z: 0 },
    { role: 'field', num: team === 'home' ? 7 : 10, x: kicking ? -0.8 : -s * 7, z: kicking ? -0.6 : -6 },
    { role: 'field', num: team === 'home' ? 9 : 11, x: kicking ? -2.5 : -s * 7, z: kicking ? 2.2 : 6 },
  ];
}

export function createMatch(homeTeam, awayTeam, roundIndex, rng) {
  const m = {
    homeTeam, awayTeam, rng,
    ball: makeBall(),
    players: [],
    state: 'kickoff', // kickoff | play | goal | end
    stateT: 0,
    clock: MATCH_SECONDS,
    goldenGoal: false,
    score: { home: 0, away: 0 },
    stats: { shots: { home: 0, away: 0 }, saves: { home: 0, away: 0 }, poss: { home: 0, away: 0 } },
    carrier: null,
    closestChaser: null,
    controlled: null, // the home field player the human drives
    kickoffTeam: 'home',
    events: [], // drained by the game layer each frame: { type, ... }
    charge: 0, // the human's current shot charge
    charging: false,
    keeperHoldT: 0,
    skill: 1,
  };

  for (const team of ['home', 'away']) {
    const def = team === 'home' ? homeTeam : awayTeam;
    for (const slot of formation(team, team === m.kickoffTeam)) {
      const body = makePlayerBody(slot.x, slot.z, team === 'home' ? 0 : Math.PI);
      const p = {
        team, role: slot.role, num: slot.num,
        body, ai: makeAiState(),
        mesh: null, // attached by the game layer
        pace: def.pace, power: def.power, stamina: def.stamina,
        skill: 1,
      };
      m.players.push(p);
    }
  }
  m.controlled = m.players.find((p) => p.team === 'home' && p.role === 'field' && p.num === 7);
  m.skill = 1;

  function resetPositions(kickingTeam) {
    m.kickoffTeam = kickingTeam;
    m.ball = makeBall();
    for (const p of m.players) {
      const slot = formation(p.team, p.team === kickingTeam).find((s) => s.num === p.num);
      p.body.x = slot.x; p.body.z = slot.z;
      p.body.vx = 0; p.body.vz = 0; p.body.speed = 0;
      p.body.facing = p.team === 'home' ? 0 : Math.PI;
      p.body.sliding = 0; p.body.slideRecover = 0; p.body.stamina = PLAYER.staminaMax;
      p.ai.dive = 0; p.ai.diveT = 0; p.ai.pendingShot = null;
    }
    m.carrier = m.players.find((p) => p.team === kickingTeam && p.role === 'field' && p.num === (kickingTeam === 'home' ? 7 : 10));
    m.state = 'kickoff';
    m.stateT = 0.9; // brief whistle pause before play resumes
  }

  function emit(type, data = {}) {
    m.events.push({ type, ...data });
  }

  // The human's shot: aim follows the facing, blended toward the goal mouth,
  // with spread and loft growing with charge. Overcharge can sky it.
  function shoot(p, charge) {
    const team = p.team;
    const gx = attackSign(team) * PITCH.length / 2;
    const aim = aimAtGoal(rng, team, p.body.x, p.body.z);
    const toGoalX = aim.x - p.body.x, toGoalZ = aim.z - p.body.z;
    const goalLen = Math.hypot(toGoalX, toGoalZ);
    const fx = Math.cos(p.body.facing), fz = Math.sin(p.body.facing);
    // Blend facing with the goal direction: a shot goes roughly where you face.
    const bx = (fx * 0.45 + (toGoalX / goalLen) * 0.55);
    const bz = (fz * 0.45 + (toGoalZ / goalLen) * 0.55);
    const spread = (rng() - 0.5) * 2 * SHOT.spreadMax * charge;
    const ca = Math.cos(spread), sa = Math.sin(spread);
    const dx = bx * ca - bz * sa, dz = bx * sa + bz * ca;
    const speed = SHOT.minSpeed + (SHOT.maxSpeed - SHOT.minSpeed) * charge * p.power;
    const loft = SHOT.loftMin + (SHOT.loftMax - SHOT.loftMin) * charge;
    const swerve = charge > SHOT.swerveStart
      ? (rng() < 0.5 ? -1 : 1) * SHOT.swerveMax * (charge - SHOT.swerveStart) / (1 - SHOT.swerveStart)
      : 0;
    kickBall(m.ball, dx, dz, speed, loft, swerve, team);
    p.body.kickAnim = PLAYER.kickFollowThrough;
    m.stats.shots[team]++;
    m.carrier = null;
    emit('shot', { team, charge });
    // The defending keeper reads it — late, and sometimes wrong.
    const keeper = m.players.find((q) => q.team !== team && q.role === 'keeper');
    keeperReadsShot(keeper.ai, keeper, m.ball, rng, m.skill);
  }

  function pass(p) {
    const mates = m.players.filter((q) => q.team === p.team && q !== p && q.role === 'field');
    if (!mates.length) return;
    // Best mate: the one most in the facing direction, with a lead.
    let best = null, bestScore = -Infinity;
    for (const q of mates) {
      const dx = q.body.x - p.body.x, dz = q.body.z - p.body.z;
      const d = Math.hypot(dx, dz) || 1;
      const align = (dx * Math.cos(p.body.facing) + dz * Math.sin(p.body.facing)) / d;
      const score = align * 2 - d * 0.04;
      if (score > bestScore) { bestScore = score; best = q; }
    }
    if (!best || bestScore < -0.5) return;
    const lead = 0.35;
    const tx = best.body.x + best.body.vx * lead;
    const tz = best.body.z + best.body.vz * lead;
    kickBall(m.ball, tx - p.body.x, tz - p.body.z, 14, 0.1, 0, p.team);
    p.body.kickAnim = PLAYER.kickFollowThrough;
    m.carrier = null;
    emit('pass', { team: p.team });
  }

  function resolveSave(keeper, team) {
    // The keeper got a glove on it.
    m.stats.saves[team]++;
    if (rng() < KEEPER.spillChance) {
      // Spilled: the ball pops loose in front of goal.
      const s = attackSign(team);
      kickBall(m.ball, s * (0.4 + rng() * 0.6), (rng() - 0.5) * 1.4, 5 + rng() * 4, 0.25, 0, team);
      emit('save', { team, spilled: true });
    } else {
      // Caught: the keeper holds it, then distributes.
      m.ball.x = keeper.body.x + attackSign(keeper.team) * 0.5;
      m.ball.z = keeper.body.z;
      m.ball.y = BALL.r;
      m.ball.vx = 0; m.ball.vz = 0; m.ball.vy = 0;
      m.carrier = keeper;
      m.keeperHoldT = 0.9;
      emit('save', { team, spilled: false });
    }
  }

  function step(dt, input) {
    // input: { mx, mz, sprint, chargeHeld, shootReleased, pass, slide, charge }
    if (m.state === 'end') return;
    if (m.state === 'goal') {
      m.stateT -= dt;
      if (m.stateT <= 0) {
        if (m.goldenGoal) { m.state = 'end'; emit('fulltime'); return; }
        resetPositions(m.lastScorer === 'home' ? 'away' : 'home');
      }
      return;
    }
    if (m.state === 'kickoff') {
      m.stateT -= dt;
      if (m.stateT <= 0) { m.state = 'play'; emit('whistle'); }
      return;
    }

    // Clock.
    m.clock -= dt;
    if (m.clock <= 0 && !m.goldenGoal) {
      if (m.score.home === m.score.away) {
        m.goldenGoal = true;
        m.clock = 0;
        emit('golden-goal');
      } else {
        m.state = 'end';
        emit('fulltime');
        return;
      }
    }

    // Who has the ball, and who is chasing it.
    let carrier = null, carrierD = Infinity;
    for (const p of m.players) {
      if (p.role !== 'field' && p.role !== 'keeper') continue;
      const d2 = dist2(m.ball.x, m.ball.z, p.body.x, p.body.z);
      if (m.ball.y < BALL.r + 0.4 && d2 < BALL.touchRadius * BALL.touchRadius && d2 < carrierD) {
        carrier = p; carrierD = d2;
      }
    }
    m.carrier = carrier;
    if (carrier) m.stats.poss[carrier.team] += dt;

    // Closest chaser per team (for AI pressing).
    let chase = null, chaseD = Infinity;
    for (const p of m.players) {
      if (p.role !== 'field') continue;
      const d = Math.hypot(m.ball.x - p.body.x, m.ball.z - p.body.z);
      if (d < chaseD) { chaseD = d; chase = p; }
    }
    m.closestChaser = chase;

    // Auto-switch control to the home fielder nearest the ball.
    if (m.controlled && m.controlled.body.slideRecover <= 0) {
      let best = null, bestD = Infinity;
      for (const p of m.players) {
        if (p.team !== 'home' || p.role !== 'field') continue;
        const d = Math.hypot(m.ball.x - p.body.x, m.ball.z - p.body.z);
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best && best !== m.controlled && (m.carrier === null || bestD < 6)) m.controlled = best;
    }

    // Human input on the controlled player.
    const ctrl = m.controlled;
    if (ctrl) {
      const mx = input.mx || 0, mz = input.mz || 0;
      stepPlayer(ctrl.body, mx, mz, !!input.sprint, dt, ctrl.pace);
      if (m.carrier === ctrl) dribbleTouch(m.ball, ctrl.body, dt, rng);
      if (input.pass) pass(ctrl);
      if (input.slide) {
        if (slideTackle(ctrl.body, m.ball, rng)) {
          emit('slide', { team: 'home' });
          // A connecting slide knocks the ball loose.
          const d2 = dist2(m.ball.x, m.ball.z, ctrl.body.x, ctrl.body.z);
          if (d2 < PLAYER.slideWinRadius * PLAYER.slideWinRadius && m.ball.y < 1) {
            kickBall(m.ball, Math.cos(ctrl.body.facing), Math.sin(ctrl.body.facing), 6, 0.15, 0, 'home');
            m.carrier = null;
          }
        }
      }
      if (input.shootReleased && m.carrier === ctrl) {
        shoot(ctrl, clamp(input.charge ?? 0.5, 0.08, 1));
      }
    }

    // AI orders, ticked at 0.12s.
    for (const p of m.players) {
      if (p === ctrl) continue;
      p.ai.tick -= dt;
      if (p.ai.tick <= 0) {
        p.ai.tick = AI_TICK;
        if (p.role === 'keeper') decideKeeper(p.ai, p, m, rng);
        else decideField(p.ai, p, m, rng);
        // Keeper with the ball distributes after a beat.
        if (p.role === 'keeper' && m.carrier === p) {
          m.keeperHoldT -= AI_TICK;
          if (m.keeperHoldT <= 0) pass(p);
        }
        // AI shoots and slides on its own orders.
        if (p.role === 'field' && p.ai.wantShoot > 0 && m.carrier === p) shoot(p, p.ai.wantShoot);
        if (p.role === 'field' && p.ai.wantPass && m.carrier === p) pass(p);
        if (p.role === 'field' && p.ai.wantSlide) {
          if (slideTackle(p.body, m.ball, rng)) {
            const d2 = dist2(m.ball.x, m.ball.z, p.body.x, p.body.z);
            if (d2 < PLAYER.slideWinRadius * PLAYER.slideWinRadius && m.ball.y < 1) {
              kickBall(m.ball, Math.cos(p.body.facing), Math.sin(p.body.facing), 6, 0.15, 0, p.team);
              m.carrier = null;
            }
          }
        }
      }
      if (p.role === 'keeper') {
        // Dive movement overrides normal steering while diving.
        const diving = stepKeeperDive(p.ai, p, rng, dt);
        p.ai.diveAnim = diving;
        if (p.ai.diveT <= 0 && !p.ai.pendingShot) {
          stepPlayer(p.body, p.ai.mx, p.ai.mz, p.ai.sprint, dt, p.pace);
        }
      } else {
        stepPlayer(p.body, p.ai.mx, p.ai.mz, p.ai.sprint, dt, p.pace);
        if (m.carrier === p) dribbleTouch(m.ball, p.body, dt, rng);
      }
    }

    // Bodies block the ball: a low ball hitting a player deflects off them.
    // A slide in progress knocks a loose ball away when it connects.
    for (const p of m.players) {
      if (p.body.sliding > 0 && m.ball.y < 1) {
        const d2s = dist2(m.ball.x, m.ball.z, p.body.x, p.body.z);
        if (d2s < PLAYER.slideWinRadius * PLAYER.slideWinRadius) {
          kickBall(m.ball, Math.cos(p.body.facing), Math.sin(p.body.facing), 6, 0.15, 0, p.team);
          m.carrier = null;
        }
      }
      if (m.ball.y > 1.0) continue;
      const rr = PLAYER.r + BALL.r;
      const d2 = dist2(m.ball.x, m.ball.z, p.body.x, p.body.z);
      if (d2 < rr * rr && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const nx = (m.ball.x - p.body.x) / d, nz = (m.ball.z - p.body.z) / d;
        const dot = m.ball.vx * nx + m.ball.vz * nz;
        if (dot < 0) {
          m.ball.vx -= 1.6 * dot * nx;
          m.ball.vz -= 1.6 * dot * nz;
        }
        m.ball.x = p.body.x + nx * (rr + 0.01);
        m.ball.z = p.body.z + nz * (rr + 0.01);
      }
    }

    // Ball step, then goals and saves.
    const goal = stepBall(m.ball, dt, rng);
    if (goal === 'goal-home') return onGoal('home');
    if (goal === 'goal-away') return onGoal('away');

    // Keeper save: a diving keeper inside the goal area gets a glove on it.
    for (const k of m.players.filter((p) => p.role === 'keeper')) {
      if (k.ai.diveT <= 0 && k.ai.dive === 0) continue;
      const gx = -attackSign(k.team) * PITCH.length / 2;
      const nearGoal = Math.abs(m.ball.x - gx) < 2.2;
      const inMouth = Math.abs(m.ball.z) < PITCH.goalMouth / 2 + 0.8;
      const low = m.ball.y < PITCH.goalHeight + 0.4;
      const reach = Math.hypot(m.ball.x - k.body.x, m.ball.z - k.body.z);
      if (nearGoal && inMouth && low && reach < KEEPER.reach + 0.5) {
        resolveSave(k, k.team);
        break;
      }
    }
  }

  function onGoal(team) {
    m.score[team]++;
    m.lastScorer = team;
    m.state = 'goal';
    m.stateT = 2.4;
    m.carrier = null;
    emit('goal', { team, score: { ...m.score } });
  }

  function setSkill(s) {
    m.skill = s;
    for (const p of m.players) if (p.team === 'away') p.skill = s;
  }

  // Attach the methods to the match object itself and return it whole: the
  // game layer reads state (state, clock, score) off this same object, so it
  // must be the one the step functions mutate — never a spread copy.
  m.step = step;
  m.shoot = shoot;
  m.pass = pass;
  m.resetPositions = resetPositions;
  m.setSkill = setSkill;
  return m;
}
