import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { create } from 'tar';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { fetchPair } from './fetch-pair.js';

const pair = {
  advisory: 'GHSA-aaaa-bbbb-cccc',
  package: 'example',
  vulnerable: '1.0.0',
  patched: '1.0.1',
  fix: 'https://github.com/example/example/commit/abc1234',
  split: 'development' as const,
};

let parent: string;
let requests: string[];
let fetcher: typeof fetch;

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
  requests = [];
  const tarballs = new Map<string, Buffer>();
  for (const version of ['1.0.0', '1.0.1']) {
    tarballs.set(
      version,
      await pack(version, {
        'index.js': `set(${version});\n`,
        'index.min.js': `x('${'a'.repeat(300)}');`,
        'types.d.ts': 'export {};\n',
        'test/index.js': 'test();\n',
        'index.test.js': 'test();\n',
        'README.md': 'text\n',
      }),
    );
  }
  fetcher = (input) => {
    const url = input instanceof Request ? input.url : input.toString();
    requests.push(url);
    const version = /1\.0\.\d/.exec(url)?.[0] ?? '';
    const tarball = tarballs.get(version) ?? Buffer.alloc(0);
    const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`;
    return Promise.resolve(
      url.endsWith('.tgz')
        ? new Response(new Uint8Array(tarball))
        : Response.json({
            dist: {
              tarball: `https://registry.npmjs.org/example/-/example-${version}.tgz`,
              integrity,
            },
          }),
    );
  };
});
afterEach(() => rm(parent, { recursive: true }));

async function pack(version: string, files: Record<string, string>) {
  const source = join(parent, 'source', version);
  const manifest = JSON.stringify({ name: 'example', version, license: 'MIT' });
  for (const [name, content] of Object.entries({
    ...files,
    'package.json': manifest,
  })) {
    await mkdir(join(source, 'package', name, '..'), { recursive: true });
    await writeFile(join(source, 'package', name), content);
  }
  const file = join(source, 'package.tgz');
  await create({ file, cwd: source, gzip: true }, ['package']);
  return readFile(file);
}

it('returns only readable code that is not a test', async () => {
  const { vulnerable, patched } = await fetchPair(pair, parent, fetcher);
  expect([...vulnerable]).toEqual([['index.js', 'set(1.0.0);\n']]);
  expect([...patched]).toEqual([['index.js', 'set(1.0.1);\n']]);
});

it('downloads once, and replaces an interrupted download', async () => {
  await mkdir(join(parent, 'example@1.0.0.partial', 'package'), {
    recursive: true,
  });
  await fetchPair(pair, parent, fetcher);
  const downloads = requests.length;
  expect(downloads).toBe(4);
  await fetchPair(pair, parent, fetcher);
  expect(requests).toHaveLength(downloads);
});
