import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/logic.js';

const quiet = { x: 0, z: 0, yaw: 0, noise: 0.03, light: 0, hidden: false, watching: false };
const run = (m, p, secs, level = 0) => {
  const rng = L.makeRng(1), out = [];
  for (let t = 0; t < secs; t += 0.05) { const e = L.stepMonster(m, p, level, 0.05, rng); if (e) out.push(e); if (e === 'caught') break; }
  return out;
};
const at = (state, d, aware = 0.1) => ({ ...L.newMonster(), state, x: d, z: 0, aware, timer: 60, tx: d, tz: 0 });

test('worlds: same seed repeats, different seeds move the scares', () => {
  assert.deepEqual(L.makeWorld(5).events, L.makeWorld(5).events);
  assert.notDeepEqual(L.makeWorld(5).events, L.makeWorld(6).events);
});

test('worlds: items are reachable, stops ordered, every later leg has a pursuit', () => {
  for (let seed = 0; seed < 60; seed++) {
    const w = L.makeWorld(seed);
    w.stops.forEach((p, i) => {
      if (i) assert.ok(p.s > w.stops[i - 1].s + 400);
      for (const it of p.items) {
        const [x, z] = w.collide(it.x, it.z, 0.35);
        assert.ok(Math.hypot(x - it.x, z - it.z) < 1.2, `${p.kind} item buried, seed ${seed}`);
      }
    });
    for (let i = 1; i <= 4; i++) assert.ok(w.events.some(e => e.segment === i && e.kind === 'pursuit'));
    for (const e of w.events) assert.ok(e.s < L.ROAD_END - 30);
    for (const c of w.chunks) for (const t of c.trees) assert.ok(Math.abs(L.lateral(t.x, t.z)) > 5.5, 'tree on road');
  }
});

test('monster: noise and light draw it in, quiet dark does not', () => {
  assert.ok(run(at('stalk', 12), { ...quiet, noise: 0.5, light: 0.3 }, 20).includes('chase'));
  assert.ok(!run(at('stalk', 12), quiet, 20).includes('chase'));
});
test('monster: a chase catches someone who stands there with a light', () => {
  assert.equal(run(at('chase', 10, 1), { ...quiet, light: 0.3 }, 20).at(-1), 'caught');
});
test('monster: hiding in a silent car works, hiding with the light on does not', () => {
  assert.ok(run(at('chase', 8, 1), { ...quiet, noise: 0, hidden: true }, 20).includes('lost'));
  assert.ok(run(at('chase', 8, 1), { ...quiet, noise: 0, light: 0.3, hidden: true }, 20).includes('caught'));
});
test('monster: staring at it makes it vanish', () => {
  assert.ok(run(at('stalk', 20), { ...quiet, watching: true }, 3).includes('vanish'));
});

test('pursuit: flooring it or going dark escapes, dawdling does not', () => {
  const go = (speed, lights) => { const p = L.newPursuit(); for (let i = 0; i < 800; i++) L.stepPursuit(p, speed, lights, 0.05); return p.state; };
  assert.equal(go(17, true), 'lost'); assert.equal(go(10, false), 'lost'); assert.equal(go(10, true), 'caught');
});

test('car: full throttle with no steering reaches the end near the road', () => {
  const car = { x: L.roadX(0), z: 0, yaw: L.roadYaw(0), speed: 0 };
  let t = 0;
  while (-car.z < L.ROAD_END && t < 900) { L.stepCar(car, { power: true, throttle: 1, steer: 0 }, 1 / 60); t += 1 / 60; assert.ok(Math.abs(L.lateral(car.x, car.z)) < 5.6); }
  assert.ok(t < 420, `took ${t}`);
});
test('car: a dead engine always coasts to a stop', () => {
  const car = { x: 0, z: 0, yaw: 0, speed: 17 };
  for (let i = 0; i < 300; i++) L.stepCar(car, { power: false, throttle: 1, steer: 0 }, 1 / 60);
  assert.equal(car.speed, 0); assert.ok(-car.z < 30);
});
test('car: obstacles hit once, and the other lane is clear', () => {
  const o = [{ s: 100, side: 1, hit: false }], X = L.roadX(100);
  assert.equal(L.hitObstacle({ x: X - 1.8, z: -100, speed: 10 }, o), null);
  assert.ok(L.hitObstacle({ x: X + 1.8, z: -100, speed: 10 }, o));
  assert.equal(L.hitObstacle({ x: X + 1.8, z: -100, speed: 10 }, o), null);
});
test('worlds: every item can be walked to from the car', () => {
  for (let seed = 0; seed < 12; seed++) {
    const w = L.makeWorld(seed);
    for (const p of w.stops) {
      const q = 0.5, seen = new Set(['0,0']), queue = [[0, 0]], X = L.roadX(p.s), left = new Set(p.items);
      while (queue.length && left.size) {
        const [i, j] = queue.shift(), x = X + i * q, z = p.z + j * q;
        for (const it of left) if (Math.hypot(it.x - x, it.z - z) < 1.9) left.delete(it);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = [i + a, j + b], k = n.join(); if (seen.has(k) || Math.abs(n[0]) > 110 || Math.abs(n[1]) > 60) continue; seen.add(k);
          const u = X + n[0] * q, v = p.z + n[1] * q, [cx, cz] = w.collide(u, v, 0.35);
          if (Math.hypot(cx - u, cz - v) < 0.02) queue.push(n);
        }
      }
      assert.equal(left.size, 0, `seed ${seed}: ${p.kind} has an unreachable item`);
    }
  }
});
