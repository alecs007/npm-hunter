import { printable } from '@npm-hunter/core';
import { querySetSchema, type QuerySet } from '@npm-hunter/core/contract';
import { resultsPath, runDevelopment } from './development.js';
import { formatSummary } from './run-benchmark.js';

const USAGE = `Usage:
  pnpm bench [custom|stock]   Score npm-hunter's queries (the default) or only GitHub's`;

async function run(queries: QuerySet): Promise<void> {
  const results = await runDevelopment(queries, (line) => {
    console.log(line);
  });
  console.log(`\n${formatSummary(results.summary)}\n`);
  console.log(`Saved to ${resultsPath(queries)}`);
}

const [input = 'custom', ...rest] = process.argv.slice(2);
const queries = querySetSchema.safeParse(input);
if (!queries.success || rest.length > 0) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    await run(queries.data);
  } catch (error) {
    console.error(
      printable(
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    process.exitCode = 1;
  }
}
