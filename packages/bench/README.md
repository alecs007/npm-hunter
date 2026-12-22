# Benchmark

Measures how well detection separates vulnerable npm packages from their fixed versions. The method is described in [decision 0002](../../docs/decisions/0002-benchmark-method.md).

```sh
pnpm build
pnpm bench
```

This needs CodeQL, which `pnpm npm-hunter setup` installs. For each development pair in [corpus.json](corpus.json), it:

1. downloads both versions without running any of their code,
2. finds the code that the maintainer's fix changed,
3. scans both versions with CodeQL, and
4. checks whether a finding lies in that code.

It takes about 30 seconds per pair and saves the scores in [results](results).
