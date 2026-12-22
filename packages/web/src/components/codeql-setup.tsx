import type { CodeqlStatus } from '@npm-hunter/core/contract';
import { useEffect, useState } from 'react';
import {
  errorMessage,
  getCodeqlStatus,
  installCodeql,
  loadCodeqlTerms,
} from '../api';
import { Button } from './ui/button';

type Props = {
  status: Exclude<CodeqlStatus, { state: 'ready' }>;
  onChange: (status: CodeqlStatus) => void;
};

/** Installs CodeQL once the user has read and accepted its terms. */
export function CodeqlSetup({ status, onChange }: Props) {
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">Set up CodeQL</h1>
      <p className="text-muted-foreground text-sm">
        npm-hunter finds bugs with GitHub&apos;s CodeQL. You install it once,
        after you have read and accepted its terms.
      </p>
      {status.state === 'installing' ? (
        <Installing status={status} onChange={onChange} />
      ) : (
        <Terms status={status} onChange={onChange} />
      )}
    </section>
  );
}

function Terms({
  status,
  onChange,
}: {
  status: Extract<CodeqlStatus, { state: 'missing' }>;
  onChange: Props['onChange'];
}) {
  const [terms, setTerms] = useState<string>();
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const { url, directory, size } = status.download;
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">From</dt>
        <dd className="break-all">{url}</dd>
        <dt className="text-muted-foreground">To</dt>
        <dd className="break-all">{directory}</dd>
        <dt className="text-muted-foreground">Size</dt>
        <dd>{size}</dd>
      </dl>
      {status.error && (
        <p role="alert" className="text-destructive text-sm break-words">
          The last attempt failed: {status.error}
        </p>
      )}
      {terms === undefined ? (
        <Button
          disabled={busy}
          onClick={() =>
            void attempt(async () => {
              setTerms(await loadCodeqlTerms());
            })
          }
        >
          {busy ? 'Loading the terms…' : 'Read the terms of CodeQL'}
        </Button>
      ) : (
        <>
          <pre
            aria-label="Terms of CodeQL"
            tabIndex={0}
            className="bg-muted/50 max-h-80 overflow-auto rounded-lg border p-3 text-xs whitespace-pre-wrap"
          >
            {terms}
          </pre>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => {
                setAccepted(event.target.checked);
              }}
            />
            I have read and accept the terms of CodeQL
          </label>
          <Button
            disabled={!accepted || busy}
            onClick={() =>
              void attempt(async () => {
                onChange(await installCodeql());
              })
            }
          >
            Install CodeQL
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm break-words">
          {error}
        </p>
      )}
    </div>
  );
}

const POLL_MS = 1000;

function Installing({
  status,
  onChange,
}: {
  status: Extract<CodeqlStatus, { state: 'installing' }>;
  onChange: Props['onChange'];
}) {
  const [error, setError] = useState<string>();

  useEffect(() => {
    const timer = setTimeout(() => {
      getCodeqlStatus().then(onChange, (cause: unknown) => {
        setError(errorMessage(cause));
      });
    }, POLL_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [status, onChange]);

  const { receivedBytes, totalBytes } = status;
  const unpacking = totalBytes !== null && receivedBytes >= totalBytes;
  const percent =
    totalBytes === null ? 0 : Math.floor((receivedBytes / totalBytes) * 100);
  return (
    <div className="space-y-2">
      <progress
        className="w-full"
        aria-label="Installing CodeQL"
        max={100}
        {...(unpacking ? {} : { value: percent })}
      />
      <p role="status" className="text-sm">
        {unpacking
          ? 'Checking and unpacking…'
          : `Downloading ${percent.toString()}%`}
      </p>
      {error && (
        <p role="alert" className="text-destructive text-sm break-words">
          {error}
        </p>
      )}
    </div>
  );
}
