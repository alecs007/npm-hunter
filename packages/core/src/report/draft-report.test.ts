import { describe, expect, it } from 'vitest';
import {
  analysisSchema,
  type Analysis,
  type CodeLocation,
} from '../contract/index.js';
import { draftReport } from './draft-report.js';

function location(change: Partial<CodeLocation> = {}): CodeLocation {
  const startLine = change.startLine ?? 6;
  return {
    file: 'dist/index.js',
    startLine,
    startColumn: 1,
    endLine: startLine,
    endColumn: 2,
    snippet: { startLine, text: 't[k] = v;\n' },
    ...change,
  };
}

const run = {
  findingId: 'f1',
  scriptHash: 'a',
  imageDigest: 'b',
  pollutedKeys: ['polluted'],
  exitCode: 0,
  timedOut: false,
  ranAt: '2026-12-21T12:00:00.000Z',
};

function analysis(
  sink = location(),
  change: Partial<Analysis> = {},
  repositoryUrl: string | null = 'https://github.com/example/example',
): Analysis {
  return {
    schemaVersion: 1,
    id: 'a1',
    startedAt: '2026-12-21T12:00:00.000Z',
    package: {
      name: 'example',
      version: '1.0.0',
      integrity: 'sha512-x',
      license: 'MIT',
      repositoryUrl,
    },
    status: 'done',
    error: null,
    engine: { codeql: '1', queryPack: '1' },
    warnings: [],
    findings: [
      {
        id: 'f1',
        sink,
        matches: [
          {
            ruleId: 'rule',
            message: '',
            path: [location({ startLine: 2 }), sink],
          },
        ],
        copies: [location({ file: 'dist/index.mjs' })],
      },
    ],
    triage: [],
    runs: [run],
    decisions: [
      {
        findingId: 'f1',
        outcome: 'confirmed',
        note: '',
        decidedAt: '2026-12-21T12:00:00.000Z',
      },
    ],
    reports: [],
    ...change,
  };
}

describe('draftReport', () => {
  it('states what was observed', () => {
    const { title, markdown } = draftReport(analysis(), 'f1');
    expect(title).toBe('Prototype pollution in example');
    expect(markdown).toContain('`example@1.0.0` lets a caller');
    expect(markdown).toContain(
      'enters at `dist/index.js:2` and is written at `dist/index.js:6`',
    );
    expect(markdown).toContain('```js\nt[k] = v;\n```');
    expect(markdown).toContain('The same code is in `dist/index.mjs:6`.');
    expect(markdown).toContain('On 2026-12-21,');
    expect(markdown).toContain('keys of `Object.prototype`: `polluted`.');
  });

  it('is a valid draft that cannot be marked ready as it is', () => {
    const report = draftReport(analysis(), 'f1');
    const save = (change: object) =>
      analysisSchema.safeParse({
        ...analysis(),
        reports: [{ ...report, ...change }],
      }).success;
    const checklist = report.checklist.map((item) => ({ ...item, done: true }));
    const markdown = 'Complete';
    expect(save({})).toBe(true);
    expect(save({ status: 'ready', checklist })).toBe(false);
    expect(save({ status: 'sent', markdown })).toBe(false);
    expect(save({ status: 'ready', markdown, checklist })).toBe(true);
  });

  it('uses the last run that observed pollution', () => {
    const runs = [
      { ...run, pollutedKeys: ['first'] },
      { ...run, pollutedKeys: ['second'] },
      { ...run, pollutedKeys: [] },
      { ...run, findingId: 'other', pollutedKeys: ['other'] },
    ];
    const { markdown } = draftReport(analysis(location(), { runs }), 'f1');
    expect(markdown).toContain('`second`');
    expect(markdown).not.toMatch(/`first`|`other`/);
  });

  it.each([
    ['was not reproduced', analysis(location(), { runs: [] }), 'f1'],
    ['does not exist', analysis(), 'f2'],
  ])('refuses a finding that %s', (_, value, id) => {
    expect(() => draftReport(value, id)).toThrow('was reproduced');
  });

  it('keeps package text inside the code formatting', () => {
    const hostile = location({
      file: 'a`\n# Heading\n[x](https://example.com).js',
      snippet: { startLine: 6, text: '````\n# Heading\n\u202E' },
    });
    const { markdown } = draftReport(analysis(hostile), 'f1');
    expect(markdown).toContain(
      'written at `a # Heading [x](https://example.com).js:6`',
    );
    expect(markdown).toContain('`````js\n````\n# Heading\n\uFFFD\n`````');
  });

  it.each([
    ['https://github.com/a/b', 'at https://github.com/a/b/security'],
    ['https://github.com.example.com/a/b', 'reach the maintainer'],
    [null, 'reach the maintainer'],
  ])('names the private channel of %s', (repository, ending) => {
    const { checklist } = draftReport(
      analysis(location(), {}, repository),
      'f1',
    );
    expect(checklist[3]?.label.endsWith(ending)).toBe(true);
  });
});
