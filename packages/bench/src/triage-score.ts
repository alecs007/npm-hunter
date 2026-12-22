import type {
  Finding,
  Outcome,
  Triage,
  TriageSummary,
  Truth,
} from '@npm-hunter/core/contract';
import type { Region } from './fixed-code.js';
import { isInside } from './score.js';

export type JudgedFinding = { truth: Truth; outcome: Outcome };

/**
 * Labels the findings of a version. One inside the fixed code is real in a vulnerable
 * version, and a false alarm in a version whose fix is complete.
 */
export function judge(
  findings: Finding[],
  triage: Triage[],
  fixed: Region[],
  inside: Truth,
): Map<string, JudgedFinding> {
  return new Map(
    findings.map((finding) => {
      const answer = triage.find(({ findingId }) => findingId === finding.id);
      const truth = fixed.some((region) => isInside(finding, region))
        ? inside
        : 'unknown';
      const outcome: Outcome = !answer
        ? 'not-triaged'
        : answer.status === 'ok'
          ? answer.verdict
          : 'failed';
      return [finding.id, { truth, outcome }];
    }),
  );
}

export function summarizeTriage(
  versions: { found: JudgedFinding[]; ranked: JudgedFinding[] }[],
): TriageSummary {
  const count = () => ({
    'likely-exploitable': 0,
    uncertain: 0,
    'likely-safe': 0,
    failed: 0,
    'not-triaged': 0,
  });
  const answers = { real: count(), 'false-alarm': count(), unknown: count() };
  const review = { versions: 0, foundOrder: 0, rankedOrder: 0 };
  for (const { found, ranked } of versions) {
    for (const { truth, outcome } of found) answers[truth][outcome]++;
    const first = (list: JudgedFinding[]) =>
      list.findIndex(({ truth }) => truth === 'real') + 1;
    if (first(found) === 0) continue;
    review.versions++;
    review.foundOrder += first(found);
    review.rankedOrder += first(ranked);
  }
  return { answers, review };
}
