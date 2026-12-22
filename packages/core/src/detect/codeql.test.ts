import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODEQL_VERSION, createCodeqlDetector } from './codeql.js';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true });
});

/** Writes a stand-in for the CodeQL command. */
async function fakeCodeql({
  version = CODEQL_VERSION,
  create = '',
}): Promise<string> {
  const path = join(directory, 'codeql');
  const script = `#!/bin/sh
case "$1 $2" in
  "version "*) echo ${version} ;;
  "database create") ${create || 'true'} ;;
  "database analyze") echo "$@" >> "\${0%/*}/analyzed"; for arg; do case "$arg" in --output=*) echo '{"runs":[]}' > "\${arg#--output=}" ;; esac; done ;;
esac
`;
  await writeFile(path, script, { mode: 0o755 });
  return path;
}

const scan = async (create: string) =>
  (await createCodeqlDetector(await fakeCodeql({ create })))(
    directory,
    directory,
  );

describe('createCodeqlDetector', () => {
  it('explains that CodeQL is missing', async () => {
    await expect(createCodeqlDetector('/nowhere/codeql')).rejects.toThrow(
      'is not installed',
    );
  });

  it('refuses another version, because results would not be comparable', async () => {
    const codeql = await fakeCodeql({ version: '1.0.0' });
    await expect(createCodeqlDetector(codeql)).rejects.toThrow(
      'but found 1.0.0',
    );
  });

  it('returns the results and the log from both output streams', async () => {
    const output = await scan('echo first; echo second >&2');
    expect(output.sarif).toEqual({ runs: [] });
    expect(output.log).toBe('first\nsecond\n');
  });

  it.each([
    ['stock', '2.5.2', /CWE-915 --output/],
    [
      'custom',
      '2.5.2 with npm-hunter 0.1.0',
      /MergeCall\.ql \S+\/queries\/PrototypePollutingAssignment\.ql \S+\/queries\/PrototypePollutingFunction\.ql --output/,
    ],
  ] as const)('runs the %s queries', async (queries, queryPack, args) => {
    const detector = await createCodeqlDetector(await fakeCodeql({}), queries);
    expect(detector.queryPack).toBe(queryPack);
    await detector(directory, directory);
    expect(await readFile(join(directory, 'analyzed'), 'utf8')).toMatch(args);
  });

  it("does not pass on the user's environment", async () => {
    vi.stubEnv('NPM_TOKEN', 'secret');
    expect((await scan('env')).log).not.toContain('secret');
  });

  it('explains a package without analysable code', async () => {
    const create =
      'echo "ERROR: CodeQL did not detect any code written in"; exit 32';
    await expect(scan(create)).rejects.toThrow('only minified code');
  });

  it('passes on the last error that CodeQL reports', async () => {
    const create =
      'echo "error: first"; echo "A fatal error occurred: last"; echo done; exit 2';
    await expect(scan(create)).rejects.toThrow(
      'CodeQL failed: A fatal error occurred: last',
    );
  });
});
