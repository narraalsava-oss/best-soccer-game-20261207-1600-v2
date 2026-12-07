// GARUDA STREET CUP 3D — game.js
// One clear job: the glue. It owns the renderer, the screens (title, team
// select, ladder, match, full time), the fixed-timestep loop, the HUD, the
// goal juice (banner, shake, confetti, crowd roar), and the ?shot= setups
// the screenshots are taken from. The match owns the rules; this owns the show.

import * as THREE from 'three';
import { TEAMS, LADDER, DT, MATCH_SECONDS, SHOT } from './config.js';
import { createMatch } from './match.js';
import { buildStadium } from './stadium.js';
import { buildPlayerMesh, animatePlayer } from './players.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';
import { matchSeed, makeRng } from './random.js';

const $ = (id) => document.getElementById(id);

export function createGame() {
  const container = $('gl');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 300);
  camera.position.set(0, 22, 34);

  const world = buildStadium(scene);
  const audio = makeAudio();
  const input = makeInput();
  input.attach();

  // Control ring under the player you drive, and a gold arrow above them.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.75, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd23e, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  scene.add(ring);

  // Confetti burst for goals: one Points cloud, recycled per goal.
  const CONF_N = 260;
  const confGeo = new THREE.BufferGeometry();
  const confPos = new Float32Array(CONF_N * 3);
  const confCol = new Float32Array(CONF_N * 3);
  confGeo.setAttribute('position', new THREE.BufferAttribute(confPos, 3));
  confGeo.setAttribute('color', new THREE.BufferAttribute(confCol, 3));
  const confetti = new THREE.Points(confGeo, new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, opacity: 0.95 }));
  confetti.visible = false;
  confetti.frustumCulled = false;
  scene.add(confetti);
  const confVel = new Float32Array(CONF_N * 3);
  let confT = 0;
  const palette = [[1, 0.84, 0.24], [0.89, 0.23, 0.23], [0.18, 0.49, 0.88], [0.12, 0.68, 0.42], [0.96, 0.96, 0.96]];
  function burstConfetti(x, z) {
    for (let i = 0; i < CONF_N; i++) {
      confPos[i * 3] = x + (Math.random() - 0.5) * 2;
      confPos[i * 3 + 1] = 2 + Math.random() * 3;
      confPos[i * 3 + 2] = z + (Math.random() - 0.5) * 2;
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 5;
      confVel[i * 3] = Math.cos(a) * sp;
      confVel[i * 3 + 1] = 3 + Math.random() * 5;
      confVel[i * 3 + 2] = Math.sin(a) * sp;
      const c = palette[i % palette.length];
      confCol[i * 3] = c[0]; confCol[i * 3 + 1] = c[1]; confCol[i * 3 + 2] = c[2];
    }
    confGeo.attributes.position.needsUpdate = true;
    confGeo.attributes.color.needsUpdate = true;
    confetti.visible = true;
    confT = 2.4;
  }

  const g = {
    screen: 'title', // title | select | ladder | match | end
    team: TEAMS[0],
    round: 0,
    roundsWon: 0,
    match: null,
    paused: false,
    excitement: 0.1,
    shake: 0,
    time: 0,
    charge: 0,
    shotMode: null,
    renderer, scene, camera, world, audio, input,
  };

  function showScreen(name) {
    g.screen = name;
    for (const s of ['title', 'select', 'ladder', 'end']) {
      $(`screen-${s}`).classList.toggle('hidden', s !== name);
    }
    $('hud').classList.toggle('hidden', name !== 'match');
    $('touch').classList.toggle('hidden', name !== 'match');
  }

  function buildSelect() {
    const wrap = $('team-cards');
    wrap.innerHTML = '';
    TEAMS.forEach((t, i) => {
      const d = document.createElement('div');
      d.className = 'team-card' + (i === 0 ? ' selected' : '');
      d.dataset.i = i;
      d.innerHTML = `<div class="team-badge" style="background:${t.color};color:${t.trim}">${t.short}</div>
        <div class="team-name">${t.name}</div><div class="team-trait">${t.trait}</div>
        <div class="stat"><span>PACE</span><div class="bar"><i style="width:${Math.round(t.pace * 78)}%"></i></div></div>
        <div class="stat"><span>POWER</span><div class="bar"><i style="width:${Math.round(t.power * 78)}%"></i></div></div>
        <div class="stat"><span>STAMINA</span><div class="bar"><i style="width:${Math.round(t.stamina * 78)}%"></i></div></div>`;
      d.addEventListener('click', () => {
        g.team = t;
        document.querySelectorAll('.team-card').forEach((el) => el.classList.remove('selected'));
        d.classList.add('selected');
        audio.click();
      });
      wrap.appendChild(d);
    });
  }

  function showLadder() {
    const rung = LADDER[g.round];
    $('ladder-title').textContent = rung.name;
    $('ladder-opp').textContent = `${rung.opp} — ${rung.trait}`;
    $('ladder-dots').textContent = '●'.repeat(g.roundsWon) + '○'.repeat(4 - g.roundsWon);
    showScreen('ladder');
  }

  function startRound() {
    const rung = LADDER[g.round];
    const rng = makeRng(matchSeed(g.round, g.team.id, rung.oppShort));
    const opp = { name: rung.opp, short: rung.oppShort, color: rung.oppColor, trim: '#ffffff', skin: '#c98d64', pace: 1, power: 1, stamina: 1, trait: rung.trait };
    g.match = createMatch(g.team, opp, g.round, rng);
    g.match.setSkill(rung.skill);
    for (const p of g.match.players) {
      const def = p.team === 'home' ? g.team : opp;
      p.mesh = buildPlayerMesh(def, p.num, p.role === 'keeper');
      scene.add(p.mesh);
    }
    $('round-label').textContent = rung.name;
    $('team-home').textContent = `${g.team.name}  vs  ${rung.opp}`;
    $('cup-dots').textContent = '●'.repeat(g.roundsWon) + '○'.repeat(4 - g.roundsWon);
    showScreen('match');
    updateHud();
  }

  function updateHud() {
    const m = g.match;
    if (!m) return;
    $('score-home').textContent = g.team.short;
    $('score-away').textContent = LADDER[g.round].oppShort;
    $('score-num').textContent = `${m.score.home} - ${m.score.away}`;
    const t = Math.max(0, Math.ceil(m.clock));
    $('clock').textContent = m.goldenGoal ? 'GOLDEN GOAL' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const ctrl = m.controlled;
    $('stamina-fill').style.width = `${ctrl ? ctrl.body.stamina : 100}%`;
    const charging = input.chargeHeld && m.carrier === ctrl;
    $('charge-wrap').classList.toggle('hidden', !charging);
    if (charging) {
      $('charge-fill').style.width = `${Math.round(input.charge * 100)}%`;
      $('charge-fill').style.background = input.charge > 0.85 ? '#ff5252' : '#ffd23e';
    }
  }

  function showBanner(text, sub, ms) {
    const b = $('banner');
    $('banner-big').textContent = text;
    $('banner-sub').textContent = sub || '';
    b.classList.remove('hidden');
    if (ms) setTimeout(() => b.classList.add('hidden'), ms);
  }

  function endMatch() {
    const m = g.match;
    const won = m.score.home > m.score.away;
    $('end-title').textContent = won ? 'YOU WIN THE ROUND!' : m.score.home === m.score.away ? 'DRAW — NO WINNER' : 'YOU LOSE THE ROUND';
    $('end-title').style.color = won ? '#2ee66b' : '#ff5252';
    $('end-score').textContent = `${g.team.short}  ${m.score.home} - ${m.score.away}  ${LADDER[g.round].oppShort}`;
    $('end-sub').textContent = `${LADDER[g.round].name} • Full time${m.goldenGoal ? ' • Golden goal' : ''}`;
    $('end-stats').innerHTML = `Shots: ${m.stats.shots.home} - ${m.stats.shots.away}<br>Saves: ${m.stats.saves.home} - ${m.stats.saves.away}<br>Possession: ${Math.round((m.stats.poss.home / Math.max(1, m.stats.poss.home + m.stats.poss.away)) * 100)}% - ${Math.round((m.stats.poss.away / Math.max(1, m.stats.poss.home + m.stats.poss.away)) * 100)}%`;
    $('end-btn').textContent = won
      ? (g.round >= 3 ? 'ENTER — LIFT THE CUP' : 'ENTER — NEXT ROUND')
      : 'ENTER — TRY AGAIN';
    showScreen('end');
  }

  function drainEvents() {
    const m = g.match;
    if (!m) return;
    for (const ev of m.events.splice(0)) {
      if (ev.type === 'goal') {
        g.excitement = 1;
        g.shake = 0.55;
        audio.cheer();
        const gx = ev.team === 'home' ? 30 : -30;
        burstConfetti(gx, 0);
        showBanner('GOOOL!', `${ev.team === 'home' ? g.team.name : LADDER[g.round].opp} • ${ev.score.home} - ${ev.score.away}`, 2200);
      } else if (ev.type === 'shot') {
        audio.kick(ev.charge || 0.5);
        g.excitement = Math.min(1, g.excitement + 0.25);
      } else if (ev.type === 'save') {
        audio.cheer();
        g.excitement = Math.min(1, g.excitement + 0.3);
      } else if (ev.type === 'whistle') {
        audio.whistle(false);
      } else if (ev.type === 'golden-goal') {
        showBanner('GOLDEN GOAL', 'Next goal wins the round', 2200);
        audio.whistle(true);
      } else if (ev.type === 'fulltime') {
        audio.whistle(true);
        if (m.state === 'end') endMatch();
      }
    }
  }

  function stepFixed(dt) {
    const m = g.match;
    if (!m || g.screen !== 'match' || g.paused) return;
    input.poll(dt);
    const one = input.consume();
    const stepInput = {
      mx: input.mx, mz: input.mz, sprint: input.sprint,
      charge: input.charge,
      shootReleased: one.shootReleased,
      pass: one.pass, slide: one.slide,
    };
    m.step(dt, stepInput);
    drainEvents();
    updateHud();
    g.excitement = Math.max(0.06, g.excitement - dt * 0.12);
  }

  function renderFrame(dt) {
    const m = g.match;
    // Ball mesh follows the physics ball; the blob shadow shrinks as it rises.
    if (m) {
      world.ball.position.set(m.ball.x, m.ball.y, m.ball.z);
      const sp = Math.hypot(m.ball.vx, m.ball.vz);
      world.ball.rotation.x += (sp * dt) / 0.22 * 0.6;
      world.ball.rotation.z -= (m.ball.vx * dt) / 0.22 * 0.4;
      const h = Math.max(0, m.ball.y - 0.22);
      const s = Math.max(0.45, 1 - h * 0.16);
      world.blob.scale.set(s, s, s);
      world.blob.material.opacity = Math.max(0.08, 0.35 - h * 0.06);
      world.blob.position.set(m.ball.x, 0.015, m.ball.z);
      for (const p of m.players) {
        if (!p.mesh) continue;
        const kick = p.body.kickAnim > 0 ? p.body.kickAnim / 0.18 : 0;
        const dive = p.role === 'keeper' ? (p.ai.diveAnim || 0) : 0;
        const celebrate = m.state === 'goal' && p.team === (m.score.home > m.score.away ? 'home' : 'away');
        animatePlayer(p.mesh, p.body, dt, { kick, dive, celebrate });
      }
      const ctrl = m.controlled;
      if (ctrl && ctrl.mesh) {
        ring.visible = true;
        ring.position.set(ctrl.body.x, 0.02, ctrl.body.z);
        ring.material.opacity = 0.55 + Math.sin(g.time * 5) * 0.3;
      } else {
        ring.visible = false;
      }
    }
    // Confetti falls.
    if (confT > 0) {
      confT -= dt;
      for (let i = 0; i < CONF_N; i++) {
        confPos[i * 3] += confVel[i * 3] * dt;
        confPos[i * 3 + 1] += confVel[i * 3 + 1] * dt;
        confPos[i * 3 + 2] += confVel[i * 3 + 2] * dt;
        confVel[i * 3 + 1] -= 9 * dt;
        if (confPos[i * 3 + 1] < 0.05) { confPos[i * 3 + 1] = 0.05; confVel[i * 3 + 1] = 0; }
      }
      confGeo.attributes.position.needsUpdate = true;
      if (confT <= 0) confetti.visible = false;
    }
    if (quality === 0 || frameCount % 3 === 0) world.updateCrowd(g.excitement, g.time);
    audio.setCrowd(g.excitement * 0.7 + 0.06);

    // Camera: wide orbit on menus, broadcast follow in the match.
    const ball = m ? m.ball : { x: 0, z: 0 };
    const speed = m ? Math.hypot(m.ball.vx, m.ball.vz) : 0;
    if (g.screen === 'match') {
      world.updateCamera(camera, ball.x, ball.z, speed, 'follow', dt);
    } else {
      const a = g.time * 0.08;
      camera.position.set(Math.sin(a) * 26, 24, Math.cos(a) * 30 + 6);
      camera.lookAt(0, 0, 0);
    }
    if (g.shake > 0) {
      g.shake -= dt;
      camera.position.x += (Math.random() - 0.5) * g.shake * 0.7;
      camera.position.y += (Math.random() - 0.5) * g.shake * 0.5;
    }
    renderer.render(scene, camera);
  }

  let acc = 0, last = performance.now();
  let quality = 0; // 0 = full, 1 = reduced (weak machines / software GL)
  let slowTime = 0, frameCount = 0;
  function degradeQuality() {
    if (quality >= 1) return;
    quality = 1;
    // Smaller backing store: the single biggest cost in software rendering.
    renderer.setPixelRatio(0.66);
    renderer.shadowMap.enabled = false;
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const rawDt = (now - last) / 1000;
    let dt = Math.min(0.1, rawDt);
    last = now;
    g.time += dt;
    frameCount++;
    // Auto-quality: if frames stay slow, drop the expensive bits so the
    // match still runs at full speed on weak machines.
    if (rawDt > 0.08) slowTime += rawDt; else slowTime = Math.max(0, slowTime - rawDt);
    if (slowTime > 1.2) { degradeQuality(); slowTime = 0; }
    if (g.screen === 'match' && !g.paused) {
      acc += dt;
      let n = 0;
      while (acc >= DT && n < 5) {
        stepFixed(DT);
        acc -= DT;
        n++;
      }
      if (n === 5) acc = 0;
    }
    renderFrame(dt);
  }

  // ---- menus -------------------------------------------------------------
  input.onKey = (code) => {
    audio.init();
    if (code === 'KeyM') {
      const muted = audio.toggleMute();
      $('mute-label').textContent = muted ? 'MUTED (M)' : 'MUTE (M)';
      return;
    }
    if (code === 'KeyP' && g.screen === 'match') {
      g.paused = !g.paused;
      $('pause-overlay').classList.toggle('hidden', !g.paused);
      return;
    }
    if (code !== 'Enter' && code !== 'Space') return;
    if (g.screen === 'title') { buildSelect(); showScreen('select'); audio.click(); }
    else if (g.screen === 'select') { showLadder(); audio.click(); }
    else if (g.screen === 'ladder') { startRound(); audio.click(); }
    else if (g.screen === 'end') {
      const m = g.match;
      const won = m.score.home > m.score.away;
      if (won) {
        g.roundsWon++;
        if (g.round >= 3) {
          // Champions: restart the cup from round one.
          g.round = 0; g.roundsWon = 0;
          buildSelect(); showScreen('select');
        } else {
          g.round++;
          showLadder();
        }
      } else {
        showLadder();
      }
      audio.click();
    }
  };

  $('title-btn').addEventListener('click', () => input.onKey('Enter'));
  $('select-btn').addEventListener('click', () => input.onKey('Enter'));
  $('ladder-btn').addEventListener('click', () => input.onKey('Enter'));
  $('end-btn').addEventListener('click', () => input.onKey('Enter'));

  // ---- touch controls ----------------------------------------------------
  const joy = $('joy'), stick = $('stick');
  let joyId = null;
  function joyMove(e) {
    const r = joy.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    input.joyX = dx; input.joyZ = dy; input.joyActive = true;
    stick.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
  }
  joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(joyId); joyMove(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  function joyEnd(e) {
    if (e.pointerId !== joyId) return;
    joyId = null; input.joyX = 0; input.joyZ = 0; input.joyActive = false;
    stick.style.transform = 'translate(0px, 0px)';
  }
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);
  $('btn-shoot').addEventListener('pointerdown', (e) => { e.preventDefault(); input.chargeHeld = true; });
  $('btn-shoot').addEventListener('pointerup', () => { if (input.chargeHeld) input.shootReleased = true; input.chargeHeld = false; });
  $('btn-pass').addEventListener('pointerdown', () => { input.pass = true; });
  $('btn-slide').addEventListener('pointerdown', () => { input.slide = true; });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---- ?shot= setups for screenshots -------------------------------------
  function setupShot(kind) {
    const rng = makeRng(matchSeed(1, 'garuda', 'PSM'));
    const opp = { name: 'PASAR MINGGU FC', short: 'PSM', color: '#6a4fa3', trim: '#ffffff', skin: '#c98d64', pace: 1, power: 1, stamina: 1, trait: 'Fast wingers, leaky keeper' };
    g.team = TEAMS[0];
    g.round = 1;
    g.match = createMatch(g.team, opp, 1, rng);
    g.match.setSkill(0.86);
    for (const p of g.match.players) {
      const def = p.team === 'home' ? g.team : opp;
      p.mesh = buildPlayerMesh(def, p.num, p.role === 'keeper');
      scene.add(p.mesh);
    }
    const m = g.match;
    $('round-label').textContent = 'SEMI-FINAL';
    $('team-home').textContent = 'GARUDA MERAH vs PASAR MINGGU FC';
    $('cup-dots').textContent = '●○○○';
    showScreen('match');
    if (kind === 'select') {
      buildSelect();
      showScreen('select');
      renderFrame(1 / 60);
      return;
    }
    if (kind === 'play') {
      m.state = 'play';
      m.score.home = 1; m.score.away = 0;
      m.clock = 83; // 1:23
      // Striker on the ball, mid-charge, keeper set in the box. Poses are set
      // directly (no simulated steps) so the ball stays exactly at his feet.
      const c = m.controlled;
      c.body.x = 12; c.body.z = -3; c.body.facing = 0.1;
      c.body.speed = 4.5; // mid-stride run pose
      m.ball.x = 12.7; m.ball.z = -2.8; m.ball.y = 0.22;
      m.carrier = c;
      input.chargeHeld = true;
      input.charge = 0.72;
      const k = m.players.find((p) => p.team === 'away' && p.role === 'keeper');
      k.body.x = 32.6; k.body.z = -1.5;
      for (let i = 0; i < 14; i++) renderFrame(1 / 60);
      input.chargeHeld = true; input.charge = 0.72; // keep the bar visible
      updateHud();
      return;
    }
    if (kind === 'goal') {
      m.state = 'goal';
      m.score.home = 2; m.score.away = 1;
      m.clock = 41; // 0:41
      m.ball.x = 34.6; m.ball.z = 0.8; m.ball.y = 0.9;
      m.ball.vx = 4; m.ball.vz = 0; m.ball.vy = 0;
      burstConfetti(30, 0);
      showBanner('GOOOL!', 'GARUDA MERAH • 2 - 1');
      for (let i = 0; i < 20; i++) renderFrame(1 / 60); // let the confetti fall
      updateHud();
      return;
    }
    if (kind === 'end') {
      m.state = 'end';
      m.score.home = 3; m.score.away = 1;
      m.clock = 0;
      m.stats.shots = { home: 9, away: 6 };
      m.stats.saves = { home: 2, away: 2 };
      m.stats.poss = { home: 59, away: 41 };
      m.ball.x = 0; m.ball.z = 0;
      endMatch();
      renderFrame(1 / 60);
      updateHud();
    }
  }

  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot) {
    g.shotMode = shot;
    setupShot(shot);
    // Still frame: no loop, so the screenshot is exactly this frame.
    renderFrame(1 / 60);
    window.__game = { g, ready: true };
    return { g, ready: true };
  }

  showScreen('title');
  requestAnimationFrame(loop);
  window.__game = { g, startRound, setupShot };
  return { g, startRound, setupShot };
}
