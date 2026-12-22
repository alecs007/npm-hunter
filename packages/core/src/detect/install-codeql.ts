import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { extract } from 'tar';
import { CODEQL_VERSION, createCodeqlDetector } from './codeql.js';

const DOWNLOAD_TIMEOUT_MS = 60 * 60_000;

export type CodeqlRelease = { url: string; sha256: string };

/** The official build with only JavaScript support. It exists for 64-bit Linux only. */
export const CODEQL_RELEASE: CodeqlRelease = {
  url: `https://github.com/github/codeql-action/releases/download/codeql-bundle-v${CODEQL_VERSION}/codeql-bundle-javascript-linux64.tar.zst`,
  sha256: '89ebdf1db6e4ef18e0e7a0112e04f085b5e01b75ac5341121ce75caab654b680',
};

export const CODEQL_TERMS_URL = `https://raw.githubusercontent.com/github/codeql-cli-binaries/v${CODEQL_VERSION}/LICENSE.md`;
export const CODEQL_SIZE = 'about 140 MB to download, 290 MB installed';

/** Throws unless CodeQL can be installed on this computer. */
export function checkPlatform(): void {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('Setup supports only 64-bit Linux on x86');
  }
}

/** Downloads the terms of CodeQL, which the user must accept before installing it. */
export async function loadCodeqlTerms(fetcher = fetch): Promise<string> {
  const response = await fetcher(CODEQL_TERMS_URL).catch(() => undefined);
  if (!response?.ok) {
    throw new Error(
      `Could not load the terms of CodeQL from ${CODEQL_TERMS_URL}`,
    );
  }
  return response.text();
}

type Options = {
  release?: CodeqlRelease;
  fetcher?: typeof fetch;
  onProgress?: (receivedBytes: number, totalBytes: number | undefined) => void;
};

/**
 * Downloads CodeQL and installs it to `directory`, replacing what is there. The
 * existing installation stays in place until the new one is verified and works.
 */
export async function installCodeql(
  directory: string,
  { release = CODEQL_RELEASE, fetcher = fetch, onProgress }: Options = {},
): Promise<void> {
  checkPlatform();
  // A fixed name, so that the next attempt cleans up after an interrupted one.
  const workspace = join(dirname(directory), 'codeql-setup');
  await rm(workspace, { recursive: true, force: true });
  await mkdir(workspace, { recursive: true });
  try {
    const archive = join(workspace, 'codeql.tar.zst');
    const sha256 = await download(release.url, archive, fetcher, onProgress);
    if (sha256 !== release.sha256) {
      throw new Error(
        'The CodeQL download does not match its expected hash, so it was deleted',
      );
    }
    await extract({ file: archive, cwd: workspace, strict: true });
    const unpacked = join(workspace, 'codeql');
    await createCodeqlDetector(join(unpacked, 'codeql'));

    await rm(directory, { recursive: true, force: true });
    await rename(unpacked, directory);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

/** Saves a download and returns the SHA-256 of its content. */
async function download(
  url: string,
  path: string,
  fetcher: typeof fetch,
  onProgress: Options['onProgress'],
): Promise<string> {
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  const body: ReadableStream<Uint8Array> | null = response.body;
  if (!response.ok || !body) {
    throw new Error(
      `The CodeQL download failed with status ${response.status.toString()}`,
    );
  }
  const total = Number(response.headers.get('content-length')) || undefined;
  const hash = createHash('sha256');
  let received = 0;
  const inspect = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      received += chunk.length;
      onProgress?.(received, total);
      done(null, chunk);
    },
  });
  await pipeline(body, inspect, createWriteStream(path));
  return hash.digest('hex');
}
