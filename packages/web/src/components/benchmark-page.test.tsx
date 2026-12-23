import type {
  BenchmarkResults,
  BenchmarkStatus,
  VersionScore,
} from '@npm-hunter/core/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BenchmarkView } from './benchmark-page';

const version = (flagged: boolean): VersionScore => ({
  version: '1.0.0',
  status: 'done',
  flagged,
  elsewhere: 0,
  warnings: [],
});
const results = (found: boolean): BenchmarkResults => ({
  engine: { codeql: '2.27.7', queryPack: '2.5.2' },
  summary: {
    recall: { count: found ? 1 : 0, total: 1, low: 0.21, high: 1 },
    patchedQuiet: { count: 1, total: 1, low: 0.21, high: 1 },
    precision: null,
    elsewhere: 2,
    incompleteFixes: { flagged: 0, total: 1 },
  },
  pairs: [
    {
      package: 'merge-deep',
      advisory: 'GHSA-r6rj-9ch6-g264',
      vulnerable: version(found),
      patched: version(false),
      patchedStillAffectedBy: ['GHSA-aaaa-bbbb-cccc'],
    },
  ],
  excluded: [{ package: 'jsonpath', reason: 'more than 500 lines changed' }],
});

const render = (status: BenchmarkStatus) =>
  renderToStaticMarkup(
    <BenchmarkView status={status} onRun={() => undefined} />,
  );

describe('BenchmarkView', () => {
  it('compares the scores of both query sets', () => {
    const html = render({
      saved: { stock: results(false), custom: results(true) },
      heldOut: { stock: null, custom: null },
      run: null,
    });
    expect(html).toContain('0 of 1 (0%)');
    expect(html).toContain('1 of 1 (100%)');
    expect(html).toContain('21%–100%');
    expect(html).toContain('missed, quiet');
    expect(html).toContain('found, quiet');
    expect(html).toContain('jsonpath (more than 500 lines changed)');
    expect(html).toContain('Fix incomplete: <a');
    expect(html).toContain('GHSA-aaaa-bbbb-cccc</a>');
    expect(html).not.toContain('disabled=""');
  });

  it('shows a run in progress and allows no second one', () => {
    const html = render({
      saved: { stock: null, custom: null },
      heldOut: { stock: null, custom: null },
      run: {
        queries: 'custom',
        state: 'running',
        lines: ['dset  found'],
        error: null,
      },
    });
    expect(html).toContain('Last run: npm-hunter&#x27;s queries');
    expect(html).toContain('Running… 1 pair done');
    expect(html).toContain('dset  found');
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it('explains a failed run', () => {
    const html = render({
      saved: { stock: null, custom: null },
      heldOut: { stock: null, custom: null },
      run: { queries: 'stock', state: 'failed', lines: [], error: 'Boom' },
    });
    expect(html).toContain('The run failed: Boom');
  });

  it('shows the held-out scores without a way to run them again', () => {
    const html = render({
      saved: { stock: null, custom: null },
      heldOut: { stock: results(true), custom: results(true) },
      run: null,
    });
    expect(html).toContain('Held-out pairs');
    expect(html).toContain('1 of 1 (100%)');
    expect(html.match(/>Run</g)).toHaveLength(2);
  });
});
