import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  TARGETS,
  progress,
  type Location,
  type Pair,
  type Split,
} from './corpus.js';

/**
 * Shows the labels of a split with the code they point to, then the next pair to
 * label. `prepare` returns the folder with both versions of a pair.
 */
export async function labelStatus(
  pairs: Pair[],
  split: Split,
  prepare: (pair: Pair) => Promise<string>,
): Promise<string> {
  const lines: string[] = [];
  for (const pair of pairs.filter((pair) => pair.split === split)) {
    if (!pair.label) continue;
    lines.push(`${title(pair)}: ${pair.label.verdict}`);
    if (pair.label.verdict === 'rejected') {
      lines.push(`  ${pair.label.reason}: ${pair.label.note}`);
      continue;
    }
    const directory = await prepare(pair);
    for (const state of ['vulnerable', 'patched'] as const) {
      for (const location of pair.label[state]) {
        const code = await readLine(join(directory, state), location);
        lines.push(
          `  ${state} ${location.file}:${location.line.toString()}  ${code}`,
        );
      }
    }
  }

  const { accepted, next } = progress(pairs, split);
  lines.push(
    `${accepted.toString()} of ${TARGETS[split].toString()} ${split} pairs accepted`,
  );
  if (next) {
    const directory = await prepare(next);
    lines.push(
      '',
      `Next: ${title(next)}`,
      `  Advisory  https://github.com/advisories/${next.advisory}`,
      `  Fix       ${next.fix}`,
      `  Changes   ${join(directory, 'changes.diff')}`,
    );
  } else if (accepted < TARGETS[split]) {
    lines.push('There are no candidates left. Add more to corpus.json.');
  }
  return lines.join('\n');
}

function title(pair: Pair): string {
  return `${pair.package} ${pair.vulnerable} -> ${pair.patched}`;
}

async function readLine(
  directory: string,
  { file, line }: Location,
): Promise<string> {
  const content = await readFile(join(directory, file), 'utf8').catch(
    (cause: unknown) => {
      throw new Error(`There is no file ${join(directory, file)}`, { cause });
    },
  );
  const code = content.split('\n')[line - 1]?.trim();
  if (!code) {
    throw new Error(
      `Line ${line.toString()} of ${join(directory, file)} is empty`,
    );
  }
  return code.slice(0, 120);
}
