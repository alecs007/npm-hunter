import { dataDirectory, printable } from '@npm-hunter/core';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { corpusSchema } from './corpus.js';
import { labelStatus } from './label-status.js';
import { preparePair } from './prepare-pair.js';

const USAGE = `Usage:
  pnpm bench label development   Show the labels and the next pair to label
  pnpm bench label held-out      Only after the custom queries are finished`;

const CORPUS = join(import.meta.dirname, '..', 'corpus.json');

const [command, split, ...rest] = process.argv.slice(2);
try {
  if (
    command === 'label' &&
    (split === 'development' || split === 'held-out') &&
    rest.length === 0
  ) {
    const corpus = corpusSchema.safeParse(
      JSON.parse(await readFile(CORPUS, 'utf8')),
    );
    if (!corpus.success) throw new Error(z.prettifyError(corpus.error));
    const directory = join(dataDirectory(), 'benchmark');
    const status = await labelStatus(corpus.data, split, (pair) =>
      preparePair(pair, directory),
    );
    console.log(printable(status));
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
