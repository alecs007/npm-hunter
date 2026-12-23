import {
  promptVersionSchema,
  type Outcome,
  type PromptVersion,
  type TriageBenchmarkInput,
  type TriageBenchmarkStatus,
  type TriageResults,
  type Truth,
} from '@npm-hunter/core/contract';
import { useEffect, useState } from 'react';
import { errorMessage, getTriageBenchmark, runTriageBenchmark } from '../api';
import { Button } from './ui/button';

const POLL_MS = 2000;
const COLUMNS: { truth: Truth; label: string }[] = [
  { truth: 'real', label: 'Real bugs' },
  { truth: 'false-alarm', label: 'False alarms' },
  { truth: 'unknown', label: 'Unchecked' },
];
const OUTCOMES: { outcome: Outcome; label: string }[] = [
  { outcome: 'likely-exploitable', label: 'likely exploitable' },
  { outcome: 'uncertain', label: 'uncertain' },
  { outcome: 'likely-safe', label: 'likely safe' },
  { outcome: 'failed', label: 'failed' },
  { outcome: 'not-triaged', label: 'not triaged' },
];
const SELECT =
  'border-input bg-background block w-full rounded-md border px-3 py-2 text-sm';

export function TriageBenchmark() {
  const [status, setStatus] = useState<TriageBenchmarkStatus>();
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

  const start = (input: TriageBenchmarkInput) => {
    setError(undefined);
    runTriageBenchmark(input).then(setStatus, (cause: unknown) => {
      setError(errorMessage(cause));
    });
  };

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-destructive text-sm break-words">
          {error}
        </p>
      )}
      {status && <TriageBenchmarkView status={status} onRun={start} />}
    </div>
  );
}

function load(
  onStatus: (status: TriageBenchmarkStatus) => void,
  onError: (message: string) => void,
) {
  getTriageBenchmark().then(onStatus, (cause: unknown) => {
    onError(errorMessage(cause));
  });
}

type Props = {
  status: TriageBenchmarkStatus;
  onRun: (input: TriageBenchmarkInput) => void;
};

export function TriageBenchmarkView({ status, onRun }: Props) {
  const { saved, heldOut, models, run } = status;
  const [model, setModel] = useState(models[0] ?? '');
  const [promptVersion, setPromptVersion] = useState<PromptVersion>(
    promptVersionSchema.options.at(-1) ?? 'triage/v1',
  );
  const running = run?.state === 'running';
  const chosen = models.includes(model) ? model : (models[0] ?? '');
  return (
    <section className="space-y-4">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight">Triage</h2>
        <p className="text-muted-foreground text-sm">
          How a local model judges the findings of npm-hunter&apos;s queries on
          these pairs. A real bug lies in code that a fix changed, and a false
          alarm in code that a complete fix made safe. Nobody checked the other
          findings. The prompts were written after reading answers on these
          findings, so their scores are higher than on new packages.
        </p>
      </div>

      {saved.length > 0 && <TriageTable runs={saved} />}

      {heldOut.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Held-out pairs</h3>
          <p className="text-muted-foreground text-xs">
            The findings of the held-out pairs, judged once. Neither the model
            nor the prompt was chosen with them, so this is the fair measure.
          </p>
          <TriageTable runs={heldOut} />
        </div>
      )}

      {models.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Ollama is not running, or has no models. Start it with ollama serve,
          then download one with ollama pull qwen2.5-coder:7b.
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">Model</span>
            <select
              className={SELECT}
              value={chosen}
              onChange={(event) => {
                setModel(event.target.value);
              }}
            >
              {models.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">Prompt</span>
            <select
              className={SELECT}
              value={promptVersion}
              onChange={(event) => {
                setPromptVersion(promptVersionSchema.parse(event.target.value));
              }}
            >
              {promptVersionSchema.options.map((version) => (
                <option key={version}>{version}</option>
              ))}
            </select>
          </label>
          <Button
            variant="outline"
            disabled={running}
            onClick={() => {
              onRun({ model: chosen, promptVersion });
            }}
          >
            Run
          </Button>
        </div>
      )}
      <p className="text-muted-foreground text-xs">
        A run reads the findings that the last run of npm-hunter&apos;s queries
        saved. It takes about a minute, or seconds when the model has answered
        before.
      </p>

      {run && <TriageProgress run={run} />}
    </section>
  );
}

function TriageTable({ runs }: { runs: TriageResults[] }) {
  const total = (truth: Truth) =>
    Object.values(runs[0]?.summary.answers[truth] ?? {}).reduce(
      (sum, count) => sum + count,
      0,
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-muted-foreground text-left">
          <tr>
            <th className="py-2 pr-4 font-normal">Model, prompt</th>
            {COLUMNS.map(({ truth, label }) => (
              <th key={truth} className="py-2 pr-4 font-normal">
                {label} ({total(truth)})
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y border-t">
          {runs.map((results) => (
            <tr key={`${results.model.name} ${results.promptVersion}`}>
              <th className="py-2 pr-4 text-left font-medium">
                {results.model.name}, {results.promptVersion}
              </th>
              {COLUMNS.map(({ truth }) => (
                <td key={truth} className="py-2 pr-4">
                  {answers(results, truth)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function answers(results: TriageResults, truth: Truth): string {
  const counts = results.summary.answers[truth];
  return (
    OUTCOMES.filter(({ outcome }) => counts[outcome] > 0)
      .map(({ outcome, label }) => `${counts[outcome].toString()} ${label}`)
      .join(', ') || '–'
  );
}

function TriageProgress({
  run,
}: {
  run: NonNullable<TriageBenchmarkStatus['run']>;
}) {
  const versions = `${run.lines.length.toString()} ${run.lines.length === 1 ? 'version' : 'versions'}`;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">
        Last run: {run.model}, {run.promptVersion}
      </h3>
      <p role="status" className="text-sm">
        {run.state === 'running' && `Running… ${versions} done`}
        {run.state === 'done' && `Finished, ${versions}. The table is new.`}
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
    </div>
  );
}
