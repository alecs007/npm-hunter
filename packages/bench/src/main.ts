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
import { existsSync } from 'node:fs';
import type { Split } from './corpus.js';
import { formatSummary } from './run-benchmark.js';
import { resultsPath, runSplit } from './splits.js';
import {
  describeModel,
  evaluateTriage,
  formatTriageComparison,
  triageResultsPath,
} from './triage-eval.js';

const USAGE = `Usage:
  pnpm bench [custom|stock]
      Score npm-hunter's queries (the default) or only GitHub's
  pnpm bench triage [model ...] [${promptVersionSchema.options.map((version) => version.replace('triage/', '')).join('|')} ...]
      Score each local model with each prompt on the saved findings, and compare them
  pnpm bench held-out
      Score both query sets and the default model on the held-out pairs, once`;

async function run(split: Split, queries: QuerySet): Promise<void> {
  const results = await runSplit(split, queries, (line) => {
    console.log(line);
  });
  console.log(`\n${formatSummary(results.summary)}\n`);
  console.log(`Saved to ${resultsPath(split, queries)}`);
}

async function triage(
  split: Split,
  models: string[],
  promptVersions: PromptVersion[],
): Promise<void> {
  const runs: TriageResults[] = [];
  for (const model of models) {
    for (const promptVersion of promptVersions) {
      const input = { split, model, promptVersion };
      console.log(`\n${model}, ${promptVersion}`);
      runs.push(
        await evaluateTriage(input, (line) => {
          console.log(line);
        }),
      );
      console.log(`Saved to ${triageResultsPath(input)}`);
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
      'development',
      models.length > 0 ? models : [DEFAULT_TRIAGE_MODEL],
      prompts.length > 0 ? prompts : [DEFAULT_PROMPT_VERSION],
    );
}

/**
 * Scores the held-out pairs: both query sets, then the default model and prompt on
 * their findings. It refuses once the triage, which comes last, has been saved, so
 * that nothing is tuned on these pairs. An interrupted run can start again.
 */
async function heldOut(): Promise<void> {
  const last = {
    split: 'held-out',
    model: DEFAULT_TRIAGE_MODEL,
    promptVersion: DEFAULT_PROMPT_VERSION,
  } as const;
  if (existsSync(triageResultsPath(last))) {
    throw new Error(
      `The held-out pairs were scored already, in ${triageResultsPath(last)}. They are scored once, so that nothing is tuned on them.`,
    );
  }
  await describeModel(DEFAULT_TRIAGE_MODEL);
  await run('held-out', 'stock');
  await run('held-out', 'custom');
  await triage('held-out', [last.model], [last.promptVersion]);
}

const [input = 'custom', ...rest] = process.argv.slice(2);
const queries = querySetSchema.safeParse(input);
const task =
  input === 'triage'
    ? triageTask(rest)
    : input === 'held-out' && rest.length === 0
      ? heldOut
      : queries.success && rest.length === 0
        ? () => run('development', queries.data)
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
