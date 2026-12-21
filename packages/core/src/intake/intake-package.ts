import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { PackageRef } from '../contract/index.js';
import { fetchPackage } from './fetch-package.js';
import { requireApprovedLicense } from './license.js';
import type { PackageSpec } from './package-spec.js';
import { toRepositoryUrl } from './repository-url.js';
import { readTarball, type PackageFiles } from './read-tarball.js';

const manifestSchema = z.looseObject({
  name: z.string(),
  version: z.string(),
  license: z.unknown().optional(),
  licenses: z.unknown().optional(),
  repository: z
    .union([z.string(), z.object({ url: z.string() })])
    .optional()
    .catch(undefined),
});

export type IntakeResult = {
  ref: PackageRef;
  manifest: z.infer<typeof manifestSchema>;
  files: PackageFiles;
};

/**
 * Downloads a package and writes its files to `directory`, which must not exist
 * yet. Nothing from the package is executed. Nothing is written if a check fails.
 */
export async function intakePackage(
  spec: PackageSpec,
  directory: string,
  fetcher?: typeof fetch,
): Promise<IntakeResult> {
  const { tarball, integrity } = await fetchPackage(spec, fetcher);
  const files = readTarball(tarball);

  // Read from the tarball, because the registry's own copy can differ from it.
  const manifest = readManifest(files);
  if (manifest.name !== spec.name || manifest.version !== spec.version) {
    throw new Error(
      `Asked for ${spec.name}@${spec.version}, but the package says it is ${manifest.name}@${manifest.version}`,
    );
  }
  const license = requireApprovedLicense(manifest);

  await writeFiles(files, directory);
  const repository =
    typeof manifest.repository === 'string'
      ? manifest.repository
      : manifest.repository?.url;
  const ref = {
    name: spec.name,
    version: spec.version,
    integrity,
    license,
    repositoryUrl: repository ? toRepositoryUrl(repository) : null,
  };
  return { ref, manifest, files };
}

function readManifest(files: PackageFiles): z.infer<typeof manifestSchema> {
  const content = files.get('package.json');
  if (!content) throw new Error('The package has no package.json');
  return manifestSchema.parse(
    JSON.parse(content.toString('utf8').replace(/^\uFEFF/, '')),
  );
}

async function writeFiles(
  files: PackageFiles,
  directory: string,
): Promise<void> {
  await mkdir(directory);
  for (const [path, content] of files) {
    const target = join(directory, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, { flag: 'wx', mode: 0o644 });
  }
}
