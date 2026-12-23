import {
  AnalysisStore,
  SANDBOX_IMAGE,
  type StartedAnalysis,
} from '@npm-hunter/core';
import type { Analysis } from '@npm-hunter/core/contract';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from './server.js';

const hasPodman =
  process.env['CI'] !== undefined ||
  spawnSync('podman', ['--version']).status === 0;

const host = '127.0.0.1:4770';
const origin = `http://${host}`;
const location = {
  file: 'index.js',
  startLine: 1,
  startColumn: 1,
  endLine: 1,
  endColumn: 2,
  snippet: { startLine: 1, text: 'a' },
};
const running: Analysis = {
  schemaVersion: 1,
  id: '@scope+example@1.0.0_1',
  startedAt: '2026-12-21T12:00:00.000Z',
  package: {
    name: '@scope/example',
    version: '1.0.0',
    integrity: 'sha512-x',
    license: 'MIT',
    repositoryUrl: null,
  },
  status: 'running',
  error: null,
  engine: { codeql: '2.27.7', queryPack: '2.5.2' },
  warnings: [],
  findings: [],
  triage: [],
  runs: [],
  decisions: [],
  reports: [],
};
const findingId = 'dist/index.js:1:1:1:2';
const done: Analysis = {
  ...running,
  status: 'done',
  findings: [
    {
      id: findingId,
      sink: location,
      matches: [{ ruleId: 'rule', message: '', path: [location] }],
      copies: [],
    },
  ],
};
const url = `/api/analyses/${encodeURIComponent(running.id)}`;
const decisionUrl = `${url}/findings/${encodeURIComponent(findingId)}/decision`;

let directory: string;
let store: AnalysisStore;
let server: FastifyInstance;
let requested: string[];
let start: () => Promise<StartedAnalysis>;
let retriage: Parameters<typeof createServer>[0]['retriage'];

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'npm-hunter-test-'));
  writeFileSync(join(directory, 'index.html'), '<title>npm-hunter</title>');
  store = new AnalysisStore(join(directory, 'analyses'));
  requested = [];
  start = () => Promise.resolve({ running, finished: Promise.resolve(done) });
  retriage = () => Promise.reject(new Error('Not used'));
  server = createServer({
    store,
    start: ({ name, version }) => {
      requested.push(`${name}@${version}`);
      return start();
    },
    codeqlSetup: {
      download: { url: 'https://example.com/codeql', directory, size: '' },
      isInstalled: () => Promise.resolve(true),
      loadTerms: () => Promise.resolve(''),
      install: () => Promise.resolve(),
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
    models: () => Promise.resolve(['model:7b']),
    retriage: (input) => retriage(input),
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
  server.inject({ ...options, headers: { host, origin, ...options.headers } });
const analyse = (input: string) =>
  send({ method: 'POST', url: '/api/analyses', payload: { package: input } });
const message = (response: { json: () => unknown }) =>
  (response.json() as { message: string }).message;

describe('access', () => {
  it('serves the page with a strict content policy', async () => {
    const response = await server.inject({ url: '/', headers: { host } });
    expect(response.body).toContain('npm-hunter');
    expect(response.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
  });

  it('refuses reads through another host name', async () => {
    store.add(done);
    for (const other of ['evil.test:4770', 'evil.test', '127.0.0.1:80']) {
      expect(
        (await server.inject({ url, headers: { host: other } })).statusCode,
      ).toBe(403);
    }
  });

  it.each([
    ['another website', { origin: 'https://evil.test' }],
    ['another port', { origin: 'http://127.0.0.1:3000' }],
    ['a sandboxed page', { origin: 'null' }],
  ])('refuses reads and writes from %s', async (_, headers) => {
    const payload = { package: 'example@1.0.0' };
    const write = await send({
      method: 'POST',
      url: '/api/analyses',
      payload,
      headers,
    });
    expect(write.statusCode).toBe(403);
    expect((await send({ url: '/api/analyses', headers })).statusCode).toBe(
      403,
    );
    expect(requested).toEqual([]);
  });

  it('refuses writes that do not name their origin', async () => {
    const payload = { package: 'example@1.0.0' };
    const options = {
      method: 'POST' as const,
      url: '/api/analyses',
      payload,
      headers: { host },
    };
    expect((await server.inject(options)).statusCode).toBe(403);
    expect(requested).toEqual([]);
  });

  it('refuses a body that is not JSON', async () => {
    const response = await send({
      method: 'POST',
      url: '/api/analyses',
      payload: '{"package":"example@1.0.0"}',
      headers: { 'content-type': 'text/plain' },
    });
    expect(response.statusCode).toBe(415);
  });
});

describe('analyses', () => {
  it('starts an analysis, reports it as running and saves the result', async () => {
    let finish: (analysis: Analysis) => void = () => undefined;
    const finished = new Promise<Analysis>((resolve) => (finish = resolve));
    start = () => Promise.resolve({ running, finished });

    const response = await analyse('@scope/example@1.0.0');
    expect(response.statusCode).toBe(202);
    expect(requested).toEqual(['@scope/example@1.0.0']);
    expect((await send({ url })).json()).toEqual(running);
    expect((await send({ url: '/api/analyses' })).json()).toMatchObject([
      { status: 'running' },
    ]);

    const second = await analyse('other@1.0.0');
    expect(second.statusCode).toBe(409);

    finish(done);
    await finished;
    await expect
      .poll(async () => (await send({ url })).json<unknown>())
      .toEqual(done);
    expect(store.get(running.id)).toEqual(done);
    expect((await send({ url: '/api/analyses' })).json()).toEqual([
      {
        id: running.id,
        startedAt: running.startedAt,
        name: '@scope/example',
        version: '1.0.0',
        status: 'done',
        findingCount: 1,
        incomplete: false,
      },
    ]);
  });

  it('marks an analysis with warnings as incomplete', async () => {
    store.add({
      ...done,
      warnings: [{ code: 'minified-entry', message: 'Skipped' }],
    });
    const response = await send({ url: '/api/analyses' });
    expect(response.json()).toMatchObject([{ incomplete: true }]);
  });

  it('explains why a package is refused, and accepts another one afterwards', async () => {
    start = () => Promise.reject(new Error('No approved license'));
    const refused = await analyse('example@1.0.0');
    expect(refused.statusCode).toBe(422);
    expect(message(refused)).toBe('No approved license');

    expect(message(await analyse('example@latest'))).toContain('exact version');
    start = () => Promise.resolve({ running, finished: Promise.resolve(done) });
    expect((await analyse('example@1.0.0')).statusCode).toBe(202);
  });

  it('accepts one package per request', async () => {
    const payload = { package: ['a@1.0.0', 'b@1.0.0'] };
    const response = await send({
      method: 'POST',
      url: '/api/analyses',
      payload,
    });
    expect(response.statusCode).toBe(400);
  });

  it('reports an analysis that does not exist', async () => {
    expect((await send({ url: '/api/analyses/..%2Findex' })).statusCode).toBe(
      404,
    );
  });
});

describe('decisions', () => {
  const decide = (outcome: string, target = decisionUrl) =>
    send({ method: 'PUT', url: target, payload: { outcome, note: 'because' } });

  it('saves a decision and replaces an earlier one', async () => {
    const run = {
      findingId,
      scriptHash: 'a',
      imageDigest: 'b',
      pollutedKeys: ['x'],
      exitCode: 0,
      timedOut: false,
      ranAt: running.startedAt,
    };
    store.add({ ...done, runs: [run] });
    expect((await decide('rejected')).statusCode).toBe(200);
    const response = await decide('confirmed');
    expect(response.json()).toEqual(store.get(running.id));
    expect(store.get(running.id)?.decisions).toMatchObject([
      { findingId, outcome: 'confirmed', note: 'because' },
    ]);
  });

  it('refuses to confirm a finding that was not reproduced', async () => {
    store.add(done);
    const response = await decide('confirmed');
    expect(response.statusCode).toBe(400);
    expect(message(response)).toContain('requires a sandbox run');
    expect(store.get(running.id)?.decisions).toEqual([]);
  });

  it('refuses a decision for a finding that does not exist', async () => {
    store.add(done);
    expect(
      (await decide('rejected', `${url}/findings/other/decision`)).statusCode,
    ).toBe(400);
  });
});

describe('triage', () => {
  const triageUrl = `${url}/findings/${encodeURIComponent(findingId)}/triage`;
  const input = { model: 'model:7b', promptVersion: 'triage/v2' as const };
  const ask = (payload: object = input) =>
    send({ method: 'POST', url: triageUrl, payload });
  const prepareSource = () => {
    mkdirSync(
      join(directory, 'sandbox', done.id, 'node_modules', '@scope', 'example'),
      { recursive: true },
    );
  };

  it("asks the model again and replaces the finding's triage entry", async () => {
    store.add(done);
    prepareSource();
    retriage = (request) =>
      Promise.resolve({
        status: 'ok',
        findingId: request.finding.id,
        verdict: 'likely-exploitable',
        rationale: 'Because.',
        provenance: {
          model: request.model,
          modelDigest: 'abc',
          promptVersion: request.promptVersion,
          inputHash: 'hash',
        },
      });
    const response = await ask();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      triage: [{ findingId, verdict: 'likely-exploitable' }],
    });
    expect(store.get(running.id)?.triage).toHaveLength(1);
  });

  it('refuses to ask before the sandbox has the real code', async () => {
    store.add(done);
    const response = await ask();
    expect(response.statusCode).toBe(409);
    expect(message(response)).toContain('Set up the sandbox');
  });

  it('refuses a finding that does not exist', async () => {
    store.add(done);
    prepareSource();
    const response = await send({
      method: 'POST',
      url: `${url}/findings/other/triage`,
      payload: input,
    });
    expect(response.statusCode).toBe(404);
  });
});

describe('reports', () => {
  const reportUrl = `${url}/findings/${encodeURIComponent(findingId)}/report`;
  const confirmed: Analysis = {
    ...done,
    runs: [
      {
        findingId,
        scriptHash: 'a',
        imageDigest: 'b',
        pollutedKeys: ['x'],
        exitCode: 0,
        timedOut: false,
        ranAt: running.startedAt,
      },
    ],
    decisions: [
      {
        findingId,
        outcome: 'confirmed',
        note: '',
        decidedAt: running.startedAt,
      },
    ],
  };
  const create = () => send({ method: 'POST', url: reportUrl });
  const save = (payload: object, target = reportUrl) =>
    send({ method: 'PUT', url: target, payload });
  const saved = () => store.get(running.id)?.reports;

  it('creates, changes and deletes a report', async () => {
    store.add(confirmed);
    const response = await create();
    expect(response.json()).toEqual(store.get(running.id));
    const [draft] = saved() ?? [];
    expect(draft).toMatchObject({ findingId, status: 'draft' });

    await save({ ...draft, title: 'Changed' });
    expect(saved()).toEqual([{ ...draft, title: 'Changed' }]);

    expect((await send({ method: 'DELETE', url: reportUrl })).statusCode).toBe(
      200,
    );
    expect(saved()).toEqual([]);
  });

  it('does not replace a report with a new draft', async () => {
    store.add(confirmed);
    await create();
    await save({ ...saved()?.[0], title: 'Changed' });
    expect((await create()).statusCode).toBe(409);
    expect(saved()).toMatchObject([{ title: 'Changed' }]);
  });

  it.each([
    ['was not reproduced', { runs: [], decisions: [] }],
    ['is not confirmed', { decisions: [] }],
  ])('refuses a report for a finding that %s', async (_, change) => {
    store.add({ ...confirmed, ...change });
    const response = await create();
    expect(response.statusCode).toBe(400);
    expect(message(response)).toContain('requires a confirmed finding');
    expect(saved()).toEqual([]);
  });

  it('refuses to mark an incomplete report as ready', async () => {
    store.add(confirmed);
    await create();
    const response = await save({ ...saved()?.[0], status: 'ready' });
    expect(response.statusCode).toBe(400);
    expect(message(response)).toContain('Complete every TODO');
    expect(saved()).toMatchObject([{ status: 'draft' }]);
  });

  it('refuses a report that belongs to another finding', async () => {
    store.add(confirmed);
    await create();
    const report = { ...saved()?.[0], findingId: 'other' };
    expect(message(await save(report))).toContain('another finding');
  });

  it('keeps the report when the user tries to reject the finding', async () => {
    store.add(confirmed);
    await create();
    const response = await send({
      method: 'PUT',
      url: decisionUrl,
      payload: { outcome: 'rejected', note: '' },
    });
    expect(response.statusCode).toBe(400);
    expect(message(response)).toContain('Delete the report');
    expect(saved()).toHaveLength(1);
  });
});

describe('sandbox', () => {
  const sandboxUrl = `${url}/findings/${encodeURIComponent(findingId)}/sandbox`;
  const folder = () => join(directory, 'sandbox', running.id);
  const run = (payload: object) =>
    send({ method: 'POST', url: `${sandboxUrl}/run`, payload });

  // Creating the folder stands for the installation, so these tests need no network.
  const install = () => {
    mkdirSync(folder(), { recursive: true });
    chmodSync(folder(), 0o755);
  };

  it('creates a script, and saves changes to it', async () => {
    store.add(done);
    install();
    expect((await send({ url: sandboxUrl })).json()).toEqual({ script: null });

    const created = await send({ method: 'POST', url: sandboxUrl });
    expect(created.body).toContain('TODO');
    expect((await send({ url: sandboxUrl })).json()).toEqual(created.json());

    const payload = { script: 'changed' };
    await send({ method: 'PUT', url: sandboxUrl, payload });
    expect((await send({ url: sandboxUrl })).json()).toEqual(payload);
  });

  it('refuses to save or run before the sandbox is set up', async () => {
    store.add(done);
    const payload = { script: 'x' };
    for (const response of [
      await send({ method: 'PUT', url: sandboxUrl, payload }),
      await run(payload),
    ]) {
      expect(response.statusCode).toBe(409);
      expect(message(response)).toContain('Set up the sandbox first');
    }
    expect(existsSync(folder())).toBe(false);
  });

  it('refuses a finding that does not exist', async () => {
    store.add(done);
    const other = `${url}/findings/${encodeURIComponent('../../x')}/sandbox`;
    expect((await send({ url: other })).statusCode).toBe(404);
    expect((await send({ method: 'POST', url: other })).statusCode).toBe(404);
  });

  it.skipIf(!hasPodman)(
    'runs the script it receives, one at a time, and saves the result',
    async () => {
      const pull = ['pull', '--quiet', '--policy=missing', SANDBOX_IMAGE];
      expect(spawnSync('podman', pull).status).toBe(0);
      store.add(done);
      install();
      await send({ method: 'POST', url: sandboxUrl });
      const payload = {
        script: `export default () => { console.log('hi \u001b[2J'); Object.prototype.polluted = 1; };`,
      };
      const [first, second] = await Promise.all([run(payload), run(payload)]);
      expect([first.statusCode, second.statusCode].sort()).toEqual([200, 409]);

      const answer = first.statusCode === 200 ? first : second;
      expect(answer.json()).toMatchObject({ output: 'hi \uFFFD[2J' });
      expect(store.get(running.id)?.runs).toMatchObject([
        { findingId, pollutedKeys: ['polluted'] },
      ]);
      expect((await run(payload)).statusCode).toBe(200);
    },
    120_000,
  );
});
