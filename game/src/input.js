// GARUDA STREET CUP 3D — input.js
// One clear job: keyboard and touch input, turned into one small state object
// the match reads every fixed step. No input ever waits on an animation:
// a press is visible to the next step, within a frame or two.

export function makeInput() {
  const keys = new Set();
  const inp = {
    mx: 0, mz: 0, sprint: false,
    chargeHeld: false, charge: 0,
    shootReleased: false, pass: false, slide: false,
    anyKey: false,
    // Touch state.
    joyX: 0, joyZ: 0, joyActive: false,
    onKey: null, // game layer hook: (code) => void, for menus/pause
    attach() {
      window.addEventListener('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
        if (!e.repeat) {
          keys.add(e.code);
          inp.anyKey = true;
          if (inp.onKey) inp.onKey(e.code);
          if (e.code === 'KeyK' || e.code === 'KeyS') inp.pass = true;
          if (e.code === 'KeyL' || e.code === 'KeyA') inp.slide = true;
        }
      });
      window.addEventListener('keyup', (e) => {
        keys.delete(e.code);
        if (e.code === 'Space' || e.code === 'KeyJ') {
          if (inp.chargeHeld) inp.shootReleased = true;
          inp.chargeHeld = false;
        }
      });
      window.addEventListener('blur', () => keys.clear());
    },
    // Read the held keys into the step state. Called once per fixed step.
    poll(dt) {
      let x = 0, z = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
      // Note: KeyS is also "pass" on keydown; holding S moves down AND the
      // keydown edge already fired the pass. That matches the v1 scheme.
      if (inp.joyActive) { x += inp.joyX; z += inp.joyZ; }
      const len = Math.hypot(x, z);
      if (len > 1) { x /= len; z /= len; }
      inp.mx = x; inp.mz = z;
      inp.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
      if (keys.has('Space') || keys.has('KeyJ')) {
        inp.chargeHeld = true;
        inp.charge = Math.min(1, inp.charge + dt / 0.95);
      } else if (!inp.chargeHeld) {
        inp.charge = 0;
      }
    },
    // One-shot flags are consumed by the match after each step.
    consume() {
      const out = { pass: inp.pass, slide: inp.slide, shootReleased: inp.shootReleased };
      inp.pass = false; inp.slide = false; inp.shootReleased = false;
      return out;
    },
  };
  return inp;
}
