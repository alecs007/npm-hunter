import {
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Analysis } from './contract/index.js';
import { AnalysisStore } from './storage.js';

function analysis(
  id: string,
  startedAt = '2026-12-21T12:00:00.000Z',
): Analysis {
  return {
    schemaVersion: 1,
    id,
    startedAt,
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
    findings: [],
    triage: [],
    runs: [],
    decisions: [],
    reports: [],
  };
}

let parent: string;
let directory: string;
let store: AnalysisStore;
beforeEach(() => {
  parent = mkdtempSync(join(tmpdir(), 'npm-hunter-test-'));
  directory = join(parent, 'analyses');
  store = new AnalysisStore(directory);
});
afterEach(() => {
  rmSync(parent, { recursive: true });
});

describe('AnalysisStore', () => {
  it('keeps files private, also after an update', () => {
    const path = store.add(analysis('@scope+a@1.0.0_1'));
    expect(statSync(directory).mode & 0o777).toBe(0o700);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    store.update(analysis('@scope+a@1.0.0_1'));
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readdirSync(directory)).toHaveLength(1);
  });

  it('returns what was saved', () => {
    store.add(analysis('a'));
    expect(store.get('a')).toEqual(analysis('a'));
    expect(store.get('b')).toBeUndefined();
  });

  it('never replaces an analysis when adding', () => {
    store.add(analysis('a'));
    expect(() => store.add(analysis('a'))).toThrow('EEXIST');
  });

  it('does not read files outside its folder', () => {
    writeFileSync(
      join(parent, 'secret.json'),
      JSON.stringify(analysis('secret')),
    );
    expect(store.get('../secret')).toBeUndefined();
  });

  it('keeps the saved version when an update is not valid', () => {
    store.add(analysis('a'));
    expect(() => {
      store.update({ ...analysis('a'), status: 'failed' });
    }).toThrow();
    expect(store.get('a')?.status).toBe('done');
  });

  it('lists the newest first and reports unreadable files', () => {
    store.add(analysis('old', '2026-12-20T12:00:00.000Z'));
    store.add(analysis('new', '2026-12-21T12:00:00.000Z'));
    writeFileSync(join(directory, 'broken.json'), '{');
    const { analyses, unreadable } = store.list();
    expect(analyses.map(({ id }) => id)).toEqual(['new', 'old']);
    expect(unreadable).toEqual(['broken']);
  });
});
