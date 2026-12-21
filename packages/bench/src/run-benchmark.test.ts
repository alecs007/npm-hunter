import type { Analysis } from '@npm-hunter/core/contract';
import { expect, it } from 'vitest';
import { corpusSchema } from './corpus.js';
import { formatScore, formatSummary, runBenchmark } from './run-benchmark.js';

const engine = { codeql: '2.0.0', queryPack: '1.0.0' };
const common = {
  vulnerable: '1.0.0',
  patched: '1.0.1',
  fix: 'https://github.com/example/example/commit/abc1234',
  split: 'development',
};
const corpus = corpusSchema.parse([
  {
    ...common,
    advisory: 'GHSA-aaaa-bbbb-0001',
    package: 'found',
    label: {
      verdict: 'accepted',
      vulnerable: ['index.js:5'],
      patched: ['index.js:7'],
    },
  },
  {
    ...common,
    advisory: 'GHSA-aaaa-bbbb-0002',
    package: 'rejected',
    label: { verdict: 'rejected', reason: 'unclear', note: 'Too long' },
  },
  { ...common, advisory: 'GHSA-aaaa-bbbb-0003', package: 'open', label: null },
]);

/** Reports one finding, at the line that `lines` gives for the version. */
function analyzer(lines: Record<string, number>, failing?: string) {
  const scanned: string[] = [];
  const analyze = (name: string, version: string): Promise<Analysis> => {
    scanned.push(`${name}@${version}`);
    const startLine = lines[version] ?? 1;
    const failed = version === failing;
    return Promise.resolve({
      schemaVersion: 1,
      id: name,
      startedAt: '2026-01-01T00:00:00.000Z',
      package: {
        name,
        version,
        integrity: 'sha512-x',
        license: 'MIT',
        repositoryUrl: null,
      },
      status: failed ? 'failed' : 'done',
      error: failed ? 'Stopped' : null,
      engine,
      warnings: [],
      findings: failed
        ? []
        : [
            {
              id: 'finding',
              sink: {
                file: 'index.js',
                startLine,
                startColumn: 1,
                endLine: startLine,
                endColumn: 2,
                snippet: { startLine, text: 'secret' },
              },
              matches: [],
              copies: [],
            },
          ],
      triage: [],
      runs: [],
      decisions: [],
      reports: [],
    });
  };
  return { analyze, scanned };
}

it('scans only accepted pairs and compares each version with its own label', async () => {
  const { analyze, scanned } = analyzer({ '1.0.0': 5, '1.0.1': 5 });
  const lines: string[] = [];
  const results = await runBenchmark(corpus, {
    analyze,
    onPair: (score) => lines.push(formatScore(score)),
  });
  expect(scanned).toEqual(['found@1.0.0', 'found@1.0.1']);
  expect(results.engine).toEqual(engine);
  expect(lines).toEqual([
    'found                       found   quiet        1 unlabelled',
  ]);
  expect(formatSummary(results.summary)).toContain(
    'Recall         100% (1 of 1, 95% interval 21% to 100%)',
  );
});

it('does not reveal where unlabelled findings are', async () => {
  const { analyze } = analyzer({ '1.0.0': 99, '1.0.1': 99 });
  const results = await runBenchmark(corpus, { analyze, onPair: () => {} });
  expect(results.summary.unlabelled).toBe(2);
  expect(formatSummary(results.summary)).toContain(
    'Precision      not defined, because nothing was flagged\n',
  );
  expect(JSON.stringify(results)).not.toMatch(/index\.js|99|secret/);
});

it('shows a failed scan as failed', async () => {
  const { analyze } = analyzer({ '1.0.0': 5 }, '1.0.1');
  const lines: string[] = [];
  await runBenchmark(corpus, {
    analyze,
    onPair: (score) => lines.push(formatScore(score)),
  });
  expect(lines[0]).toMatch(/found +failed/);
});

it('refuses to run without accepted pairs', async () => {
  const { analyze } = analyzer({});
  await expect(
    runBenchmark(corpus.slice(1), { analyze, onPair: () => {} }),
  ).rejects.toThrow('no accepted pairs');
});
