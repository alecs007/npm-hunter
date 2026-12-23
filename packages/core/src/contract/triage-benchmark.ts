import { z } from 'zod';
import { promptVersionSchema, verdictSchema } from './triage.js';

/** What a finding of the benchmark is, as far as the corpus tells. */
export const truthSchema = z.enum(['real', 'false-alarm', 'unknown']);
export type Truth = z.infer<typeof truthSchema>;
export const outcomeSchema = z.enum([
  ...verdictSchema.options,
  'failed',
  'not-triaged',
]);
export type Outcome = z.infer<typeof outcomeSchema>;

const count = z.int().nonnegative();
const countsSchema = z.strictObject({
  'likely-exploitable': count,
  uncertain: count,
  'likely-safe': count,
  failed: count,
  'not-triaged': count,
});

export const triageSummarySchema = z.strictObject({
  /** How many findings of each kind got each answer. */
  answers: z.strictObject({
    real: countsSchema,
    'false-alarm': countsSchema,
    unknown: countsSchema,
  }),
  /**
   * Over the versions with a real finding: how many findings a reviewer reads until
   * the first real one, in the order CodeQL found them and in the model's order.
   */
  review: z.strictObject({
    versions: z.int().nonnegative(),
    foundOrder: z.int().nonnegative(),
    rankedOrder: z.int().nonnegative(),
  }),
});
export type TriageSummary = z.infer<typeof triageSummarySchema>;

/** One model with one prompt, scored on the findings of the development pairs. */
export const triageResultsSchema = z.strictObject({
  model: z.strictObject({ name: z.string(), digest: z.string() }),
  promptVersion: promptVersionSchema,
  queryPack: z.string(),
  summary: triageSummarySchema,
  /** Findings whose truth is known. The others are only counted, never located. */
  findings: z.array(
    z.strictObject({
      package: z.string(),
      version: z.string(),
      truth: truthSchema.exclude(['unknown']),
      outcome: outcomeSchema,
    }),
  ),
});
export type TriageResults = z.infer<typeof triageResultsSchema>;

export const triageBenchmarkInputSchema = z.strictObject({
  model: z.string().min(1).max(200),
  promptVersion: promptVersionSchema,
});
export type TriageBenchmarkInput = z.infer<typeof triageBenchmarkInputSchema>;

/** The saved runs of both splits, the models Ollama serves, and the run that the web interface started last. */
export const triageBenchmarkStatusSchema = z.strictObject({
  saved: z.array(triageResultsSchema),
  /** The single run on the findings of the held-out pairs. */
  heldOut: z.array(triageResultsSchema),
  /** Empty when Ollama is not running. */
  models: z.array(z.string()),
  run: triageBenchmarkInputSchema
    .extend({
      state: z.enum(['running', 'done', 'failed']),
      /** One line per version, as `pnpm bench triage` prints them. */
      lines: z.array(z.string()),
      error: z.string().nullable(),
    })
    .nullable(),
});
export type TriageBenchmarkStatus = z.infer<typeof triageBenchmarkStatusSchema>;
