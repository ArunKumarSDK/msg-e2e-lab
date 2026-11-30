import { defineConfig } from 'allure';

// historyPath persists run history between runs => trend charts (pass rate, duration, flaky) in the report.
export default defineConfig({
  name: 'msg-e2e-lab',
  output: 'allure-report',
  historyPath: '.allure/history.jsonl',
  // CI gate: report generation exits non-zero when breached
  qualityGate: {
    rules: [{ maxFailures: 0, id: 'no-failures' }, { successRate: 1, id: 'all-pass' }, { minTestsCount: 10, id: 'min-tests' }],
  },
  plugins: { awesome: { options: { reportName: 'msg-e2e-lab', singleFile: false } } },
});
