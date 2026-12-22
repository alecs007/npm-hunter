import { printable } from '@npm-hunter/core';
import type {
  Analysis,
  CodeLocation,
  Finding,
  Triage,
} from '@npm-hunter/core/contract';

/** Formats an analysis for the terminal. */
export function formatAnalysis(analysis: Analysis): string {
  const {
    package: pkg,
    engine,
    status,
    error,
    warnings,
    findings,
    triage,
  } = analysis;
  const lines = [
    `${pkg.name}@${pkg.version} (${pkg.license} license, CodeQL ${engine.codeql})`,
    ...warnings.map(({ message }) => `Warning: ${message}`),
    status === 'failed'
      ? `The analysis failed: ${error ?? ''}`
      : summary(analysis),
    ...findings.flatMap((finding, index) => [
      '',
      ...formatFinding(finding, index + 1),
      ...formatTriage(triage.find(({ findingId }) => findingId === finding.id)),
    ]),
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

function formatFinding(
  { sink, matches, copies }: Finding,
  number: number,
): string[] {
  return [
    `${number.toString()}. ${sink.file}:${sink.startLine.toString()}`,
    `  Rules: ${matches.map(({ ruleId }) => ruleId).join(', ')}`,
    ...(copies.length > 0
      ? [`  Same code in: ${copies.map(({ file }) => file).join(', ')}`]
      : []),
    ...formatSnippet(sink),
  ];
}

const VERDICTS = {
  'likely-exploitable': 'likely exploitable',
  uncertain: 'uncertain',
  'likely-safe': 'likely safe',
};

/** The model's opinion, which the user still has to check. */
function formatTriage(triage: Triage | undefined): string[] {
  if (!triage) return [];
  if (triage.status === 'failed') {
    return [`  Model: could not judge it (${triage.reason})`];
  }
  return [`  Model: ${VERDICTS[triage.verdict]}. ${triage.rationale}`];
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
