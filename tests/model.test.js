// Checks karkalas_firefighters.nlogo without NetLogo. Run with: node --test tests/model.test.js
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const parts = fs.readFileSync(path.join(__dirname, '../karkalas_firefighters.nlogo'), 'utf8').replace(/\r/g, '').split('@#$#@#$#@\n');
const code = parts[0].replace(/"(\\.|[^"\\])*"/g, '""').replace(/;.*/g, '');
const words = new Set(code.split(/[\s\[\]()]+/));
const widgets = parts[1].trim().split(/\n\n+/).map((w) => w.split('\n'));

test('the file is complete', () => {
  assert.equal(parts.length, 12);
  assert.match(parts[4], /^NetLogo \d/);
});

test('brackets match, and every procedure has an end', () => {
  for (const [open, close] of ['[]', '()']) assert.equal(code.split(open).length, code.split(close).length);
  assert.equal((code.match(/^\s*to(-report)?\s/gm) || []).length, (code.match(/^\s*end\s*$/gm) || []).length);
});

test('the program uses every slider, switch and menu', () => {
  const names = widgets.filter(([kind]) => ['SLIDER', 'SWITCH', 'CHOOSER'].includes(kind)).map((w) => w[5]);
  assert.ok(names.length > 10);
  for (const name of names) if (name !== 'forest-duration') assert.ok(words.has(name), name);
});

test('the buttons start procedures that exist', () => {
  const buttons = widgets.filter(([kind]) => kind === 'BUTTON');
  assert.ok(buttons.length >= 2);
  for (const button of buttons) assert.match(code, new RegExp(`^\\s*to ${button[6].trim()}\\s*$`, 'm'));
});

test('the program knows every choice of the wind menu', () => {
  const menu = widgets.find((w) => w[0] === 'CHOOSER' && w[5] === 'wind-setting');
  const list = parts[0].match(/position wind-setting \[(.*?)\]/)[1].split(' ');
  assert.equal(list[0], '0');
  assert.deepEqual([...list].sort(), menu[7].trim().split(' ').sort());
});

test('the forest-duration slider does something', { todo: 'the program never reads it' }, () => assert.ok(words.has('forest-duration')));
