import { posix } from 'node:path';
import { z } from 'zod';
import type { Warning } from '../contract/index.js';
import type { PackageFiles } from '../intake/read-tarball.js';
import type { DetectorOutput } from './codeql.js';
import { findEntryPoints } from './entry-points.js';

const sarifSchema = z.object({
  runs: z.array(
    z.object({
      invocations: z.array(
        z.object({
          toolExecutionNotifications: z
            .array(
              z.object({
                descriptor: z.object({ id: z.string() }),
                locations: z
                  .array(
                    z.object({
                      physicalLocation: z.object({
                        artifactLocation: z.object({ uri: z.string() }),
                      }),
                    }),
                  )
                  .default([]),
              }),
            )
            .default([]),
        }),
      ),
    }),
  ),
});

type Input = DetectorOutput & {
  manifest: object;
  files: PackageFiles;
  source: string;
};

/** Reports the parts of a package that CodeQL did not analyse, although users can reach them. */
export function findCoverageWarnings({
  sarif,
  log,
  manifest,
  files,
  source,
}: Input): Warning[] {
  const analysed = analysedFiles({ sarif, log }, source);
  const entries = findEntryPoints(manifest, new Set(files.keys()));
  const reachable = [
    ...new Set([...entries.found, ...importedFiles(files, analysed)]),
  ];
  const skipped = reachable.filter((file) => !analysed.has(file));
  const broken = filesWith('js/parse-error', sarif);

  const warnings: Warning[] = [];
  if (skipped.length > 0) {
    warnings.push({
      code: 'minified-entry',
      message: `CodeQL skipped code that users can load, probably because it is minified: ${list(skipped)}`,
    });
  }
  if (entries.missing.length > 0) {
    warnings.push({
      code: 'entry-not-found',
      message: `package.json names files that are not in the package: ${list(entries.missing)}`,
    });
  }
  if (broken.length > 0) {
    warnings.push({
      code: 'partial-extraction',
      message: `CodeQL could not fully parse: ${list(broken)}`,
    });
  }
  return warnings;
}

/**
 * CodeQL lists the files it expects to analyse, but can still skip some of them
 * as minified. Only its log says so, and its list of "successfully extracted"
 * files includes them too.
 */
function analysedFiles(
  { sarif, log }: DetectorOutput,
  source: string,
): Set<string> {
  const analysed = new Set(
    filesWith('js/baseline/expected-extracted-files', sarif),
  );
  for (const [, path = ''] of log.matchAll(/Skipping file (.+?): /g)) {
    analysed.delete(posix.relative(source, path));
  }
  return analysed;
}

function filesWith(notification: string, sarif: unknown): string[] {
  const files = sarifSchema
    .parse(sarif)
    .runs.flatMap((run) => run.invocations)
    .flatMap((invocation) => invocation.toolExecutionNotifications)
    .filter(({ descriptor }) => descriptor.id === notification)
    .flatMap(({ locations }) => locations)
    .map((location) =>
      decodeURIComponent(location.physicalLocation.artifactLocation.uri),
    );
  return [...new Set(files)];
}

/** Finds code that analysed files load by relative path, such as a minified build. */
function importedFiles(files: PackageFiles, analysed: Set<string>): string[] {
  return [...analysed].flatMap((importer) => {
    const code = files.get(importer)?.toString('utf8') ?? '';
    const imports = code.matchAll(
      /(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"](\.[^'"\n]+)['"]/g,
    );
    return [...imports]
      .map(([, path = '']) => posix.join(posix.dirname(importer), path))
      .flatMap((path) => [path, `${path}.js`, posix.join(path, 'index.js')])
      .filter((path) => files.has(path) && /\.[cm]?[jt]sx?$/.test(path));
  });
}

function list(files: string[]): string {
  const shown = files.slice(0, 5).join(', ');
  return files.length > 5
    ? `${shown} and ${(files.length - 5).toString()} more`
    : shown;
}
