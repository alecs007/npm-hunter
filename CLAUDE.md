# npm-hunter

A local, single-user tool that finds prototype pollution in one npm package version at a time:
it downloads the package, runs CodeQL, lets the user reproduce a finding in a Podman sandbox,
and drafts a private report. A local Ollama model optionally ranks findings. Not published to npm.

## Commands

Node 24 and pnpm. The app also needs x86-64 Linux and Podman.

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`: what CI's `check` job runs
- `pnpm start`: build, then serve the UI on http://127.0.0.1:4770
- `pnpm npm-hunter`, `pnpm bench`: CLI and benchmark. Both run from `dist/`, so `pnpm build` first
- `pnpm test:queries`: CodeQL query tests. Needs CodeQL installed by `pnpm npm-hunter setup`
- Sandbox tests are skipped without Podman, so check that they ran after touching the sandbox

## Layout

- `packages/core`: intake, CodeQL detection, sandbox, triage, report drafting. Zod schemas in
  `src/contract`, queries in `queries/`, model prompts in `prompts/`
- `packages/cli`: CLI and the Fastify server
- `packages/web`: React UI (Vite, Tailwind)
- `packages/bench`: benchmark runner, `corpus.json` and committed `results/`
- `docs/decisions`: decision records (CodeQL as engine, benchmark method)

## Conventions

- Tests sit next to their source as `*.test.ts(x)`. CodeQL query tests are in `packages/core/queries/test`
- A user-visible change needs a changeset (`pnpm changeset`). CI does not check this.
  All packages share one version
- Husky hooks check lint, formatting and Conventional Commits. CI also checks types, and checks
  commit messages on pull requests only
