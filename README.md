<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="packages/web/src/assets/logo-dark.svg" />
    <img src="packages/web/src/assets/logo-light.svg" alt="npm-hunter" width="480" />
  </picture>
</p>

npm-hunter helps you find prototype pollution in one npm package at a time and report it privately to its maintainer. Everything runs on your computer. It shows you possible bugs, and you confirm each one yourself.

## Getting started

You need 64-bit Linux, Node.js 24, pnpm and Podman.

```sh
pnpm install
pnpm start   # then open http://127.0.0.1:4770
```

Everything else happens in the web interface:

1. **Set up CodeQL** once. The page shows its terms, and installs it after you accept them.
2. **Analyse** one exact version, such as `dset@2.0.0`.
3. **Reproduce** a finding. The sandbox installs the package and gives you a script. Write the attack in it and run it.
4. **Decide.** You can confirm a finding only after the sandbox observed pollution.
5. **Report** it privately. npm-hunter drafts the report, and you complete and send it.

The same steps are available as commands. `pnpm npm-hunter` lists them.

### Optional: triage with a local model

npm-hunter can ask a local model about each finding and list the likely real ones first. It never hides a finding, and you still confirm each one yourself. It uses [Ollama](https://ollama.com) on this computer, and sends nothing elsewhere:

```sh
ollama serve                    # listens on 127.0.0.1 only
ollama pull qwen2.5-coder:7b    # once, about 4.7 GB
```

Without Ollama, findings show as not triaged. The model sees the code along each finding's path without its comments and without the package's name. The model and prompt were chosen by comparing them on the benchmark's findings, as the [benchmark's README](packages/bench/README.md#triage-evaluation) describes. On a finding's own page, once its sandbox is set up, you can also ask again with another downloaded model or prompt version, to compare their verdicts yourself.

## Results

npm-hunter is measured on 45 pairs of a vulnerable package version and the version that fixed it, taken from GitHub's advisories for prototype pollution. The queries and prompts were developed on 18 of them. The other 27 were held out and scored once, at the end, after everything was frozen. The [benchmark's README](packages/bench/README.md) has every number and the method.

On the 17 held-out pairs that can be scored automatically:

- **Detection.** npm-hunter's queries found 6 of 17 known bugs (35%, 95% interval 17–59%), and kept 11 of 14 fixed versions quiet. GitHub's stock queries flagged exactly the same versions. The patterns that npm-hunter adds raised recall from 1 to 5 of 16 on the development pairs, but changed no held-out result.
- **Triage.** The local model called none of 21 findings of real bugs likely safe, and 7 of 13 false alarms likely safe. A reviewer can leave those for last without putting off a real bug. 22 of these findings come from one package, so the sample is small.

Limits:

- npm-hunter shows only what CodeQL flags, and CodeQL misses most of the known bugs above.
- Published code is often bundled or minified. npm-hunter warns about it, but does not recover the source.
- It looks for prototype pollution only, in one package at a time.

## Status

Version 0.1.0 is the first release. Its [changelog](packages/cli/CHANGELOG.md) lists what it does, and the [decisions](docs/decisions) explain how detection was chosen and how it is measured. npm-hunter is not published to the npm registry: you run it from this repository.

npm-hunter is an independent project. It is not affiliated with or endorsed by npm, Inc. or GitHub. npm is a trademark of npm, Inc.

Licensed under the [MIT License](LICENSE).
