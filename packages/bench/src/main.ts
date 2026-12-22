import {
  createCodeqlDetector,
  dataDirectory,
  printable,
  startAnalysis,
} from '@npm-hunter/core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { corpusSchema } from './corpus.js';
import { fetchPair } from './fetch-pair.js';
import { formatSummary, runBenchmark } from './run-benchmark.js';

const USAGE = `Usage:
  pnpm bench   Scan the development pairs and save the scores`;

const ROOT = join(import.meta.dirname, '..');
const RESULTS = join(ROOT, 'results', 'development-stock.json');

async function run(): Promise<void> {
  const data = dataDirectory();
  const corpus = corpusSchema.parse(
    JSON.parse(await readFile(join(ROOT, 'corpus.json'), 'utf8')),
  );
  const detector = await createCodeqlDetector(
    join(data, 'tools', 'codeql', 'codeql'),
  );
  const results = await runBenchmark(
    corpus.filter(({ split }) => split === 'development'),
    {
      fetchPair: (pair) => fetchPair(pair, join(data, 'benchmark', 'packages')),
      analyze: async (name, version) => {
        const options = { detector, workDirectory: join(data, 'work') };
        return (await startAnalysis({ name, version }, options)).finished;
      },
      onLine: (line) => {
        console.log(line);
      },
    },
  );
  console.log(`\n${formatSummary(results.summary)}\n`);
  await mkdir(join(ROOT, 'results'), { recursive: true });
  await writeFile(RESULTS, `${JSON.stringify(results, null, 2)}\n`);
  console.log(`Saved to ${RESULTS}`);
}

if (process.argv.length > 2) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    await run();
  } catch (error) {
    console.error(
      printable(
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    process.exitCode = 1;
  }
}
