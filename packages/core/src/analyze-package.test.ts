import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAnalysis } from './analyze-package.js';
import { analysisSchema, type Analysis } from './contract/index.js';
import type { DetectorOutput } from './detect/codeql.js';

const manifest = { name: '@scope/example', version: '1.0.0' };
vi.mock('./intake/intake-package.js', () => ({
  intakePackage: () =>
    Promise.resolve({
      ref: {
        ...manifest,
        integrity: 'sha512-x',
        license: 'MIT',
        repositoryUrl: null,
      },
      manifest,
      files: new Map([['index.js', Buffer.from('')]]),
    }),
}));

const clean: DetectorOutput = {
  sarif: {
    runs: [
      {
        results: [],
        invocations: [
          {
            toolExecutionNotifications: [
              {
                descriptor: { id: 'js/baseline/expected-extracted-files' },
                locations: [
                  {
                    physicalLocation: { artifactLocation: { uri: 'index.js' } },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  log: '',
};

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
});
afterEach(() => rm(directory, { recursive: true }));

/** Turns a function into a detector, as createCodeqlDetector does. */
const detect = (scan: () => Promise<DetectorOutput>) =>
  Object.assign(scan, { queryPack: '1.0.0 with npm-hunter 0.1.0' });

async function analyze(scan: () => Promise<DetectorOutput>): Promise<Analysis> {
  const { finished } = await startAnalysis(manifest, {
    detector: detect(scan),
    workDirectory: directory,
  });
  return finished;
}

describe('startAnalysis', () => {
  it('returns a valid running analysis before the scan ends', async () => {
    const { running, finished } = await startAnalysis(manifest, {
      detector: detect(() => Promise.resolve(clean)),
      workDirectory: directory,
    });
    expect(analysisSchema.parse(running).status).toBe('running');
    expect((await finished).id).toBe(running.id);
  });

  it('returns a valid analysis and removes its temporary files', async () => {
    const analysis = await analyze(() => Promise.resolve(clean));
    expect(analysisSchema.parse(analysis)).toMatchObject({
      status: 'done',
      engine: { queryPack: '1.0.0 with npm-hunter 0.1.0' },
      warnings: [],
    });
    expect(await readdir(directory)).toEqual([]);
  });

  it('triages the findings before it deletes the package', async () => {
    let received: unknown[] = [];
    let workspaceExisted = false;
    const { finished } = await startAnalysis(manifest, {
      detector: detect(() => Promise.resolve(clean)),
      workDirectory: directory,
      triage: (findings, source, packageName) => {
        received = [findings, packageName];
        workspaceExisted = existsSync(join(source, '..'));
        return Promise.resolve([]);
      },
    });
    expect((await finished).status).toBe('done');
    expect(received).toEqual([[], '@scope/example']);
    expect(workspaceExisted).toBe(true);
  });

  it.each<[string, () => Promise<DetectorOutput>]>([
    ['CodeQL fails', () => Promise.reject(new Error('Boom'))],
    [
      'the output is not readable',
      () => Promise.resolve({ sarif: {}, log: '' }),
    ],
  ])('returns a failed analysis when %s', async (_, detector) => {
    const analysis = await analyze(detector);
    expect(analysisSchema.parse(analysis).status).toBe('failed');
    expect(await readdir(directory)).toEqual([]);
  });
});
