import type { Analysis, Finding } from '@npm-hunter/core/contract';
import type { Region } from './fixed-code.js';

export type VersionScore = {
  version: string;
  status: Analysis['status'];
  /** There is a finding in the code that the fix is about. */
  flagged: boolean;
  /**
   * Findings anywhere else. Only the number is kept, because results are public
   * and one of these could be a vulnerability that nobody has reported.
   */
  elsewhere: number;
  warnings: Analysis['warnings'][number]['code'][];
};

export type PairScore = {
  package: string;
  advisory: string;
  vulnerable: VersionScore;
  patched: VersionScore;
};

/** A share with its 95% confidence interval. */
export type Rate = { count: number; total: number; low: number; high: number };

export type Summary = {
  recall: Rate | null;
  patchedQuiet: Rate | null;
  precision: Rate | null;
  elsewhere: number;
};

export function scoreVersion(
  { package: { version }, status, findings, warnings }: Analysis,
  fixed: Region[],
): VersionScore {
  const hits = findings.filter((finding) =>
    fixed.some((region) => isInside(finding, region)),
  );
  return {
    version,
    status,
    flagged: hits.length > 0,
    elsewhere: findings.length - hits.length,
    warnings: warnings.map(({ code }) => code),
  };
}

function isInside(
  { sink, copies }: Finding,
  { file, start, end }: Region,
): boolean {
  return [sink, ...copies].some(
    (write) =>
      write.file === file && start <= write.startLine && write.endLine <= end,
  );
}

export function summarize(pairs: PairScore[]): Summary {
  const found = pairs.filter(({ vulnerable }) => vulnerable.flagged).length;
  const falseAlarms = pairs.filter(({ patched }) => patched.flagged).length;
  // A failed scan reports nothing, but that does not mean it accepted the fix.
  const quiet = pairs.filter(
    ({ patched }) => patched.status === 'done' && !patched.flagged,
  ).length;
  return {
    recall: rate(found, pairs.length),
    patchedQuiet: rate(quiet, pairs.length),
    precision: rate(found, found + falseAlarms),
    elsewhere: pairs.reduce(
      (sum, { vulnerable, patched }) =>
        sum + vulnerable.elsewhere + patched.elsewhere,
      0,
    ),
  };
}

/** Uses the Wilson score interval, which stays accurate for small samples. */
export function rate(count: number, total: number): Rate | null {
  if (total === 0) return null;
  const z = 1.96;
  const share = count / total;
  const scale = 1 + z ** 2 / total;
  const center = (share + z ** 2 / (2 * total)) / scale;
  const margin =
    (z / scale) *
    Math.sqrt((share * (1 - share)) / total + z ** 2 / (4 * total ** 2));
  return {
    count,
    total,
    low: round(Math.max(0, center - margin)),
    high: round(Math.min(1, center + margin)),
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
