# msg-e2e-lab

[![tests](https://github.com/ArunKumarSDK/msg-e2e-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/ArunKumarSDK/msg-e2e-lab/actions/workflows/ci.yml)

Mini test-infrastructure project: a tiny chat service (system under test) plus the tooling a test-infra engineer owns.

| Area | Where |
|---|---|
| E2E (2-3 browser contexts) | `tests/e2e` |
| API + integration (broker log vs store) | `tests/api`, `tests/integration` |
| Chaos / fault injection | `tests/chaos`: in-process faults (memory mode) or toxiproxy against real Redpanda/Postgres (real mode) |
| Real stack | `docker-compose.yml`: app -> toxiproxy -> Redpanda (Kafka API) + Postgres; transactional outbox in `app/backends/real.js` |
| Load + thresholds as CI gate | `load/send-message.js` (k6) |
| Self-service test data | `tools/testdata/seed.js` (lib + CLI, namespaced) |
| Flaky handling | retries + trace-on-retry, `tools/flaky-report.js`, `@quarantine` rule |
| CI/CD | `.github/workflows/ci.yml` (sharded, artifacts, load gate) |
| Reporting | Playwright HTML + JUnit + JSON + Allure 3 with run history/trends (`npm run allure:generate`, `allure:open`) |
| Shift-left | `docs/` test-plan template + guidelines |
| AI generation | `ai/generate-spec.md` |
| Mutation testing | Stryker on `tools/flaky.js` (`npm run mutation`, break at 70%) |

## Report
![Allure report: 10 passed, 3 quality gates](docs/allure-report.png)

**CI (GitHub Actions):** 2 Playwright shards, k6 load gate and the real Redpanda + Postgres + toxiproxy stack, all green.

![GitHub Actions run: playwright (2 shards), load and real-stack jobs passing](docs/ci-run.png)

Built as a learning/portfolio lab (with Claude Code). It is not a production system.

## Run
```
npm install && npx playwright install chromium
npm test              # starts the app automatically
npm run test:smoke    # @smoke only
npm run stack:up && npm run test:real   # real Redpanda+Postgres+toxiproxy (needs Docker; `npm run stack:down` after)
npm run load          # needs k6 (brew install k6), start the app first
npm run test:unit && npm run mutation
node tools/testdata/seed.js --users 3 --namespace demo   # with app running
```

## Cases
TC-001 realtime A->B | TC-002 offline reconnect | TC-003 group fan-out | TC-004 idempotent send | TC-005 ordering under 50 sends |
TC-006 broker log == store | TC-007 lag drains | TC-008 broker outage, no loss | TC-009 latency vs SLO | TC-010 k6 load | TC-011 authz

## Design notes
- Two modes, same tests: `MODE=memory` (default, simulated broker) and `MODE=real` (Postgres + Kafka API).
- Real mode: a send is one Postgres statement (seq++ and outbox row), so it is accepted (202) even when Kafka is down. A relay publishes the outbox to Kafka keyed by room (per-room ordering); a consumer persists (unique room+seq makes at-least-once idempotent) and fans out over WebSocket.
- Chaos in real mode: toxiproxy disables the Kafka proxy (outage) or adds a latency toxic on Postgres. The `admin` fixture hides the difference, so TC-008/009 are identical in both modes.
- Auth tokens and room membership stay in app memory in both modes (simplification).
- Verified locally: memory 10/10; real stack 10/10 (Docker via Colima). k6 on the real stack (50 VUs, 15s): ~2.7k req/s, send p95 32ms, 0% errors; consumer lag built up under load and drained with 66,700 published = 66,700 stored (no loss).
- CI: the GitHub Actions workflow runs green (2 Playwright shards, k6 load gate, and the real Redpanda + Postgres + toxiproxy stack with chaos tests).

## At 10B msgs/day (talking points)
Per-room ordering needs partition-by-room keys; idempotency keys survive retries; consumer-lag SLOs replace "message delivered" polling; load tests run in an isolated environment with canary comparison; chaos runs on a schedule, not ad hoc.
