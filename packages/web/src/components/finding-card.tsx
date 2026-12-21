import type { Decision, Finding, Triage } from '@npm-hunter/core/contract';
import { CodeSnippet } from './code-snippet';
import { Badge } from './ui/badge';

type Props = {
  finding: Finding;
  triage: Triage | undefined;
  decision: Decision | undefined;
};

const failureReasons = {
  'model-unavailable': 'The local model could not be reached.',
  'invalid-output': 'The model gave an answer that could not be used.',
  timeout: 'The model took too long to answer.',
};

export function FindingCard({ finding, triage, decision }: Props) {
  const { sink, matches, copies } = finding;
  return (
    <article className="bg-card rounded-lg border">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
        <h3 className="mr-auto font-mono text-sm font-medium break-all">
          {sink.file}:{sink.startLine}
        </h3>
        <VerdictBadge triage={triage} />
        {decision && (
          <Badge>
            {decision.outcome === 'confirmed'
              ? 'You confirmed'
              : 'You rejected'}
          </Badge>
        )}
      </div>
      {triage && (
        <p className="text-muted-foreground px-4 pt-2 text-sm">
          {triage.status === 'ok'
            ? triage.rationale
            : `${failureReasons[triage.reason]} Review this finding without its help.`}
        </p>
      )}
      <CodeSnippet location={sink} />
      <p className="text-muted-foreground px-4 py-2 text-xs break-words">
        {matches.map((match) => match.ruleId).join(', ')}
        {copies.length > 0 &&
          ` · same code in ${copies.map((copy) => copy.file).join(', ')}`}
      </p>
    </article>
  );
}

function VerdictBadge({ triage }: { triage: Triage | undefined }) {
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
