import type { Analysis } from '@npm-hunter/core/contract';
import { describe, expect, it } from 'vitest';
import { formatAnalysis } from './format-analysis.js';

const sink = {
  file: 'dist/a.js',
  startLine: 6,
  startColumn: 1,
  endLine: 6,
  endColumn: 2,
  snippet: { startLine: 5, text: '\tx = t[k];\n\tt[k] = v;\n' },
};

function analysis(overrides: Partial<Analysis> = {}): Analysis {
  return {
    schemaVersion: 1,
    id: 'a1',
    startedAt: '2026-12-21T12:00:00.000Z',
    package: {
      name: 'example',
      version: '1.0.0',
      integrity: 'sha512-x',
      license: 'MIT',
      repositoryUrl: null,
    },
    status: 'done',
    error: null,
    engine: { codeql: '2.27.7', queryPack: '2.5.2' },
    warnings: [],
    findings: [],
    triage: [],
    runs: [],
    decisions: [],
    reports: [],
    ...overrides,
  };
}

const finding = {
  id: 'f1',
  sink,
  matches: [{ ruleId: 'rule-a', message: '', path: [sink] }],
  copies: [{ ...sink, file: 'dist/a.mjs' }],
};
const warning = {
  code: 'minified-entry',
  message: 'CodeQL skipped code',
} as const;

describe('formatAnalysis', () => {
  it('shows a finding with its code', () => {
    expect(formatAnalysis(analysis({ findings: [finding] }))).toBe(
      [
        'example@1.0.0 (MIT license, CodeQL 2.27.7)',
        '1 finding',
        '',
        '1. dist/a.js:6',
        '  Rules: rule-a',
        '  Same code in: dist/a.mjs',
        '       5    x = t[k];',
        '  >    6    t[k] = v;',
      ].join('\n'),
    );
  });

  it.each([
    [
      {
        status: 'ok' as const,
        findingId: 'f1',
        verdict: 'likely-exploitable' as const,
        rationale: 'The key is not checked.',
        provenance: {
          model: 'm',
          modelDigest: 'd',
          promptVersion: 'v',
          inputHash: 'h',
        },
      },
      'Model: likely exploitable. The key is not checked.',
    ],
    [
      {
        status: 'failed' as const,
        findingId: 'f1',
        reason: 'timeout' as const,
      },
      'Model: could not judge it (timeout)',
    ],
  ])('shows what the model said about a finding', (triage, text) => {
    expect(
      formatAnalysis(analysis({ findings: [finding], triage: [triage] })),
    ).toContain(text);
  });

  it('does not present an incomplete analysis as a clean result', () => {
    const output = formatAnalysis(analysis({ warnings: [warning] }));
    expect(output).toContain('Warning: CodeQL skipped code');
    expect(output).toContain('Nothing found in the part that was analysed');
    expect(formatAnalysis(analysis())).toContain(
      'does not prove the package is safe',
    );
  });

  it('does not claim a result when the analysis failed', () => {
    const output = formatAnalysis(
      analysis({ status: 'failed', error: 'Boom' }),
    );
    expect(output).toContain('The analysis failed: Boom');
    expect(output).not.toContain('Nothing found');
  });

  it('removes terminal escape codes and hidden characters from package code', () => {
    const text = '\u001b[2J\u001b]0;title\u0007 a \u202E b \r c';
    const hostile = {
      ...finding,
      sink: { ...sink, file: 'a\u001b[1A.js', snippet: { startLine: 6, text } },
    };
    expect(formatAnalysis(analysis({ findings: [hostile] }))).not.toMatch(
      /[^\P{C}\n]/u,
    );
  });
});
