// Stage definitions and deterministic course generation for Skyline Courier.
export const STAGES = [
  {
    name: 'Dawn Coast', sub: 'Stage 1 · learn the rings',
    rings: 8, time: 75, turrets: 0, balloons: 3, towers: 5, wind: 0,
    sky: ['#2b4a7f', '#7fb2d9', '#f7c98b'], sun: '#ffd9a0',
    far: '#4a6b96', mid: '#3d6b5a', ground: ['#2e6b4f', '#35795a', '#2a5f47', '#3f8463'],
    water: '#2e7fa8', accent: '#ffd166',
  },
  {
    name: 'Canyon Run', sub: 'Stage 2 · turrets guard the line',
    rings: 10, time: 85, turrets: 3, balloons: 4, towers: 9, wind: 0.25,
    sky: ['#3a2b5c', '#9a5b7a', '#f2a56b'], sun: '#ffb37a',
    far: '#6b4a6e', mid: '#7a4a3d', ground: ['#8a5a3b', '#96643f', '#7c4f33', '#a06a42'],
    water: '#3d7f96', accent: '#ffd166',
  },
  {
    name: 'Storm Summit', sub: 'Stage 3 · crosswind and flak',
    rings: 12, time: 95, turrets: 5, balloons: 6, towers: 12, wind: 0.7,
    sky: ['#141c3d', '#33507a', '#7a9ab8'], sun: '#cfd8e8',
    far: '#2c3d5e', mid: '#33455c', ground: ['#2c4a52', '#33555e', '#27424a', '#3a6068'],
    water: '#27506e', accent: '#ffd166',
  },
];

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Builds one stage course: checkpoint rings in a corridor, optional star
// pickups on risky lines, and hazards placed off the ideal line.
export function buildCourse(stageIndex) {
  const st = STAGES[stageIndex];
  const rnd = seeded(1234 + stageIndex * 777);
  const rings = [], stars = [], hazards = [];
  let x = 0, y = 0;
  for (let i = 0; i < st.rings; i++) {
    const z = 260 + i * 240;
    x = clamp(x + (rnd() - 0.5) * 260, -190, 190);
    y = clamp(y + (rnd() - 0.5) * 150, -95, 105);
    rings.push({ x, y, z, r: 62, passed: false, missed: false });
    if (i % 2 === 1) {
      stars.push({ x: clamp(x + (rnd() > 0.5 ? 150 : -150), -260, 260), y: clamp(y + 70, -120, 150), z: z + 110, taken: false });
    }
  }
  const length = 260 + st.rings * 240 + 320;
  for (let i = 0; i < st.towers; i++) {
    hazards.push({ kind: 'tower', x: (rnd() - 0.5) * 560, y: -150, z: 420 + rnd() * (length - 700), h: 150 + rnd() * 190, hit: false });
  }
  for (let i = 0; i < st.balloons; i++) {
    hazards.push({ kind: 'balloon', x: (rnd() - 0.5) * 520, y: (rnd() - 0.5) * 220, z: 520 + rnd() * (length - 900), h: 0, hit: false });
  }
  for (let i = 0; i < st.turrets; i++) {
    hazards.push({ kind: 'turret', x: (rnd() > 0.5 ? 1 : -1) * (150 + rnd() * 160), y: -150, z: 900 + i * ((length - 1300) / Math.max(1, st.turrets)), h: 60, hit: false, lock: 0, fired: false });
  }
  hazards.sort((a, b) => a.z - b.z);
  return { rings, stars, hazards, length };
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
