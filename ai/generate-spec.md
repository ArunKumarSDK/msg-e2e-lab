# AI test generation (Claude Code skill / prompt)
Use from Claude Code in this repo:

> Read `docs/test-plan-template.md` filled for <feature> and `fixtures/index.js`.
> Generate a Playwright spec in `tests/<layer>/` that:
> - uses the `chat` and `admin` fixtures (no hand-rolled setup)
> - uses web-first assertions / `expect.poll`, no `waitForTimeout`
> - titles each case `TC-NNN <behaviour>` using the next free id
> Then run `npx playwright test <file>` three times (`--repeat-each=3`) and report any flakiness.

Review checklist for generated tests: asserts a real outcome (not just status 200), isolated data, cleans faults, deterministic under `--repeat-each=10`.
