import {
  createCodeqlDetector,
  dataDirectory,
  printable,
  startAnalysis,
  type QuerySet,
} from '@npm-hunter/core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { corpusSchema } from './corpus.js';
import { fetchPair } from './fetch-pair.js';
import { formatSummary, runBenchmark } from './run-benchmark.js';

const USAGE = `Usage:
  pnpm bench [custom|stock]   Score npm-hunter's queries (the default) or only GitHub's`;

const ROOT = join(import.meta.dirname, '..');

async function run(queries: QuerySet): Promise<void> {
  const data = dataDirectory();
  const corpus = corpusSchema.parse(
    JSON.parse(await readFile(join(ROOT, 'corpus.json'), 'utf8')),
  );
  const detector = await createCodeqlDetector(
    join(data, 'tools', 'codeql', 'codeql'),
    queries,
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
  const path = join(ROOT, 'results', `development-${queries}.json`);
  await mkdir(join(ROOT, 'results'), { recursive: true });
  await writeFile(path, `${JSON.stringify(results, null, 2)}\n`);
  console.log(`Saved to ${path}`);
}

const [queries = 'custom', ...rest] = process.argv.slice(2);
if ((queries !== 'custom' && queries !== 'stock') || rest.length > 0) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    await run(queries);
  } catch (error) {
    console.error(
      printable(
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    process.exitCode = 1;
  }
}
