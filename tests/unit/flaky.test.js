const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze, exceeds } = require('../../tools/flaky');

const spec = (title, status, projectName = 'api') => ({ title, tests: [{ status, projectName }] });

test('empty results give zero rate (no divide by zero)', () => {
  assert.deepEqual(analyze({ suites: [] }), { total: 0, flaky: [], rate: 0 });
});

test('counts only flaky tests and names them with project', () => {
  const r = analyze({ suites: [{ specs: [spec('a', 'expected'), spec('b', 'flaky', 'e2e'), spec('c', 'unexpected')] }] });
  assert.equal(r.total, 3);
  assert.deepEqual(r.flaky, ['e2e :: b']);
  assert.equal(r.rate, 33.3);
});

test('walks nested suites', () => {
  const r = analyze({ suites: [{ suites: [{ suites: [{ specs: [spec('deep', 'flaky')] }] }], specs: [spec('top', 'expected')] }] });
  assert.equal(r.total, 2);
  assert.equal(r.flaky.length, 1);
});

test('exceeds is strictly greater-than', () => {
  assert.equal(exceeds(5, 5), false);
  assert.equal(exceeds(5.1, 5), true);
  assert.equal(exceeds(0, 5), false);
});
