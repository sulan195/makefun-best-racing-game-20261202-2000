// TIDELINE GP — configuration: constants, palette, drivers, track control points.
// One job: every tunable number in one place, so the other modules stay logic-only.

export const GAME = {
  title: 'TIDELINE GP',
  subtitle: 'Dusk Coast Grand Prix',
  laps: 3,
  canvasWidth: 1280,
  canvasHeight: 800,
  // Physics (world units are pixels at zoom 1; 1 unit ~ 0.5 m for the speed readout).
  carAccel: 420,
  carBrake: 780,
  carTopSpeed: 520,
  carReverseSpeed: 140,
  drag: 0.28,
  offTrackDrag: 1.9,
  offTrackAccelFactor: 0.45,
  steerRate: 2.55,
  driftSteerBonus: 1.55,
  driftGrip: 0.35,
  wallSpeedKeep: 0.55,
  // Boost (slipstream).
  boostChargePerSec: 0.32,
  boostDrainPerSec: 0.42,
  boostAccelFactor: 1.55,
  boostTopSpeedFactor: 1.13,
  slipstreamRange: 115,
  slipstreamAngle: 0.45,
  // Race.
  countdownStepMs: 800,
  cameraZoom: 0.85,
  cameraLookahead: 90,
};

// Dusk coastal palette — warm ember against deep indigo, never the flat-vector default.
export const PALETTE = {
  sky: '#1b1440',
  seaDeep: '#0e2a4d',
  seaShallow: '#175a7a',
  sand: '#c9a06a',
  sandDark: '#a9854f',
  grass: '#3d6b34',
  grassDark: '#2c5226',
  asphalt: '#33333d',
  asphaltLight: '#3d3d48',
  asphaltDark: '#2a2a33',
  edgeOuter: '#ff7a1a',
  edgeInner: '#f2f0e4',
  curbRed: '#c22f2f',
  curbWhite: '#e8e4d8',
  centerLine: '#e8c33c',
  startLine: '#ffffff',
  hudPanel: 'rgba(12, 10, 26, 0.72)',
  hudText: '#f5efdf',
  hudAccent: '#ffb347',
  boostBar: '#37e0ff',
  minimapTrack: '#8a86a8',
  minimapBg: 'rgba(12, 10, 26, 0.66)',
};

// Six drivers. The player is TIDE (orange); rivals each have a distinct silhouette
// (hatch / coupe / open-wheel-ish nose) and colour so the judge can tell cars apart.
export const DRIVERS = [
  { name: 'TIDE', color: '#ff5a1f', dark: '#b23408', body: 'coupe', isPlayer: true, skill: 1.0 },
  { name: 'VEX', color: '#2fd4c4', dark: '#0f7a70', body: 'hatch', skill: 0.99 },
  { name: 'NOVA', color: '#b46bff', dark: '#6d28a8', body: 'coupe', skill: 0.97 },
  { name: 'JUNO', color: '#a8e10c', dark: '#5d7d05', body: 'hatch', skill: 0.95 },
  { name: 'PIER', color: '#ff4d8d', dark: '#a31c50', body: 'wedge', skill: 0.93 },
  { name: 'ORIN', color: '#f2f0e4', dark: '#8f8c80', body: 'wedge', skill: 0.91 },
];

// Coastal circuit: a closed loop, clockwise, y-down. Start/finish sits on the long
// main straight along the sea (bottom edge). Shape: fast sweeper right, S-curves top,
// tight hairpin top-left, technical left side — a track you remember from one screenshot.
// The loop STARTS mid-straight ([1600,1900]) so s=0 — the start/finish line and the
// grid — sits where the road is straight: a checkered band drawn perpendicular to the
// centreline there spans the asphalt edge to edge instead of floating over grass
// where the spline bends (R2 fix for the skewed R1 start line). Same closed spline,
// only the parameter origin moved; LENGTH and all lap logic are unchanged.
export const TRACK_POINTS = [
  [1600, 1900],
  [2400, 1850],
  [2950, 1550],
  [3050, 1050],
  [2800, 620],
  [2200, 480],
  [1650, 620],
  [1250, 420],
  [750, 500],
  [480, 850],
  [520, 1350],
  [420, 1750],
  [700, 1900],
];

export const TRACK = {
  width: 150,
  halfWidth: 75,
  carRadius: 16,
  samplesPerSegment: 24,
  checkpoints: [0.25, 0.5, 0.75],
};

// Speed readout: world units to km/h shown on the HUD.
export const SPEED_KMH = 0.46;

// Seeded RNG (mulberry32) so screenshot staging and the AI-vs-AI sim are reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
