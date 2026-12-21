import { existsSync } from 'node:fs';
import {
  chmod,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Analysis, PackageRef } from '../contract/index.js';
import { runContainer } from './podman.js';
import { scaffold } from './scaffold.js';

const REGISTRY = 'https://registry.npmjs.org/';

const lockfileSchema = z.object({
  packages: z.record(
    z.string(),
    z.object({
      resolved: z.string().optional(),
      integrity: z.string().optional(),
      inBundle: z.boolean().optional(),
    }),
  ),
});

/** Where the script for a finding is. Findings are numbered from 1, as in the terminal. */
export function scriptPath(
  parent: string,
  analysis: Analysis,
  findingNumber: number,
): string {
  return join(parent, analysis.id, `finding-${findingNumber.toString()}.mjs`);
}

/**
 * Installs the analysed package with its dependencies and creates the script for
 * a finding. Keeps a script that exists, because the user may have edited it.
 */
export async function prepareSandbox(
  parent: string,
  analysis: Analysis,
  findingNumber: number,
): Promise<string> {
  const finding = analysis.findings[findingNumber - 1];
  if (!finding) {
    throw new Error(
      `There is no finding ${findingNumber.toString()} in this analysis`,
    );
  }
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const directory = join(parent, analysis.id);
  if (!existsSync(directory)) await install(analysis.package, directory);

  const path = scriptPath(parent, analysis, findingNumber);
  if (!existsSync(path)) {
    await writeFile(path, scaffold(analysis.package, finding));
    await chmod(path, 0o644);
  }
  return path;
}

/** Runs npm in a container with network access. No code from the packages is executed. */
async function install(ref: PackageRef, directory: string): Promise<void> {
  const partial = `${directory}.partial`;
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial);
  // The sandbox runs as another user. The parent folder keeps other users out.
  await chmod(partial, 0o755);
  const { exitCode, output } = await runContainer(
    [
      ...['--memory=1g', '--pids-limit=256', '--timeout=300'],
      `--mount=type=bind,src=${partial},dst=/work,relabel=private`,
      '--workdir=/work',
    ],
    [
      ...['npm', 'install', '--ignore-scripts', '--omit=dev'],
      ...['--allow-git=none', '--allow-remote=none'],
      ...['--allow-file=none', '--allow-directory=none'],
      ...['--no-audit', '--no-fund', '--no-update-notifier'],
      ...[`--registry=${REGISTRY}`, '--cache=/tmp/npm'],
      `${ref.name}@${ref.version}`,
    ],
  );
  if (exitCode !== 0) {
    throw new Error(`Could not install the package: ${output.trim()}`);
  }
  checkLockfile(
    JSON.parse(await readFile(join(partial, 'package-lock.json'), 'utf8')),
    ref,
  );
  await rename(partial, directory);
}

/** Makes sure that the sandbox contains exactly what was analysed, and only registry packages. */
export function checkLockfile(lockfile: unknown, ref: PackageRef): void {
  const { packages } = lockfileSchema.parse(lockfile);
  if (packages[`node_modules/${ref.name}`]?.integrity !== ref.integrity) {
    throw new Error('The installed package is not the one that was analysed');
  }
  for (const [path, { resolved, inBundle }] of Object.entries(packages)) {
    if (path === '' || inBundle) continue;
    if (!resolved?.startsWith(REGISTRY)) {
      throw new Error(`${path} does not come from the npm registry`);
    }
  }
}
