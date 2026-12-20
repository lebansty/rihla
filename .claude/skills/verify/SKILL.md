---
name: verify
description: Run Rihla's full local check (typecheck, lint, seed, unit tests, build, optional Playwright e2e) before saying a change is done or before pushing to main. Use after any code change in this repo.
---

# Verify a change

Run these from `d:\Rihla`, in order. Stop at the first failure, fix it, rerun from that step. This is the same
sequence CI runs, so if it passes here the GitHub `test` job should pass too.

```bash
npm run typecheck
npx eslint src prisma e2e
npm run seed                          # unit tests need seeded data (idempotency test needs an ACCEPTED trip)
DISABLE_WORKER=true npm test          # 40+ tests, Vitest, runs files sequentially
npm run build
```

When a user-visible flow changed (pages, trip/loan/payout logic, auth), also run the demo script:

```bash
npm run seed
npm run e2e                           # starts `npm run dev` itself (reuses a running server on :3000)
# against a production build instead:  npm run build && npm start -- -p 3000  (background), then
# E2E_BASE_URL=http://localhost:3000 npx playwright test
```

## Notes
- Concurrency bugs may only show on CI's faster machines. For anything with `Promise.all` / races, run the
  relevant test file 5× locally: `for i in 1 2 3 4 5; do DISABLE_WORKER=true npx vitest run <file>; done`.
- If Vitest reports "no tests" for every file on the first run, rerun once (seen once, not reproduced).
- `.next` caching weirdness after big refactors: `rm -rf .next && npm run build`.
- If you started a local server for e2e, stop only that process when done.
- Report results honestly: the counts that passed, and any step you skipped.
