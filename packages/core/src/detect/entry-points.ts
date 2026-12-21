import { posix } from 'node:path';

const CODE = /\.[cm]?[jt]sx?$/;
const TYPES = /\.d\.[cm]?ts$/;

export type EntryPoints = { found: string[]; missing: string[] };

/** Finds the code files that package.json offers to users of the package. */
export function findEntryPoints(
  manifest: { main?: unknown; module?: unknown; exports?: unknown },
  files: ReadonlySet<string>,
): EntryPoints {
  const targets = [manifest.main, manifest.module].filter(
    (value) => typeof value === 'string',
  );
  targets.push(...exportTargets(manifest.exports));
  if (targets.length === 0) targets.push('index.js');

  const found = new Set<string>();
  const missing = new Set<string>();
  for (const target of targets) {
    const path = posix.normalize(target);
    const matches = path.includes('*')
      ? matchPattern(path, files)
      : resolveFile(path, files);
    if (matches.length === 0) missing.add(path);
    for (const match of matches) {
      if (CODE.test(match) && !TYPES.test(match)) found.add(match);
    }
  }
  return { found: [...found], missing: [...missing] };
}

function exportTargets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(exportTargets);
}

/** Follows Node's rules for `main`, which may leave out the extension or name a folder. */
function resolveFile(path: string, files: ReadonlySet<string>): string[] {
  const base = path.replace(/\/$/, '');
  const candidates = [base, `${base}.js`, `${base}.json`, `${base}.node`];
  candidates.push(posix.join(base, 'index.js'));
  const match = candidates.find((candidate) => files.has(candidate));
  return match === undefined ? [] : [match];
}

function matchPattern(pattern: string, files: ReadonlySet<string>): string[] {
  const [before = '', after = ''] = pattern.split('*');
  return [...files].filter(
    (file) =>
      file.length >= before.length + after.length &&
      file.startsWith(before) &&
      file.endsWith(after),
  );
}
