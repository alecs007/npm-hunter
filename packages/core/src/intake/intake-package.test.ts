import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Header } from 'tar';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { intakePackage } from './intake-package.js';

type Entry = {
  path: string;
  content?: string;
  type?: 'File' | 'SymbolicLink' | 'Link' | 'FIFO';
};

const spec = { name: 'example', version: '1.0.0' };
const manifest = {
  ...spec,
  license: 'MIT',
  repository: { url: 'https://example.com/repo' },
};
const packageJson = {
  path: 'package/package.json',
  content: JSON.stringify(manifest),
};

/** Builds an archive by hand, because tar tools refuse to create hostile ones. */
function tar(...entries: Entry[]): Buffer {
  const blocks = entries.flatMap(({ path, content = '', type = 'File' }) => {
    const body = Buffer.from(content);
    const header = Buffer.alloc(512);
    const isLink = type === 'SymbolicLink' || type === 'Link';
    new Header({
      path,
      type,
      size: isLink ? 0 : body.length,
      mode: 0o777,
      ...(isLink && { linkpath: content }),
    }).encode(header);
    return isLink
      ? [header]
      : [header, body, Buffer.alloc((512 - (body.length % 512)) % 512)];
  });
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

function registry(
  tarball: Buffer,
  dist: { tarball?: string; integrity?: string } = {},
) {
  const url = 'https://registry.npmjs.org/example/-/example-1.0.0.tgz';
  const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`;
  const requests: string[] = [];
  const fetcher = (input: string | URL | Request) => {
    const requested = input instanceof Request ? input.url : input.toString();
    requests.push(requested);
    const response =
      requested === 'https://registry.npmjs.org/example/1.0.0'
        ? Response.json({ dist: { tarball: url, integrity, ...dist } })
        : new Response(new Uint8Array(tarball));
    return Promise.resolve(response);
  };
  return { fetcher, requests };
}

let parent: string;
let directory: string;

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
  directory = join(parent, 'package');
});
afterEach(() => rm(parent, { recursive: true }));

const intake = (tarball: Buffer) =>
  intakePackage(spec, directory, registry(tarball).fetcher);

describe('intakePackage', () => {
  it('writes the files and describes the package', async () => {
    const { ref } = await intake(
      tar(packageJson, { path: 'package/lib/a.js', content: 'a' }),
    );
    expect(ref).toMatchObject({
      ...spec,
      license: 'MIT',
      repositoryUrl: 'https://example.com/repo',
    });
    expect(await readFile(join(directory, 'lib/a.js'), 'utf8')).toBe('a');
  });

  it('writes files as not executable and runs no install script', async () => {
    const marker = join(parent, 'marker');
    const scripts = {
      preinstall: `touch ${marker}`,
      postinstall: `touch ${marker}`,
    };
    const content = JSON.stringify({ ...manifest, scripts });
    await intake(tar({ ...packageJson, content }));
    expect((await stat(join(directory, 'package.json'))).mode & 0o111).toBe(0);
    expect(await readdir(parent)).toEqual(['package']);
  });

  it.each<[string, Entry[], string]>([
    ['a path that escapes', [{ path: 'package/../../evil.js' }], 'unsafe path'],
    [
      'a path that escapes from the root',
      [{ path: '../evil.js' }],
      'unsafe path',
    ],
    ['a Windows path', [{ path: 'package/..\\..\\evil.js' }], 'unsafe path'],
    ['a file outside any folder', [{ path: 'evil.js' }], 'unsafe path'],
    [
      'a symlink',
      [{ path: 'package/a', type: 'SymbolicLink', content: '/etc' }],
      'SymbolicLink',
    ],
    [
      'a hard link',
      [{ path: 'package/a', type: 'Link', content: '/etc/passwd' }],
      'type Link',
    ],
    ['a named pipe', [{ path: 'package/a', type: 'FIFO' }], 'type FIFO'],
    [
      'two files at one path',
      [{ path: 'package/a' }, { path: 'other/./a' }],
      'two files',
    ],
  ])('refuses %s and writes nothing', async (_, entries, reason) => {
    await expect(intake(tar(packageJson, ...entries))).rejects.toThrow(reason);
    expect(await readdir(parent)).toEqual([]);
  });

  it('keeps an absolute path inside the folder', async () => {
    await intake(tar(packageJson, { path: '/package/tmp/a.js', content: 'a' }));
    expect(existsSync(join(directory, 'tmp/a.js'))).toBe(true);
  });

  it('refuses a package that unpacks to an enormous size', async () => {
    const bomb = gzipSync(Buffer.alloc(101 * 1024 * 1024));
    expect(bomb.length).toBeLessThan(200_000);
    await expect(intake(bomb)).rejects.toThrow(
      'larger than 104857600 bytes when unpacked',
    );
  });

  it('refuses a package with too many files', async () => {
    const entries = Array.from({ length: 20_001 }, (_, i) => ({
      path: `package/${i.toString()}`,
    }));
    await expect(intake(tar(...entries))).rejects.toThrow(
      'more than 20000 files',
    );
  });

  it('refuses a truncated archive', async () => {
    const whole = tar(packageJson, {
      path: 'package/a.js',
      content: 'a'.repeat(5000),
    });
    await expect(intake(whole.subarray(0, whole.length - 30))).rejects.toThrow(
      'valid gzip',
    );
  });

  it('refuses an archive that ends in the middle of a file', async () => {
    const whole = gunzipSync(
      tar(packageJson, { path: 'package/a.js', content: 'a'.repeat(5000) }),
    );
    await expect(intake(gzipSync(whole.subarray(0, 3000)))).rejects.toThrow();
    expect(await readdir(parent)).toEqual([]);
  });

  it('refuses a download that does not match its hash', async () => {
    const { fetcher } = registry(tar(packageJson), {
      integrity: `sha512-${'A'.repeat(86)}==`,
    });
    await expect(intakePackage(spec, directory, fetcher)).rejects.toThrow(
      'published hash',
    );
  });

  it('downloads only from the npm registry', async () => {
    const { fetcher, requests } = registry(tar(packageJson), {
      tarball: 'https://registry.npmjs.org.evil.test/example.tgz',
    });
    await expect(intakePackage(spec, directory, fetcher)).rejects.toThrow();
    expect(requests).toEqual(['https://registry.npmjs.org/example/1.0.0']);
  });

  it('never follows a redirect', async () => {
    const { fetcher } = registry(tar(packageJson));
    const redirects: unknown[] = [];
    await intakePackage(spec, directory, (input, init) => {
      redirects.push(init?.redirect);
      return fetcher(input);
    });
    expect(redirects).toEqual(['error', 'error']);
  });

  it('stops a download that is too large', async () => {
    const { fetcher } = registry(Buffer.alloc(26 * 1024 * 1024));
    await expect(intakePackage(spec, directory, fetcher)).rejects.toThrow(
      'Download is larger',
    );
  });

  it.each([{ name: 'other' }, { version: '1.0.1' }])(
    'refuses a package that claims to be a different one: %j',
    async (claim) => {
      const content = JSON.stringify({ ...manifest, ...claim });
      await expect(intake(tar({ ...packageJson, content }))).rejects.toThrow(
        'says it is',
      );
    },
  );

  it('reads a package.json that starts with a byte order mark', async () => {
    const content = `\uFEFF${JSON.stringify(manifest)}`;
    expect((await intake(tar({ ...packageJson, content }))).ref).toMatchObject(
      spec,
    );
  });

  it('refuses a package without an approved license and writes nothing', async () => {
    const content = JSON.stringify({ ...manifest, license: 'UNLICENSED' });
    await expect(intake(tar({ ...packageJson, content }))).rejects.toThrow(
      'OSI-approved',
    );
    expect(existsSync(directory)).toBe(false);
  });

  it.each([
    [404, 'does not exist on npm'],
    [503, 'answered with status 503'],
  ])('reports status %i from npm', async (status, message) => {
    const failing = () => Promise.resolve(new Response('{}', { status }));
    await expect(intakePackage(spec, directory, failing)).rejects.toThrow(
      message,
    );
  });
});
