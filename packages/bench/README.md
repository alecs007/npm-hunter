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

## Results on the held-out pairs

`pnpm bench held-out` scored the 27 held-out pairs once, on 2026-12-23, after the queries and prompts were frozen. It refuses to run again, so that nothing is tuned on them. The Benchmark page of the web interface shows these results apart from the development ones. 17 pairs are scored. The same rules as above leave out 10: six fixes change no code that writes a dynamic key, and four change more than 500 lines.

| Queries                                                     | Recall                | Patched quiet          | Precision on these pairs | Elsewhere |
| ----------------------------------------------------------- | --------------------- | ---------------------- | ------------------------ | --------- |
| GitHub stock 2.5.2 ([results](results/held-out-stock.json)) | 6 of 17 (35%, 17–59%) | 11 of 14 (79%, 52–92%) | 6 of 9 (67%, 35–88%)     | 6         |
| npm-hunter 0.1.0 ([results](results/held-out-custom.json))  | 6 of 17 (35%, 17–59%) | 11 of 14 (79%, 52–92%) | 6 of 9 (67%, 35–88%)     | 6         |

Both query sets flag exactly the same versions of every held-out pair. The patterns that npm-hunter's queries add, which raised recall from 1 to 5 of 16 on the development pairs, changed no result here. They did not generalise to these packages, and cost nothing on them.

qwen2.5-coder:7b with prompt v2 then judged the findings of npm-hunter's queries ([results](results/triage-held-out-qwen2.5-coder-7b-v2.json)). Neither was chosen with these findings, so this is the fair measure of triage:

|                   | Likely exploitable | Uncertain | Likely safe | Failed |
| ----------------- | ------------------ | --------- | ----------- | ------ |
| Real bugs (21)    | 17                 | 4         | 0           | 0      |
| False alarms (13) | 3                  | 2         | 7           | 1      |
| Unchecked (6)     | 6                  | 0         | 0           | 0      |

The model called no real bug likely safe, and more than half of the false alarms likely safe. A reviewer who leaves likely safe findings for last would put off 7 of the 13 false alarms without putting off a real bug. Two limits apply: 22 of these 34 labelled findings come from one package, scim-patch, so they are far from independent; and in each of the 7 versions with a real bug, CodeQL already listed one first, so ranking did not shorten the review.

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
