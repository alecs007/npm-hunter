import type { AnalysisSummary, CodeqlStatus } from '@npm-hunter/core/contract';
import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  errorMessage,
  getCodeqlStatus,
  listAnalyses,
  startAnalysis,
} from '../api';
import { analysisLink } from '../routes';
import { CodeqlSetup } from './codeql-setup';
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
    <div className="space-y-10">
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
    <form onSubmit={(event) => void submit(event)}>
      <h1 className="text-2xl font-semibold tracking-tight">
        Analyse a package
      </h1>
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
      <h2 className="mb-3 text-sm font-medium">Earlier analyses</h2>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {analyses?.length === 0 && (
        <p className="text-muted-foreground text-sm">None yet.</p>
      )}
      {analyses && analyses.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {analyses.map((analysis) => (
            <li key={analysis.id}>
              <a
                href={analysisLink(analysis.id)}
                className="hover:bg-muted/50 flex flex-wrap items-baseline gap-x-4 px-4 py-3 text-sm"
              >
                <span className="font-medium break-all">
                  {analysis.name}@{analysis.version}
                </span>
                <span className="text-muted-foreground">
                  {outcome(analysis)}
                </span>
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
