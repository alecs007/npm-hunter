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
  { ...common, advisory: 'GHSA-aaaa-bbbb-0001', package: 'found' },
  { ...common, advisory: 'GHSA-aaaa-bbbb-0002', package: 'reads-only' },
]);

/** The bug is on line 2 of the vulnerable version and line 3 of the patched one. */
const fetchPair = ({ package: name }: { package: string }) => {
  const write = name === 'found' ? 'o[k] = 1' : 'return o[k]';
  const code = (guard: string) =>
    new Map([['index.js', `function set(o, k) {\n${guard}  ${write};\n}\n`]]);
  return Promise.resolve({
    vulnerable: code(''),
    patched: code('  check(k);\n'),
  });
};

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

it('scans only pairs with a dynamic write in the fixed code', async () => {
  const { analyze, scanned } = analyzer({ '1.0.0': 2, '1.0.1': 9 });
  const lines: string[] = [];
  const results = await runBenchmark(corpus, {
    fetchPair,
    analyze,
    onLine: (line) => lines.push(line),
  });
  expect(scanned).toEqual(['found@1.0.0', 'found@1.0.1']);
  expect(results).toMatchObject({
    engine,
    excluded: [{ package: 'reads-only' }],
  });
  expect(lines).toEqual([
    'found                       found   quiet          1 elsewhere',
    'reads-only                  excluded: the fixed code writes no dynamic key',
  ]);
  expect(formatSummary(results.summary)).toContain(
    'Recall         100% (1 of 1, 95% interval 21% to 100%)',
  );
});

it('marks a pair whose fix a later advisory found incomplete', () => {
  const version = {
    version: '1.0.0',
    status: 'done' as const,
    flagged: true,
    elsewhere: 0,
    warnings: [],
  };
  const line = formatScore({
    package: 'example',
    advisory: 'GHSA-aaaa-bbbb-cccc',
    vulnerable: version,
    patched: version,
    patchedStillAffectedBy: ['GHSA-dddd-eeee-ffff'],
  });
  expect(line).toMatch(/still flagged.*, fix incomplete$/);
});

it('compares each version with its own regions', async () => {
  // Line 4 is inside the function only after the fix added a line.
  const { analyze } = analyzer({ '1.0.0': 4, '1.0.1': 4 });
  const { pairs } = await runBenchmark(corpus, {
    fetchPair,
    analyze,
    onLine: () => {},
  });
  expect(pairs).toMatchObject([
    { vulnerable: { flagged: false }, patched: { flagged: true } },
  ]);
});

it('does not reveal where other findings are', async () => {
  const { analyze } = analyzer({ '1.0.0': 99, '1.0.1': 99 });
  const results = await runBenchmark(corpus, {
    fetchPair,
    analyze,
    onLine: () => {},
  });
  expect(results.summary.elsewhere).toBe(2);
  expect(formatSummary(results.summary)).toContain(
    'Precision      not defined, because nothing was flagged\n',
  );
  expect(JSON.stringify(results)).not.toMatch(/index\.js|99|secret/);
});

it('shows a failed scan as failed', async () => {
  const { analyze } = analyzer({ '1.0.0': 2 }, '1.0.1');
  const lines: string[] = [];
  await runBenchmark(corpus, {
    fetchPair,
    analyze,
    onLine: (line) => lines.push(line),
  });
  expect(lines[0]).toMatch(/found +failed/);
});

it('refuses to score nothing', async () => {
  const { analyze } = analyzer({});
  await expect(
    runBenchmark(corpus.slice(1), { fetchPair, analyze, onLine: () => {} }),
  ).rejects.toThrow('no pairs to score');
});
