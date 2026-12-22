import type {
  Analysis,
  BenchmarkResults,
  PairScore,
  Rate,
  Summary,
} from '@npm-hunter/core/contract';
import type { Pair } from './corpus.js';
import type { Code } from './fetch-pair.js';
import {
  findFixedCode,
  fixedLineCount,
  MAX_FIXED_LINES,
  type FixedCode,
} from './fixed-code.js';
import { scoreVersion, summarize } from './score.js';

type Options = {
  fetchPair: (pair: Pair) => Promise<{ vulnerable: Code; patched: Code }>;
  analyze: (name: string, version: string) => Promise<Analysis>;
  onLine: (line: string) => void;
};

/** Scans both versions of every pair, one at a time because CodeQL needs much memory. */
export async function runBenchmark(
  pairs: Pair[],
  { fetchPair, analyze, onLine }: Options,
): Promise<BenchmarkResults> {
  const scores: PairScore[] = [];
  const excluded: BenchmarkResults['excluded'] = [];
  let engine: Analysis['engine'] | undefined;
  for (const pair of pairs) {
    // Decided before the scan, so that the detector has no influence on it.
    const { vulnerable, patched } = await fetchPair(pair);
    const fixed = findFixedCode(vulnerable, patched);
    const reason = exclusionReason(fixed);
    if (reason) {
      excluded.push({ package: pair.package, reason });
      onLine(`${pair.package.padEnd(28)}excluded: ${reason}`);
      continue;
    }
    const before = await analyze(pair.package, pair.vulnerable);
    const after = await analyze(pair.package, pair.patched);
    engine = after.engine;
    const score = {
      package: pair.package,
      advisory: pair.advisory,
      vulnerable: scoreVersion(before, fixed.vulnerable),
      patched: scoreVersion(after, fixed.patched),
      patchedStillAffectedBy: pair.patchedStillAffectedBy ?? [],
    };
    scores.push(score);
    onLine(formatScore(score));
  }
  if (!engine) throw new Error('There are no pairs to score');
  return { engine, summary: summarize(scores), pairs: scores, excluded };
}

/** Why a pair cannot be scored automatically, or undefined when it can. */
export function exclusionReason(fixed: FixedCode): string | undefined {
  if (!fixed.writesDynamicKey) return 'the fixed code writes no dynamic key';
  return fixedLineCount(fixed) > MAX_FIXED_LINES
    ? `more than ${MAX_FIXED_LINES.toString()} lines of code changed`
    : undefined;
}

export function formatScore(score: PairScore): string {
  const { vulnerable, patched } = score;
  const found = vulnerable.flagged ? 'found' : 'missed';
  const quiet = patched.flagged ? 'still flagged' : 'quiet';
  const cells = [
    score.package.padEnd(28),
    (vulnerable.status === 'done' ? found : 'failed').padEnd(8),
    (patched.status === 'done' ? quiet : 'failed').padEnd(15),
    `${(vulnerable.elsewhere + patched.elsewhere).toString()} elsewhere`,
  ];
  const partial = [vulnerable, patched].some(
    ({ warnings }) => warnings.length > 0,
  );
  const incomplete = score.patchedStillAffectedBy.length > 0;
  return (
    cells.join('') +
    (partial ? ', partly analysed' : '') +
    (incomplete ? ', fix incomplete' : '')
  );
}

export function formatSummary(summary: Summary): string {
  return [
    `Recall         ${formatRate(summary.recall)}`,
    `Patched quiet  ${formatRate(summary.patchedQuiet)}`,
    `Precision      ${formatRate(summary.precision)}`,
    `Elsewhere      ${summary.elsewhere.toString()} findings outside the fixed code, not checked`,
    `Fix incomplete ${summary.incompleteFixes.flagged.toString()} of ${summary.incompleteFixes.total.toString()} still flagged. A later advisory lists these patched versions as vulnerable, so they are left out of patched quiet and precision.`,
    'These rates describe these pairs, not npm packages in general.',
  ].join('\n');
}

function formatRate(rate: Rate | null): string {
  if (!rate) return 'not defined, because nothing was flagged';
  const percent = (share: number) => `${Math.round(share * 100).toString()}%`;
  const { count, total, low, high } = rate;
  return `${percent(count / total)} (${count.toString()} of ${total.toString()}, 95% interval ${percent(low)} to ${percent(high)})`;
}
