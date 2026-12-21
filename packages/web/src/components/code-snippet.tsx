import type { CodeLocation } from '@npm-hunter/core/contract';
import { cn } from 'cn';

/** Shows the lines around a location, with the location's own lines highlighted. */
export function CodeSnippet({ location }: { location: CodeLocation }) {
  const { snippet, startLine, endLine } = location;
  const lines = snippet.text.replace(/\n$/, '').split('\n');
  return (
    <pre className="bg-muted/50 mt-3 overflow-x-auto border-y py-2 text-xs leading-5 [tab-size:2]">
      <code className="block w-max min-w-full">
        {lines.map((text, index) => {
          const line = snippet.startLine + index;
          const highlighted = line >= startLine && line <= endLine;
          return (
            <span
              key={line}
              className={cn(
                'block pr-4',
                highlighted && 'bg-destructive/10 font-medium',
              )}
            >
              <span className="text-muted-foreground inline-block w-12 pr-4 text-right select-none">
                {line}
              </span>
              {text}
            </span>
          );
        })}
      </code>
    </pre>
  );
}
