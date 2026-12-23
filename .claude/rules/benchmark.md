---
paths:
  - 'packages/bench/**'
  - 'packages/core/queries/**'
  - 'packages/core/prompts/**'
  - 'packages/core/src/triage/**'
---

# The benchmark must stay honest

Method: `docs/decisions/0002-benchmark-method.md`.

- Tune queries and prompts on the development pairs only. Never read held-out findings to
  decide a change, never rerun `pnpm bench held-out`, and never work around its refusal.
- Never hand-edit `packages/bench/results/` or move pairs between splits.
- Do not edit an existing prompt in `prompts/triage/`; add a new version, so published
  results still name the text that produced them.
- After changing queries or scoring, run `pnpm bench custom` and commit the new development
  results with the change. CI fails if they differ. After changing scoring, also run
  `pnpm bench stock`: CI does not check those results.
- Published results give only a count of findings outside the fix, never their location:
  one could be an unreported vulnerability.
