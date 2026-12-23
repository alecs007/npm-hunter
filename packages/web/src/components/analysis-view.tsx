import type { Analysis, Warning } from '@npm-hunter/core/contract';
import { CircleAlert, LoaderCircle, TriangleAlert } from 'lucide-react';
import { FindingCard } from './finding-card';
import { Alert, AlertDescription, AlertTitle } from './ui/alert';

export function AnalysisView({ analysis }: { analysis: Analysis }) {
  const { package: pkg, engine } = analysis;
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight break-words">
        {pkg.name}
        <span className="text-muted-foreground font-normal">
          @{pkg.version}
        </span>
      </h1>
      <p className="text-muted-foreground mt-1 mb-6 text-sm">
        {pkg.license} license · CodeQL {engine.codeql} · queries{' '}
        {engine.queryPack}
      </p>
      <Result analysis={analysis} />
    </>
  );
}

function Result({ analysis }: { analysis: Analysis }) {
  const { status, error, warnings, findings, triage, decisions } = analysis;

  if (status === 'running') {
    return (
      <p
        role="status"
        className="text-muted-foreground flex items-center gap-2 text-sm"
      >
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Analysing the package. A small one takes about 12 seconds.
      </p>
    );
  }

  if (status === 'failed') {
    return (
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle>The analysis failed</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      {warnings.length > 0 && <Warnings warnings={warnings} />}
      <h2 className="mb-3 text-sm font-medium">
        {summary(findings.length, warnings.length > 0)}
      </h2>
      {findings.length === 0 && (
        <p className="text-muted-foreground text-sm">
          The queries matched nothing in the analysed code. That does not prove
          the package is safe.
        </p>
      )}
      <ul className="space-y-3">
        {findings.map((finding) => (
          <li key={finding.id}>
            <FindingCard
              analysisId={analysis.id}
              finding={finding}
              triage={triage.find(({ findingId }) => findingId === finding.id)}
              decision={decisions.find(
                ({ findingId }) => findingId === finding.id,
              )}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function summary(count: number, incomplete: boolean): string {
  if (count > 0)
    return `${count.toString()} ${count === 1 ? 'finding' : 'findings'}`;
  return incomplete
    ? 'Nothing found in the part that was analysed'
    : 'Nothing found';
}

function Warnings({ warnings }: { warnings: Warning[] }) {
  return (
    <Alert className="*:[svg]:text-warning mb-6">
      <TriangleAlert aria-hidden />
      <AlertTitle>Part of this package was not analysed</AlertTitle>
      <AlertDescription>
        <ul>
          {warnings.map(({ code, message }) => (
            <li key={`${code}:${message}`}>{message}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
