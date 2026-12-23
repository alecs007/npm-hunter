import {
  describeRun,
  type SandboxResult,
  type SandboxRun,
} from '@npm-hunter/core/contract';
import {
  CircleCheck,
  CircleX,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { errorMessage } from '../api';
import { applyTemplate, SANDBOX_TEMPLATES } from './sandbox-templates';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';

export type SandboxActions = {
  /** Returns null while the sandbox is not set up. */
  load: () => Promise<string | null>;
  prepare: () => Promise<string>;
  save: (script: string) => Promise<void>;
  run: (script: string) => Promise<SandboxResult>;
};

type Props = { lastRun: SandboxRun | undefined; actions: SandboxActions };

export function SandboxPanel({ lastRun, actions }: Props) {
  // Undefined while loading.
  const [script, setScript] = useState<string | null>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [output, setOutput] = useState('');
  const [run, setRun] = useState(lastRun);

  const attempt = async (label: string, action: () => Promise<void>) => {
    setBusy(label);
    setError(undefined);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(undefined);
    }
  };

  // The page mounts this panel anew for every finding, so it loads only once.
  useEffect(() => {
    let stopped = false;
    actions.load().then(
      (loaded) => {
        if (!stopped) setScript(loaded);
      },
      (cause: unknown) => {
        if (!stopped) setError(errorMessage(cause));
      },
    );
    return () => {
      stopped = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-sm">
        Your script runs in a container without network access, and cannot
        change files on this computer.
      </p>
      {script === null && (
        <Button
          disabled={busy !== undefined}
          onClick={() =>
            void attempt('Setting up. The first time can take a minute…', () =>
              actions.prepare().then(setScript),
            )
          }
        >
          Set up the sandbox
        </Button>
      )}
      {typeof script === 'string' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground text-sm">
              Script. Write the attack where it says TODO, or start from a
              pattern:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SANDBOX_TEMPLATES.map((template) => (
                <Button
                  key={template.label}
                  type="button"
                  size="xs"
                  variant="outline"
                  title={template.hint}
                  onClick={() => {
                    const next = applyTemplate(script, template.snippet);
                    setScript(next);
                    actions.save(next).catch((cause: unknown) => {
                      setError(errorMessage(cause));
                    });
                  }}
                >
                  {template.label}
                </Button>
              ))}
            </div>
          </div>
          <Textarea
            className="font-mono"
            rows={12}
            spellCheck={false}
            value={script}
            onChange={(event) => {
              setScript(event.target.value);
            }}
            onBlur={() => {
              actions.save(script).catch((cause: unknown) => {
                setError(errorMessage(cause));
              });
            }}
          />
          <Button
            disabled={busy !== undefined}
            onClick={() =>
              void attempt('Running…', async () => {
                setOutput('');
                const result = await actions.run(script);
                setOutput(result.output);
                setRun(
                  result.analysis.runs.findLast(
                    (candidate) => candidate.findingId === lastRun?.findingId,
                  ) ?? result.analysis.runs.at(-1),
                );
              })
            }
          >
            Run in the sandbox
          </Button>
        </>
      )}
      {busy && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm break-words">
          {error}
        </p>
      )}
      {run && !busy && <RunResult run={run} />}
      {output && (
        <pre
          aria-label="Output of the script"
          className="bg-muted/50 max-h-80 overflow-auto rounded-lg border p-3 text-xs whitespace-pre-wrap"
        >
          {output}
        </pre>
      )}
    </div>
  );
}

function RunResult({ run }: { run: SandboxRun }) {
  const polluted = run.pollutedKeys.length > 0;
  const Icon = polluted
    ? CircleX
    : run.exitCode === 0
      ? CircleCheck
      : TriangleAlert;
  return (
    <p
      role="status"
      className={
        polluted
          ? 'text-accent flex items-start gap-2 text-sm font-medium'
          : 'flex items-start gap-2 text-sm'
      }
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {describeRun(run)}{' '}
        <span className="text-muted-foreground font-normal">
          Last run: {new Date(run.ranAt).toLocaleString()}
        </span>
      </span>
    </p>
  );
}
