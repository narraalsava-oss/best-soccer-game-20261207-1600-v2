// GARUDA STREET CUP 3D — audio.js
// One clear job: every sound is synthesized with WebAudio — no audio files.
// Kick thump, whistle, crowd roar that swells with excitement, UI clicks.

export function makeAudio() {
  const a = {
    ctx: null, master: null, crowdGain: null, muted: false, crowdLevel: 0.05,
    init() {
      if (a.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      a.ctx = new AC();
      a.master = a.ctx.createGain();
      a.master.gain.value = 0.5;
      a.master.connect(a.ctx.destination);
      // Crowd ambience: looped filtered noise, gain follows the match.
      const len = a.ctx.sampleRate * 2;
      const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = a.ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filt = a.ctx.createBiquadFilter();
      filt.type = 'bandpass'; filt.frequency.value = 500; filt.Q.value = 0.6;
      a.crowdGain = a.ctx.createGain();
      a.crowdGain.gain.value = 0.04;
      src.connect(filt); filt.connect(a.crowdGain); a.crowdGain.connect(a.master);
      src.start();
    },
    setCrowd(level) {
      a.crowdLevel = level;
      if (a.crowdGain && a.ctx) {
        a.crowdGain.gain.setTargetAtTime(0.03 + level * 0.16, a.ctx.currentTime, 0.4);
      }
    },
    blip(freq, dur, type, vol, slideTo) {
      if (!a.ctx || a.muted) return;
      const t = a.ctx.currentTime;
      const o = a.ctx.createOscillator();
      const g = a.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(vol || 0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(a.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    kick(power) {
      a.blip(120 + power * 60, 0.12, 'sine', 0.5 + power * 0.4, 45);
    },
    whistle(long) {
      if (!a.ctx || a.muted) return;
      const t = a.ctx.currentTime;
      for (let i = 0; i < (long ? 3 : 1); i++) {
        const o = a.ctx.createOscillator();
        const g = a.ctx.createGain();
        o.type = 'square';
        o.frequency.value = 2350;
        g.gain.setValueAtTime(0.12, t + i * 0.22);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.22 + 0.18);
        o.connect(g); g.connect(a.master);
        o.start(t + i * 0.22); o.stop(t + i * 0.22 + 0.2);
      }
    },
    cheer() {
      if (!a.ctx || a.muted) return;
      const t = a.ctx.currentTime;
      a.crowdGain.gain.cancelScheduledValues(t);
      a.crowdGain.gain.setValueAtTime(0.5, t);
      a.crowdGain.gain.exponentialRampToValueAtTime(0.03 + a.crowdLevel * 0.16, t + 2.2);
      a.blip(520, 0.5, 'sine', 0.12, 780);
    },
    click() { a.blip(660, 0.06, 'triangle', 0.18); },
    toggleMute() {
      a.muted = !a.muted;
      if (a.master) a.master.gain.value = a.muted ? 0 : 0.5;
      return a.muted;
    },
  };
  return a;
}
