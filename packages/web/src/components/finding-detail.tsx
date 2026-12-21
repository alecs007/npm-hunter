import {
  isReproduced,
  type Analysis,
  type DecisionInput,
  type Finding,
} from '@npm-hunter/core/contract';
import { analysisLink } from '../routes';
import type { ReactNode } from 'react';
import { CodePath } from './code-path';
import { CodeSnippet } from './code-snippet';
import { DecisionForm } from './decision-form';
import { triageText, VerdictBadge } from './verdict-badge';

type Props = {
  analysis: Analysis;
  finding: Finding;
  onDecide: (decision: DecisionInput) => Promise<void>;
};

export function FindingDetail({ analysis, finding, onDecide }: Props) {
  const { sink, copies, matches } = finding;
  const triage = analysis.triage.find(
    ({ findingId }) => findingId === finding.id,
  );
  return (
    <article className="space-y-8">
      <header>
        <a
          href={analysisLink(analysis.id)}
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          ← {analysis.package.name}@{analysis.package.version}
        </a>
        <h1 className="mt-2 font-mono text-xl font-semibold break-all">
          {sink.file}:{sink.startLine}
        </h1>
        {copies.length > 0 && (
          <p className="text-muted-foreground mt-1 text-sm break-words">
            Same code in{' '}
            {copies
              .map((copy) => `${copy.file}:${copy.startLine.toString()}`)
              .join(', ')}
          </p>
        )}
        <div className="mt-4 overflow-hidden rounded-lg border">
          <CodeSnippet location={sink} />
        </div>
      </header>

      <Section title="What the model thinks">
        <VerdictBadge triage={triage} />
        {triage && <p className="mt-2 text-sm">{triageText(triage)}</p>}
        {triage?.status === 'ok' && (
          <p className="text-muted-foreground mt-2 text-xs">
            {triage.provenance.model} · prompt {triage.provenance.promptVersion}{' '}
            · can be wrong, so check the path below
          </p>
        )}
      </Section>

      {matches.map((match, index) => (
        <Section key={index} title="How the value gets there">
          <p className="text-muted-foreground mb-3 text-sm break-words">
            {match.message} <span className="text-xs">({match.ruleId})</span>
          </p>
          <CodePath path={match.path} />
        </Section>
      ))}

      <Section title="Your decision">
        <DecisionForm
          reproduced={isReproduced(analysis.runs, finding.id)}
          decision={analysis.decisions.find(
            ({ findingId }) => findingId === finding.id,
          )}
          onDecide={onDecide}
        />
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-medium">{title}</h2>
      {children}
    </section>
  );
}
