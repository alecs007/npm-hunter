import type { Triage } from '@npm-hunter/core/contract';
import { CircleAlert, CircleHelp, ShieldCheck, ShieldX } from 'lucide-react';
import { Badge } from './ui/badge';

const VERDICTS = {
  'likely-exploitable': {
    label: 'Likely exploitable',
    variant: 'destructive' as const,
    icon: ShieldX,
  },
  uncertain: {
    label: 'Uncertain',
    variant: 'secondary' as const,
    icon: CircleHelp,
  },
  'likely-safe': {
    label: 'Likely safe',
    variant: 'outline' as const,
    icon: ShieldCheck,
  },
};

export function VerdictBadge({ triage }: { triage: Triage | undefined }) {
  if (!triage) return <Badge variant="outline">Not triaged</Badge>;
  if (triage.status === 'failed') {
    return (
      <Badge variant="outline">
        <CircleAlert aria-hidden /> Triage failed
      </Badge>
    );
  }
  const { label, variant, icon: Icon } = VERDICTS[triage.verdict];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden /> {label}
    </Badge>
  );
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
