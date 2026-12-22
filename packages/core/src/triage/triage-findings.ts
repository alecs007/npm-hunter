import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { z } from 'zod';
import { verdictSchema, type Finding, type Triage } from '../contract/index.js';
import { buildInput } from './build-input.js';
import type { TriageModel } from './model.js';

export const PROMPT_VERSION = 'triage/v1';
const PROMPT_FILE = join(
  import.meta.dirname,
  '..',
  '..',
  'prompts',
  'triage',
  'v1.md',
);
const TIMEOUT_MS = 120_000;

/** All that the model may say. Our code adds the finding, so it cannot invent one. */
const answerSchema = z.strictObject({
  verdict: verdictSchema,
  rationale: z.string().trim().min(1).max(1000),
});
type Answer = z.infer<typeof answerSchema>;
type Failure = Extract<Triage, { status: 'failed' }>['reason'];

type Options = {
  model: TriageModel;
  /** The unpacked package, which the findings' file paths are relative to. */
  source: string;
  packageName: string;
  cacheDirectory: string;
};

/**
 * Asks the model about each finding, one at a time. Returns nothing when the model
 * cannot be used, so that the findings show as not triaged.
 */
export async function triageFindings(
  findings: Finding[],
  { model, source, packageName, cacheDirectory }: Options,
): Promise<Triage[]> {
  if (findings.length === 0) return [];
  const about = await model.describe();
  if (!about) return [];

  const system = await readFile(PROMPT_FILE, 'utf8');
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
      `${sha256(JSON.stringify([about.digest, PROMPT_VERSION, inputHash]))}.json`,
    );
    const cached = await readFile(cacheFile, 'utf8')
      .then((text) => answerSchema.parse(JSON.parse(text)))
      .catch(() => undefined);
    const answer = cached ?? (await ask(model, { system, user, schema }));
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
        promptVersion: PROMPT_VERSION,
        inputHash,
      },
    });
  }
  return triage;
}

async function ask(
  model: TriageModel,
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
