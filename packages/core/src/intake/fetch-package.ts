import { createHash } from 'node:crypto';
import type { ReadableStream } from 'node:stream/web';
import { z } from 'zod';
import type { PackageSpec } from './package-spec.js';

const REGISTRY = 'https://registry.npmjs.org/';
const TIMEOUT_MS = 60_000;
const MAX_MANIFEST_BYTES = 5 * 1024 * 1024;
const MAX_TARBALL_BYTES = 25 * 1024 * 1024;

const manifestSchema = z.object({
  dist: z.object({
    tarball: z.string().startsWith(REGISTRY),
    integrity: z.string().regex(/^sha512-[A-Za-z0-9+/]+=*$/),
  }),
});

export type FetchedPackage = { tarball: Buffer; integrity: string };

/** Downloads one published version from npm and checks it against the registry's hash. */
export async function fetchPackage(
  { name, version }: PackageSpec,
  fetcher: typeof fetch = fetch,
): Promise<FetchedPackage> {
  const id = `${name}@${version}`;
  const get = async (url: string, maxBytes: number) => {
    const response = await fetcher(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) throw new Error(`${id} does not exist on npm`);
    if (!response.ok) {
      throw new Error(
        `npm answered with status ${response.status.toString()} for ${id}`,
      );
    }
    return readBody(response, maxBytes);
  };

  const url = `${REGISTRY}${encodeURIComponent(name)}/${encodeURIComponent(version)}`;
  const manifest: unknown = JSON.parse(
    (await get(url, MAX_MANIFEST_BYTES)).toString('utf8'),
  );
  const { dist } = manifestSchema.parse(manifest);

  const tarball = await get(dist.tarball, MAX_TARBALL_BYTES);
  const actual = `sha512-${createHash('sha512').update(tarball).digest('base64')}`;
  if (actual !== dist.integrity) {
    throw new Error(`The download of ${id} does not match its published hash`);
  }
  return { tarball, integrity: dist.integrity };
}

async function readBody(response: Response, maxBytes: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const body: ReadableStream<Uint8Array> | null = response.body;
  for await (const chunk of body ?? []) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new Error(
        `Download is larger than ${maxBytes.toString()} bytes: ${response.url}`,
      );
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
