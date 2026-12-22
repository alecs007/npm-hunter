import {
  DEFAULT_PROMPT_VERSION,
  DEFAULT_TRIAGE_MODEL,
  printable,
} from '@npm-hunter/core';
import {
  promptVersionSchema,
  querySetSchema,
  type PromptVersion,
  type QuerySet,
  type TriageResults,
} from '@npm-hunter/core/contract';
import { resultsPath, runDevelopment } from './development.js';
import { formatSummary } from './run-benchmark.js';
import {
  evaluateTriage,
  formatTriageComparison,
  triageResultsPath,
} from './triage-eval.js';

const USAGE = `Usage:
  pnpm bench [custom|stock]
      Score npm-hunter's queries (the default) or only GitHub's
  pnpm bench triage [model ...] [${promptVersionSchema.options.map((version) => version.replace('triage/', '')).join('|')} ...]
      Score each local model with each prompt on the saved findings, and compare them`;

async function run(queries: QuerySet): Promise<void> {
  const results = await runDevelopment(queries, (line) => {
    console.log(line);
  });
  console.log(`\n${formatSummary(results.summary)}\n`);
  console.log(`Saved to ${resultsPath(queries)}`);
}

async function triage(
  models: string[],
  promptVersions: PromptVersion[],
): Promise<void> {
  const runs: TriageResults[] = [];
  for (const model of models) {
    for (const promptVersion of promptVersions) {
      console.log(`\n${model}, ${promptVersion}`);
      runs.push(
        await evaluateTriage(model, promptVersion, (line) => {
          console.log(line);
        }),
      );
      console.log(`Saved to ${triageResultsPath(model, promptVersion)}`);
    }
  }
  console.log(`\n${formatTriageComparison(runs)}`);
}

/** Splits the arguments of \`pnpm bench triage\` into models and prompt versions. */
function triageTask(args: string[]): (() => Promise<void>) | undefined {
  const prompt = (arg: string) =>
    promptVersionSchema.safeParse(`triage/${arg}`).data;
  const prompts = args.flatMap((arg) => prompt(arg) ?? []);
  const models = args.filter((arg) => !prompt(arg));
  if (models.some((model) => model.startsWith('-'))) return undefined;
  return () =>
    triage(
      models.length > 0 ? models : [DEFAULT_TRIAGE_MODEL],
      prompts.length > 0 ? prompts : [DEFAULT_PROMPT_VERSION],
    );
}

const [input = 'custom', ...rest] = process.argv.slice(2);
const queries = querySetSchema.safeParse(input);
const task =
  input === 'triage'
    ? triageTask(rest)
    : queries.success && rest.length === 0
      ? () => run(queries.data)
      : undefined;
if (!task) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    await task();
  } catch (error) {
    console.error(
      printable(
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    process.exitCode = 1;
  }
}
