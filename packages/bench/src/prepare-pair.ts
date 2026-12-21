import { intakePackage, parsePackageSpec } from '@npm-hunter/core';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pair } from './corpus.js';

type Files = ReadonlyMap<string, Buffer>;

const CODE = /(?<!\.d)\.[cm]?[jt]sx?$/;

/**
 * Downloads both versions of a pair and writes the difference between their
 * readable code to `changes.diff`. Returns the folder. No package code is run.
 */
export async function preparePair(
  pair: Pair,
  parent: string,
  fetcher?: typeof fetch,
): Promise<string> {
  const directory = join(
    parent,
    `${pair.package.replace('/', '+')}@${pair.vulnerable}`,
  );
  if (existsSync(directory)) return directory;

  const partial = `${directory}.partial`;
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial, { recursive: true });
  const [vulnerable, patched] = await Promise.all(
    (['vulnerable', 'patched'] as const).map(async (state) => {
      const spec = parsePackageSpec(`${pair.package}@${pair[state]}`);
      return (await intakePackage(spec, join(partial, state), fetcher)).files;
    }),
  );
  if (!vulnerable || !patched) throw new Error('Both versions are required');
  const changes = changedCode(vulnerable, patched)
    .map((file) => diff(partial, file, vulnerable, patched))
    .join('');
  await writeFile(join(partial, 'changes.diff'), changes);
  await rename(partial, directory);
  return directory;
}

function changedCode(before: Files, after: Files): string[] {
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((file) => CODE.test(file))
    .filter((file) => {
      const [a, b] = [before.get(file), after.get(file)];
      return !(a && b && a.equals(b)) && [a, b].every(isReadable);
    })
    .sort();
}

/** Minified code has very long lines. CodeQL skips it too. */
function isReadable(content: Buffer | undefined): boolean {
  if (!content) return true;
  const text = content.toString('utf8');
  return text.length / text.split('\n').length <= 200;
}

function diff(
  directory: string,
  file: string,
  before: Files,
  after: Files,
): string {
  const result = spawnSync(
    'git',
    [
      'diff',
      '--no-index',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      '--unified=10',
      '--',
      before.has(file) ? join('vulnerable', file) : '/dev/null',
      after.has(file) ? join('patched', file) : '/dev/null',
    ],
    { cwd: directory, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 },
  );
  // Git exits with 1 when the files differ.
  if (result.status !== 1) {
    throw new Error(`Could not compare ${file}: ${result.stderr}`);
  }
  return result.stdout;
}
