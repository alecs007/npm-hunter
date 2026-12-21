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
pnpm build
pnpm npm-hunter setup   # installs CodeQL after you accept its terms
pnpm npm-hunter ui      # then open http://127.0.0.1:4770
```

1. **Analyse** an exact version, such as `dset@2.0.0`, in the web interface or with `pnpm npm-hunter analyze dset@2.0.0`.
2. **Reproduce** a finding by its number. `pnpm npm-hunter sandbox prepare dset@2.0.0 1` creates a script. Write the attack in it, then run `pnpm npm-hunter sandbox run dset@2.0.0 1`.
3. **Decide** in the web interface. You can confirm a finding only after the sandbox observed pollution.
4. **Report** it privately. npm-hunter drafts the report, and you complete and send it.

## Status

npm-hunter is in development and has no release yet. The [decisions](docs/decisions) explain how detection was chosen and how it is measured.

npm-hunter is an independent project. It is not affiliated with or endorsed by npm, Inc. or GitHub. npm is a trademark of npm, Inc.

Licensed under the [MIT License](LICENSE).
