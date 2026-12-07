// GARUDA STREET CUP 3D — players.js
// One clear job: low-poly humanoid players built from primitives, and the
// procedural animation that makes them read as athletes instead of chess pieces:
// run cycles tied to speed, lean into movement, kick follow-through, slide
// tackles flat on the ground, and keepers diving with their whole body.

import * as THREE from 'three';

// A small canvas texture with the shirt number, drawn in code — no image files.
function numberTexture(num, color) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = color;
  g.font = '900 84px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(num), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05 }),
  );
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// Build one player. team = { color, trim, skin }, num = shirt number.
// The group faces local +x; the outer group carries heading, the inner "pose"
// group carries lean, slide, and dive. Parts are kept in userData for animation.
export function buildPlayerMesh(team, num, isKeeper) {
  const outer = new THREE.Group();
  const pose = new THREE.Group();
  outer.add(pose);

  const shirt = new THREE.MeshStandardMaterial({ color: team.color, roughness: 0.8 });
  const trim = new THREE.MeshStandardMaterial({ color: team.trim, roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: team.skin, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 0.95 });
  const sockMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 });

  // Legs pivot at the hips (y = 0.85), one box each for thigh and shin.
  function leg(sideZ) {
    const hip = new THREE.Group();
    hip.position.set(0, 0.85, sideZ);
    const thigh = box(0.17, 0.42, 0.17, team.trim, 0, -0.21, 0);
    const shin = box(0.14, 0.38, 0.14, sockMat.color.getHex(), 0, -0.6, 0);
    const shoe = box(0.3, 0.09, 0.16, 0x141414, 0.07, -0.8, 0);
    hip.add(thigh, shin, shoe);
    pose.add(hip);
    return hip;
  }
  const legL = leg(0.13);
  const legR = leg(-0.13);

  // Torso: shirt box with the number on chest and back.
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.62, 0.52), shirt);
  torso.position.set(0, 1.16, 0);
  torso.castShadow = true;
  pose.add(torso);
  const numTex = numberTexture(num, team.trim);
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true });
  const chest = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), numMat);
  chest.position.set(0.175, 1.18, 0);
  chest.rotation.y = Math.PI / 2;
  pose.add(chest);
  const back = chest.clone();
  back.position.x = -0.175;
  back.rotation.y = -Math.PI / 2;
  pose.add(back);

  // Shoulders + arms pivot at the shoulders.
  function arm(sideZ) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 1.42, sideZ);
    const a = box(0.13, 0.55, 0.13, team.color, 0, -0.28, 0);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), skin);
    hand.position.set(0, -0.58, 0);
    hand.castShadow = true;
    shoulder.add(a, hand);
    pose.add(shoulder);
    return shoulder;
  }
  const armL = arm(0.32);
  const armR = arm(-0.32);

  // Head: skin sphere, hair cap, keeper gets bright gloves.
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), skin);
  head.position.set(0, 1.66, 0);
  head.castShadow = true;
  pose.add(head);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat,
  );
  hair.position.set(-0.02, 1.69, 0);
  hair.rotation.z = -0.5;
  pose.add(hair);
  if (isKeeper) {
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xffd23e, roughness: 0.6 });
    for (const s of [armL, armR]) {
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), gloveMat);
      g.position.set(0, -0.58, 0);
      s.add(g);
    }
  }

  outer.userData = {
    pose, legL, legR, armL, armR, torso, head,
    phase: Math.random() * Math.PI * 2,
    dive: 0, // -1..1, keeper dive amount (sign = side)
    slide: 0, // 0..1, slide amount
  };
  return outer;
}

// Animate one player mesh from its body state. body is a physics body;
// opts: { kick: 0..1 (kick swing), celebrate: bool }.
export function animatePlayer(mesh, body, dt, opts = {}) {
  const u = mesh.userData;
  const speed = body.speed || 0;
  const speedF = Math.min(1, speed / 7);
  u.phase += dt * (4 + speed * 1.6);

  const swing = Math.sin(u.phase) * 0.75 * speedF;
  const idle = Math.sin(u.phase * 0.5) * 0.03;
  if (body.sliding > 0 || u.slide > 0.02) {
    // Flat on the ground, sliding feet-first.
    u.slide = Math.min(1, u.slide + dt * 6);
    u.legL.rotation.z = -0.25; u.legR.rotation.z = 0.15;
    u.armL.rotation.z = 0.9; u.armR.rotation.z = -0.9;
    u.pose.rotation.z = -1.35 * u.slide;
    u.pose.position.y = -0.55 * u.slide;
  } else {
    u.slide = Math.max(0, u.slide - dt * 5);
    u.pose.rotation.z = -0.12 * speedF - idle * 0.4;
    u.pose.position.y = Math.abs(Math.sin(u.phase)) * 0.06 * speedF;
    if (opts.kick > 0) {
      // Kick follow-through: the striking leg swings high, then settles.
      u.legR.rotation.z = -1.15 * opts.kick;
      u.legL.rotation.z = 0.25 * opts.kick;
      u.armL.rotation.z = -0.7 * opts.kick;
      u.armR.rotation.z = 0.5 * opts.kick;
      u.pose.rotation.z -= 0.18 * opts.kick;
    } else {
      u.legL.rotation.z = swing;
      u.legR.rotation.z = -swing;
      u.armL.rotation.z = -swing * 0.7;
      u.armR.rotation.z = swing * 0.7;
    }
  }

  // Keeper dive: roll the whole body sideways, gloves first.
  const targetDive = opts.dive || 0;
  u.dive += (targetDive - u.dive) * Math.min(1, dt * 10);
  u.pose.rotation.x = u.dive * 1.35;
  u.pose.position.y -= Math.abs(u.dive) * 0.45;

  if (opts.celebrate) {
    u.armL.rotation.z = -2.4 + Math.sin(u.phase * 2) * 0.3;
    u.armR.rotation.z = 2.4 - Math.sin(u.phase * 2) * 0.3;
    u.pose.position.y += Math.abs(Math.sin(u.phase * 2)) * 0.12;
  }

  mesh.position.set(body.x, 0, body.z);
  mesh.rotation.y = -body.facing;
}
