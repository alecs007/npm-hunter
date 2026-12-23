# @npm-hunter/cli

## 0.1.0

### Minor Changes

- First release of npm-hunter, a local assistant for finding prototype pollution in one npm package at a time and reporting it privately.

  - Analyse one exact version with CodeQL, using GitHub's queries and two variants of them that also recognise type-confusable guards and merges through clone helpers.
  - Download and unpack packages without running their code, verify their integrity, and refuse packages without an OSI-approved license.
  - Optionally triage findings with a local model served by Ollama. The model adds a verdict and its reasons, and never adds or hides a finding.
  - Reproduce a finding in a Podman container without network, with a script whose attack you write yourself.
  - Confirm or reject it, and draft a private report with a disclosure checklist.
  - Do all of it from a web interface that only this computer can reach, including the setup of CodeQL.
  - Measure detection and triage on 45 pairs of a vulnerable and a fixed version, of which 27 were held out and scored once.

### Patch Changes

- Updated dependencies
  - @npm-hunter/bench@0.1.0
  - @npm-hunter/core@0.1.0
  - @npm-hunter/web@0.1.0
