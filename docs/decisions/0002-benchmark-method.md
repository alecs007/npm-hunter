# 0002: How detection is measured

Status: accepted, 2026-12-21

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

- **Development:** 12 accepted pairs out of 18 candidates. `merge-deep`, `dset` and `set-in` come first, because CodeQL had already been run on them.
- **Held-out:** 18 accepted pairs out of the next 27 candidates.

## Labelling

A person reads each fix, marks the vulnerable write in both versions, and rejects pairs whose fix is incomplete. The language model never labels. Pairs are labelled in order, and the corpus file is refused if one is skipped.

Held-out pairs are labelled only after the custom queries are finished. Their fixes therefore cannot influence the queries. Detection runs on them once, after all of them are labelled.

## Scoring

- **Recall:** the share of vulnerable versions with a finding at a labelled write.
- **Patched-quiet rate:** the share of patched versions without a finding at the labelled write. Read it together with recall, because a tool that finds nothing scores 100%.
- **Precision:** computed from these two only, and reported as precision on these pairs. It says nothing about precision on arbitrary packages.
- Findings elsewhere in a package are counted separately as unlabelled, because nobody checked them.

A scan that fails counts as a miss on a vulnerable version, and is not counted as quiet on a patched one.

Rates are published with 95% confidence intervals, using the Wilson score. Published results contain only the number of unlabelled findings, not their location, because one of them could be a vulnerability that nobody has reported.

## Limits

- Small, readable fixes are easier to label and probably easier to detect, so results may not carry over to large rewrites or bundled packages.
- 18 pairs give wide intervals. 14 hits would mean 78% recall, with an interval of about 55% to 91%.
- The stock queries, and the language model used for triage, may have been developed with some of these advisories in view.
