import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Finding } from '../contract/index.js';
import type { TriageModel } from './model.js';
import { triageFindings } from './triage-findings.js';

const location = (file: string) => ({
  file,
  startLine: 1,
  startColumn: 1,
  endLine: 1,
  endColumn: 2,
  snippet: { startLine: 1, text: '' },
});
const finding = (id: string, file = 'index.js'): Finding => ({
  id,
  sink: location(file),
  matches: [{ ruleId: 'rule', message: '', path: [location(file)] }],
  copies: [],
});
const answer = JSON.stringify({
  verdict: 'likely-exploitable',
  rationale: 'The key comes from a parameter and is not checked.',
});

let directory: string;
let questions: string[];

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
  await writeFile(join(directory, 'index.js'), 'obj[key] = value;');
  questions = [];
});
afterEach(() => rm(directory, { recursive: true }));

function model(reply: () => Promise<string>): TriageModel {
  return {
    describe: () => Promise.resolve({ name: 'model:7b', digest: 'abc' }),
    answer: ({ user }) => {
      questions.push(user);
      return reply();
    },
  };
}

const triage = (findings: Finding[], used: TriageModel) =>
  triageFindings(findings, {
    model: used,
    source: directory,
    packageName: 'example',
    cacheDirectory: join(directory, 'cache'),
  });

describe('triageFindings', () => {
  it('attaches the answer and its provenance to the finding', async () => {
    const [result] = await triage(
      [finding('a')],
      model(() => Promise.resolve(answer)),
    );
    expect(result).toMatchObject({
      status: 'ok',
      findingId: 'a',
      verdict: 'likely-exploitable',
      provenance: {
        model: 'model:7b',
        modelDigest: 'abc',
        promptVersion: 'triage/v1',
      },
    });
    expect(questions[0]).toContain('obj[key] = value;');
  });

  it('asks again only when the model, prompt or code changed', async () => {
    const used = model(() => Promise.resolve(answer));
    const first = await triage([finding('a')], used);
    const second = await triage([finding('a')], used);
    expect(questions).toHaveLength(1);
    expect(second).toEqual(first);
  });

  it.each([
    [
      'answers with something else',
      () => Promise.resolve('{"verdict":"maybe"}'),
      'invalid-output',
    ],
    ['answers without JSON', () => Promise.resolve('Sure!'), 'invalid-output'],
    [
      'cannot be reached',
      () => Promise.reject(new TypeError('fetch failed')),
      'model-unavailable',
    ],
    [
      'takes too long',
      () => Promise.reject(new DOMException('Timed out', 'TimeoutError')),
      'timeout',
    ],
  ])('records a failure when the model %s', async (_, reply, reason) => {
    const results = await triage([finding('a')], model(reply));
    expect(results).toEqual([{ status: 'failed', findingId: 'a', reason }]);
    expect(await readdir(join(directory, 'cache'))).toEqual([]);
  });

  it('asks nothing when the model is not available', async () => {
    const used = {
      ...model(() => Promise.resolve(answer)),
      describe: () => Promise.resolve(null),
    };
    expect(await triage([finding('a')], used)).toEqual([]);
    expect(questions).toEqual([]);
  });

  it('never reads files outside the package', async () => {
    await triage(
      [finding('a', '../outside.js')],
      model(() => Promise.resolve(answer)),
    );
    expect(questions[0]).not.toContain('===');
  });
});
