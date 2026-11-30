# Testing guidelines
1. Each test seeds its own data via the `chat` fixture. No shared users, no ordering between tests.
2. Assert with `expect.poll` / web-first assertions, never fixed sleeps.
3. Prefer API/integration over UI; keep UI tests to user-visible journeys.
4. Fault-injection tests live in `tests/chaos`, run serially, and always reset faults (`admin` fixture).
5. A test that passes only on retry is flaky: it is reported by `tools/flaky-report.js` and must be fixed or tagged `@quarantine` within the sprint.
6. Tag cases with their test-management id in the title (`TC-001`) so results can sync to TestRail/AIO.
