// Reads Playwright JSON results and lists tests that failed first and passed on retry (= flaky).
// CI can fail the build when the flaky rate crosses MAX_FLAKY_PCT.
const fs = require('fs');
const { analyze, exceeds } = require('./flaky');

const file = process.argv[2] || 'test-results/results.json';
const { total, flaky, rate } = analyze(JSON.parse(fs.readFileSync(file, 'utf8')));
console.log(`tests: ${total}  flaky: ${flaky.length} (${rate.toFixed(1)}%)`);
flaky.forEach((f) => console.log(`  - ${f}`));
const max = Number(process.env.MAX_FLAKY_PCT || 100);
if (exceeds(rate, max)) {
  console.error(`flaky rate ${rate}% > ${max}%`);
  process.exit(1);
}
