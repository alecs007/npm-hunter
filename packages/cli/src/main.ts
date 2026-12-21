#!/usr/bin/env node
import {
  AnalysisStore,
  createCodeqlDetector,
  dataDirectory,
  parsePackageSpec,
  printable,
  startAnalysis,
  type PackageSpec,
} from '@npm-hunter/core';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatAnalysis } from './format-analysis.js';
import { createServer } from './server.js';
import { setup } from './setup.js';

const PORT = 4770;
const USAGE = `Usage:
  npm-hunter setup                      Install CodeQL
  npm-hunter analyze <name>@<version>   Analyse one package
  npm-hunter ui                         Open the web interface`;

const data = dataDirectory();
const codeql = join(data, 'tools', 'codeql', 'codeql');

async function createEngine() {
  const detector = await createCodeqlDetector(codeql);
  return {
    store: new AnalysisStore(join(data, 'analyses')),
    start: (spec: PackageSpec) =>
      startAnalysis(spec, { detector, workDirectory: join(data, 'work') }),
  };
}

async function analyze(input: string): Promise<void> {
  const spec = parsePackageSpec(input);
  const { store, start } = await createEngine();
  console.error(`Analysing ${spec.name}@${spec.version}...`);
  const { finished } = await start(spec);
  const analysis = await finished;
  const path = store.add(analysis);

  console.log(formatAnalysis(analysis));
  console.error(`Saved to ${path}`);
  if (analysis.status === 'failed') process.exitCode = 1;
}

async function ui(): Promise<void> {
  const engine = await createEngine();
  const page = fileURLToPath(
    import.meta.resolve('@npm-hunter/web/dist/index.html'),
  );
  const server = createServer({
    ...engine,
    webDirectory: dirname(page),
    port: PORT,
  });
  await server.listen({ host: '127.0.0.1', port: PORT });
  console.log(
    `npm-hunter is running at http://127.0.0.1:${PORT.toString()} (Ctrl+C to stop)`,
  );
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'analyze' && args.length === 1 && args[0] !== undefined) {
    await analyze(args[0]);
  } else if (command === 'ui' && args.length === 0) {
    await ui();
  } else if (command === 'setup' && args.length === 0) {
    await setup(codeql);
  } else {
    console.error(USAGE);
    process.exitCode = 2;
  }
} catch (error) {
  console.error(
    printable(
      `Error: ${error instanceof Error ? error.message : String(error)}`,
    ),
  );
  process.exitCode = 1;
}
