import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzePackage } from './analyze-package.js';
import { analysisSchema, type Analysis } from './contract/index.js';
import type { DetectorOutput } from './detect/codeql.js';
import { saveAnalysis } from './storage.js';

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

function analyze(detector: () => Promise<DetectorOutput>): Promise<Analysis> {
  return analyzePackage(manifest, { detector, workDirectory: directory });
}

describe('analyzePackage', () => {
  it('returns a valid analysis and removes its temporary files', async () => {
    const analysis = await analyze(() => Promise.resolve(clean));
    expect(analysisSchema.parse(analysis)).toMatchObject({
      status: 'done',
      warnings: [],
    });
    expect(await readdir(directory)).toEqual([]);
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

describe('saveAnalysis', () => {
  it('writes one private file, also for a scoped package', async () => {
    const analysis = await analyze(() => Promise.resolve(clean));
    const target = join(directory, 'analyses');
    const path = await saveAnalysis(analysis, target);
    expect(await readdir(target)).toHaveLength(1);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect((await stat(target)).mode & 0o777).toBe(0o700);
  });

  it('never overwrites an earlier analysis', async () => {
    const analysis = await analyze(() => Promise.resolve(clean));
    await saveAnalysis(analysis, directory);
    await expect(saveAnalysis(analysis, directory)).rejects.toThrow('EEXIST');
  });
});
