import type { Decision, Finding, Triage } from '@npm-hunter/core/contract';
import { CodeSnippet } from './code-snippet';
import { Badge } from './ui/badge';
import { triageText, VerdictBadge } from './verdict-badge';
import { findingLink } from '../routes';

type Props = {
  analysisId: string;
  finding: Finding;
  triage: Triage | undefined;
  decision: Decision | undefined;
};

export function FindingCard({ analysisId, finding, triage, decision }: Props) {
  const { sink, matches, copies } = finding;
  return (
    <article className="bg-card hover:border-ring/60 rounded-lg border transition-colors">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
        <h3 className="mr-auto font-mono text-sm font-medium break-all">
          <a
            href={findingLink(analysisId, finding.id)}
            className="underline underline-offset-4"
          >
            {sink.file}:{sink.startLine}
          </a>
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
          {triageText(triage)}
        </p>
      )}
      <div className="mt-3 border-y">
        <CodeSnippet location={sink} />
      </div>
      <p className="text-muted-foreground px-4 py-2 text-xs break-words">
        {matches.map((match) => match.ruleId).join(', ')}
        {copies.length > 0 &&
          ` · same code in ${copies.map((copy) => copy.file).join(', ')}`}
      </p>
    </article>
  );
}
