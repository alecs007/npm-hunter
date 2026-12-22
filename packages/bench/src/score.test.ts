import type {
  Analysis,
  Finding,
  PairScore,
  VersionScore,
} from '@npm-hunter/core/contract';
import { describe, expect, it } from 'vitest';
import { rate, scoreVersion, summarize } from './score.js';

function write(file: string, startLine: number, endLine = startLine) {
  const snippet = { startLine, text: '' };
  return { file, startLine, startColumn: 1, endLine, endColumn: 2, snippet };
}

function analysis(...findings: Pick<Finding, 'sink' | 'copies'>[]): Analysis {
  return {
    schemaVersion: 1,
    id: 'example',
    startedAt: '2026-01-01T00:00:00.000Z',
    package: {
      name: 'example',
      version: '1.0.0',
      integrity: 'sha512-x',
      license: 'MIT',
      repositoryUrl: null,
    },
    status: 'done',
    error: null,
    engine: { codeql: '1', queryPack: '1' },
    warnings: [{ code: 'minified-entry', message: 'Skipped' }],
    findings: findings.map((finding, index) => ({
      ...finding,
      id: index.toString(),
      matches: [],
    })),
    triage: [],
    runs: [],
    decisions: [],
    reports: [],
  };
}

describe('scoreVersion', () => {
  const fixed = [{ file: 'index.js', start: 5, end: 8 }];

  it.each([
    ['on the first line', { sink: write('index.js', 5), copies: [] }, true],
    ['on the last lines', { sink: write('index.js', 7, 8), copies: [] }, true],
    [
      'in a copy',
      { sink: write('a.mjs', 1), copies: [write('index.js', 5)] },
      true,
    ],
    ['before it', { sink: write('index.js', 4), copies: [] }, false],
    ['after it', { sink: write('index.js', 9), copies: [] }, false],
    ['in another file', { sink: write('a.js', 5), copies: [] }, false],
  ])('checks a finding %s', (_, finding, flagged) => {
    expect(scoreVersion(analysis(finding), fixed)).toEqual({
      version: '1.0.0',
      status: 'done',
      flagged,
      elsewhere: flagged ? 0 : 1,
      warnings: ['minified-entry'],
    });
  });
});

describe('summarize', () => {
  const score = (
    flagged: boolean,
    status: VersionScore['status'] = 'done',
  ): VersionScore => ({
    version: '1.0.0',
    status,
    flagged,
    elsewhere: 1,
    warnings: [],
  });
  const pair = (
    vulnerable: VersionScore,
    patched: VersionScore,
    patchedStillAffectedBy: string[] = [],
  ): PairScore => ({
    package: 'example',
    advisory: 'GHSA-aaaa-bbbb-cccc',
    vulnerable,
    patched,
    patchedStillAffectedBy,
  });

  it('counts a failed scan as a miss, and never as quiet', () => {
    const summary = summarize([
      pair(score(true), score(false)),
      pair(score(true), score(true)),
      pair(score(false), score(false)),
      pair(score(false, 'failed'), score(false, 'failed')),
    ]);
    expect(summary).toMatchObject({
      recall: { count: 2, total: 4 },
      patchedQuiet: { count: 2, total: 4 },
      precision: { count: 2, total: 3 },
      elsewhere: 8,
      incompleteFixes: { flagged: 0, total: 0 },
    });
  });

  it('counts a flagged incomplete fix neither as quiet nor as a false alarm', () => {
    const later = ['GHSA-dddd-eeee-ffff'];
    const summary = summarize([
      pair(score(true), score(true), later),
      pair(score(true), score(false), later),
      pair(score(true), score(true)),
    ]);
    expect(summary).toMatchObject({
      recall: { count: 3, total: 3 },
      patchedQuiet: { count: 0, total: 1 },
      precision: { count: 3, total: 4 },
      incompleteFixes: { flagged: 1, total: 2 },
    });
  });

  it('gives no precision when nothing was flagged', () => {
    const summary = summarize([pair(score(false), score(false))]);
    expect(summary.precision).toBeNull();
  });
});

it.each([
  [14, 18, 0.548, 0.91],
  [0, 10, 0, 0.278],
  [10, 10, 0.722, 1],
])('gives the 95%% interval of %i out of %i', (count, total, low, high) => {
  expect(rate(count, total)).toEqual({ count, total, low, high });
});
