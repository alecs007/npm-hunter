import { gunzipSync } from 'node:zlib';
import { Parser } from 'tar';

const MAX_UNPACKED_BYTES = 100 * 1024 * 1024;
const MAX_FILES = 20_000;

const FILE_TYPES = new Set(['File', 'OldFile', 'ContiguousFile']);

/** File contents by path, relative to the package root. */
export type PackageFiles = Map<string, Buffer>;

/**
 * Reads an npm tarball into memory. The tar library only parses here and never
 * writes to disk, because extraction bugs usually involve links, and those are
 * refused.
 */
export function readTarball(tarball: Uint8Array): PackageFiles {
  const parser = new Parser({ strict: true });
  parser.push(decompress(tarball));
  parser.end();

  const files: PackageFiles = new Map();
  let current: { path: string; chunks: Uint8Array[] } | undefined;
  for (let event = parser.next(); event; event = parser.next()) {
    if (event.type === 'entry') {
      const { type, path } = event.entry;
      if (type === 'Directory') continue;
      if (!FILE_TYPES.has(type)) {
        throw new Error(
          `The package contains an entry of type ${type}: ${path}`,
        );
      }
      current = { path: packagePath(path), chunks: [] };
    } else if (event.type === 'body') {
      current?.chunks.push(event.data);
    } else if (event.type === 'entryEnd' && current) {
      if (files.has(current.path)) {
        throw new Error(`The package contains two files at ${current.path}`);
      }
      files.set(current.path, Buffer.concat(current.chunks));
      if (files.size > MAX_FILES) {
        throw new Error(
          `The package contains more than ${MAX_FILES.toString()} files`,
        );
      }
      current = undefined;
    }
  }
  return files;
}

function decompress(tarball: Uint8Array): Buffer {
  try {
    return gunzipSync(tarball, { maxOutputLength: MAX_UNPACKED_BYTES });
  } catch (cause) {
    const tooLarge =
      cause instanceof Error &&
      'code' in cause &&
      cause.code === 'ERR_BUFFER_TOO_LARGE';
    throw new Error(
      tooLarge
        ? `The package is larger than ${MAX_UNPACKED_BYTES.toString()} bytes when unpacked`
        : 'The package is not a valid gzip archive',
      { cause },
    );
  }
}

/** Drops the top folder, usually `package/`, as npm does. */
function packagePath(entryPath: string): string {
  const segments = entryPath
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.');
  const path = segments.slice(1);
  if (
    path.length === 0 ||
    segments.includes('..') ||
    entryPath.includes('\\')
  ) {
    throw new Error(`The package contains an unsafe path: ${entryPath}`);
  }
  return path.join('/');
}
