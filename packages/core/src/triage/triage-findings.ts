import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { z } from 'zod';
import {
  verdictSchema,
  type Finding,
  type Triage,
  type Verdict,
} from '../contract/index.js';
import { buildInput } from './build-input.js';
import type { TriageModel } from './model.js';

const PROMPTS_DIRECTORY = join(import.meta.dirname, '..', '..', 'prompts');
const TIMEOUT_MS = 120_000;

type Answer = { verdict: Verdict; rationale: string };
const verdict = verdictSchema;
const rationale = z.string().trim().min(1).max(1000);
/**
 * All that the model may say, for each version of the prompt. Our code adds the
 * finding, so the model cannot invent one.
 */
const ANSWERS = {
  'triage/v1': z.strictObject({ verdict, rationale }),
  /** The reasons come first, so that the model chooses the verdict after them. */
  'triage/v2': z.strictObject({ rationale, verdict }),
} satisfies Record<string, z.ZodType<Answer>>;
export type PromptVersion = keyof typeof ANSWERS;
export const PROMPT_VERSIONS = Object.keys(ANSWERS) as PromptVersion[];
export const DEFAULT_PROMPT_VERSION: PromptVersion = 'triage/v2';
type Failure = Extract<Triage, { status: 'failed' }>['reason'];

type Options = {
  model: TriageModel;
  /** The unpacked package, which the findings' file paths are relative to. */
  source: string;
  packageName: string;
  cacheDirectory: string;
  promptVersion?: PromptVersion;
};

/**
 * Asks the model about each finding, one at a time. Returns nothing when the model
 * cannot be used, so that the findings show as not triaged.
 */
export async function triageFindings(
  findings: Finding[],
  {
    model,
    source,
    packageName,
    cacheDirectory,
    promptVersion = DEFAULT_PROMPT_VERSION,
  }: Options,
): Promise<Triage[]> {
  if (findings.length === 0) return [];
  const about = await model.describe();
  if (!about) return [];

  const system = await readFile(
    join(PROMPTS_DIRECTORY, `${promptVersion}.md`),
    'utf8',
  );
  const answerSchema = ANSWERS[promptVersion];
  const schema = z.toJSONSchema(answerSchema);
  const files = new Map<string, string | undefined>();
  const read = (file: string) => {
    if (!files.has(file)) files.set(file, readInside(source, file));
    return files.get(file);
  };
  await mkdir(cacheDirectory, { recursive: true });

  const triage: Triage[] = [];
  for (const finding of findings) {
    const user = buildInput(finding, packageName, read);
    const inputHash = sha256(user);
    const cacheFile = join(
      cacheDirectory,
      `${sha256(JSON.stringify([about.digest, promptVersion, sha256(system), inputHash]))}.json`,
    );
    const cached = await readFile(cacheFile, 'utf8')
      .then((text) => answerSchema.parse(JSON.parse(text)))
      .catch(() => undefined);
    const answer =
      cached ?? (await ask(model, answerSchema, { system, user, schema }));
    if (typeof answer === 'string') {
      triage.push({ status: 'failed', findingId: finding.id, reason: answer });
      continue;
    }
    if (!cached) await writeFile(cacheFile, JSON.stringify(answer));
    triage.push({
      status: 'ok',
      findingId: finding.id,
      ...answer,
      provenance: {
        model: about.name,
        modelDigest: about.digest,
        promptVersion,
        inputHash,
      },
    });
  }
  return triage;
}

async function ask(
  model: TriageModel,
  answerSchema: z.ZodType<Answer>,
  request: { system: string; user: string; schema: object },
): Promise<Answer | Failure> {
  let text: string;
  try {
    text = await model.answer({
      ...request,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return error instanceof Error && error.name === 'TimeoutError'
      ? 'timeout'
      : 'model-unavailable';
  }
  try {
    return answerSchema.parse(JSON.parse(text));
  } catch {
    return 'invalid-output';
  }
}

/** Reads a file of the package, refusing paths that lead outside it. */
function readInside(source: string, file: string): string | undefined {
  const path = resolve(source, file);
  if (relative(source, path).startsWith('..')) return undefined;
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
