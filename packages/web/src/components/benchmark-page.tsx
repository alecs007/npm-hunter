import type {
  BenchmarkResults,
  BenchmarkStatus,
  QuerySet,
  Rate,
  VersionScore,
} from '@npm-hunter/core/contract';
import { useEffect, useState, type ReactNode } from 'react';
import { errorMessage, getBenchmark, runBenchmark } from '../api';
import { TriageBenchmark } from './triage-benchmark';
import { Button } from './ui/button';

const POLL_MS = 2000;
const QUERY_SETS: { queries: QuerySet; label: string }[] = [
  { queries: 'stock', label: "GitHub's queries" },
  { queries: 'custom', label: "npm-hunter's queries" },
];

export function BenchmarkPage() {
  const [status, setStatus] = useState<BenchmarkStatus>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    load(setStatus, setError);
  }, []);

  // Loads again every few seconds while a run goes on.
  useEffect(() => {
    if (status?.run?.state !== 'running') return;
    const timer = setTimeout(() => {
      load(setStatus, setError);
    }, POLL_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [status]);

  const start = (queries: QuerySet) => {
    setError(undefined);
    runBenchmark(queries).then(setStatus, (cause: unknown) => {
      setError(errorMessage(cause));
    });
  };

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="text-destructive text-sm break-words">
          {error}
        </p>
      )}
      {status && <BenchmarkView status={status} onRun={start} />}
      <TriageBenchmark />
    </div>
  );
}

function load(
  onStatus: (status: BenchmarkStatus) => void,
  onError: (message: string) => void,
) {
  getBenchmark().then(onStatus, (cause: unknown) => {
    onError(errorMessage(cause));
  });
}

type Props = {
  status: BenchmarkStatus;
  onRun: (queries: QuerySet) => void;
};

export function BenchmarkView({ status, onRun }: Props) {
  const { saved, heldOut, run } = status;
  const running = run?.state === 'running';
  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Benchmark</h1>
        <p className="text-muted-foreground text-sm">
          How often each set of queries finds a known bug. Every pair is a
          vulnerable version of a package and the version that fixed it. These
          are the development pairs, which npm-hunter&apos;s queries were tuned
          on, so their scores are higher than on new packages.
        </p>
      </section>

      <section className="space-y-3">
        <SummaryTable
          results={saved}
          action={(queries) => (
            <Button
              size="sm"
              variant="outline"
              disabled={running}
              onClick={() => {
                onRun(queries);
              }}
            >
              {saved[queries] ? 'Run again' : 'Run'}
            </Button>
          )}
        />
        <p className="text-muted-foreground text-xs">
          A run takes about 10 minutes, and analyses wait until it finishes.
          Ranges are 95% confidence intervals. Elsewhere counts findings outside
          the fixed code, which nobody has checked. A fixed version that a later
          advisory still lists as vulnerable counts neither as quiet nor as a
          false alarm.
        </p>
      </section>

      {run && <RunProgress run={run} />}

      <PairTable title="Pairs" stock={saved.stock} custom={saved.custom} />

      {(heldOut.stock ?? heldOut.custom) && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold tracking-tight">
            Held-out pairs
          </h2>
          <p className="text-muted-foreground text-sm">
            Pairs that nothing was tuned on, scored once with pnpm bench
            held-out after the queries and prompts were frozen. These scores are
            the fair measure of how npm-hunter does on new packages.
          </p>
          <SummaryTable results={heldOut} />
          <PairTable
            title="Held-out pairs, one by one"
            stock={heldOut.stock}
            custom={heldOut.custom}
          />
        </section>
      )}
    </div>
  );
}

function SummaryTable({
  results,
  action,
}: {
  results: BenchmarkStatus['saved'];
  action?: (queries: QuerySet) => ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-muted-foreground text-left">
          <tr>
            <th className="py-2 pr-4 font-normal">Queries</th>
            <th className="py-2 pr-4 font-normal">Bugs found</th>
            <th className="py-2 pr-4 font-normal">Fixed versions quiet</th>
            <th className="py-2 pr-4 font-normal">Precision</th>
            <th className="py-2 pr-4 font-normal">Elsewhere</th>
            {action && <th />}
          </tr>
        </thead>
        <tbody className="divide-y border-t">
          {QUERY_SETS.map(({ queries, label }) => {
            const summary = results[queries]?.summary;
            return (
              <tr key={queries}>
                <th className="py-2 pr-4 text-left font-medium">{label}</th>
                <td className="py-2 pr-4">
                  <RateCell rate={summary?.recall} />
                </td>
                <td className="py-2 pr-4">
                  <RateCell rate={summary?.patchedQuiet} />
                </td>
                <td className="py-2 pr-4">
                  <RateCell rate={summary?.precision} />
                </td>
                <td className="py-2 pr-4">
                  {summary?.elsewhere.toString() ?? '–'}
                </td>
                {action && (
                  <td className="py-2 text-right">{action(queries)}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RateCell({ rate }: { rate: Rate | null | undefined }) {
  if (!rate) return <>–</>;
  const percent = (share: number) => `${Math.round(share * 100).toString()}%`;
  return (
    <>
      {rate.count} of {rate.total} ({percent(rate.count / rate.total)})
      <span className="text-muted-foreground block text-xs">
        {percent(rate.low)}–{percent(rate.high)}
      </span>
    </>
  );
}

function RunProgress({ run }: { run: NonNullable<BenchmarkStatus['run']> }) {
  const label = QUERY_SETS.find(
    ({ queries }) => queries === run.queries,
  )?.label;
  const pairs = `${run.lines.length.toString()} ${run.lines.length === 1 ? 'pair' : 'pairs'}`;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium">Last run: {label}</h2>
      <p role="status" className="text-sm">
        {run.state === 'running' && `Running… ${pairs} done`}
        {run.state === 'done' &&
          `Finished, ${pairs}. The scores above are new.`}
      </p>
      {run.error && (
        <p role="alert" className="text-destructive text-sm break-words">
          The run failed: {run.error}
        </p>
      )}
      {run.lines.length > 0 && (
        <pre className="bg-muted/50 overflow-x-auto rounded-lg border p-3 text-xs">
          {run.lines.join('\n')}
        </pre>
      )}
    </section>
  );
}

function PairTable({
  title,
  stock,
  custom,
}: {
  title: string;
  stock: BenchmarkResults | null;
  custom: BenchmarkResults | null;
}) {
  const names = [
    ...new Set(
      [...(custom?.pairs ?? []), ...(stock?.pairs ?? [])].map(
        (pair) => pair.package,
      ),
    ),
  ];
  const excluded = custom?.excluded ?? stock?.excluded ?? [];
  if (names.length === 0) return null;
  const find = (results: BenchmarkResults | null, name: string) =>
    results?.pairs.find((pair) => pair.package === name);
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-left">
            <tr>
              <th className="py-2 pr-4 font-normal">Package</th>
              <th className="py-2 pr-4 font-normal">Advisory</th>
              {QUERY_SETS.map(({ queries, label }) => (
                <th key={queries} className="py-2 pr-4 font-normal">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y border-t">
            {names.map((name) => {
              const pair = find(custom, name) ?? find(stock, name);
              return (
                <tr key={name}>
                  <td className="py-2 pr-4 break-all">
                    <span className="font-medium">{name}</span>
                    {pair?.patchedStillAffectedBy.map((advisory) => (
                      <span
                        key={advisory}
                        className="text-muted-foreground block text-xs"
                      >
                        Fix incomplete: <AdvisoryLink advisory={advisory} />
                      </span>
                    ))}
                  </td>
                  <td className="py-2 pr-4">
                    {pair && <AdvisoryLink advisory={pair.advisory} />}
                  </td>
                  {[stock, custom].map((results, index) => {
                    const scored = find(results, name);
                    return (
                      <td key={index} className="py-2 pr-4">
                        {scored
                          ? `${found(scored.vulnerable)}, ${quiet(scored.patched)}`
                          : '–'}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {excluded.length > 0 && (
        <p className="text-muted-foreground text-xs">
          Not scored:{' '}
          {excluded
            .map(({ package: name, reason }) => `${name} (${reason})`)
            .join(', ')}
          .
        </p>
      )}
    </section>
  );
}

function AdvisoryLink({ advisory }: { advisory: string }) {
  return (
    <a
      href={`https://github.com/advisories/${encodeURIComponent(advisory)}`}
      target="_blank"
      rel="noreferrer"
      className="underline"
    >
      {advisory}
    </a>
  );
}

function found(score: VersionScore): string {
  if (score.status !== 'done') return 'failed';
  return score.flagged ? 'found' : 'missed';
}

function quiet(score: VersionScore): string {
  if (score.status !== 'done') return 'failed';
  return score.flagged ? 'still flagged' : 'quiet';
}
