// GARUDA STREET CUP 3D — config.js
// One clear job: every tunable number, team, and tournament rung in one place.
// Units are metres on a 68 x 44 pitch; y is height. Nothing here reads the
// clock or the network; the match seeds its RNG from these numbers.

export const PITCH = {
  length: 68, // x: -34 .. 34, goals on the ends
  width: 44, // z: -22 .. 22
  goalMouth: 7.32, // real goal width
  goalHeight: 2.44, // real crossbar height
  goalDepth: 2.2,
  lineWidth: 0.12,
};

export const DT = 1 / 60; // fixed timestep, seconds
export const MATCH_SECONDS = 120; // 2:00, then golden goal if tied

export const BALL = {
  r: 0.22,
  gravity: 12, // slightly floaty arcade gravity (real is 9.8)
  groundFriction: 1.6, // per-second rolling decel on grass
  airDrag: 0.12,
  bounce: 0.62, // vertical bounce off the ground
  postBounce: 0.7,
  wallBounce: 0.55,
  maxSpeed: 34,
  touchImpulse: 3.2, // m/s added toward the carrier's move direction, per touch
  touchInterval: 0.09, // seconds between dribble touches
  touchRadius: 0.85, // ball must be this close to be dribbled
  heavyTouchBonus: 1.9, // sprinting with the ball pushes it further ahead
  firstTouchError: 0.55, // m/s of random wobble on a touch, scaled by ball speed
};

export const PLAYER = {
  r: 0.45, // body radius for collisions
  height: 1.8,
  accel: 26, // m/s^2 — top speed reached in ~0.35s
  decel: 38, // stop in ~0.25s
  topSpeed: 7.4,
  sprintMult: 1.42,
  turnRate: 7.5, // radians/s at low speed; turning radius grows with speed
  staminaMax: 100,
  staminaDrain: 42, // per second while sprinting
  staminaRegen: 26, // per second while jogging
  staminaSprintMin: 12,
  slideSpeed: 11.5,
  slideTime: 0.42,
  slideRecover: 0.6, // flat on the ground after a missed slide
  slideCooldown: 0.9,
  slideWinRadius: 1.1,
  kickFollowThrough: 0.18,
};

export const SHOT = {
  chargeTime: 0.95, // seconds of holding to reach 100%
  minSpeed: 11,
  maxSpeed: 29,
  loftMin: 0.10, // radians of launch angle at a tap
  loftMax: 0.38, // radians at full charge (overcharge can sky it over the bar)
  swerveStart: 0.85, // above this charge the shot swerves but loses accuracy
  swerveMax: 3.2, // m/s^2 of sideways curve at full charge
  spreadMax: 0.11, // radians of aim error at full charge
  keeperSaveBase: 0.38, // keeper's save rate on a well-placed on-target shot
  aiShootRange: 16, // AI shoots when this close to goal (metres)
  aiShootChance: 0.55, // per decision tick inside range
};

export const KEEPER = {
  reactionMin: 0.15, // seconds after the shot before the dive starts
  reactionMax: 0.25,
  diveSpeed: 9.5,
  guessWrong: 0.22, // dives the wrong side entirely
  lineOffset: 1.4, // stands this far off the goal line
  spillChance: 0.18, // a saved ball spills loose instead of being caught
  reach: 1.35, // metres of glove reach while diving
};

// Six street teams. Stats are small multipliers, not scripts: pace / power / stamina.
export const TEAMS = [
  { id: 'garuda', name: 'GARUDA MERAH', short: 'GRD', color: '#e23b3b', trim: '#ffffff', skin: '#c98d64', pace: 1.0, power: 1.0, stamina: 1.0, trait: 'Balanced — no weakness' },
  { id: 'macan', name: 'MACAN KEMAYORAN', short: 'MKN', color: '#ff8c1a', trim: '#1c1c1c', skin: '#8a5a3b', pace: 0.96, power: 1.14, stamina: 1.0, trait: 'Power — thunder shots' },
  { id: 'elang', name: 'ELANG JAWA', short: 'ELJ', color: '#2f7de1', trim: '#ffd23e', skin: '#e8b88a', pace: 1.14, power: 0.94, stamina: 0.98, trait: 'Pace — blistering wingers' },
  { id: 'banteng', name: 'BANTENG SOLO', short: 'BSL', color: '#7a4a21', trim: '#f5e6c8', skin: '#a06a42', pace: 0.98, power: 1.04, stamina: 1.18, trait: 'Stamina — never stops running' },
  { id: 'naga', name: 'NAGA BANDUNG', short: 'NGB', color: '#1fae6b', trim: '#0d2b1a', skin: '#d9a06f', pace: 1.02, power: 1.1, stamina: 0.96, trait: 'Shooting — curls it top bins' },
  { id: 'ombak', name: 'OMBAK BALI', short: 'OMB', color: '#12b5a5', trim: '#fff3b0', skin: '#b5764a', pace: 1.05, power: 0.96, stamina: 1.06, trait: 'Passing — one-touch triangles' },
];

// The tournament ladder: four rounds, rising AI skill. Win and advance; lose and retry.
export const LADDER = [
  { round: 1, name: 'QUARTER-FINAL', opp: 'KAMPUNG UNITED', oppShort: 'KPG', oppColor: '#8d6e63', skill: 0.72, trait: 'Rookie street side' },
  { round: 2, name: 'SEMI-FINAL', opp: 'PASAR MINGGU FC', oppShort: 'PSM', oppColor: '#6a4fa3', skill: 0.86, trait: 'Fast wingers, leaky keeper' },
  { round: 3, name: 'THE FINAL', opp: 'JAKARTA NIGHT OWLS', oppShort: 'JNO', oppColor: '#37474f', skill: 1.0, trait: 'Brick-wall keeper' },
  { round: 4, name: 'CHAMPIONS NIGHT', opp: 'GARUDA ALL-STARS', oppShort: 'GAS', oppColor: '#b71c1c', skill: 1.14, trait: 'Long-shot specialists' },
];

// Night-stadium palette.
export const COLORS = {
  grassA: '#2f7a33',
  grassB: '#2a6e2f',
  grassEdge: '#1d5c22',
  line: '#f2f6ee',
  night: '#0a0e22',
  stand: '#171d38',
  flood: '#fff2b0',
  net: '#e8ecf2',
  gold: '#ffd23e',
  white: '#ffffff',
};
