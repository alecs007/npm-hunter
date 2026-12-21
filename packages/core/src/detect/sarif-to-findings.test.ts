import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findingSchema } from '../contract/index.js';
import { sarifToFindings } from './sarif-to-findings.js';

type Overrides = {
  ruleId?: string;
  file?: string;
  line?: number;
  endColumn?: number;
  code?: string;
  flows?: number[];
};

function result({
  ruleId = 'rule-a',
  file = 'index.js',
  line = 10,
  endColumn = 8,
  code = 'dst[key] = src[key];',
  flows = [2],
}: Overrides = {}) {
  const location = {
    physicalLocation: {
      artifactLocation: { uri: file },
      region: { startLine: line, startColumn: 5, endColumn },
      contextRegion: { startLine: line - 2, snippet: { text: code } },
    },
  };
  return {
    ruleId,
    message: { text: 'Injected from [library input](1).' },
    locations: [location],
    codeFlows: flows.map((steps) => ({
      threadFlows: [
        { locations: Array.from({ length: steps }, () => ({ location })) },
      ],
    })),
  };
}

function convert(...results: unknown[]) {
  return sarifToFindings({ runs: [{ results }] });
}

describe('sarifToFindings on real CodeQL output', () => {
  const fixture = new URL('./fixtures/dset-2.0.0.sarif', import.meta.url);
  const findings = sarifToFindings(JSON.parse(readFileSync(fixture, 'utf8')));

  it('turns four results for one dset bug into one valid finding', () => {
    expect(findings).toHaveLength(1);
    expect(findingSchema.parse(findings[0])).toEqual(findings[0]);
  });

  it('keeps the location, both rules and the copy in the other build', () => {
    const [finding] = findings;
    expect(finding?.sink).toMatchObject({
      file: 'dist/dset.js',
      startLine: 6,
      startColumn: 7,
    });
    expect(finding?.sink.snippet.text).toContain('t = t[keys[i]] =');
    expect(finding?.matches.map((match) => match.ruleId).sort()).toEqual([
      'js/prototype-polluting-assignment',
      'js/prototype-pollution-utility',
    ]);
    expect(finding?.copies.map((copy) => copy.file)).toEqual([
      'dist/dset.es.js',
    ]);
  });
});

describe('sarifToFindings', () => {
  it('returns nothing when CodeQL reported nothing', () => {
    expect(convert()).toEqual([]);
  });

  it('rejects output that is not SARIF', () => {
    expect(() => sarifToFindings({})).toThrow();
  });

  it('keeps every match when one rule reports a sink twice', () => {
    expect(convert(result(), result())[0]?.matches).toHaveLength(2);
  });

  it.each<[string, Overrides]>([
    ['the code differs', { file: 'index.mjs', code: 'a[k] = b[k];' }],
    ['the rules differ', { file: 'index.mjs', ruleId: 'rule-b' }],
    ['the same code repeats within one file', { line: 50 }],
    ['the sinks only share a start position', { endColumn: 12 }],
  ])('keeps findings separate when %s', (_, other) => {
    const findings = convert(result(), result(other));
    expect(findings).toHaveLength(2);
    expect(new Set(findings.map((finding) => finding.id)).size).toBe(2);
  });

  it('gives the same findings whatever order CodeQL reports them in', () => {
    const results = [
      result(),
      result({ ruleId: 'rule-b' }),
      result({ file: 'index.mjs', ruleId: 'rule-b' }),
      result({ file: 'index.mjs' }),
      result({ line: 50 }),
    ];
    const findings = convert(...results);
    expect(findings).toHaveLength(2);
    expect(convert(...results.toReversed())).toEqual(findings);
  });

  it('uses the shortest path, or the sink when there is none', () => {
    expect(
      convert(result({ flows: [4, 2, 3] }))[0]?.matches[0]?.path,
    ).toHaveLength(2);
    const [finding] = convert(result({ flows: [] }));
    expect(finding?.matches[0]?.path).toEqual([finding?.sink]);
  });

  it('decodes file names and removes links from messages', () => {
    const [finding] = convert(result({ file: 'lib/my%20file.js' }));
    expect(finding?.sink.file).toBe('lib/my file.js');
    expect(finding?.matches[0]?.message).toBe('Injected from library input.');
  });
});
