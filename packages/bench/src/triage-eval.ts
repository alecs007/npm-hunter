import {
  createOllamaModel,
  dataDirectory,
  rankFindings,
  triageFindings,
} from '@npm-hunter/core';
import {
  analysisSchema,
  triageResultsSchema,
  type Finding,
  type PromptVersion,
  type Split,
  type TriageResults,
  type Truth,
} from '@npm-hunter/core/contract';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { analysisPath, packagesDirectory, pairsOf } from './splits.js';
import { fetchPair } from './fetch-pair.js';
import { findFixedCode } from './fixed-code.js';
import { exclusionReason } from './run-benchmark.js';
import { judge, summarizeTriage, type JudgedFinding } from './triage-score.js';

const ROOT = join(import.meta.dirname, '..');

type Run = { split: Split; model: string; promptVersion: PromptVersion };

export function triageResultsPath({
  split,
  model,
  promptVersion,
}: Run): string {
  const name = `${model}-${promptVersion.replace('triage/', '')}`;
  return join(
    ROOT,
    'results',
    `triage-${split}-${name.replace(/[^\w.-]+/g, '-')}.json`,
  );
}

/**
 * Triages the findings that `pnpm bench` saved for the pairs of a split, and scores
 * the answers against what the corpus tells about each finding.
 */
export async function evaluateTriage(
  run: Run,
  onLine: (line: string) => void,
): Promise<TriageResults> {
  const { split, model: modelName, promptVersion } = run;
  const model = createOllamaModel(modelName);
  const about = await describeModel(modelName);
  const versions: { found: JudgedFinding[]; ranked: JudgedFinding[] }[] = [];
  const findings: TriageResults['findings'] = [];
  let queryPack = '';
  for (const pair of await pairsOf(split)) {
    const code = await fetchPair(pair, packagesDirectory());
    const fixed = findFixedCode(code.vulnerable, code.patched);
    if (exclusionReason(fixed)) continue;
    const incomplete = (pair.patchedStillAffectedBy ?? []).length > 0;
    const sides = [
      { version: pair.vulnerable, regions: fixed.vulnerable, inside: 'real' },
      {
        version: pair.patched,
        regions: fixed.patched,
        inside: incomplete ? 'real' : 'false-alarm',
      },
    ] as const;
    for (const { version, regions, inside } of sides) {
      const analysis = await readAnalysis(pair.package, version);
      queryPack = analysis.engine.queryPack;
      const triage = await triageFindings(analysis.findings, {
        model,
        source: join(
          packagesDirectory(),
          `${pair.package.replace('/', '+')}@${version}`,
          'package',
        ),
        packageName: pair.package,
        cacheDirectory: join(dataDirectory(), 'triage-cache'),
        promptVersion,
      });
      const judged = judge(analysis.findings, triage, regions, inside);
      const inOrder = (list: Finding[]) =>
        list.flatMap(({ id }) => judged.get(id) ?? []);
      const found = inOrder(analysis.findings);
      versions.push({
        found,
        ranked: inOrder(rankFindings(analysis.findings, triage)),
      });
      for (const { truth, outcome } of found) {
        if (truth !== 'unknown') {
          findings.push({ package: pair.package, version, truth, outcome });
        }
      }
      onLine(formatVersion(`${pair.package}@${version}`, found));
    }
  }
  const results: TriageResults = {
    model: about,
    promptVersion,
    queryPack,
    summary: summarizeTriage(versions),
    findings,
  };
  await mkdir(join(ROOT, 'results'), { recursive: true });
  await writeFile(
    triageResultsPath(run),
    `${JSON.stringify(results, null, 2)}\n`,
  );
  return results;
}

/** The model's name and digest. Throws when Ollama does not serve it. */
export async function describeModel(
  name: string,
): Promise<{ name: string; digest: string }> {
  const about = await createOllamaModel(name).describe();
  if (!about) {
    throw new Error(
      `Ollama does not serve ${name}. Start it with "ollama serve", then run "ollama pull ${name}"`,
    );
  }
  return about;
}

/** Every saved run on the pairs of `split`, ordered by model and prompt. */
export async function readTriageResults(
  split: Split,
): Promise<TriageResults[]> {
  const directory = join(ROOT, 'results');
  const files = (await readdir(directory)).filter(
    (file) => file.startsWith(`triage-${split}-`) && file.endsWith('.json'),
  );
  const runs = await Promise.all(
    files.map(async (file) =>
      triageResultsSchema.parse(
        JSON.parse(await readFile(join(directory, file), 'utf8')),
      ),
    ),
  );
  return runs.sort(
    (a, b) =>
      a.model.name.localeCompare(b.model.name) ||
      a.promptVersion.localeCompare(b.promptVersion),
  );
}

async function readAnalysis(name: string, version: string) {
  const text = await readFile(
    analysisPath('custom', name, version),
    'utf8',
  ).catch(() => {
    throw new Error(
      `No saved analysis of ${name}@${version}. Run pnpm bench first, which saves them.`,
    );
  });
  return analysisSchema.parse(JSON.parse(text));
}

function formatVersion(name: string, found: JudgedFinding[]): string {
  const known = found
    .filter(({ truth }) => truth !== 'unknown')
    .map(({ truth, outcome }) => `${truth}: ${outcome}`);
  const unknown = found.length - known.length;
  return [
    name.padEnd(36),
    [
      ...known,
      ...(unknown > 0 ? [`${unknown.toString()} unchecked`] : []),
    ].join(', ') || 'no findings',
  ].join('');
}

/**
 * Throws when a triage of the held-out pairs was saved, with any model or prompt,
 * so that changing a default cannot lead to scoring them again.
 */
export async function assertHeldOutUnscored(): Promise<void> {
  const [scored] = await readTriageResults('held-out');
  if (scored) {
    const path = triageResultsPath({
      split: 'held-out',
      model: scored.model.name,
      promptVersion: scored.promptVersion,
    });
    throw new Error(
      `The held-out pairs were scored already, in ${path}. They are scored once, so that nothing is tuned on them.`,
    );
  }
}

/** One row for each run. All runs score the same findings, so their rows compare. */
export function formatTriageComparison(runs: TriageResults[]): string {
  const [first] = runs;
  if (!first) return '';
  const { answers, review } = first.summary;
  const total = (truth: Truth) =>
    Object.values(answers[truth]).reduce((sum, count) => sum + count, 0);
  const cell = (truth: Truth, run: TriageResults) => {
    const counts = run.summary.answers[truth];
    const failed = counts.failed + counts['not-triaged'];
    return [
      counts['likely-exploitable'],
      counts.uncertain,
      counts['likely-safe'],
    ]
      .join('/')
      .concat(failed > 0 ? ` +${failed.toString()} failed` : '');
  };
  const row = (columns: string[]) =>
    columns
      .map((column, index) => column.padEnd(index === 0 ? 34 : 20))
      .join('')
      .trimEnd();
  return [
    row([
      '',
      `Real bugs (${total('real').toString()})`,
      `False alarms (${total('false-alarm').toString()})`,
      `Unchecked (${total('unknown').toString()})`,
      `Findings read in ${review.versions.toString()} versions`,
    ]),
    row([
      'Model, prompt',
      'exp/unc/safe',
      'exp/unc/safe',
      'exp/unc/safe',
      'CodeQL, model',
    ]),
    ...runs.map((run) =>
      row([
        `${run.model.name}, ${run.promptVersion}`,
        cell('real', run),
        cell('false-alarm', run),
        cell('unknown', run),
        `${run.summary.review.foundOrder.toString()}, ${run.summary.review.rankedOrder.toString()}`,
      ]),
    ),
    '',
    'exp/unc/safe counts the answers likely exploitable, uncertain and likely safe.',
    "Findings read counts those read to reach the real one, in CodeQL's order and in the model's.",
  ].join('\n');
}
