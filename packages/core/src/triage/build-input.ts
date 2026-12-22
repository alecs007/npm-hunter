import type { CodeLocation, Finding } from '../contract/index.js';
import { stripComments } from './strip-comments.js';

/** Lines shown before and after each step of the path. */
const CONTEXT_LINES = 15;
/** Keeps the input within what a small local model reads well. */
const MAX_LINES = 300;

type Excerpt = { file: string; start: number; end: number };

/**
 * Describes a finding to the model: the steps of its data flow, then the code around
 * them without comments. The package's name is replaced, because a model may remember
 * advisories about it.
 */
export function buildInput(
  finding: Finding,
  packageName: string,
  readFile: (file: string) => string | undefined,
): string {
  const hide = hideName(packageName);
  const steps = finding.matches[0]?.path ?? [];
  const lines = [
    'A static analyser reports that this code may let an attacker write to Object.prototype.',
    '',
    'Data flow, from the input to the write:',
    ...steps.map((step, index) => `${(index + 1).toString()}. ${where(step)}`),
    `Write: ${where(finding.sink)}`,
    '',
    'Code, without its comments:',
  ];
  let budget = MAX_LINES;
  for (const excerpt of excerpts([...steps, finding.sink])) {
    const code = readFile(excerpt.file);
    if (code === undefined || budget <= 0) continue;
    const all = stripComments(code).split('\n');
    const end = Math.min(excerpt.end, all.length, excerpt.start + budget - 1);
    lines.push('', `=== ${excerpt.file} ===`);
    for (let line = excerpt.start; line <= end; line++) {
      lines.push(`${line.toString().padStart(5)} | ${all[line - 1] ?? ''}`);
    }
    budget -= end - excerpt.start + 1;
  }
  return hide(lines.join('\n'));
}

function where({ file, startLine }: CodeLocation): string {
  return `${file} line ${startLine.toString()}`;
}

/** Merges the lines around each location into one excerpt per stretch of code. */
function excerpts(locations: CodeLocation[]): Excerpt[] {
  const sorted = locations
    .map(({ file, startLine, endLine }) => ({
      file,
      start: Math.max(1, startLine - CONTEXT_LINES),
      end: endLine + CONTEXT_LINES,
    }))
    .sort((a, b) =>
      a.file === b.file ? a.start - b.start : a.file < b.file ? -1 : 1,
    );
  const merged: Excerpt[] = [];
  for (const next of sorted) {
    const last = merged.at(-1);
    if (last?.file === next.file && next.start <= last.end + 1) {
      last.end = Math.max(last.end, next.end);
    } else {
      merged.push({ ...next });
    }
  }
  return merged;
}

function hideName(packageName: string): (text: string) => string {
  const names = [packageName, packageName.replace(/^@[^/]+\//, '')];
  const pattern = new RegExp(
    `(?<![\\w$-])(${names.map((name) => name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|')})(?![\\w$-])`,
    'g',
  );
  return (text) => text.replace(pattern, 'the-package');
}
