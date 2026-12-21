import { createHash } from 'node:crypto';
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
import { afterEach, beforeEach, expect, it } from 'vitest';
import { corpusSchema } from './corpus.js';
import { labelStatus } from './label-status.js';
import { preparePair } from './prepare-pair.js';

let parent: string;
let fetcher: typeof fetch;

const minified = (value: string) => `x('${value.repeat(300)}');`;

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
  const tarballs = new Map([
    [
      '1.0.0',
      await pack('1.0.0', {
        'index.js': 'let a;\nt[k] = v;\n',
        'index.min.js': minified('a'),
        'same.js': 'same;\n',
      }),
    ],
    [
      '1.0.1',
      await pack('1.0.1', {
        'index.js': 'let a;\nif (ok) t[k] = v;\n',
        'index.min.js': minified('b'),
        'same.js': 'same;\n',
        'new.js': 'added;\n',
      }),
    ],
  ]);
  fetcher = (input) => {
    const url = input instanceof Request ? input.url : input.toString();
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
  await mkdir(join(source, 'package'), { recursive: true });
  const manifest = JSON.stringify({ name: 'example', version, license: 'MIT' });
  for (const [name, content] of Object.entries({
    ...files,
    'package.json': manifest,
  })) {
    await writeFile(join(source, 'package', name), content);
  }
  const file = join(source, 'package.tgz');
  await create({ file, cwd: source, gzip: true }, ['package']);
  return readFile(file);
}

function status(label: unknown) {
  const corpus = corpusSchema.parse([
    {
      advisory: 'GHSA-aaaa-bbbb-cccc',
      package: 'example',
      vulnerable: '1.0.0',
      patched: '1.0.1',
      fix: 'https://github.com/example/example/commit/abc1234',
      split: 'development',
      label,
    },
  ]);
  const directory = join(parent, 'benchmark');
  return labelStatus(corpus, 'development', (pair) =>
    preparePair(pair, directory, fetcher),
  );
}

it('prepares the next pair with the changes in its readable code', async () => {
  const directory = join(parent, 'benchmark', 'example@1.0.0');
  await mkdir(join(`${directory}.partial`, 'vulnerable'), { recursive: true });

  expect(await status(null)).toContain('Next: example 1.0.0 -> 1.0.1');
  expect(await readdir(join(parent, 'benchmark'))).toEqual(['example@1.0.0']);
  const changes = await readFile(join(directory, 'changes.diff'), 'utf8');
  expect(changes).toContain('-t[k] = v;\n+if (ok) t[k] = v;');
  expect(changes).toContain('+added;');
  expect(changes).not.toContain('index.min.js');
  expect(changes).not.toContain('same.js');
});

it('shows the code that a label points to', async () => {
  const label = {
    verdict: 'accepted',
    vulnerable: ['index.js:2'],
    patched: ['index.js:2'],
  };
  const text = await status(label);
  expect(text).toContain('vulnerable index.js:2  t[k] = v;');
  expect(text).toContain('patched index.js:2  if (ok) t[k] = v;');
  expect(text).toContain('1 of 12 development pairs accepted');
});

it.each([
  ['index.js:3', 'is empty'],
  ['index.js:9', 'is empty'],
  ['other.js:1', 'There is no file'],
])('refuses a label for %s', async (location, message) => {
  const label = { verdict: 'accepted', vulnerable: [location], patched: [] };
  await expect(status(label)).rejects.toThrow(message);
});
