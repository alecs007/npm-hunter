# npm-hunter queries

CodeQL queries for prototype pollution. Each one is a copy of a GitHub stock query with small changes, marked `npm-hunter:` in the code. The engine runs them in place of the stock queries with the same names, next to the stock `PrototypePollutingMergeCall.ql`.

| Query                                                              | Change from the stock query                                                                                                                                                                      | Example                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| [PrototypePollutingAssignment.ql](PrototypePollutingAssignment.ql) | A strict check such as `key === '__proto__'` protects only a key that is always a string. An array key `['__proto__']` passes the check and then becomes `"__proto__"` when it is used as a key. | `dotty` 0.1.1, `@strikeentco/set` 1.0.1 |
| [PrototypePollutingFunction.ql](PrototypePollutingFunction.ql)     | A merge that writes `target[key] = clone(source[key])` still copies the source's properties. The clone helper usually lives in a dependency, which CodeQL does not scan.                         | `merge-deep` 3.0.2                      |

They were tuned only on the benchmark's development pairs. The held-out pairs are scanned once, at the end, so that the result is not tuned to them.

## Tests

Each folder in [test](test) holds code to scan and the results the query must give for it. Install CodeQL with `pnpm npm-hunter setup`, then:

```sh
pnpm test:queries
```

The stock queries are © GitHub, Inc., under the MIT License. See [NOTICE.md](NOTICE.md).
