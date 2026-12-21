# 0001: CodeQL as the detection engine

Status: accepted, 2026-12-21

## Question

Can CodeQL tell a vulnerable npm package from its fixed version when both contain a key guard?

## Setup

CodeQL 2.27.7 with `codeql/javascript-queries` 2.5.2, running the stock `Security/CWE-915` queries on published tarballs. No package code was executed and no dependencies were installed.

## Results

| Package          | Advisory       | State                                      | Stock  | Modified queries |
| ---------------- | -------------- | ------------------------------------------ | ------ | ---------------- |
| dset 2.0.0       | CVE-2020-28277 | Vulnerable, no guard                       | Found  | Not run          |
| dset 3.1.2       | CVE-2024-21529 | Vulnerable, guard bypassed with array keys | Missed | Found            |
| dset 3.1.4       | CVE-2024-21529 | Fixed                                      | Quiet  | Quiet            |
| merge-deep 3.0.2 | CVE-2021-26707 | Vulnerable, guard only covers `__proto__`  | Missed | Found            |
| merge-deep 3.0.3 | CVE-2021-26707 | Fixed                                      | Quiet  | Quiet            |

The two misses have different causes:

- **merge-deep:** the value passes through `clone()` from the `clone-deep` dependency. Its code is not present, so data flow stops there. Stock CodeQL misses it even with the guard deleted. With the `clone(oldVal)` call removed, it flags the partial guard and accepts the full one.
- **dset:** stock CodeQL trusts `key === '__proto__'` for any value. `['__proto__']` passes that check and later becomes the string `__proto__`.

Two throwaway changes separated both pairs: a flow step through known clone helpers, and trusting a strict comparison only when the key is known to be a string.

## Decision

Use CodeQL. Both misses could be fixed with small changes to the stock queries.

This shows feasibility, not accuracy. The changes were written for these two pairs, so the benchmark must measure whether they generalise.

## Consequences

- The first custom queries target clone helpers and type-confusable guards. Stock queries already handle partial guards.
- One bug can produce several results. dset 2.0.0 yields four: two rules, each on the `.js` and `.mjs` builds. Findings need merging, or review counts will be inflated.
- SARIF does not name the exported function behind a finding.
- `.min.js` files are skipped. `.mjs` files and `exports` subpaths are analysed.
- CodeQL also skips any file it considers minified, and its list of successfully extracted files still includes them. In a test, a known bug was missed this way in files averaging more than 200 characters per line. Only the extraction log shows it, so npm-hunter reads that log and warns.
- Analysis took about 12 seconds for a small package. Compiling the two modified queries took nearly 3 minutes, so compiled queries must be cached, including in CI.
- An advisory's fixed version is not always fixed. dset 2.0.1 is listed as the patch for CVE-2020-28277 but contains no key check, and stock CodeQL still flags it. Patches must be checked by hand before entering the benchmark.
