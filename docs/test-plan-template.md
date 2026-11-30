# Test plan: <feature>
Fill in at design time (shift-left), review with devs before implementation.
- **Risk / failure modes**: what can lose, duplicate, reorder or delay data?
- **Layers**: unit / API / integration (broker, DB) / E2E / load / chaos - which risks each covers
- **Test data**: namespace + seed via `tools/testdata`
- **SLOs under test**: e.g. send p95 < 300ms, zero loss across broker outage
- **Observability needed**: what must the system expose so tests can assert (e.g. `/admin/state`)?
- **Exit criteria**: pass rate, flaky rate < 5%, load thresholds green
