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

Without Ollama, findings show as not triaged. The model sees the code along each finding's path without its comments and without the package's name. The model and prompt were chosen by comparing them on the benchmark's findings, as the [benchmark's README](packages/bench/README.md#triage-evaluation) describes.

## Status

npm-hunter is in development and has no release yet. The [decisions](docs/decisions) explain how detection was chosen and how it is measured.

npm-hunter is an independent project. It is not affiliated with or endorsed by npm, Inc. or GitHub. npm is a trademark of npm, Inc.

Licensed under the [MIT License](LICENSE).
