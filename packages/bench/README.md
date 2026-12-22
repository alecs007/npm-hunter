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

## Triage evaluation

`pnpm bench triage [model ...] [v1|v2 ...]` asks each local model, served by Ollama, with each version of the prompt, about the findings that the last `pnpm bench` saved, and prints a row for each. It needs no new scan, and takes seconds once a model has answered once. Without arguments it scores the default model and prompt. The Benchmark page of the web interface shows the same table, and runs one model and prompt at a time. Each finding is labelled by where it lies:

- **real bug:** inside the fixed code of a vulnerable version, or of a patched version that a later advisory lists as still vulnerable;
- **false alarm:** inside the fixed code of a version whose fix is complete;
- **unchecked:** anywhere else. These are only counted.

The saved analyses stay in npm-hunter's data folder and never enter the repository, because an unchecked finding could be an unreported bug. The results in [results](results) name only the package and version of each labelled finding.

Each cell counts the answers likely exploitable, uncertain and likely safe, in that order:

| Model, prompt                                            | Real bugs (9) | False alarms (1) | Unchecked (6) |
| -------------------------------------------------------- | ------------- | ---------------- | ------------- |
| qwen2.5-coder:7b, [v1](../core/prompts/triage/v1.md)     | 0 / 8 / 1     | 0 / 0 / 1        | 0 / 5 / 1     |
| **qwen2.5-coder:7b, [v2](../core/prompts/triage/v2.md)** | **7 / 2 / 0** | **0 / 1 / 0**    | **6 / 0 / 0** |
| qwen3.5:4b, v1                                           | 8 / 0 / 1     | 1 / 0 / 0        | 4 / 0 / 2     |
| qwen3.5:4b, v2                                           | 8 / 0 / 1     | 1 / 0 / 0        | 6 / 0 / 0     |
| qwen3:8b, v1                                             | 3 / 0 / 6     | 1 / 0 / 0        | 0 / 0 / 6     |
| qwen3:8b, v2                                             | 6 / 1 / 2     | 0 / 1 / 0        | 6 / 0 / 0     |

The [results](results) hold each run. All six take about seven minutes on a laptop with a 6 GB RTX 3060. Thinking is turned off: qwen3.5:4b thought for 86 seconds on a one-line question, so real findings would pass the two-minute limit.

npm-hunter uses qwen2.5-coder:7b with prompt v2, the only run that calls no real bug likely safe and does not call the false alarm likely exploitable. Calling a real bug safe is the costly mistake, because a reviewer may skip it. Prompt v1 made the model hedge, and its example of an array key was repeated in rationales where it did not apply. Prompt v2 asks for the key's source, the check and the objects' prototype before the verdict.

The limits are as important as the numbers:

- Ten labelled findings, one of them a false alarm, cannot show that a model separates real bugs from false alarms. Answering likely exploitable every time would score almost as well.
- Prompt v2 was written after reading answers on these same findings, so its score here is optimistic. The held-out pairs, run once at the end, give the fair measure.
- In each of the 7 versions with a real bug, CodeQL already lists it first, so ranking by verdict has nothing to improve here.
