import {
  describeRun,
  type SandboxResult,
  type SandboxRun,
} from '@npm-hunter/core/contract';
import { useEffect, useState } from 'react';
import { errorMessage } from '../api';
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
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">
              Script. Write the attack where it says TODO.
            </span>
            <Textarea
              className="font-mono"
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
          </label>
          <Button
            disabled={busy !== undefined}
            onClick={() =>
              void attempt('Running…', async () => {
                setOutput('');
                setOutput((await actions.run(script)).output);
              })
            }
          >
            Run in the sandbox
          </Button>
        </>
      )}
      {busy && (
        <p role="status" className="text-sm">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm break-words">
          {error}
        </p>
      )}
      {lastRun && !busy && (
        <p role="status" className="text-sm">
          <span className="font-medium">{describeRun(lastRun)}</span>{' '}
          <span className="text-muted-foreground">
            Last run: {new Date(lastRun.ranAt).toLocaleString()}
          </span>
        </p>
      )}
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
