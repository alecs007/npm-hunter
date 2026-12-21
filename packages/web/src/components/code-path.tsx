import type { CodeLocation } from '@npm-hunter/core/contract';

/** The lines a value passes through, from the untrusted input to the write. */
export function CodePath({ path }: { path: CodeLocation[] }) {
  // Many steps stay within one line. The last one is where the value ends up.
  const steps = path.filter((step, index) => {
    const next = path[index + 1];
    return next?.file !== step.file || next.startLine !== step.startLine;
  });
  return (
    <ol className="divide-y rounded-lg border">
      {steps.map((step, index) => (
        <li key={index} className="px-4 py-2">
          <p className="text-muted-foreground text-xs">
            {index + 1}. {step.file}:{step.startLine}
          </p>
          <StepCode step={step} />
        </li>
      ))}
    </ol>
  );
}

function StepCode({ step }: { step: CodeLocation }) {
  const line =
    step.snippet.text.split('\n')[step.startLine - step.snippet.startLine] ??
    '';
  const start = step.startColumn - 1;
  const end =
    step.endLine === step.startLine ? step.endColumn - 1 : line.length;
  return (
    <pre className="overflow-x-auto py-1 text-xs leading-5">
      <code>
        {line.slice(0, start).trimStart()}
        <mark className="bg-destructive/20 rounded-sm px-0.5 font-medium text-inherit">
          {line.slice(start, end)}
        </mark>
        {line.slice(end)}
      </code>
    </pre>
  );
}
