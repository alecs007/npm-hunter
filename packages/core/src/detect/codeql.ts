import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

export const CODEQL_VERSION = '2.27.7';
export const QUERY_PACK_VERSION = '2.5.2';

const STOCK = `codeql/javascript-queries@${QUERY_PACK_VERSION}:Security/CWE-915`;
/** npm-hunter's queries. The same folder holds them in the source and in the build. */
const CUSTOM = join(import.meta.dirname, '..', '..', 'queries');
const CUSTOM_VERSION = '0.1.0';
const QUERY_SETS = {
  stock: { specs: [STOCK], name: QUERY_PACK_VERSION },
  // Each of npm-hunter's queries replaces the stock query of the same name.
  custom: {
    specs: [
      `${STOCK}/PrototypePollutingMergeCall.ql`,
      join(CUSTOM, 'PrototypePollutingAssignment.ql'),
      join(CUSTOM, 'PrototypePollutingFunction.ql'),
    ],
    name: `${QUERY_PACK_VERSION} with npm-hunter ${CUSTOM_VERSION}`,
  },
};

/** `stock` runs only GitHub's queries. `custom` replaces two of them with npm-hunter's. */
export type QuerySet = keyof typeof QUERY_SETS;

const LIMITS = ['--threads=0', '--ram=3072'];
const TIMEOUT_MS = 15 * 60_000;
const MAX_LOG_BYTES = 100 * 1024 * 1024;

export type DetectorOutput = { sarif: unknown; log: string };
/** Scans the code in `source`. `workspace` is an existing folder for temporary files. */
export type Detector = ((
  source: string,
  workspace: string,
) => Promise<DetectorOutput>) & {
  /** The queries that the detector runs, for the record of an analysis. */
  readonly queryPack: string;
};

/** Creates a detector that runs prototype pollution queries. */
export async function createCodeqlDetector(
  executable: string,
  queries: QuerySet = 'custom',
): Promise<Detector> {
  const version = await run(executable, ['version', '--format=terse']).catch(
    (cause: unknown) => {
      throw new Error(
        `CodeQL is not installed at ${executable}. Install it with: npm-hunter setup`,
        { cause },
      );
    },
  );
  if (version.trim() !== CODEQL_VERSION) {
    throw new Error(
      `Expected CodeQL ${CODEQL_VERSION}, but found ${version.trim()}. Replace it with: npm-hunter setup`,
    );
  }

  const { specs, name } = QUERY_SETS[queries];
  const scan = async (
    source: string,
    workspace: string,
  ): Promise<DetectorOutput> => {
    const database = join(workspace, 'database');
    const output = join(workspace, 'results.sarif');
    const log = await run(executable, [
      ...[
        'database',
        'create',
        database,
        '--language=javascript',
        '--build-mode=none',
      ],
      ...[`--source-root=${source}`, ...LIMITS],
    ]);
    await run(executable, [
      ...['database', 'analyze', database, ...specs, `--output=${output}`],
      ...['--format=sarif-latest', '--sarif-add-snippets', ...LIMITS],
    ]);
    return { sarif: JSON.parse(await readFile(output, 'utf8')), log };
  };
  return Object.assign(scan, { queryPack: name });
}

async function run(executable: string, args: string[]): Promise<string> {
  try {
    const { stdout, stderr } = await promisify(execFile)(executable, args, {
      // CodeQL needs Node for TypeScript files. It gets none of the user's other variables.
      env: {
        HOME: homedir(),
        LANG: 'C.UTF-8',
        PATH: [dirname(process.execPath), '/usr/bin', '/bin'].join(':'),
      },
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_LOG_BYTES,
    });
    return stdout + stderr;
  } catch (cause) {
    throw new Error(describeFailure(cause), { cause });
  }
}

function describeFailure(cause: unknown): string {
  const { killed, stdout, stderr } = cause as {
    killed?: boolean;
    stdout?: string;
    stderr?: string;
  };
  if (killed) return 'CodeQL took too long and was stopped';
  const log = `${stdout ?? ''}${stderr ?? ''}`;
  if (
    /Only found JavaScript or TypeScript files that were empty|did not detect any code/.test(
      log,
    )
  ) {
    return 'CodeQL found no code it could analyse. The package may contain only minified code.';
  }
  const reason = log.split('\n').findLast((line) => /error/i.test(line));
  return `CodeQL failed: ${reason?.trim() ?? String(cause)}`;
}
