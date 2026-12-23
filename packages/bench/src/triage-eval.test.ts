import { describe, expect, it } from 'vitest';
import type { TriageResults } from '@npm-hunter/core/contract';
import {
  assertHeldOutUnscored,
  formatTriageComparison,
} from './triage-eval.js';
import { summarizeTriage } from './triage-score.js';

const run = (name: string, outcome: 'likely-safe' | 'failed') => ({
  model: { name, digest: 'abc' },
  promptVersion: 'triage/v2' as const,
  queryPack: 'pack',
  summary: summarizeTriage([
    {
      found: [{ truth: 'real', outcome }],
      ranked: [{ truth: 'real', outcome }],
    },
  ]),
  findings: [],
});

describe('formatTriageComparison', () => {
  it('shows one row for each model and prompt, with failures apart', () => {
    const table = formatTriageComparison([
      run('a:7b', 'likely-safe'),
      run('b:8b', 'failed'),
    ] satisfies TriageResults[]);
    const lines = table.split('\n');
    expect(lines[0]).toContain('Real bugs (1)');
    expect(lines[2]).toMatch(/^a:7b, triage\/v2 +0\/0\/1 +0\/0\/0/);
    expect(lines[3]).toMatch(/^b:8b, triage\/v2 +0\/0\/0 \+1 failed/);
  });
});

describe('assertHeldOutUnscored', () => {
  it('refuses because the committed results include a held-out triage', async () => {
    await expect(assertHeldOutUnscored()).rejects.toThrow('scored already');
  });
});
