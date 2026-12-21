import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { z } from 'zod';
import type { SandboxRun } from '../contract/index.js';
import { HARNESS } from './harness.js';
import { runContainer, SANDBOX_IMAGE } from './podman.js';

const TIMEOUT_SECONDS = 20;
const STOPPED_BY_PODMAN = 255;
const KILLED = 137;

const LIMITS = [
  '--pull=never',
  '--network=none',
  '--read-only',
  '--read-only-tmpfs=false',
  '--tmpfs=/tmp:rw,size=16m,mode=1777',
  '--user=1000:1000',
  '--memory=512m',
  '--memory-swap=512m',
  '--pids-limit=64',
  '--cpus=1',
];

/**
 * Runs a script with the packages next to it, in a container that has no network
 * and cannot write to the disk. Returns what happened and what was printed.
 */
export async function runScript(
  path: string,
  findingId: string,
  timeoutSeconds = TIMEOUT_SECONDS,
): Promise<{ run: SandboxRun; output: string }> {
  const script = await readFile(path);
  // Unpredictable, so that ordinary output cannot be mistaken for the result.
  const marker = `${randomUUID()}:`;
  const startedAt = Date.now();
  const { exitCode, output } = await runContainer(
    [
      ...LIMITS,
      `--timeout=${timeoutSeconds.toString()}`,
      `--mount=type=bind,src=${dirname(path)},dst=/work,ro,relabel=private`,
      '--workdir=/work',
    ],
    [
      ...['node', '--input-type=module', `--eval=${HARNESS}`, '--'],
      ...[marker, `/work/${basename(path)}`],
    ],
  );
  // Podman counts in whole seconds and can stop the script slightly early.
  const timedOut =
    exitCode === STOPPED_BY_PODMAN &&
    Date.now() - startedAt >= (timeoutSeconds - 1) * 1000;

  const lines = output.split('\n');
  const result = lines.findLast((line) => line.startsWith(marker));
  return {
    run: {
      findingId,
      scriptHash: createHash('sha256').update(script).digest('hex'),
      imageDigest: SANDBOX_IMAGE.slice(SANDBOX_IMAGE.indexOf('@') + 1),
      pollutedKeys: result
        ? z.array(z.string()).parse(JSON.parse(result.slice(marker.length)))
        : [],
      exitCode: timedOut || exitCode === KILLED ? null : exitCode,
      timedOut,
      ranAt: new Date(startedAt).toISOString(),
    },
    output: lines
      .filter((line) => line !== result)
      .join('\n')
      .trim(),
  };
}
