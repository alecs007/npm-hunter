import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { create } from 'tar';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CODEQL_VERSION } from './codeql.js';
import { installCodeql, loadCodeqlTerms } from './install-codeql.js';

let parent: string;
let directory: string;

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
  directory = join(parent, 'tools', 'codeql');
});
afterEach(() => rm(parent, { recursive: true }));

/** Builds an archive with a stand-in for the CodeQL command. */
async function release(version = CODEQL_VERSION) {
  const source = join(parent, 'release');
  await mkdir(join(source, 'codeql'), { recursive: true });
  await writeFile(
    join(source, 'codeql', 'codeql'),
    `#!/bin/sh\necho ${version}\n`,
    { mode: 0o755 },
  );
  const file = join(parent, 'release.tar.zst');
  await create({ file, cwd: source, zstd: true }, ['codeql']);
  const content = await readFile(file);
  return {
    release: {
      url: 'https://example.com/codeql.tar.zst',
      sha256: createHash('sha256').update(content).digest('hex'),
    },
    fetcher: () => Promise.resolve(new Response(new Uint8Array(content))),
  };
}

async function existingInstallation() {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'old'), '');
}

describe('loadCodeqlTerms', () => {
  it('returns the text of the terms', async () => {
    const fetcher = () => Promise.resolve(new Response('The terms'));
    expect(await loadCodeqlTerms(fetcher)).toBe('The terms');
  });

  it.each([
    [
      'answers with an error',
      () => Promise.resolve(new Response('', { status: 404 })),
    ],
    ['cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
  ])('explains when the server %s', async (_, fetcher) => {
    await expect(loadCodeqlTerms(fetcher)).rejects.toThrow(
      'Could not load the terms of CodeQL',
    );
  });
});

describe('installCodeql', () => {
  it('installs a working CodeQL and leaves no temporary files', async () => {
    let received = 0;
    await installCodeql(directory, {
      ...(await release()),
      onProgress: (bytes) => (received = bytes),
    });
    expect(await readdir(join(parent, 'tools'))).toEqual(['codeql']);
    expect(existsSync(join(directory, 'codeql'))).toBe(true);
    expect(received).toBeGreaterThan(0);
  });

  it('replaces an earlier installation and an interrupted attempt', async () => {
    await existingInstallation();
    await mkdir(join(parent, 'tools', 'codeql-setup', 'codeql'), {
      recursive: true,
    });
    await writeFile(
      join(parent, 'tools', 'codeql-setup', 'codeql', 'stale'),
      '',
    );
    await installCodeql(directory, await release());
    expect(await readdir(directory)).toEqual(['codeql']);
  });

  it.each([
    [
      'the hash is wrong',
      'expected hash',
      async () => {
        const good = await release();
        return {
          ...good,
          release: { ...good.release, sha256: '0'.repeat(64) },
        };
      },
    ],
    ['the version is wrong', 'but found 1.0.0', () => release('1.0.0')],
    [
      'the download fails',
      'status 503',
      async () => ({
        ...(await release()),
        fetcher: () => Promise.resolve(new Response('', { status: 503 })),
      }),
    ],
  ])('keeps the earlier installation when %s', async (_, message, options) => {
    await existingInstallation();
    await expect(installCodeql(directory, await options())).rejects.toThrow(
      message,
    );
    expect(await readdir(directory)).toEqual(['old']);
    expect(await readdir(join(parent, 'tools'))).toEqual(['codeql']);
  });
});
