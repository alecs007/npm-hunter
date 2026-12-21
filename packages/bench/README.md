# Benchmark

Measures how well detection separates vulnerable npm packages from their fixed versions. The method is described in [decision 0002](../../docs/decisions/0002-benchmark-method.md).

## Labelling a pair

Run `pnpm build` once, then:

```sh
pnpm bench label development
```

It downloads both versions of the next pair without running any of their code, and prints links to the advisory and the fix, and the path of a diff.

Allow 20 minutes per pair:

1. Read the advisory and the fix. Find the write that pollutes the prototype, such as `target[key] = value`.
2. Find that write in the published files of the vulnerable version. If the package ships several readable builds, find it in each one.
3. Check that the fix is complete. Look for keys it forgets (`__proto__`, `constructor`, `prototype`), array keys that become strings later, and other functions with the same bug.
4. Find the same write in the patched version.
5. Set `label` in `corpus.json`, then run the command again. It prints the line that each location points to.

```json
"label": {
  "verdict": "accepted",
  "vulnerable": ["dist/index.js:12", "dist/index.mjs:9"],
  "patched": ["dist/index.js:14", "dist/index.mjs:11"]
}
```

Leave `patched` empty if the fix removed the write. If a pair does not qualify, reject it and the next candidate takes its place:

```json
"label": {
  "verdict": "rejected",
  "reason": "fix-incomplete",
  "note": "Blocks __proto__ but not constructor.prototype"
}
```

| Reason                  | Use it when                                                                      |
| ----------------------- | -------------------------------------------------------------------------------- |
| `fix-incomplete`        | The patched version can still be polluted                                        |
| `not-a-pollution-write` | The bug is something else, such as reading properties that were already polluted |
| `write-not-readable`    | The write exists only in minified code                                           |
| `unclear`               | You cannot decide within 20 minutes                                              |

Do not run `npm-hunter analyze` on a pair before you label it. Its findings would influence your label.

## Running the benchmark

```sh
pnpm bench run development
```

This scans both versions of every accepted development pair and prints the scores. It needs CodeQL, which `pnpm npm-hunter setup` installs. Expect about 25 seconds per pair. When all 12 pairs are accepted, the scores are saved in `results/`.
