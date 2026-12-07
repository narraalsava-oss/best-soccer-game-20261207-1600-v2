// GARUDA STREET CUP 3D — random.js
// One clear job: a tiny seeded RNG (mulberry32) so the match is deterministic.
// The same seed always produces the same bounces, AI guesses, and crowd.

// mulberry32: small, fast, good enough for a game.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function range(rng, min, max) {
  return min + rng() * (max - min);
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

// A stable per-match seed from the round and team ids — no wall clock involved.
export function matchSeed(roundIndex, teamId, oppShort) {
  let h = 2166136261;
  const s = `${roundIndex}:${teamId}:${oppShort}:garuda-cup-3d`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
