import { execFile } from 'node:child_process';
import { homedir } from 'node:os';

/** The official Node.js 24 image, fixed by its hash so that it can never change. */
export const SANDBOX_IMAGE =
  'docker.io/library/node@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f';

const MAX_OUTPUT_BYTES = 1024 * 1024;
const PODMAN_FAILED = 125;

export type ContainerResult = { exitCode: number; output: string };

/** Runs a command in a new container that is deleted afterwards. */
export async function runContainer(
  options: string[],
  command: string[],
): Promise<ContainerResult> {
  const args = [
    ...['run', '--rm', '--cap-drop=all', '--security-opt=no-new-privileges'],
    ...['--http-proxy=false', '--log-driver=none'],
    // Without an init process, Node.js would ignore the signal that stops it.
    '--init',
    ...[...options, SANDBOX_IMAGE, ...command],
  ];
  const { error, output } = await podman(args);
  if (!error) return { exitCode: 0, output };
  if (error.code === 'ENOENT') {
    throw new Error('Podman is not installed', { cause: error });
  }
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
    throw new Error('The sandbox printed too much and was stopped');
  }
  if (typeof error.code !== 'number' || error.code === PODMAN_FAILED) {
    throw new Error(`Podman failed: ${output.trim() || error.message}`);
  }
  return { exitCode: error.code, output };
}

type PodmanResult = {
  error: (Error & { code?: number | string | null }) | null;
  output: string;
};

function podman(args: string[]): Promise<PodmanResult> {
  const { XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS } = process.env;
  return new Promise((resolve) => {
    execFile(
      'podman',
      args,
      {
        // Leaves out variables such as CONTAINER_HOST, which would run this on another machine.
        env: {
          HOME: homedir(),
          PATH: '/usr/local/bin:/usr/bin:/bin',
          XDG_RUNTIME_DIR,
          DBUS_SESSION_BUS_ADDRESS,
        },
        maxBuffer: MAX_OUTPUT_BYTES,
      },
      (error, stdout, stderr) => {
        resolve({ error, output: stdout + stderr });
      },
    );
  });
}
