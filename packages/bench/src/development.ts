import {
  createCodeqlDetector,
  dataDirectory,
  startAnalysis,
} from '@npm-hunter/core';
import {
  benchmarkResultsSchema,
  type BenchmarkResults,
  type QuerySet,
} from '@npm-hunter/core/contract';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { corpusSchema } from './corpus.js';
import { fetchPair } from './fetch-pair.js';
import { runBenchmark } from './run-benchmark.js';

const ROOT = join(import.meta.dirname, '..');

/** Results live in the repository, so that a run can be committed and compared. */
export function resultsPath(queries: QuerySet): string {
  return join(ROOT, 'results', `development-${queries}.json`);
}

/** Scores the development pairs with `queries` and saves the results. */
export async function runDevelopment(
  queries: QuerySet,
  onLine: (line: string) => void,
): Promise<BenchmarkResults> {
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
      onLine,
    },
  );
  await mkdir(join(ROOT, 'results'), { recursive: true });
  await writeFile(
    resultsPath(queries),
    `${JSON.stringify(results, null, 2)}\n`,
  );
  return results;
}

/** Reads the results of the last run with `queries`, or null when there are none. */
export async function readResults(
  queries: QuerySet,
): Promise<BenchmarkResults | null> {
  const text = await readFile(resultsPath(queries), 'utf8').catch(
    (error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    },
  );
  return text === null ? null : benchmarkResultsSchema.parse(JSON.parse(text));
}
