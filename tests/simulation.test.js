// Tests for the simulation in index.html. Run with: node --test tests/simulation.test.js
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

const settings = {
  'num-scouters': 8, 'scouter-detection': 80, 'scouter-speed': 4, 'num-ground': 6, 'water-capacity': 25, 'ground-speed': 2,
  'forest-density': 50, 'initial-fires': 3, 'fire-spread': 8, 'burn-duration': 80, 'wind-direction': 0,
};
const inner = `;globalThis.sim = {
  get trees() { return trees; }, get markers() { return fireMarkers; }, get units() { return groundUnits; }, get water() { return waterUsed; },
  step() { running = true; update(); } };`;

// The same numbers in every run, so that a red test can be repeated
function numbers(seed) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function open(changes = {}, seed = 1) {
  const brush = new Proxy({}, { get: () => () => {}, set: () => true });
  const elements = {};
  const element = (id) => (elements[id] ??= { value: String({ ...settings, ...changes }[id] ?? ''), checked: changes.auto ?? false, textContent: '', style: {}, width: 700, height: 700, getContext: () => brush, classList: { add() {}, remove() {} } });
  const page = vm.createContext({ window: {}, document: { getElementById: element, querySelectorAll: () => [] }, requestAnimationFrame: () => 0, cancelAnimationFrame() {} });
  vm.runInContext('Math', page).random = numbers(seed);
  vm.runInContext(script + inner, page);
  return Object.assign(page.sim, { text: (id) => element(id).textContent });
}
const count = (sim, ...states) => sim.trees.filter((t) => states.includes(t.state)).length;

test('every tree is in exactly one of the statistics', () => {
  const sim = open({ auto: true });
  for (let i = 0; i < 500; i++) sim.step();
  const shown = ['stat-healthy', 'stat-burning', 'stat-saved', 'stat-burned'].reduce((sum, id) => sum + Number(sim.text(id)), 0);
  assert.equal(shown, sim.trees.length);
  assert.equal(Number(sim.text('stat-time')), 500);
});

test('without fires nothing burns', () => {
  const sim = open({ 'initial-fires': 0 });
  for (let i = 0; i < 200; i++) sim.step();
  assert.equal(count(sim, 0), sim.trees.length);
  assert.equal(sim.text('stat-survival'), '100.0%');
});

test('every fire that is put out costs one unit of water', () => {
  const sim = open({ 'initial-fires': 15, auto: true });
  for (let i = 0; i < 1000; i++) sim.step();
  assert.ok(sim.water > 0);
  assert.equal(count(sim, 3), sim.water);
});

test('without fire trucks every fire burns out', () => {
  const sim = open({ 'num-ground': 0, 'fire-spread': 0 });
  for (let i = 0; i < 100; i++) sim.step();
  assert.equal(count(sim, 1, 2, 3), 0);
  assert.ok(count(sim, 4) > 0);
});

test('a detected fire gets a truck as soon as one is free', () => {
  let forgotten = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const sim = open({ 'initial-fires': 15, auto: true }, seed);
    for (let i = 0; i < 600; i++) {
      sim.step();
      if (sim.markers.some((m) => !m.assigned) && sim.units.some((u) => !u.assignedToFire && !u.returningToBase && u.currentWater > 0)) forgotten++;
    }
  }
  assert.equal(forgotten, 0, `in ${forgotten} of 3000 steps a truck was free while a known fire waited`);
});

test('two trucks never go to the same fire', () => {
  const sim = open({ 'initial-fires': 15, auto: true });
  for (let i = 0; i < 600; i++) {
    sim.step();
    const targets = sim.units.map((u) => u.targetFire).filter(Boolean);
    assert.equal(new Set(targets).size, targets.length);
  }
});

test('the wind carries the fire in its own direction', () => {
  const beyond = { 1: (t, s) => t.y < s.y, 2: (t, s) => t.x > s.x, 3: (t, s) => t.y > s.y, 4: (t, s) => t.x < s.x };
  for (const [wind, isBeyond] of Object.entries(beyond)) {
    let spread = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const sim = open({ 'wind-direction': wind, 'num-ground': 0, 'num-scouters': 0, 'fire-spread': 50, 'forest-density': 80, 'initial-fires': 1 }, seed);
      const start = sim.trees.find((t) => t.state === 1);
      for (let i = 0; i < 60; i++) sim.step();
      const reached = sim.trees.filter((t) => t.state !== 0 && t !== start);
      spread += reached.length;
      assert.ok(reached.every((t) => isBeyond(t, start)));
    }
    assert.ok(spread > 0);
  }
});

test('"Initial Fires" gives that many fires', () => {
  for (let seed = 1; seed <= 20; seed++) assert.equal(count(open({ 'initial-fires': 30 }, seed), 1), 30);
});
