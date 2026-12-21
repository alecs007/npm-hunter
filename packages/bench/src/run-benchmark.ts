import type { Analysis } from '@npm-hunter/core/contract';
import type { Pair } from './corpus.js';
import {
  scoreVersion,
  summarize,
  type PairScore,
  type Rate,
  type Summary,
} from './score.js';

export type Results = {
  engine: Analysis['engine'];
  summary: Summary;
  pairs: PairScore[];
};

type Options = {
  analyze: (name: string, version: string) => Promise<Analysis>;
  onPair: (score: PairScore) => void;
};

/** Scans both versions of every accepted pair, one at a time because CodeQL needs much memory. */
export async function runBenchmark(
  pairs: Pair[],
  { analyze, onPair }: Options,
): Promise<Results> {
  const scores: PairScore[] = [];
  let engine: Analysis['engine'] | undefined;
  for (const pair of pairs) {
    if (pair.label?.verdict !== 'accepted') continue;
    const vulnerable = await analyze(pair.package, pair.vulnerable);
    const patched = await analyze(pair.package, pair.patched);
    engine = patched.engine;
    const score = {
      package: pair.package,
      advisory: pair.advisory,
      vulnerable: scoreVersion(vulnerable, pair.label.vulnerable),
      patched: scoreVersion(patched, pair.label.patched),
    };
    scores.push(score);
    onPair(score);
  }
  if (!engine) throw new Error('There are no accepted pairs to run');
  return { engine, summary: summarize(scores), pairs: scores };
}

export function formatScore(score: PairScore): string {
  const { vulnerable, patched } = score;
  const found = vulnerable.flagged ? 'found' : 'missed';
  const quiet = patched.flagged ? 'false alarm' : 'quiet';
  const cells = [
    score.package.padEnd(28),
    (vulnerable.status === 'done' ? found : 'failed').padEnd(8),
    (patched.status === 'done' ? quiet : 'failed').padEnd(13),
    `${(vulnerable.unlabelled + patched.unlabelled).toString()} unlabelled`,
  ];
  const partial = [vulnerable, patched].some(
    ({ warnings }) => warnings.length > 0,
  );
  return cells.join('') + (partial ? ', partly analysed' : '');
}

export function formatSummary(summary: Summary): string {
  return [
    `Recall         ${formatRate(summary.recall)}`,
    `Patched quiet  ${formatRate(summary.patchedQuiet)}`,
    `Precision      ${formatRate(summary.precision)}`,
    `Unlabelled     ${summary.unlabelled.toString()} findings elsewhere, not checked`,
    'These rates describe these pairs, not npm packages in general.',
  ].join('\n');
}

function formatRate(rate: Rate | null): string {
  if (!rate) return 'not defined, because nothing was flagged';
  const percent = (share: number) => `${Math.round(share * 100).toString()}%`;
  const { count, total, low, high } = rate;
  return `${percent(count / total)} (${count.toString()} of ${total.toString()}, 95% interval ${percent(low)} to ${percent(high)})`;
}
