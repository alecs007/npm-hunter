import type { Decision } from '@npm-hunter/core/contract';
import { useState } from 'react';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';

type Props = {
  findingId: string;
  reproduced: boolean;
  decision: Decision | undefined;
  onDecide: (decision: Decision) => void;
};

export function DecisionForm({
  findingId,
  reproduced,
  decision,
  onDecide,
}: Props) {
  const [note, setNote] = useState(decision?.note ?? '');

  const decide = (outcome: Decision['outcome']) => {
    onDecide({
      findingId,
      outcome,
      note: note.trim(),
      decidedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm" role="status">
        {decision
          ? `You ${decision.outcome} this finding on ${new Date(decision.decidedAt).toLocaleString()}.`
          : 'You have not decided yet.'}
      </p>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">Note</span>
        <Textarea
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </label>
      <div className="flex gap-2">
        <Button
          disabled={!reproduced}
          aria-describedby="confirm-help"
          onClick={() => {
            decide('confirmed');
          }}
        >
          Confirm
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            decide('rejected');
          }}
        >
          Reject
        </Button>
      </div>
      <p id="confirm-help" className="text-muted-foreground text-sm">
        {reproduced
          ? 'A sandbox run polluted Object.prototype, so you can confirm this finding.'
          : 'To confirm, first reproduce the pollution in the sandbox.'}
      </p>
    </div>
  );
}
