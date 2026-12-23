---
paths:
  - 'packages/core/src/intake/**'
  - 'packages/core/src/sandbox/**'
  - 'packages/core/src/triage/**'
  - 'packages/core/src/detect/**'
---

# Downloaded packages are hostile

Tests cover only part of these, and most sandbox tests skip without Podman.

- Never execute, import or `require` package code on the host. It runs only through `runScript`.
- Never extract a package tarball on the host with `tar` or any other tool. `read-tarball.ts`
  parses it in memory and refuses links and unsafe paths; only its result is written to disk.
- Package code runs with no network and a read-only filesystem apart from a small in-memory `/tmp`. Do not loosen `LIMITS` in
  `run-script.ts` or the capability drops in `podman.ts`.
- The install container has network access, so it keeps `--ignore-scripts`, the `--allow-*=none`
  flags and the lockfile check.
- Pin what is downloaded or run: the sandbox image by digest, CodeQL by sha256.
- Keep the reduced environment for `podman`: variables such as `CONTAINER_HOST` would run it
  on another machine.
- Package code must not leave the machine. Triage talks only to Ollama on 127.0.0.1.
