import type { AnalysisSummary, CodeqlStatus } from '@npm-hunter/core/contract';
import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  errorMessage,
  getCodeqlStatus,
  listAnalyses,
  startAnalysis,
} from '../api';
import { analysisLink, guideLink } from '../routes';
import { CodeqlSetup } from './codeql-setup';
import { Pipeline } from './pipeline';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

export function HomePage() {
  const [codeql, setCodeql] = useState<CodeqlStatus>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    getCodeqlStatus().then(setCodeql, (cause: unknown) => {
      setError(errorMessage(cause));
    });
  }, []);

  return (
    <div className="space-y-12">
      <section className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Find prototype pollution in an npm package, and report it privately
        </h1>
        <p className="text-muted-foreground max-w-2xl">
          Give npm-hunter one package. It points to code that may let outside
          input change every object in a program. You check each case yourself.{' '}
          <a href={guideLink} className="underline underline-offset-4">
            See how it works
          </a>
        </p>
      </section>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {codeql?.state === 'ready' && <StartForm />}
      {codeql && codeql.state !== 'ready' && (
        <CodeqlSetup status={codeql} onChange={setCodeql} />
      )}
      <RecentAnalyses />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">From a name to a report</h2>
        <Pipeline />
      </section>
    </div>
  );
}

function StartForm() {
  const [input, setInput] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setStarting(true);
    setError(undefined);
    try {
      const { id } = await startAnalysis(input.trim());
      window.location.hash = analysisLink(id);
    } catch (cause) {
      setError(errorMessage(cause));
      setStarting(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="bg-card rounded-xl border p-5 shadow-xs"
    >
      <h2 className="text-lg font-semibold">Analyse a package</h2>
      <label
        htmlFor="package"
        className="text-muted-foreground mt-1 block text-sm"
      >
        One npm package with its exact version, such as dset@2.0.0
      </label>
      <div className="mt-4 flex gap-2">
        <input
          id="package"
          className="focus-visible:border-ring focus-visible:ring-ring/50 h-9 min-w-0 flex-1 rounded-lg border bg-transparent px-3 font-mono text-sm outline-none focus-visible:ring-3"
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
          }}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          required
        />
        <Button type="submit" size="lg" disabled={starting}>
          {starting ? 'Checking…' : 'Analyse'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive mt-3 text-sm break-words">
          {error}
        </p>
      )}
    </form>
  );
}

function RecentAnalyses() {
  const [analyses, setAnalyses] = useState<AnalysisSummary[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    listAnalyses().then(setAnalyses, (cause: unknown) => {
      setError(errorMessage(cause));
    });
  }, []);

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Earlier analyses</h2>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {analyses?.length === 0 && (
        <p className="text-muted-foreground rounded-xl border border-dashed p-5 text-sm">
          None yet. Enter a package above to start.
        </p>
      )}
      {analyses && analyses.length > 0 && (
        <ul className="bg-card divide-y overflow-hidden rounded-xl border">
          {analyses.map((analysis) => (
            <li key={analysis.id}>
              <a
                href={analysisLink(analysis.id)}
                className="hover:bg-muted/60 flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors"
              >
                <span className="font-medium break-all">
                  {analysis.name}@{analysis.version}
                </span>
                <Badge
                  variant={
                    analysis.status === 'failed'
                      ? 'destructive'
                      : analysis.findingCount > 0
                        ? 'secondary'
                        : 'outline'
                  }
                >
                  {outcome(analysis)}
                </Badge>
                <time
                  dateTime={analysis.startedAt}
                  className="text-muted-foreground ml-auto text-xs"
                >
                  {new Date(analysis.startedAt).toLocaleString()}
                </time>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function outcome({
  status,
  findingCount,
  incomplete,
}: AnalysisSummary): string {
  if (status === 'running') return 'Running';
  if (status === 'failed') return 'Failed';
  const count = `${findingCount.toString()} ${findingCount === 1 ? 'finding' : 'findings'}`;
  return incomplete ? `${count}, partly analysed` : count;
}
