import { intakePackage, parsePackageSpec } from '@npm-hunter/core';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { Pair } from './corpus.js';

/** File contents by path, for the readable code of a package. */
export type Code = ReadonlyMap<string, string>;

const CODE = /(?<!\.d)\.[cm]?[jt]sx?$/;
/** Tests are not part of the fix, even when they change with it. */
const TEST = /(^|\/)(tests?|__tests__|specs?)\/|\.(test|spec)\.[cm]?[jt]sx?$/;

/** Returns the readable code of both versions. Downloads them once, and runs none of it. */
export async function fetchPair(
  pair: Pair,
  parent: string,
  fetcher?: typeof fetch,
): Promise<{ vulnerable: Code; patched: Code }> {
  const [vulnerable, patched] = await Promise.all(
    [pair.vulnerable, pair.patched].map((version) =>
      fetchCode(`${pair.package}@${version}`, parent, fetcher),
    ),
  );
  if (!vulnerable || !patched) throw new Error('Both versions are required');
  return { vulnerable, patched };
}

async function fetchCode(
  input: string,
  parent: string,
  fetcher?: typeof fetch,
): Promise<Code> {
  const directory = join(parent, input.replace('/', '+'), 'package');
  if (!existsSync(directory)) {
    const partial = join(parent, `${input.replace('/', '+')}.partial`);
    await rm(partial, { recursive: true, force: true });
    await mkdir(partial, { recursive: true });
    const spec = parsePackageSpec(input);
    await intakePackage(spec, join(partial, 'package'), fetcher);
    await rename(partial, join(directory, '..'));
  }
  const code = new Map<string, string>();
  for (const entry of await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !CODE.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    const content = await readFile(path, 'utf8');
    const file = relative(directory, path);
    if (!TEST.test(file) && isReadable(content)) code.set(file, content);
  }
  return code;
}

/** Minified code has very long lines. CodeQL skips it too. */
export function isReadable(content: string): boolean {
  return content.length / content.split('\n').length <= 200;
}
