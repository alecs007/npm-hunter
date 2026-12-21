import { analysisSchema, type Analysis } from '@npm-hunter/core/contract';
import dset200 from './dset-2.0.0.findings.json';
import dset312 from './dset-3.1.2.findings.json';

// The findings are real CodeQL output for two published, already fixed bugs.
// Triage, runs, decisions, warnings and errors are made up to exercise the UI.

const base = {
  schemaVersion: 1,
  startedAt: '2026-12-21T12:00:00.000Z',
  package: {
    name: 'dset',
    version: '3.1.2',
    integrity:
      'sha512-g/M9sqy3oHe477Ar4voQxWtaPIFw1jTdKZuomOjhCcBx9nHUNn0pu6NopuFFrTh/TRZIKEj+76vLWFu9BNKk+Q==',
    license: 'MIT',
    repositoryUrl: 'https://github.com/lukeed/dset',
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
};

const provenance = {
  model: 'example-model',
  modelDigest: 'example',
  promptVersion: 'v1',
  inputHash: 'example',
};

const minified = {
  code: 'minified-entry',
  message: 'The entry point dist/index.min.js is minified, so it was skipped.',
};

export const fixtures: Record<string, Analysis> = {
  findings: analysisSchema.parse({
    ...base,
    id: 'findings',
    // The engine delivers findings already ranked by triage; the page keeps that order.
    findings: [dset312[0], dset312[2], dset312[1]],
    triage: [
      {
        status: 'ok',
        findingId: 'dist/index.js:7:7:7:8',
        verdict: 'likely-exploitable',
        rationale:
          'The guard compares the key with ===, but the caller controls the keys array. An element that is itself an array passes the check and is converted to a string when used as a key.',
        provenance,
      },
      {
        status: 'ok',
        findingId: 'merge/index.js:24:7:24:8',
        verdict: 'uncertain',
        rationale:
          'The same guard is used here, but the value is merged before it is written.',
        provenance,
      },
      {
        status: 'ok',
        findingId: 'merge/index.js:10:5:10:6',
        verdict: 'likely-safe',
        rationale:
          'The key comes from a for-in loop, so it is always a string and the guard holds.',
        provenance,
      },
    ],
    runs: [
      {
        findingId: 'dist/index.js:7:7:7:8',
        scriptHash: 'example',
        imageDigest: 'example',
        pollutedKeys: ['polluted'],
        exitCode: 0,
        timedOut: false,
        ranAt: '2026-12-21T12:00:00Z',
      },
    ],
    decisions: [
      {
        findingId: 'dist/index.js:7:7:7:8',
        outcome: 'confirmed',
        note: '',
        decidedAt: '2026-12-21T12:05:00Z',
      },
    ],
  }),
  'triage-failed': analysisSchema.parse({
    ...base,
    id: 'triage-failed',
    package: {
      ...base.package,
      version: '2.0.0',
      integrity:
        'sha512-F7eRfcNv0uKjyvDjX3VXuZpKXkWQO8C8m1QBrxkjSkFNgWnzwLze5MvPn7vcvClN5amxD9r+0JDCrMHPiZPQ2g==',
    },
    warnings: [minified],
    findings: dset200,
    triage: [
      {
        status: 'failed',
        findingId: 'dist/dset.js:6:7:6:8',
        reason: 'model-unavailable',
      },
    ],
  }),
  running: analysisSchema.parse({ ...base, id: 'running', status: 'running' }),
  failed: analysisSchema.parse({
    ...base,
    id: 'failed',
    status: 'failed',
    error:
      'CodeQL stopped with exit code 2: no JavaScript or TypeScript code found.',
  }),
  'nothing-found': analysisSchema.parse({ ...base, id: 'nothing-found' }),
  incomplete: analysisSchema.parse({
    ...base,
    id: 'incomplete',
    warnings: [minified],
  }),
};
