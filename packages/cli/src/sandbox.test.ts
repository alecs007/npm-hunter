import { AnalysisStore, SANDBOX_IMAGE } from '@npm-hunter/core';
import type { Analysis } from '@npm-hunter/core/contract';
import { spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepare, run } from './sandbox.js';

const spec = { name: 'example', version: '1.0.0' };
const sink = {
  file: 'index.js',
  startLine: 1,
  startColumn: 1,
  endLine: 1,
  endColumn: 2,
  snippet: { startLine: 1, text: '' },
};

function analysis(id: string, startedAt: string): Analysis {
  return {
    schemaVersion: 1,
    id,
    startedAt,
    package: {
      ...spec,
      integrity: 'sha512-x',
      license: 'MIT',
      repositoryUrl: null,
    },
    status: 'done',
    error: null,
    engine: { codeql: '1', queryPack: '1' },
    warnings: [],
    findings: [
      {
        id: 'finding',
        sink,
        matches: [{ ruleId: 'rule', message: '', path: [sink] }],
        copies: [],
      },
    ],
    triage: [],
    runs: [],
    decisions: [],
    reports: [],
  };
}

let parent: string;
let store: AnalysisStore;

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
  store = new AnalysisStore(join(parent, 'analyses'));
  store.add(analysis('old', '2026-01-01T00:00:00.000Z'));
  store.add(analysis('new', '2026-01-02T00:00:00.000Z'));
  store.add({
    ...analysis('failed', '2026-01-03T00:00:00.000Z'),
    status: 'failed',
    error: 'Stopped',
    findings: [],
  });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(parent, { recursive: true });
});

const hasPodman =
  process.env['CI'] !== undefined ||
  spawnSync('podman', ['--version']).status === 0;

it.skipIf(!hasPodman)(
  'saves a run to the newest finished analysis',
  async () => {
    const pull = ['pull', '--quiet', '--policy=missing', SANDBOX_IMAGE];
    expect(spawnSync('podman', pull).status).toBe(0);
    const log = vi.spyOn(console, 'log').mockReturnValue();
    const directory = join(parent, 'sandbox', 'new');
    await mkdir(directory, { recursive: true });
    await chmod(directory, 0o755);
    await writeFile(
      join(directory, 'finding-1.mjs'),
      `export default () => { console.log('\\u001b[2J'); Object.prototype.polluted = 1; };`,
    );
    await run(store, join(parent, 'sandbox'), spec, 1);
    expect(store.get('new')?.runs).toMatchObject([
      { findingId: 'finding', pollutedKeys: ['polluted'] },
    ]);
    expect(store.get('old')?.runs).toEqual([]);
    const printed = log.mock.calls.flat().join('\n');
    expect(printed).toContain('Object.prototype was polluted: polluted');
    expect(printed).not.toContain('\u001b');
  },
  120_000,
);

it('asks to prepare first when there is no script', async () => {
  await expect(run(store, join(parent, 'sandbox'), spec, 1)).rejects.toThrow(
    'npm-hunter sandbox prepare example@1.0.0 1',
  );
});

it('asks to analyse the package first', async () => {
  const other = { ...spec, version: '2.0.0' };
  await expect(prepare(store, parent, other, 1)).rejects.toThrow(
    'npm-hunter analyze example@2.0.0',
  );
});
