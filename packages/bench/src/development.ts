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
import { dirname, join } from 'node:path';
import { corpusSchema, type Pair } from './corpus.js';
import { fetchPair } from './fetch-pair.js';
import { runBenchmark } from './run-benchmark.js';

const ROOT = join(import.meta.dirname, '..');

/**
 * The last analysis of each version, which the triage evaluation reuses. It stays on
 * this computer, because a finding outside the fixed code could be an unreported bug.
 */
export function analysisPath(
  queries: QuerySet,
  name: string,
  version: string,
): string {
  return join(
    dataDirectory(),
    'benchmark',
    'analyses',
    queries,
    `${name.replace('/', '+')}@${version}.json`,
  );
}

/** The pairs that queries and prompts may be tuned on. */
export async function developmentPairs(): Promise<Pair[]> {
  const corpus = corpusSchema.parse(
    JSON.parse(await readFile(join(ROOT, 'corpus.json'), 'utf8')),
  );
  return corpus.filter(({ split }) => split === 'development');
}

/** Where the benchmark keeps each version it downloaded, unpacked. */
export function packagesDirectory(): string {
  return join(dataDirectory(), 'benchmark', 'packages');
}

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
  const detector = await createCodeqlDetector(
    join(data, 'tools', 'codeql', 'codeql'),
    queries,
  );
  const results = await runBenchmark(await developmentPairs(), {
    fetchPair: (pair) => fetchPair(pair, packagesDirectory()),
    analyze: async (name, version) => {
      const options = { detector, workDirectory: join(data, 'work') };
      const analysis = await (
        await startAnalysis({ name, version }, options)
      ).finished;
      const path = analysisPath(queries, name, version);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, JSON.stringify(analysis));
      return analysis;
    },
    onLine,
  });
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
