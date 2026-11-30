// Pure logic for flaky detection so it can be unit/mutation tested.
'use strict';

function analyze(results) {
  const flaky = [];
  let total = 0;
  (function walk(suite) {
    for (const s of suite.suites || []) walk(s);
    for (const spec of suite.specs || []) {
      for (const t of spec.tests) {
        total++;
        if (t.status === 'flaky') flaky.push(`${t.projectName} :: ${spec.title}`);
      }
    }
  })({ suites: results.suites });
  const rate = total ? Number(((flaky.length / total) * 100).toFixed(1)) : 0;
  return { total, flaky, rate };
}

function exceeds(rate, maxPct) {
  return rate > maxPct;
}

module.exports = { analyze, exceeds };
