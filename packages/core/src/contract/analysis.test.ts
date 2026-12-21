import { describe, expect, it } from 'vitest';
import { analysisSchema, type Analysis, type Report } from './index.js';

const location = {
  file: 'index.js',
  startLine: 6,
  startColumn: 7,
  endLine: 6,
  endColumn: 8,
  snippet: { startLine: 5, text: 'x = t[keys[i]];\nt = t[keys[i]] = val;' },
};
const at = '2026-12-21T12:00:00Z';

const run = {
  findingId: 'f1',
  scriptHash: 'sha256:a',
  imageDigest: 'sha256:b',
  pollutedKeys: ['polluted'],
  exitCode: 0,
  timedOut: false,
  ranAt: at,
};
const confirmed = {
  findingId: 'f1',
  outcome: 'confirmed',
  note: '',
  decidedAt: at,
} as const;
const report: Report = {
  findingId: 'f1',
  status: 'draft',
  title: 'Prototype pollution in example',
  markdown: '',
  checklist: [{ label: 'Checked existing advisories', done: false }],
};
const failedTriage = {
  status: 'failed',
  findingId: 'f1',
  reason: 'timeout',
} as const;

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
    findings: [
      {
        id: 'f1',
        sink: location,
        matches: [
          { ruleId: 'js/example', message: 'Example', path: [location] },
        ],
        copies: [],
      },
    ],
    triage: [],
    runs: [],
    decisions: [],
    reports: [],
    ...overrides,
  };
}

function problems(value: unknown): string[] {
  return (
    analysisSchema
      .safeParse(value)
      .error?.issues.map((issue) => issue.message) ?? []
  );
}

describe('analysisSchema', () => {
  it('survives being saved and loaded as JSON', () => {
    const complete = analysis({
      triage: [failedTriage],
      runs: [run],
      decisions: [confirmed],
      reports: [report],
    });
    expect(analysisSchema.parse(JSON.parse(JSON.stringify(complete)))).toEqual(
      complete,
    );
  });

  it('allows several sandbox runs for one finding', () => {
    expect(
      problems(analysis({ runs: [{ ...run, pollutedKeys: [] }, run] })),
    ).toEqual([]);
  });

  it('allows rejecting a finding without a sandbox run', () => {
    expect(
      problems(
        analysis({ decisions: [{ ...confirmed, outcome: 'rejected' }] }),
      ),
    ).toEqual([]);
  });

  it('rejects triage for a finding that static analysis did not produce', () => {
    const invented = analysis({
      triage: [{ ...failedTriage, findingId: 'invented' }],
    });
    expect(problems(invented)).toEqual(['Unknown finding: invented']);
  });

  it('rejects two triage results for one finding', () => {
    expect(
      problems(analysis({ triage: [failedTriage, failedTriage] })),
    ).toEqual(['More than one entry for finding: f1']);
  });

  it('rejects duplicate findings', () => {
    const { findings } = analysis();
    expect(
      problems(analysis({ findings: [...findings, ...findings] })),
    ).toEqual(['Duplicate finding: f1']);
  });

  it.each([
    ['no run', []],
    ['a run without pollution', [{ ...run, pollutedKeys: [] }]],
  ])('rejects confirming a finding with %s', (_, runs) => {
    expect(problems(analysis({ runs, decisions: [confirmed] }))).toEqual([
      'Confirming requires a sandbox run that observed pollution',
    ]);
  });

  it('does not let a run for one finding confirm another', () => {
    const [first] = analysis().findings;
    if (!first) throw new Error('Expected a finding');
    const mixed = analysis({
      findings: [first, { ...first, id: 'f2' }],
      runs: [{ ...run, findingId: 'f2' }],
      decisions: [confirmed],
    });
    expect(problems(mixed)).toEqual([
      'Confirming requires a sandbox run that observed pollution',
    ]);
  });

  it.each([
    ['undecided', []],
    ['rejected', [{ ...confirmed, outcome: 'rejected' as const }]],
  ])('rejects a report for an %s finding', (_, decisions) => {
    expect(
      problems(analysis({ runs: [run], decisions, reports: [report] })),
    ).toEqual([
      'A report requires a confirmed finding. Delete the report before you reject the finding.',
    ]);
  });

  it('requires an error exactly when the analysis failed', () => {
    const message =
      'An error is required when the analysis failed, and only then';
    expect(problems(analysis({ status: 'failed' }))).toEqual([message]);
    expect(problems(analysis({ error: 'boom' }))).toEqual([message]);
    expect(problems(analysis({ status: 'failed', error: 'boom' }))).toEqual([]);
  });

  it('rejects unknown fields', () => {
    expect(problems({ ...analysis(), extra: true })).toHaveLength(1);
  });
});
