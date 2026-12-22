import type { Finding, Triage } from '@npm-hunter/core/contract';
import { describe, expect, it } from 'vitest';
import { judge, summarizeTriage, type JudgedFinding } from './triage-score.js';

const finding = (id: string, line: number): Finding => {
  const location = {
    file: 'index.js',
    startLine: line,
    startColumn: 1,
    endLine: line,
    endColumn: 2,
    snippet: { startLine: line, text: '' },
  };
  return {
    id,
    sink: location,
    matches: [{ ruleId: 'rule', message: '', path: [location] }],
    copies: [],
  };
};

describe('judge', () => {
  it('labels findings by where they lie and records the answer', () => {
    const triage: Triage[] = [
      {
        status: 'ok',
        findingId: 'in',
        verdict: 'likely-safe',
        rationale: 'Checked.',
        provenance: {
          model: 'm',
          modelDigest: 'd',
          promptVersion: 'v',
          inputHash: 'h',
        },
      },
      { status: 'failed', findingId: 'out', reason: 'timeout' },
    ];
    const judged = judge(
      [finding('in', 5), finding('out', 50), finding('none', 60)],
      triage,
      [{ file: 'index.js', start: 1, end: 10 }],
      'false-alarm',
    );
    expect([...judged.values()]).toEqual([
      { truth: 'false-alarm', outcome: 'likely-safe' },
      { truth: 'unknown', outcome: 'failed' },
      { truth: 'unknown', outcome: 'not-triaged' },
    ]);
  });
});

describe('summarizeTriage', () => {
  const real = (outcome: JudgedFinding['outcome']): JudgedFinding => ({
    truth: 'real',
    outcome,
  });
  const other: JudgedFinding = { truth: 'unknown', outcome: 'likely-safe' };

  it('counts answers and the findings read until the real one', () => {
    const summary = summarizeTriage([
      {
        found: [other, other, real('likely-exploitable')],
        ranked: [real('likely-exploitable'), other, other],
      },
      { found: [real('uncertain')], ranked: [real('uncertain')] },
      { found: [other], ranked: [other] },
    ]);
    expect(summary.answers.real).toMatchObject({
      'likely-exploitable': 1,
      uncertain: 1,
    });
    expect(summary.answers.unknown['likely-safe']).toBe(3);
    expect(summary.review).toEqual({
      versions: 2,
      foundOrder: 4,
      rankedOrder: 2,
    });
  });
});
