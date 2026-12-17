import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess, health } from '../src/lib/field.js';
const sample = { verified: true, received: 20, latest: { moisture: 0 } };
test('Zero triggers a fresh rule and stays visible after expiry, without the rule', () => {
  const live = assess(sample, 21, 20),
    old = assess(sample, 40, 20);
  assert.match(live.findings[0], /0%/);
  assert.equal(old.latest.moisture, 0);
  assert.equal(old.state, 'Old reading');
  assert.doesNotMatch(old.findings.join(), /35%/);
  assert.equal(assess({}, 1, 20).state, 'Never reported');
  assert.equal(health([old], true, true, true).farm, null);
});
test('Operational checks are independent of field measurements and missing NPK', () => {
  const wet = assess({ ...sample, latest: { moisture: 70 } }, 21, 20);
  const dry = assess(sample, 21, 20);
  assert.equal(health([wet, dry], true, true, true).farm, 50);
  assert.equal(health([wet, dry], true, true, true).system, 100);
  assert.equal(health([wet], false, false, true).farm, 100);
  assert.equal(health([wet], false, false, true).system, 50);
});
test('Relay does not imply water', () => {
  const n = assess(
    {
      ...sample,
      kind: 'controller',
      latest: { irrigation_active: true, flow_lpm: 0 },
    },
    21,
    20,
  );
  assert.match(n.findings.join(), /0 L\/min/);
});
