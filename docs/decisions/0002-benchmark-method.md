# 0002: How detection is measured

Status: accepted, 2026-12-21. Changed on 2026-12-22: the bug is located automatically instead of by a person.

## Question

How do we measure whether custom CodeQL queries find more prototype pollution than the stock ones, without fooling ourselves?

## Selecting pairs

A pair is the last vulnerable version of a package and its first fixed version. Candidates come from the reviewed npm advisories for CWE-1321 in the GitHub Advisory Database, as of 2026-12-21.

| Rule                                                                                     | Left |
| ---------------------------------------------------------------------------------------- | ---- |
| Reviewed advisories                                                                      | 584  |
| Not withdrawn, one package, one version range, a fixed version and one linked fix commit | 240  |
| Both versions are on npm                                                                 | 236  |
| One pair per package and repository                                                      | 194  |
| Passes npm-hunter's intake, has its repository on GitHub, and has a small, readable fix  | 144  |

A fix is small if it changes at most 3 source files and 80 lines. It is readable if it changes published code that is not minified.

Candidates are ordered by the SHA-256 of their advisory ID, so nobody chooses them. No detection result was used.

- **Development:** the first 18 candidates. `merge-deep`, `dset` and `set-in` come first, because CodeQL had already been run on them. Queries may be tuned on these.
- **Held-out:** the next 27 candidates, used once for the final result.

## Finding the bug automatically

Each pair contains the maintainer's own fix. The code that the fix changed shows where the bug was, so no person and no language model labels the pairs.

1. Compare the readable code of both versions, ignoring tests, minified files and changes in spacing.
2. Take each function that contains a changed line.
3. Add each function that directly uses a function or variable that changed, such as a helper that checks keys or a list of forbidden keys. Only code where that name is visible counts.
4. Lines added between two functions change neither of them.

The result is a set of regions in each version. A pair is scored only if:

- the vulnerable regions contain a write with a computed key, such as `target[key] = value`. Otherwise the advisory is probably about code that reads polluted properties, which is a different problem.
- the vulnerable regions have at most 500 lines. More means that the release changed much more than the fix, for example by rebuilding a bundled library.

These rules were adjusted while looking at the development pairs only, and were fixed before any held-out pair was examined. Whether a pair qualifies is decided before detection runs on it.

## Scoring

- **Recall:** the share of vulnerable versions with a finding inside the regions of the fix.
- **Patched-quiet rate:** the share of patched versions without a finding inside the regions of the fix. Read it together with recall, because a tool that finds nothing scores 100%.
- **Precision:** computed from these two only, and reported as precision on these pairs. It says nothing about precision on arbitrary packages.
- Findings elsewhere in a package are counted separately, because nobody checked them.

A scan that fails counts as a miss on a vulnerable version, and is not counted as quiet on a patched one.

Some fixes are incomplete. On 2026-12-22, six patched versions in the corpus (three development, three held-out) were still listed as vulnerable by a later prototype pollution advisory (CWE-1321) in the GitHub Advisory Database. The corpus records those advisories for each pair. A finding in such a version may be correct, so these versions count neither as quiet nor as false alarms. They are reported separately, as the number still flagged.

Rates are published with 95% confidence intervals, using the Wilson score. Published results contain only the number of findings elsewhere, not their location, because one of them could be a vulnerability that nobody has reported.

## Limits

- Small, readable fixes are probably easier to detect, so results may not carry over to large rewrites or bundled packages.
- A region can contain more than the vulnerable write. A finding in it may therefore be about other code, which makes recall look slightly better than it is.
- A fix can be incomplete without an advisory saying so. A finding that remains in such a patched version still counts against the tool.
- About 20 pairs per split give wide intervals. 14 hits out of 18 would mean 78% recall, with an interval of about 55% to 91%.
- The stock queries, and the language model used for triage, may have been developed with some of these advisories in view.
