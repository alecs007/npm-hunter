import {
  createCodeqlDetector,
  dataDirectory,
  printable,
  startAnalysis,
} from '@npm-hunter/core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  corpusSchema,
  progress,
  TARGETS,
  type Pair,
  type Split,
} from './corpus.js';
import { labelStatus } from './label-status.js';
import { preparePair } from './prepare-pair.js';
import { formatScore, formatSummary, runBenchmark } from './run-benchmark.js';

const USAGE = `Usage:
  pnpm bench label development   Show the labels and the next pair to label
  pnpm bench label held-out      Only after the custom queries are finished
  pnpm bench run development     Scan the accepted pairs and score the result`;

const ROOT = join(import.meta.dirname, '..');
const RESULTS = join(ROOT, 'results', 'development-stock.json');
const data = dataDirectory();

async function readCorpus(): Promise<Pair[]> {
  const corpus = corpusSchema.safeParse(
    JSON.parse(await readFile(join(ROOT, 'corpus.json'), 'utf8')),
  );
  if (!corpus.success) throw new Error(z.prettifyError(corpus.error));
  return corpus.data;
}

async function label(split: Split): Promise<void> {
  const status = await labelStatus(await readCorpus(), split, (pair) =>
    preparePair(pair, join(data, 'benchmark')),
  );
  console.log(printable(status));
}

async function run(): Promise<void> {
  const corpus = await readCorpus();
  const detector = await createCodeqlDetector(
    join(data, 'tools', 'codeql', 'codeql'),
  );
  const results = await runBenchmark(
    corpus.filter(({ split }) => split === 'development'),
    {
      analyze: async (name, version) => {
        const options = { detector, workDirectory: join(data, 'work') };
        return (await startAnalysis({ name, version }, options)).finished;
      },
      onPair: (score) => {
        console.log(formatScore(score));
      },
    },
  );
  console.log(`\n${formatSummary(results.summary)}\n`);

  const { accepted } = progress(corpus, 'development');
  if (accepted < TARGETS.development) {
    console.log(
      `Not saved, because only ${accepted.toString()} of ${TARGETS.development.toString()} pairs are accepted`,
    );
    return;
  }
  await mkdir(join(ROOT, 'results'), { recursive: true });
  await writeFile(RESULTS, `${JSON.stringify(results, null, 2)}\n`);
  console.log(`Saved to ${RESULTS}`);
}

const [command, split, ...rest] = process.argv.slice(2);
try {
  if (
    command === 'label' &&
    (split === 'development' || split === 'held-out') &&
    rest.length === 0
  ) {
    await label(split);
  } else if (
    command === 'run' &&
    split === 'development' &&
    rest.length === 0
  ) {
    await run();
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
