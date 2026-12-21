import type { Triage } from '@npm-hunter/core/contract';
import { Badge } from './ui/badge';

export function VerdictBadge({ triage }: { triage: Triage | undefined }) {
  if (!triage) return <Badge variant="outline">Not triaged</Badge>;
  if (triage.status === 'failed')
    return <Badge variant="outline">Triage failed</Badge>;
  switch (triage.verdict) {
    case 'likely-exploitable':
      return <Badge variant="destructive">Likely exploitable</Badge>;
    case 'uncertain':
      return <Badge variant="secondary">Uncertain</Badge>;
    case 'likely-safe':
      return <Badge variant="outline">Likely safe</Badge>;
  }
}

const failureReasons = {
  'model-unavailable': 'The local model could not be reached.',
  'invalid-output': 'The model gave an answer that could not be used.',
  timeout: 'The model took too long to answer.',
};

export function triageText(triage: Triage): string {
  return triage.status === 'ok'
    ? triage.rationale
    : `${failureReasons[triage.reason]} Review this finding without its help.`;
}
