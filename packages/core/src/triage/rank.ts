import type { Finding, Triage } from '../contract/index.js';

/** Findings the model was not asked about, or could not judge, sit with the uncertain ones. */
const ORDER = {
  'likely-exploitable': 0,
  uncertain: 1,
  none: 1,
  'likely-safe': 2,
};

/** Puts the findings most likely to be real first. It never removes one. */
export function rankFindings(findings: Finding[], triage: Triage[]): Finding[] {
  const rank = (finding: Finding) => {
    const verdict = triage.find(({ findingId }) => findingId === finding.id);
    return ORDER[verdict?.status === 'ok' ? verdict.verdict : 'none'];
  };
  return findings.toSorted((a, b) => rank(a) - rank(b));
}
