import type {
  Analysis,
  CodeLocation,
  Finding,
} from '@npm-hunter/core/contract';

/** Formats an analysis for the terminal. */
export function formatAnalysis(analysis: Analysis): string {
  const { package: pkg, engine, status, error, warnings, findings } = analysis;
  const lines = [
    `${pkg.name}@${pkg.version} (${pkg.license} license, CodeQL ${engine.codeql})`,
    ...warnings.map(({ message }) => `Warning: ${message}`),
    status === 'failed'
      ? `The analysis failed: ${error ?? ''}`
      : summary(analysis),
    ...findings.flatMap((finding) => ['', ...formatFinding(finding)]),
  ];
  return printable(lines.join('\n'));
}

function summary({ findings, warnings }: Analysis): string {
  if (findings.length > 0) {
    return `${findings.length.toString()} ${findings.length === 1 ? 'finding' : 'findings'}`;
  }
  return warnings.length > 0
    ? 'Nothing found in the part that was analysed'
    : 'Nothing found. That does not prove the package is safe.';
}

function formatFinding({ sink, matches, copies }: Finding): string[] {
  return [
    `${sink.file}:${sink.startLine.toString()}`,
    `  Rules: ${matches.map(({ ruleId }) => ruleId).join(', ')}`,
    ...(copies.length > 0
      ? [`  Same code in: ${copies.map(({ file }) => file).join(', ')}`]
      : []),
    ...formatSnippet(sink),
  ];
}

function formatSnippet({
  snippet,
  startLine,
  endLine,
}: CodeLocation): string[] {
  return snippet.text
    .replace(/\n$/, '')
    .split('\n')
    .map((text, index) => {
      const line = snippet.startLine + index;
      const marker = line >= startLine && line <= endLine ? '>' : ' ';
      return `  ${marker} ${line.toString().padStart(4)}  ${text}`;
    });
}

/**
 * Replaces invisible characters. Package code is untrusted, and terminal escape
 * codes in it could otherwise hide or fake output.
 */
export function printable(text: string): string {
  return text.replaceAll('\t', '  ').replace(/[^\P{C}\n]/gu, '\uFFFD');
}
