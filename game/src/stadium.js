// GARUDA STREET CUP 3D — stadium.js
// One clear job: the world the match is played in — striped grass, chalk lines,
// goals with nets, floodlight towers, stands full of an animated crowd, night
// sky, shadows, and the broadcast camera that follows the ball.

import * as THREE from 'three';
import { PITCH, COLORS } from './config.js';

function grassTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const g = c.getContext('2d');
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    g.fillStyle = i % 2 === 0 ? COLORS.grassA : COLORS.grassB;
    g.fillRect((i * 1024) / stripes, 0, 1024 / stripes + 1, 1024);
  }
  // Mow texture: faint speckles so the grass is not flat colour.
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

function netTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(235,240,245,0.85)';
  g.lineWidth = 2;
  for (let i = 0; i <= 128; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Build the whole stadium into the scene. Returns the crowd updater and camera rig.
export function buildStadium(scene) {
  const halfL = PITCH.length / 2, halfW = PITCH.width / 2;
  const mouth = PITCH.goalMouth / 2, gh = PITCH.goalHeight, gd = PITCH.goalDepth;

  scene.background = new THREE.Color(COLORS.night);
  scene.fog = new THREE.Fog(COLORS.night, 90, 160);

  // Lights: a hemisphere for the night ambience, one shadow-casting key light
  // standing in for the floodlights, and four glow points at the towers.
  scene.add(new THREE.HemisphereLight(0x8fa8ff, 0x1a2b1a, 0.85));
  const key = new THREE.DirectionalLight(0xfff2c0, 1.9);
  key.position.set(18, 42, 24);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -45; key.shadow.camera.right = 45;
  key.shadow.camera.top = 45; key.shadow.camera.bottom = -45;
  key.shadow.camera.far = 120;
  key.shadow.bias = -0.0004;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbfd0ff, 0.5);
  fill.position.set(-20, 30, -18);
  scene.add(fill);

  // Stars.
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(400 * 3);
  for (let i = 0; i < 400; i++) {
    const a = Math.random() * Math.PI * 2, e = 0.25 + Math.random() * 1.2, r = 120;
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    starPos[i * 3 + 1] = Math.sin(e) * r;
    starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdde6ff, size: 0.7, sizeAttenuation: false })));

  // Grass: striped plane plus a darker apron around the pitch.
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(halfL * 2 + 16, halfW * 2 + 16),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  // Chalk lines, drawn as thin white boxes just above the grass.
  const lineMat = new THREE.MeshBasicMaterial({ color: COLORS.line });
  function line(w, d, x, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), lineMat);
    m.position.set(x, 0.011, z);
    m.receiveShadow = true;
    scene.add(m);
  }
  line(halfL * 2, PITCH.lineWidth, 0, -halfW);
  line(halfL * 2, PITCH.lineWidth, 0, halfW);
  line(PITCH.lineWidth, halfW * 2, -halfL, 0);
  line(PITCH.lineWidth, halfW * 2, halfL, 0);
  line(PITCH.lineWidth, halfW * 2, 0, 0); // halfway line
  // Penalty boxes (16.5m) and six-yard boxes (5.5m).
  for (const s of [-1, 1]) {
    line(16.5, PITCH.lineWidth, s * (halfL - 8.25), -16.5);
    line(16.5, PITCH.lineWidth, s * (halfL - 8.25), 16.5);
    line(PITCH.lineWidth, 33, s * (halfL - 16.5), 0);
    line(5.5, PITCH.lineWidth, s * (halfL - 2.75), -9.16);
    line(5.5, PITCH.lineWidth, s * (halfL - 2.75), 9.16);
    line(PITCH.lineWidth, 18.32, s * (halfL - 5.5), 0);
    // Penalty spot.
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), lineMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(s * (halfL - 11), 0.012, 0);
    scene.add(spot);
  }
  // Centre circle and spot.
  const circle = new THREE.Mesh(new THREE.RingGeometry(9.15 - 0.06, 9.15 + 0.06, 64), lineMat);
  circle.rotation.x = -Math.PI / 2;
  circle.position.y = 0.011;
  scene.add(circle);
  const centre = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), lineMat);
  centre.rotation.x = -Math.PI / 2;
  centre.position.y = 0.012;
  scene.add(centre);

  // Goals: white posts, crossbar, and a net box behind each mouth.
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8f8f8, roughness: 0.4 });
  const netMat = new THREE.MeshBasicMaterial({
    map: netTexture(), transparent: true, side: THREE.DoubleSide, opacity: 0.55, depthWrite: false,
  });
  for (const s of [-1, 1]) {
    const goal = new THREE.Group();
    const postGeo = new THREE.CylinderGeometry(0.09, 0.09, gh, 10);
    for (const pz of [-mouth, mouth]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(0, gh / 2, pz);
      post.castShadow = true;
      goal.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, mouth * 2, 10), postMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, gh, 0);
    bar.castShadow = true;
    goal.add(bar);
    // Net: back, top, and two sides, sloping back like a real goal net.
    const netTex = netTexture();
    netTex.repeat.set(3, 1.2);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(mouth * 2, gh), netMat.clone());
    back.material.map = netTex;
    back.position.set(s * gd, gh / 2, 0);
    back.rotation.y = Math.PI / 2;
    goal.add(back);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(gd, mouth * 2), netMat.clone());
    top.material.map = netTex.clone();
    top.material.map.repeat.set(1, 3);
    top.rotation.x = -Math.PI / 2;
    top.rotation.z = 0;
    top.position.set(s * gd / 2, gh, 0);
    goal.add(top);
    for (const pz of [-mouth, mouth]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(gd, gh), netMat.clone());
      side.material.map = netTex.clone();
      side.material.map.repeat.set(1, 1.2);
      side.position.set(s * gd / 2, gh / 2, pz);
      side.rotation.y = Math.PI / 2;
      goal.add(side);
    }
    goal.position.set(s * halfL, 0, 0);
    scene.add(goal);
  }

  // Floodlight towers at the four corners.
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2f45, roughness: 0.7, metalness: 0.4 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x444444, emissive: 0xfff2b0, emissiveIntensity: 2.2 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tower = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 26, 8), poleMat);
      pole.position.y = 13;
      pole.castShadow = true;
      tower.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.6, 0.8), lampMat);
      head.position.set(0, 26.5, 0);
      head.lookAt(0, 0, 0);
      tower.add(head);
      tower.position.set(sx * (halfL + 10), 0, sz * (halfW + 10));
      scene.add(tower);
    }
  }

  // Stands: two long banks and two ends, with the crowd as instanced bodies.
  const standMat = new THREE.MeshStandardMaterial({ color: COLORS.stand, roughness: 0.9 });
  function bank(w, d, x, z, tilt) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 6, d), standMat);
    m.position.set(x, 3, z);
    m.rotation.x = tilt;
    m.receiveShadow = true;
    scene.add(m);
  }
  bank(halfL * 2 + 26, 10, 0, -(halfW + 13), 0.12);
  bank(halfL * 2 + 26, 10, 0, halfW + 13, -0.12);
  bank(10, halfW * 2 + 26, -(halfL + 13), 0, 0);
  bank(10, halfW * 2 + 26, halfL + 13, 0, 0);

  // The crowd: ~900 little bodies in team colours and neutrals, bobbing.
  const crowdGeo = new THREE.BoxGeometry(0.42, 0.55, 0.42);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const crowdCount = 900;
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const palette = [0xe23b3b, 0x2f7de1, 0xffd23e, 0xf5f5f5, 0x1fae6b, 0xff8c1a, 0x6a4fa3, 0x37474f];
  const crowdBase = [];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let ci = 0;
  function crowdRow(x0, z0, dx, dz, n) {
    for (let i = 0; i < n && ci < crowdCount; i++) {
      const x = x0 + dx * i + (Math.random() - 0.5) * 0.5;
      const z = z0 + dz * i + (Math.random() - 0.5) * 0.5;
      const y = 6.4 + Math.random() * 1.6;
      crowdBase.push({ x, y, z, phase: Math.random() * Math.PI * 2 });
      col.setHex(palette[Math.floor(Math.random() * palette.length)]);
      crowd.setColorAt(ci, col);
      ci++;
    }
  }
  crowdRow(-halfL - 8, -(halfW + 11.5), 1.15, 0, 58);
  crowdRow(-halfL - 8, halfW + 11.5, 1.15, 0, 58);
  crowdRow(-halfL - 8, -(halfW + 12.6), 1.15, 0, 58);
  crowdRow(-halfL - 8, halfW + 12.6, 1.15, 0, 58);
  crowdRow(-(halfL + 11.5), -halfW - 6, 0, 1.15, 48);
  crowdRow(halfL + 11.5, -halfW - 6, 0, 1.15, 48);
  crowdRow(-(halfL + 12.6), -halfW - 6, 0, 1.15, 48);
  crowdRow(halfL + 12.6, -halfW - 6, 0, 1.15, 48);
  crowd.count = ci;
  scene.add(crowd);

  // The ball: white with black patches, plus its own shadow-catcher blob.
  const ball = new THREE.Group();
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 20, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8f8f8, roughness: 0.35 }),
  );
  ballMesh.castShadow = true;
  ball.add(ballMesh);
  // Patches: small dark pentagons stuck on the sphere, cheap and readable.
  const patchMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.5 });
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(0.075, 5), patchMat);
    const a = (i / 8) * Math.PI * 2, e = (i % 2 === 0 ? 0.7 : -0.5);
    p.position.set(Math.cos(a) * Math.cos(e) * 0.215, Math.sin(e) * 0.215, Math.sin(a) * Math.cos(e) * 0.215);
    p.lookAt(p.position.clone().multiplyScalar(2));
    ball.add(p);
  }
  scene.add(ball);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.015;
  scene.add(blob);

  // ---- camera rig: broadcast angle, soft lag, slight zoom on fast breaks ----
  const cam = { x: 0, z: 34, h: 22, lookX: 0, lookZ: 0 };
  function updateCamera(camera, bx, bz, ballSpeed, mode, dt) {
    const wide = mode === 'wide';
    const tx = bx * (wide ? 0.35 : 0.55);
    const tz = (wide ? 40 : 32) + bz * 0.12;
    const th = wide ? 27 : 21 + Math.min(6, ballSpeed * 0.12);
    const k = 1 - Math.exp(-dt * 2.2);
    cam.x += (tx - cam.x) * k;
    cam.z += (tz - cam.z) * k;
    cam.h += (th - cam.h) * k;
    cam.lookX += (bx * 0.8 - cam.lookX) * (1 - Math.exp(-dt * 3));
    cam.lookZ += (bz * 0.6 - cam.lookZ) * (1 - Math.exp(-dt * 3));
    camera.position.set(cam.x, cam.h, cam.z);
    camera.lookAt(cam.lookX, 0.4, cam.lookZ);
  }

  function updateCrowd(excitement, t) {
    // A Mexican wave that swells with excitement; only the bob changes.
    const amp = 0.12 + excitement * 0.55;
    for (let i = 0; i < crowd.count; i++) {
      const b = crowdBase[i];
      const wave = Math.sin(t * 2.2 + (b.x + b.z) * 0.25) * amp * (0.4 + excitement);
      dummy.position.set(b.x, b.y + Math.abs(wave), b.z);
      dummy.rotation.y = b.phase;
      dummy.updateMatrix();
      crowd.setMatrixAt(i, dummy.matrix);
    }
    crowd.instanceMatrix.needsUpdate = true;
  }

  return { ball, blob, updateCamera, updateCrowd, key };
}
