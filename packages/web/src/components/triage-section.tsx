import {
  promptVersionSchema,
  type Analysis,
  type PromptVersion,
  type Triage,
} from '@npm-hunter/core/contract';
import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { errorMessage, getModels, retriageFinding } from '../api';
import { Button } from './ui/button';
import { triageText, VerdictBadge } from './verdict-badge';

const SELECT =
  'border-input bg-background h-8 rounded-lg border px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

type Props = {
  analysisId: string;
  findingId: string;
  triage: Triage | undefined;
  onRetriage: (analysis: Analysis) => void;
};

/**
 * Shows the model's verdict, and lets the user ask again with another model or
 * prompt version to see whether the answer changes. This needs the sandbox set up
 * for this finding, since that is where the real package code comes from.
 */
export function TriageSection({
  analysisId,
  findingId,
  triage,
  onRetriage,
}: Props) {
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [promptVersion, setPromptVersion] = useState<PromptVersion>(
    promptVersionSchema.options.at(-1) ?? 'triage/v1',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    getModels().then(
      (found) => {
        setModels(found);
        setModel((current) => current || (found[0] ?? ''));
      },
      (cause: unknown) => {
        setError(errorMessage(cause));
      },
    );
  }, []);

  const ask = async () => {
    setBusy(true);
    setError(undefined);
    try {
      onRetriage(
        await retriageFinding(analysisId, findingId, { model, promptVersion }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <VerdictBadge triage={triage} />
      {triage && <p className="text-sm">{triageText(triage)}</p>}
      {triage?.status === 'ok' && (
        <p className="text-muted-foreground text-xs">
          {triage.provenance.model} · prompt {triage.provenance.promptVersion} ·
          can be wrong, so check the path below
        </p>
      )}
      {models.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <select
            aria-label="Model"
            className={SELECT}
            value={model}
            onChange={(event) => {
              setModel(event.target.value);
            }}
          >
            {models.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select
            aria-label="Prompt"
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
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void ask()}
          >
            <RefreshCw aria-hidden className={busy ? 'animate-spin' : ''} />
            Ask again
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm break-words">
          {error}
        </p>
      )}
    </div>
  );
}
