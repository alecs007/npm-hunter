import { spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sandboxRunSchema } from '../contract/index.js';
import { SANDBOX_IMAGE } from './podman.js';
import { runScript } from './run-script.js';

const hasPodman =
  process.env['CI'] !== undefined ||
  spawnSync('podman', ['--version']).status === 0;

describe.skipIf(!hasPodman)('runScript', () => {
  let parent: string;

  beforeAll(() => {
    const pull = ['pull', '--quiet', '--policy=missing', SANDBOX_IMAGE];
    expect(spawnSync('podman', pull).status).toBe(0);
  }, 120_000);
  beforeEach(async () => {
    parent = await mkdtemp(join(tmpdir(), 'npm-hunter-test-'));
  });
  afterEach(() => rm(parent, { recursive: true }));

  async function run(script: string, timeoutSeconds?: number) {
    const directory = join(parent, 'work');
    const library = join(directory, 'node_modules', 'example');
    await mkdir(library, { recursive: true });
    await writeFile(
      join(library, 'index.js'),
      `Object.prototype.onPurpose = 1;
       exports.set = (target, a, b, value) => { target[a][b] = value; };`,
    );
    await chmod(directory, 0o755);
    const path = join(directory, 'finding-1.mjs');
    await writeFile(path, script);
    const result = await runScript(path, 'finding', timeoutSeconds);
    expect(sandboxRunSchema.parse(result.run)).toEqual(result.run);
    return result;
  }

  it('reports the keys that a package added or replaced', async () => {
    const { run: result, output } = await run(`
      import { set } from 'example';
      export default async () => {
        console.log('hello');
        set({}, '__proto__', 'polluted', 1);
        set({}, '__proto__', 'toString', 1);
      };`);
    expect(result).toMatchObject({
      findingId: 'finding',
      pollutedKeys: ['toString', 'polluted'],
      exitCode: 0,
      timedOut: false,
    });
    expect(output).toBe('hello');
  });

  it('ignores what a package adds on purpose, and output that looks like a result', async () => {
    const { run: result } = await run(`
      import 'example';
      export default () => { console.log('["polluted"]'); };`);
    expect(result.pollutedKeys).toEqual([]);
  });

  it('reports pollution when the script fails afterwards', async () => {
    const { run: result, output } = await run(`
      import { set } from 'example';
      export default () => {
        set({}, '__proto__', 'polluted', 1);
        throw new Error('broken');
      };`);
    expect(result).toMatchObject({ pollutedKeys: ['polluted'], exitCode: 1 });
    expect(output).toContain('broken');
  });

  it('refuses a script without a default function', async () => {
    const { run: result, output } = await run('export const attack = 1;');
    expect(result).toMatchObject({ pollutedKeys: [], exitCode: 1 });
    expect(output).toContain('must export a function');
  });

  it('blocks the network, writing files, and privileges', async () => {
    const { output } = await run(`
      import { readFileSync, writeFileSync } from 'node:fs';
      import { connect } from 'node:net';
      export default async () => {
        for (const path of ['/work/a', '/work/node_modules/example/index.js', '/a']) {
          try { writeFileSync(path, ''); console.log('wrote', path); }
          catch (error) { console.log(error.code); }
        }
        await new Promise((resolve) => {
          const socket = connect(443, '1.1.1.1');
          socket.on('connect', () => { console.log('connected'); resolve(); });
          socket.on('error', (error) => { console.log(error.code); resolve(); });
        });
        const status = readFileSync('/proc/self/status', 'utf8');
        console.log(process.getuid(), /CapEff:\\s*(\\w+)/.exec(status)[1], /NoNewPrivs:\\s*(\\d)/.exec(status)[1]);
      };`);
    expect(output.split('\n')).toEqual([
      ...['EROFS', 'EROFS', 'EROFS', 'ENETUNREACH'],
      '1000 0000000000000000 1',
    ]);
  });

  it('limits memory, swap and processes', async () => {
    const { output } = await run(`
      import { readFileSync } from 'node:fs';
      export default () => {
        for (const limit of ['memory.max', 'memory.swap.max', 'pids.max']) {
          console.log(readFileSync('/sys/fs/cgroup/' + limit, 'utf8').trim());
        }
      };`);
    const memory = (512 * 1024 * 1024).toString();
    expect(output.split('\n')).toEqual([memory, '0', '64']);
  });

  it('stops a script that never ends', async () => {
    const { run: result } = await run('export default () => { for (;;); };', 2);
    expect(result).toMatchObject({ exitCode: null, timedOut: true });
  });

  it('stops a script that uses too much memory', async () => {
    const { run: result } = await run(`export default () => {
      const all = [];
      for (;;) all.push(Buffer.alloc(1e7, 1));
    };`);
    expect(result).toMatchObject({ exitCode: null, timedOut: false });
  }, 20_000);

  it('stops a script that prints without end', async () => {
    await expect(
      run(`export default async () => {
        for (;;) {
          console.log('x'.repeat(1000));
          await new Promise(setImmediate);
        }
      };`),
    ).rejects.toThrow('printed too much');
  });

  it('reports pollution after much output', async () => {
    const { run: result } = await run(`
      import { set } from 'example';
      export default () => {
        for (let i = 0; i < 900; i++) console.log('x'.repeat(1000));
        set({}, '__proto__', 'polluted', 1);
      };`);
    expect(result.pollutedKeys).toEqual(['polluted']);
  });
});
