import { AnalysisStore } from '@npm-hunter/core';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from './server.js';
import type { CodeqlSetup } from './setup-routes.js';

const host = '127.0.0.1:4770';
const download = {
  url: 'https://example.com/codeql.tar.zst',
  directory: '/tools/codeql',
  size: 'about 140 MB',
};

let directory: string;
let server: FastifyInstance;
let installed: boolean;
let install: CodeqlSetup['install'];
let terms: () => Promise<string>;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'npm-hunter-test-'));
  installed = false;
  install = () => Promise.resolve();
  terms = () => Promise.resolve('The terms');
  server = createServer({
    store: new AnalysisStore(join(directory, 'analyses')),
    start: () => Promise.reject(new Error('CodeQL is not installed')),
    codeqlSetup: {
      download,
      isInstalled: () => Promise.resolve(installed),
      loadTerms: () => terms(),
      install: (onProgress) => install(onProgress),
    },
    benchmark: {
      read: () => Promise.resolve(null),
      run: () => Promise.reject(new Error('Not used')),
    },
    triageBenchmark: {
      read: () => Promise.resolve([]),
      models: () => Promise.resolve([]),
      run: () => Promise.reject(new Error('Not used')),
    },
    models: () => Promise.resolve([]),
    retriage: () => Promise.reject(new Error('Not used')),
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
const status = async () => (await send({ url: '/api/codeql' })).json<unknown>();
const accept = (payload: object = { acceptTerms: true }) =>
  send({ method: 'POST', url: '/api/codeql/install', payload });

/** An installation that waits until the test finishes it. */
function slowInstall() {
  let finish: (error?: Error) => void = () => undefined;
  install = (onProgress) => {
    onProgress(50, 200);
    return new Promise<void>((resolve, reject) => {
      finish = (error) => {
        if (error) {
          reject(error);
        } else {
          installed = true;
          resolve();
        }
      };
    });
  };
  return (error?: Error) => {
    finish(error);
  };
}

describe('CodeQL setup', () => {
  it('says where CodeQL comes from before it is installed', async () => {
    expect(await status()).toEqual({ state: 'missing', download, error: null });
  });

  it('installs CodeQL, showing the progress, once the terms are accepted', async () => {
    const finish = slowInstall();
    const response = await accept();
    expect(response.statusCode).toBe(202);
    expect(await status()).toEqual({
      state: 'installing',
      receivedBytes: 50,
      totalBytes: 200,
    });
    finish();
    await expect.poll(status).toEqual({ state: 'ready' });
  });

  it('keeps the reason when the installation fails', async () => {
    const finish = slowInstall();
    await accept();
    finish(new Error('The CodeQL download failed with status 503'));
    await expect.poll(status).toMatchObject({
      state: 'missing',
      error: 'The CodeQL download failed with status 503',
    });
  });

  it.each([
    ['nothing', {}],
    ['false', { acceptTerms: false }],
  ])('installs nothing when the request accepts %s', async (_, payload) => {
    let called = false;
    install = () => {
      called = true;
      return Promise.resolve();
    };
    const response = await accept(payload);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      message: 'Accept the terms of CodeQL to install it',
    });
    expect(called).toBe(false);
  });

  it('refuses to install CodeQL twice', async () => {
    installed = true;
    expect((await accept()).statusCode).toBe(409);
  });

  it('refuses an analysis while CodeQL is being installed', async () => {
    slowInstall();
    await accept();
    const response = await send({
      method: 'POST',
      url: '/api/analyses',
      payload: { package: 'example@1.0.0' },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ message: 'CodeQL is being installed' });
    expect((await accept()).statusCode).toBe(409);
  });

  it('passes on the terms of CodeQL', async () => {
    const response = await send({ url: '/api/codeql/terms' });
    expect(response.json()).toEqual({ terms: 'The terms' });
  });

  it('explains when the terms cannot be loaded', async () => {
    terms = () => Promise.reject(new Error('Could not load the terms'));
    const response = await send({ url: '/api/codeql/terms' });
    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual({ message: 'Could not load the terms' });
  });
});
