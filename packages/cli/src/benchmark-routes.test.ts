import { AnalysisStore } from '@npm-hunter/core';
import type { BenchmarkResults, QuerySet } from '@npm-hunter/core/contract';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Benchmark } from './benchmark-routes.js';
import { createServer } from './server.js';

const host = '127.0.0.1:4770';
const version = {
  status: 'done' as const,
  flagged: false,
  elsewhere: 0,
  warnings: [],
};
const results: BenchmarkResults = {
  engine: { codeql: '2.27.7', queryPack: '2.5.2 with npm-hunter 0.1.0' },
  summary: {
    recall: null,
    patchedQuiet: null,
    precision: null,
    elsewhere: 0,
    incompleteFixes: { flagged: 0, total: 0 },
  },
  pairs: [
    {
      package: 'dset',
      advisory: 'GHSA-q4xc-7cw8-cgfj',
      vulnerable: { ...version, version: '2.0.0', flagged: true },
      patched: { ...version, version: '2.0.1' },
      patchedStillAffectedBy: [],
    },
  ],
  excluded: [],
};

let directory: string;
let server: FastifyInstance;
let saved: Partial<Record<QuerySet, BenchmarkResults>>;
let run: Benchmark['run'];

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'npm-hunter-test-'));
  saved = { custom: results };
  run = () => Promise.resolve(results);
  server = createServer({
    store: new AnalysisStore(join(directory, 'analyses')),
    start: () => Promise.reject(new Error('Not used')),
    codeqlSetup: {
      download: { url: 'https://example.com/codeql', directory, size: '' },
      isInstalled: () => Promise.resolve(true),
      loadTerms: () => Promise.resolve(''),
      install: () => Promise.resolve(),
    },
    benchmark: {
      read: (queries) => Promise.resolve(saved[queries] ?? null),
      run: (queries, onLine) => run(queries, onLine),
    },
    sandboxDirectory: join(directory, 'sandbox'),
    webDirectory: directory,
    port: 4770,
  });
});
afterEach(async () => {
  await server.close();
  rmSync(directory, { recursive: true });
});

const send = (options: InjectOptions) =>
  server.inject({
    ...options,
    headers: { host, origin: `http://${host}`, ...options.headers },
  });
const status = async () =>
  (await send({ url: '/api/benchmark' })).json<unknown>();
const start = (queries: string) =>
  send({ method: 'POST', url: '/api/benchmark', payload: { queries } });

/** A run that prints one line and waits until the test finishes it. */
function slowRun() {
  let finish: (error?: Error) => void = () => undefined;
  run = (queries, onLine) => {
    onLine('dset  found');
    return new Promise((resolve, reject) => {
      finish = (error) => {
        if (error) {
          reject(error);
        } else {
          saved[queries] = results;
          resolve(results);
        }
      };
    });
  };
  return (error?: Error) => {
    finish(error);
  };
}

describe('benchmark', () => {
  it('returns the saved results of both query sets', async () => {
    expect(await status()).toEqual({
      saved: { stock: null, custom: results },
      run: null,
    });
  });

  it('runs the benchmark, showing each scored pair', async () => {
    const finish = slowRun();
    expect((await start('stock')).statusCode).toBe(202);
    expect(await status()).toMatchObject({
      saved: { stock: null },
      run: { queries: 'stock', state: 'running', lines: ['dset  found'] },
    });
    finish();
    await expect.poll(status).toMatchObject({
      saved: { stock: results },
      run: { state: 'done', error: null },
    });
  });

  it('keeps the reason when a run fails', async () => {
    const finish = slowRun();
    await start('custom');
    finish(new Error('CodeQL is not installed'));
    await expect.poll(status).toMatchObject({
      run: { state: 'failed', error: 'CodeQL is not installed' },
    });
  });

  it('refuses other work for CodeQL while it runs', async () => {
    slowRun();
    await start('custom');
    expect((await start('stock')).json()).toEqual({
      message: 'The benchmark is running',
    });
    const analysis = await send({
      method: 'POST',
      url: '/api/analyses',
      payload: { package: 'example@1.0.0' },
    });
    expect(analysis.statusCode).toBe(409);
  });

  it('refuses an unknown query set', async () => {
    expect((await start('all')).statusCode).toBe(400);
  });
});
