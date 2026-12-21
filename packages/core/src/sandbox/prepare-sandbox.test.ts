import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Analysis, Finding } from '../contract/index.js';
import { checkLockfile, prepareSandbox } from './prepare-sandbox.js';

const ref = {
  name: '@scope/example',
  version: '1.0.0',
  integrity: 'sha512-good',
  license: 'MIT',
  repositoryUrl: null,
};

function finding(file: string, text: string): Finding {
  const sink = {
    file,
    startLine: 6,
    startColumn: 1,
    endLine: 6,
    endColumn: 2,
    snippet: { startLine: 6, text },
  };
  const path = [{ ...sink, startLine: 2 }];
  return {
    id: 'finding',
    sink,
    matches: [{ ruleId: 'rule', message: '', path }],
    copies: [],
  };
}

const analysis: Analysis = {
  schemaVersion: 1,
  id: 'analysis',
  startedAt: '2026-01-01T00:00:00.000Z',
  package: ref,
  status: 'done',
  error: null,
  engine: { codeql: '1', queryPack: '1' },
  warnings: [],
  findings: [
    finding('index.js', 't[k] = v;'),
    finding(
      'a.js\nimport "bad";',
      'a\u2028import "bad";\u2029import "bad";\r\nimport "bad";',
    ),
  ],
  triage: [],
  runs: [],
  decisions: [],
  reports: [],
};

describe('prepareSandbox', () => {
  let parent: string;

  beforeEach(async () => {
    parent = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
    // Already installed, so that these tests need no network.
    await mkdir(join(parent, analysis.id));
  });
  afterEach(() => rm(parent, { recursive: true }));

  it('creates a script that names the finding but contains no attack', async () => {
    const path = await prepareSandbox(parent, analysis, 1);
    expect(await readFile(path, 'utf8')).toBe(`// @scope/example@1.0.0
// Possible prototype pollution at index.js:6
//
// t[k] = v;
import * as target from "@scope/example";

export default async function attack() {
  // TODO: call the package with input that an attacker could control.
  // The input may enter at index.js:2.
  // Do not write to Object.prototype yourself, because that would prove nothing.
}
`);
  });

  it('keeps package code inside the comment', async () => {
    const path = await prepareSandbox(parent, analysis, 2);
    const lines = (await readFile(path, 'utf8')).split(/[\n\r\u2028\u2029]/);
    expect(lines.filter((line) => line.includes('bad'))).not.toHaveLength(0);
    for (const line of lines.filter((line) => line.includes('bad'))) {
      expect(line).toMatch(/^ *\/\//);
    }
  });

  it('never overwrites a script', async () => {
    const path = await prepareSandbox(parent, analysis, 1);
    await writeFile(path, 'edited');
    await prepareSandbox(parent, analysis, 1);
    expect(await readFile(path, 'utf8')).toBe('edited');
  });

  it('refuses a finding that does not exist', async () => {
    await expect(prepareSandbox(parent, analysis, 3)).rejects.toThrow(
      'no finding 3',
    );
  });
});

describe('checkLockfile', () => {
  const target = {
    resolved: 'https://registry.npmjs.org/@scope/example/-/example-1.0.0.tgz',
    integrity: 'sha512-good',
  };
  const lockfile = (packages: object) => ({
    packages: { '': {}, 'node_modules/@scope/example': target, ...packages },
  });

  it('accepts registry packages and what they bundle', () => {
    const bundled = {
      'node_modules/@scope/example/node_modules/a': { inBundle: true },
    };
    expect(() => {
      checkLockfile(lockfile(bundled), ref);
    }).not.toThrow();
  });

  it.each([
    [
      'a different package',
      { 'node_modules/@scope/example': { ...target, integrity: 'sha512-bad' } },
      'not the one',
    ],
    ['a missing package', { 'node_modules/@scope/example': undefined }, ''],
    [
      'another host',
      {
        'node_modules/a': {
          resolved: 'https://registry.npmjs.org.example.com/a.tgz',
        },
      },
      'npm registry',
    ],
    [
      'a git dependency',
      { 'node_modules/a': { resolved: 'git+ssh://git@github.com/a/a.git' } },
      'npm registry',
    ],
    ['an unknown source', { 'node_modules/a': {} }, 'npm registry'],
  ])('refuses %s', (_, packages, message) => {
    expect(() => {
      checkLockfile(lockfile(packages), ref);
    }).toThrow(message);
  });
});
