import { describe, expect, it } from 'vitest';
import { findCoverageWarnings } from './coverage.js';

const source = '/work/package';

type Setup = {
  files?: Record<string, string>;
  main?: string;
  expected?: string[];
  skipped?: string[];
  broken?: string[];
};

function warnings({
  files = {},
  main = 'index.js',
  expected = [],
  skipped = [],
  broken = [],
}: Setup) {
  const notify = (id: string) => (uri: string) => ({
    descriptor: { id },
    locations: [{ physicalLocation: { artifactLocation: { uri } } }],
  });
  const toolExecutionNotifications = [
    ...expected.map(notify('js/baseline/expected-extracted-files')),
    // CodeQL claims this for every file, including those it skipped.
    ...Object.keys(files).map(
      notify('js/diagnostics/successfully-extracted-files'),
    ),
    ...broken.map(notify('js/parse-error')),
    { descriptor: { id: 'cli/platform' } },
  ];
  const prefix = '[2026-12-21 15:17:10] [build-stderr] Skipping file';
  return findCoverageWarnings({
    source,
    manifest: { main },
    files: new Map(
      Object.entries(files).map(([path, code]) => [path, Buffer.from(code)]),
    ),
    sarif: { runs: [{ invocations: [{ toolExecutionNotifications }] }] },
    log: skipped
      .map(
        (file) => `${prefix} ${source}/${file}: File appears to be minified.`,
      )
      .join('\n'),
  });
}

describe('findCoverageWarnings', () => {
  it('is silent when every entry point was analysed', () => {
    expect(
      warnings({ files: { 'index.js': '' }, expected: ['index.js'] }),
    ).toEqual([]);
  });

  it('is silent about a skipped file that users do not load', () => {
    const files = { 'index.js': '', 'dist/browser.min.js': '' };
    expect(warnings({ files, expected: ['index.js'] })).toEqual([]);
  });

  it('warns about an entry point that CodeQL leaves out', () => {
    const files = { 'index.min.js': '' };
    expect(warnings({ files, main: 'index.min.js' })).toEqual([
      {
        code: 'minified-entry',
        message: expect.stringContaining('index.min.js') as string,
      },
    ]);
  });

  it('warns about an entry point that CodeQL expects but then skips', () => {
    const files = { 'index.js': '' };
    expect(
      warnings({ files, expected: ['index.js'], skipped: ['index.js'] }),
    ).toMatchObject([{ code: 'minified-entry' }]);
  });

  it.each([
    "module.exports = require('./cjs/real.min.js');",
    "module.exports = require('./cjs/real.min');",
    "export * from './cjs/real.min.js';",
    "import './cjs/real.min.js';",
  ])('warns when an analysed file loads skipped code: %s', (code) => {
    const files = { 'index.js': code, 'cjs/real.min.js': '' };
    expect(warnings({ files, expected: ['index.js'] })).toMatchObject([
      { code: 'minified-entry' },
    ]);
  });

  it('warns about missing entry points and code that does not parse', () => {
    const files = { 'other.js': '(' };
    expect(
      warnings({
        files,
        expected: ['other.js'],
        broken: ['other.js', 'other.js'],
      }),
    ).toEqual([
      {
        code: 'entry-not-found',
        message: expect.stringContaining('index.js') as string,
      },
      {
        code: 'partial-extraction',
        message: 'CodeQL could not fully parse: other.js',
      },
    ]);
  });
});
