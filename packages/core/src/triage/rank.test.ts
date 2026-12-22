import { expect, it } from 'vitest';
import type { Finding, Triage, Verdict } from '../contract/index.js';
import { rankFindings } from './rank.js';

const finding = (id: string) => ({ id }) as Finding;
const verdict = (findingId: string, value: Verdict): Triage => ({
  status: 'ok',
  findingId,
  verdict: value,
  rationale: 'Because.',
  provenance: {
    model: 'm',
    modelDigest: 'd',
    promptVersion: 'v',
    inputHash: 'h',
  },
});

it('puts likely exploitable findings first and keeps every finding', () => {
  const findings = ['safe', 'failed', 'none', 'real', 'unsure'].map(finding);
  const triage: Triage[] = [
    verdict('safe', 'likely-safe'),
    { status: 'failed', findingId: 'failed', reason: 'timeout' },
    verdict('real', 'likely-exploitable'),
    verdict('unsure', 'uncertain'),
  ];
  expect(rankFindings(findings, triage).map(({ id }) => id)).toEqual([
    'real',
    'failed',
    'none',
    'unsure',
    'safe',
  ]);
});
