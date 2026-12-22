# Benchmark

Measures how well detection separates vulnerable npm packages from their fixed versions. The method is described in [decision 0002](../../docs/decisions/0002-benchmark-method.md).

Open the **Benchmark** page of the web interface (`pnpm start`) to see the scores and run it again, or use the command line:

```sh
pnpm build
pnpm bench
```

This needs CodeQL, which the web interface or `pnpm npm-hunter setup` installs. For each development pair in [corpus.json](corpus.json), it:

1. downloads both versions without running any of their code,
2. finds the code that the maintainer's fix changed,
3. scans both versions with CodeQL, and
4. checks whether a finding lies in that code.

It takes about 30 seconds per pair and saves the scores in [results](results). It uses npm-hunter's queries, which the [web interface](../web) and `pnpm npm-hunter analyze` also use.

`pnpm bench stock` scores only GitHub's queries, for comparison.

CI runs the benchmark with npm-hunter's queries on every change, and fails when the results differ from the committed ones. A change that alters detection therefore includes its new results.

## Results on the development pairs

16 of the 18 pairs are scored. Two are left out because their fixes change more than 500 lines. In three pairs, a later advisory lists the patched version as still vulnerable. Both query sets still flag two of them, which may be correct, so those three count only in recall.

| Queries                                                        | Recall                           | Patched quiet | Precision on these pairs | Elsewhere |
| -------------------------------------------------------------- | -------------------------------- | ------------- | ------------------------ | --------- |
| GitHub stock 2.5.2 ([results](results/development-stock.json)) | 1 of 16 (6%, 95% interval 1–28%) | 12 of 13      | 1 of 2                   | 6         |
| npm-hunter 0.1.0 ([results](results/development-custom.json))  | 5 of 16 (31%, 14–56%)            | 12 of 13      | 5 of 6                   | 6         |

The [queries' README](../core/queries/README.md) explains the changes. The queries were tuned on these pairs, so the numbers above overstate how well they generalise. The held-out pairs give the honest figure.
