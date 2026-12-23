export function CodeExample({ children }: { children: string }) {
  return (
    <pre className="bg-muted/50 overflow-x-auto rounded-lg border p-3 text-xs leading-5">
      <code>{children.trim()}</code>
    </pre>
  );
}
