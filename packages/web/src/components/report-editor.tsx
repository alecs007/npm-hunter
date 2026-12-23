import type { Report } from '@npm-hunter/core/contract';
import { CircleCheck, Mail } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '../api';
import { cn } from 'cn';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';

type Props = {
  report: Report | undefined;
  onCreate: () => Promise<void>;
  onSave: (report: Report) => Promise<void>;
  onDelete: () => Promise<void>;
};

const STATUS: Record<Report['status'], string> = {
  draft: 'Draft',
  ready: 'Ready to send',
  sent: 'Sent by me',
};

export function ReportEditor({ report, onCreate, onSave, onDelete }: Props) {
  const [message, setMessage] = useState<{ text: string; failed: boolean }>();
  const [busy, setBusy] = useState(false);

  const attempt = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
      setMessage({ text: success, failed: false });
    } catch (cause) {
      setMessage({ text: errorMessage(cause), failed: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">
        The report stays on this computer. npm-hunter never sends it: you
        complete it, then send it yourself through the maintainer&apos;s own
        private channel (a security policy, a private advisory, or email).
      </p>
      {report ? (
        <ReportForm
          report={report}
          busy={busy}
          onSave={(changed) => attempt(() => onSave(changed), 'Saved')}
          onCopy={(text) =>
            attempt(() => navigator.clipboard.writeText(text), 'Copied')
          }
          onDelete={() => {
            if (window.confirm('Delete this report? This cannot be undone.')) {
              void attempt(onDelete, 'Deleted');
            }
          }}
        />
      ) : (
        <Button
          disabled={busy}
          onClick={() => void attempt(onCreate, 'Draft created')}
        >
          Create a draft
        </Button>
      )}
      {message && (
        <p
          role={message.failed ? 'alert' : 'status'}
          className={message.failed ? 'text-destructive text-sm' : 'text-sm'}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}

type FormProps = {
  report: Report;
  busy: boolean;
  onSave: (report: Report) => Promise<void>;
  onCopy: (text: string) => Promise<void>;
  onDelete: () => void;
};

function ReportForm({ report, busy, onSave, onCopy, onDelete }: FormProps) {
  const [edited, setEdited] = useState(report);
  const change = (part: Partial<Report>) => {
    setEdited({ ...edited, ...part });
  };
  const todoCount = (edited.title + '\n' + edited.markdown).match(
    /\bTODO\b/g,
  )?.length;
  const doneCount = edited.checklist.filter((item) => item.done).length;
  const ready = !todoCount && doneCount === edited.checklist.length;

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(edited);
      }}
    >
      <div className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
        <Badge variant={ready ? 'secondary' : 'outline'}>
          {STATUS[edited.status]}
        </Badge>
        <span className="text-muted-foreground">
          {todoCount
            ? `${todoCount.toString()} TODO left to fill in`
            : 'No TODOs left'}
          {' · '}
          {doneCount} of {edited.checklist.length} checklist items done
        </span>
      </div>

      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">Title</span>
        <input
          required
          className="border-input focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-lg border bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:ring-3"
          value={edited.title}
          onChange={(event) => {
            change({ title: event.target.value });
          }}
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">
          Report, in Markdown. Replace every TODO.
        </span>
        <Textarea
          className="font-mono"
          rows={14}
          value={edited.markdown}
          onChange={(event) => {
            change({ markdown: event.target.value });
          }}
        />
      </label>
      <fieldset className="space-y-2 text-sm">
        <legend className="text-muted-foreground mb-2">Before you send</legend>
        {edited.checklist.map((item, index) => (
          <label
            key={index}
            className={cn(
              'flex items-start gap-2 rounded-md px-1 py-0.5 transition-colors',
              item.done && 'text-muted-foreground',
            )}
          >
            <input
              type="checkbox"
              className="mt-1"
              checked={item.done}
              onChange={(event) => {
                const done = event.target.checked;
                change({
                  checklist: edited.checklist.map((other) =>
                    other === item ? { ...item, done } : other,
                  ),
                });
              }}
            />
            <span
              className={cn('min-w-0 break-words', item.done && 'line-through')}
            >
              {item.label}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Status</span>
          <select
            className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-lg border px-2 outline-none focus-visible:ring-3"
            value={edited.status}
            onChange={(event) => {
              change({ status: event.target.value as Report['status'] });
            }}
          >
            {Object.entries(STATUS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={busy}>
          <CircleCheck aria-hidden /> Save
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void onCopy(`# ${edited.title}\n\n${edited.markdown}`)}
        >
          Copy Markdown
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            const subject = encodeURIComponent(edited.title);
            const body = encodeURIComponent(edited.markdown);
            window.open(`mailto:?subject=${subject}&body=${body}`, '_blank');
          }}
        >
          <Mail aria-hidden /> Open in mail
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onDelete}
          className="ml-auto"
        >
          Delete
        </Button>
      </div>
    </form>
  );
}
