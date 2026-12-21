import type { Decision, DecisionInput } from '@npm-hunter/core/contract';
import { useState } from 'react';
import { errorMessage } from '../api';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';

type Props = {
  reproduced: boolean;
  sandboxCommand: string;
  decision: Decision | undefined;
  onDecide: (decision: DecisionInput) => Promise<void>;
};

export function DecisionForm({
  reproduced,
  sandboxCommand,
  decision,
  onDecide,
}: Props) {
  const [note, setNote] = useState(decision?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const decide = async (outcome: Decision['outcome']) => {
    setSaving(true);
    setError(undefined);
    try {
      await onDecide({ outcome, note: note.trim() });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm" role="status">
        {decision
          ? `You ${decision.outcome} this finding on ${new Date(decision.decidedAt).toLocaleString()}.`
          : 'You have not decided yet.'}
      </p>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">
          Note, saved with your decision
        </span>
        <Textarea
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </label>
      <div className="flex gap-2">
        <Button
          disabled={!reproduced || saving}
          aria-describedby="confirm-help"
          onClick={() => void decide('confirmed')}
        >
          Confirm
        </Button>
        <Button
          variant="outline"
          disabled={saving}
          onClick={() => void decide('rejected')}
        >
          Reject
        </Button>
      </div>
      <p id="confirm-help" className="text-muted-foreground text-sm">
        {reproduced ? (
          'A sandbox run polluted Object.prototype, so you can confirm this finding.'
        ) : (
          <>
            To confirm, first reproduce the pollution in the sandbox:{' '}
            <code className="text-foreground break-all">{sandboxCommand}</code>
          </>
        )}
      </p>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          Your decision was not saved: {error}
        </p>
      )}
    </div>
  );
}
