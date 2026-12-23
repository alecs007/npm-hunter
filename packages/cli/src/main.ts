#!/usr/bin/env node
import {
  AnalysisStore,
  CODEQL_RELEASE,
  CODEQL_SIZE,
  createCodeqlDetector,
  createOllamaModel,
  DEFAULT_TRIAGE_MODEL,
  dataDirectory,
  installCodeql,
  listOllamaModels,
  loadCodeqlTerms,
  parsePackageSpec,
  printable,
  startAnalysis,
  triageFindings,
  type PackageSpec,
} from '@npm-hunter/core';
import {
  evaluateTriage,
  readResults,
  readTriageResults,
  runSplit,
} from '@npm-hunter/bench';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatAnalysis } from './format-analysis.js';
import { createServer } from './server.js';
import * as sandbox from './sandbox.js';
import { setup } from './setup.js';

const PORT = 4770;
const USAGE = `Usage:
  npm-hunter setup [--accept-terms]     Install CodeQL
  npm-hunter analyze <name>@<version>   Analyse one package
  npm-hunter ui                         Open the web interface

Reproducing a finding, by its number in the analysis:
  npm-hunter sandbox prepare <name>@<version> <number>
  npm-hunter sandbox run <name>@<version> <number>`;

const data = dataDirectory();
const codeql = join(data, 'tools', 'codeql', 'codeql');

const openStore = () => new AnalysisStore(join(data, 'analyses'));

/** Checks CodeQL at every analysis, so that the web interface can install it meanwhile. */
function createEngine() {
  return {
    store: openStore(),
    start: async (spec: PackageSpec) =>
      startAnalysis(spec, {
        detector: await createCodeqlDetector(codeql),
        workDirectory: join(data, 'work'),
        triage: (findings, source, packageName) =>
          triageFindings(findings, {
            model: createOllamaModel(DEFAULT_TRIAGE_MODEL),
            source,
            packageName,
            cacheDirectory: join(data, 'triage-cache'),
          }),
      }),
  };
}

const codeqlSetup = {
  download: {
    url: CODEQL_RELEASE.url,
    directory: dirname(codeql),
    size: CODEQL_SIZE,
  },
  isInstalled: () =>
    createCodeqlDetector(codeql).then(
      () => true,
      () => false,
    ),
  loadTerms: () => loadCodeqlTerms(),
  install: (
    onProgress: (received: number, total: number | undefined) => void,
  ) => installCodeql(dirname(codeql), { onProgress }),
};

async function analyze(input: string): Promise<void> {
  const spec = parsePackageSpec(input);
  const { store, start } = createEngine();
  console.error(`Analysing ${spec.name}@${spec.version}...`);
  const { finished } = await start(spec);
  const analysis = await finished;
  const path = store.add(analysis);

  console.log(formatAnalysis(analysis));
  console.error(`Saved to ${path}`);
  if (analysis.status === 'failed') process.exitCode = 1;
}

async function ui(): Promise<void> {
  const engine = createEngine();
  const page = fileURLToPath(
    import.meta.resolve('@npm-hunter/web/dist/index.html'),
  );
  const server = createServer({
    ...engine,
    codeqlSetup,
    benchmark: {
      read: readResults,
      run: (queries, onLine) => runSplit('development', queries, onLine),
    },
    triageBenchmark: {
      read: readTriageResults,
      models: () => listOllamaModels(),
      run: (input, onLine) =>
        evaluateTriage({ split: 'development', ...input }, onLine),
    },
    models: () => listOllamaModels(),
    retriage: ({ finding, packageName, source, model, promptVersion }) =>
      triageFindings([finding], {
        model: createOllamaModel(model),
        source,
        packageName,
        cacheDirectory: join(data, 'triage-cache'),
        promptVersion,
      }).then(([result]) => {
        if (!result) {
          throw new Error(
            `Ollama does not serve ${model}. Start it with "ollama serve", then run "ollama pull ${model}"`,
          );
        }
        return result;
      }),
    sandboxDirectory: join(data, 'sandbox'),
    webDirectory: dirname(page),
    port: PORT,
  });
  await server.listen({ host: '127.0.0.1', port: PORT });
  console.log(
    `npm-hunter is running at http://127.0.0.1:${PORT.toString()} (Ctrl+C to stop)`,
  );
}

async function reproduce(args: string[]): Promise<void> {
  const [action, input = '', number = ''] = args;
  if (
    (action !== 'prepare' && action !== 'run') ||
    !/^[1-9]\d*$/.test(number)
  ) {
    throw new Error(
      'Expected prepare or run, a package and the number of a finding',
    );
  }
  await sandbox[action](
    openStore(),
    join(data, 'sandbox'),
    parsePackageSpec(input),
    Number(number),
  );
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'analyze' && args.length === 1 && args[0] !== undefined) {
    await analyze(args[0]);
  } else if (command === 'ui' && args.length === 0) {
    await ui();
  } else if (
    command === 'setup' &&
    (args.length === 0 || (args.length === 1 && args[0] === '--accept-terms'))
  ) {
    await setup(codeql, args.length === 1);
  } else if (command === 'sandbox' && args.length === 3) {
    await reproduce(args);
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
