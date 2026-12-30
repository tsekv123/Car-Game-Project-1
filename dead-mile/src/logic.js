// Pure game rules: no rendering, no audio, so everything here can be tested.
// The road runs toward -z. "s" is distance along it, so z = -s.
export const ROAD_END = 2800;
export const ROAD_HALF = 3.6;
export const CHUNK = 50;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const roadX = s => 40 * Math.sin(s * 0.004) + 16 * Math.sin(s * 0.011);
const roadSlope = s => 0.16 * Math.cos(s * 0.004) + 0.176 * Math.cos(s * 0.011);
export const roadYaw = s => Math.atan(-roadSlope(s));
export const lateral = (x, z) => (x - roadX(-z)) * Math.cos(roadYaw(-z));

// Boxes: [x, z, width, depth, height]. +x points away from the road.
export const SITES = {
  gas: {
    boxes: [[7, 0, 5, 9, 3.2], [-3, -2.5, 0.8, 1.2, 1.7], [-3, 2.5, 0.8, 1.2, 1.7]],
    spots: [[11, 0], [7, 6.5], [7, -6.5], [-5, 4.5], [1, -7]],
  },
  camp: {
    boxes: [[5, -6, 3, 3.4, 1.5], [6, 5, 3, 3.4, 1.5], [-4, 6, 3, 3.4, 1.5]],
    spots: [[8.5, -6], [9, 5], [-4, 9.5], [0, -8], [2, 1.8]],
  },
  cabin: {
    boxes: [[8, 0, 0.3, 8, 3], [4, -4, 8, 0.3, 3], [4, 4, 8, 0.3, 3], [0, -2.7, 0.3, 2.6, 3], [0, 2.7, 0.3, 2.6, 3]],
    spots: [[6.8, -2.8], [6.8, 2.8], [10.5, 0], [4, 7], [4, -7]],
  },
  graves: {
    boxes: [[9, 0, 3.4, 3.4, 3.6], ...[-6, -2, 2, 6].flatMap(z => [[-4, z, 0.8, 0.25, 1.1], [0, z, 0.8, 0.25, 1.1], [4, z, 0.8, 0.25, 1.1]])],
    spots: [[-4, 8], [0, -8], [12, 1], [4, 4], [-6, -4], [2, 0]],
  },
};

const STOP_PLAN = [
  { kind: 'gas', items: ['fuel'] },
  { kind: 'camp', items: ['fuse', 'fuel'] },
  { kind: 'cabin', items: ['fuse', 'fuse'] },
  { kind: 'graves', items: ['fuse', 'fuel', 'key'] },
];

export function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function makeWorld(seed) {
  const rng = makeRng(seed);
  const stops = STOP_PLAN.map((plan, i) => {
    const s = 420 + i * 610 + (rng() - 0.5) * 80;
    const side = rng() < 0.5 ? -1 : 1;
    const x = roadX(s) + side * 30, z = -s;
    const spots = shuffle(SITES[plan.kind].spots, rng);
    return {
      index: i, kind: plan.kind, s, side, x, z,
      items: plan.items.map((type, k) => ({ type, x: x + side * spots[k][0], z: z + spots[k][1], taken: false })),
      boxes: SITES[plan.kind].boxes.map(([bx, bz, w, d, h]) => ({ x: x + side * bx, z: z + bz, w, d, h })),
    };
  });

  const chunks = [];
  for (let c = -2; c * CHUNK < ROAD_END + 120; c++) {
    const trees = [];
    for (let i = 0; i < 115; i++) {
      const s = (c + rng()) * CHUNK;
      const side = rng() < 0.5 ? -1 : 1;
      const lat = 7 + Math.pow(rng(), 1.25) * 52;
      const x = roadX(s) + side * lat / Math.cos(roadYaw(s)), z = -s;
      const blocked = stops.some(p => Math.hypot(x - p.x, z - p.z) < 15.5
        || (p.side === side && Math.abs(s - p.s) < 4 && lat < 30));
      if (!blocked) trees.push({ x, z, r: 0.28 + rng() * 0.22, h: 0.8 + rng() * 0.7, dead: rng() < 0.4, rot: rng() * 6.28 });
    }
    chunks.push({ c, trees });
  }

  const starts = [0, ...stops.map(p => p.s)];
  const ends = [...stops.map(p => p.s), ROAD_END];
  const events = [], obstacles = [];
  starts.forEach((from, i) => {
    const len = ends[i] - from;
    let kinds;
    if (i === 0) kinds = ['radio', 'figure'];
    else {
      kinds = shuffle(['figure', 'crossing', 'backseat', 'knock', 'radio'], rng).slice(0, 2);
      kinds.unshift('pursuit');                       // always leave a stop in a hurry
    }
    kinds.forEach((kind, k) => events.push({ kind, segment: i, s: from + len * (0.17 + k * 0.27 + rng() * 0.06), done: false }));
    if (i > 0) for (const f of [0.32, 0.55, 0.78])
      obstacles.push({ s: from + len * (f + rng() * 0.05), side: rng() < 0.5 ? -1 : 1, hit: false });
  });
  events.sort((a, b) => a.s - b.s);

  const world = { seed, stops, chunks, events, obstacles };
  world.groundY = (x, z) => {
    const t = smooth(4.5, 15, Math.abs(lateral(x, z)));
    if (!t) return 0;
    let flat = 1;
    for (const p of stops) if (Math.abs(z - p.z) < 26) flat = Math.min(flat, smooth(15, 25, Math.hypot(x - p.x, z - p.z)));
    return t * flat * (0.7 * Math.sin(x * 0.13 + z * 0.07) + 0.55 * Math.sin(z * 0.11 - x * 0.05) + 0.3);
  };
  world.collide = (x, z, r) => {
    const c0 = Math.floor(-z / CHUNK) + 2;
    for (let c = c0 - 1; c <= c0 + 1; c++) for (const t of chunks[c]?.trees ?? []) {
      const dx = x - t.x, dz = z - t.z, min = r + t.r, d = Math.hypot(dx, dz);
      if (d < min && d > 1e-6) { x = t.x + dx / d * min; z = t.z + dz / d * min; }
    }
    for (const p of stops) if (Math.abs(z - p.z) < 25) for (const b of p.boxes) {
      const hx = b.w / 2 + r, hz = b.d / 2 + r, dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        if (hx - Math.abs(dx) < hz - Math.abs(dz)) x = b.x + (Math.sign(dx) || 1) * hx;
        else z = b.z + (Math.sign(dz) || 1) * hz;
      }
    }
    return [x, z];
  };
  return world;
}

// ---- driving ----
export const CAR_TOP = 17;
export function stepCar(car, input, dt) {
  const s = -car.z, off = Math.abs(lateral(car.x, car.z)) > ROAD_HALF;
  const top = off ? 7 : CAR_TOP;
  if (input.power && input.throttle > 0 && car.speed < top) car.speed = Math.min(top, car.speed + 5.5 * input.throttle * dt);
  else if (input.throttle < 0) car.speed = Math.max(input.power ? -3 : 0, car.speed - 12 * dt);
  else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), (input.power ? 1.8 : 6.5) * dt);
  if (car.speed > top) car.speed = Math.max(top, car.speed - 14 * dt);
  const grip = clamp(car.speed / 7, -1, 1);
  const target = roadYaw(s);
  car.yaw -= input.steer * 0.85 * grip * dt;
  car.yaw += (target - car.yaw) * 0.9 * Math.abs(grip) * dt;     // gentle help, so fear does the crashing
  car.yaw = clamp(car.yaw, target - 0.9, target + 0.9);
  car.x -= Math.sin(car.yaw) * car.speed * dt;
  car.z -= Math.cos(car.yaw) * car.speed * dt;
  const lat = lateral(car.x, car.z), lim = 5.2;
  if (Math.abs(lat) > lim) car.x = roadX(-car.z) + Math.sign(lat) * lim / Math.cos(roadYaw(-car.z));
  return off;
}

export function hitObstacle(car, obstacles) {
  const s = -car.z, lat = lateral(car.x, car.z);
  for (const o of obstacles) if (!o.hit && Math.abs(o.s - s) < 2.4 && lat * o.side > -0.7) {
    o.hit = true; car.speed *= 0.15; return o;
  }
  return null;
}

// The thing running behind the car. Lights off makes it lose you; speed holds it off.
export const newPursuit = () => ({ gap: 32, dark: 0, state: 'active' });
export function stepPursuit(p, speed, lightsOn, dt) {
  if (p.state !== 'active') return p.state;
  p.dark = lightsOn ? 0 : p.dark + dt;
  p.gap += (speed - (lightsOn ? 15.3 : 9)) * dt;
  if (p.gap < 2.5) p.state = 'caught';
  else if (p.gap > 62 || p.dark > 5) p.state = 'lost';
  return p.state;
}

// ---- the thing in the trees ----
export const signalOf = ({ noise, light }) => clamp(noise + light, 0, 1);
export const senseRange = sig => 5 + 40 * sig;
export const CATCH = 1.5;

export const newMonster = (grace = 18) => ({ state: 'absent', x: 0, z: 0, timer: grace, aware: 0, seen: 0, tx: 0, tz: 0 });

// player: {x, z, yaw, noise, light, hidden, watching}. Returns an event name or null.
export function stepMonster(m, player, level, dt, rng) {
  if (m.state === 'absent') {
    m.timer -= dt * (1 + signalOf(player));
    if (m.timer > 0) return null;
    const a = player.yaw + Math.PI + (rng() - 0.5) * 3.4, d = 22 + rng() * 8;
    Object.assign(m, { x: player.x - Math.sin(a) * d, z: player.z - Math.cos(a) * d, state: 'stalk', timer: 14 + rng() * 8, aware: 0.1, seen: 0 });
    return 'appear';
  }
  const d = Math.hypot(player.x - m.x, player.z - m.z);
  const range = player.hidden && signalOf(player) < 0.05 ? 0 : senseRange(signalOf(player));
  if (d < range) {
    m.aware = Math.min(1.3, m.aware + dt * (1 - d / range) * (0.38 + 0.09 * level) * (m.state === 'chase' ? 2 : 1));
    m.tx = player.x; m.tz = player.z;
  } else m.aware = Math.max(0, m.aware - dt * (player.hidden ? 0.28 : 0.14));

  const leave = () => { m.state = 'absent'; m.timer = 13 - level * 1.8 + rng() * 9; m.aware = 0; };
  const go = v => {
    const dx = m.tx - m.x, dz = m.tz - m.z, l = Math.hypot(dx, dz);
    if (l > 0.3) { m.x += dx / l * Math.min(l, v * dt); m.z += dz / l * Math.min(l, v * dt); }
    return l;
  };

  if (m.state !== 'chase' && m.aware >= 1) { m.state = 'chase'; return 'chase'; }
  if (m.state === 'stalk') {
    if (player.watching && d < 32) { m.seen += dt; if (m.seen > 0.8) { leave(); return 'vanish'; } }
    if (m.aware > 0.4) { m.state = 'hunt'; m.timer = 6; return 'hunt'; }
    if ((m.timer -= dt) < 0) { leave(); return null; }
  } else if (m.state === 'hunt') {
    if (go(2.3 + level * 0.15) < 1 && (m.timer -= dt) < 0) { leave(); return 'lost'; }
  } else if (m.state === 'chase') {
    go(4.7 + level * 0.12);
    if (m.aware < 0.3) { leave(); return 'lost'; }
  }
  if (!player.hidden && Math.hypot(player.x - m.x, player.z - m.z) < CATCH && m.state !== 'stalk') return 'caught';
  if (player.hidden && range > 0 && m.state === 'chase' && d < 2.6) return 'caught';
  return null;
}

// Every death changes the car or the road a little, and the changes stay.
export const CHANGES = ['handprints', 'signs', 'doll', 'moon', 'passenger'];
export const changesFor = deaths => CHANGES.slice(0, deaths);
