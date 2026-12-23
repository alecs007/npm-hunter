import { z } from 'zod';
import { analysisSchema, warningSchema } from './analysis.js';

/** The scores of one version, in the code that the maintainer's fix changed. */
export const versionScoreSchema = z.strictObject({
  version: z.string(),
  status: analysisSchema.shape.status,
  /** There is a finding in the code that the fix is about. */
  flagged: z.boolean(),
  /**
   * Findings anywhere else. Only the number is kept, because results are public
   * and one of these could be a vulnerability that nobody has reported.
   */
  elsewhere: z.int().nonnegative(),
  warnings: z.array(warningSchema.shape.code),
});
export type VersionScore = z.infer<typeof versionScoreSchema>;

export const pairScoreSchema = z.strictObject({
  package: z.string(),
  advisory: z.string(),
  vulnerable: versionScoreSchema,
  patched: versionScoreSchema,
  /** Later advisories that still list the patched version as vulnerable. */
  patchedStillAffectedBy: z.array(z.string()),
});
export type PairScore = z.infer<typeof pairScoreSchema>;

/** A share with its 95% confidence interval. */
export const rateSchema = z.strictObject({
  count: z.int().nonnegative(),
  total: z.int().positive(),
  low: z.number(),
  high: z.number(),
});
export type Rate = z.infer<typeof rateSchema>;

export const summarySchema = z.strictObject({
  recall: rateSchema.nullable(),
  patchedQuiet: rateSchema.nullable(),
  precision: rateSchema.nullable(),
  elsewhere: z.int().nonnegative(),
  /**
   * Patched versions that a later advisory still lists as vulnerable. A finding in
   * one may be correct, so they count neither as quiet nor as false alarms.
   */
  incompleteFixes: z.strictObject({
    flagged: z.int().nonnegative(),
    total: z.int().nonnegative(),
  }),
});
export type Summary = z.infer<typeof summarySchema>;

export const benchmarkResultsSchema = z.strictObject({
  engine: analysisSchema.shape.engine,
  summary: summarySchema,
  pairs: z.array(pairScoreSchema),
  /** Pairs that cannot be scored automatically, with the reason. */
  excluded: z.array(
    z.strictObject({ package: z.string(), reason: z.string() }),
  ),
});
export type BenchmarkResults = z.infer<typeof benchmarkResultsSchema>;

/**
 * Queries and prompts may be tuned on the `development` pairs. The `held-out` pairs
 * are scored once, at the end.
 */
export const splitSchema = z.enum(['development', 'held-out']);
export type Split = z.infer<typeof splitSchema>;

/** `stock` runs only GitHub's queries. `custom` replaces two of them with npm-hunter's. */
export const querySetSchema = z.enum(['stock', 'custom']);
export type QuerySet = z.infer<typeof querySetSchema>;

export const benchmarkInputSchema = z.strictObject({ queries: querySetSchema });

const savedSchema = z.strictObject({
  stock: benchmarkResultsSchema.nullable(),
  custom: benchmarkResultsSchema.nullable(),
});

/** The saved results of both splits, and the run that the web interface started last. */
export const benchmarkStatusSchema = z.strictObject({
  saved: savedSchema,
  heldOut: savedSchema,
  run: z
    .strictObject({
      queries: querySetSchema,
      state: z.enum(['running', 'done', 'failed']),
      /** One line per pair, as `pnpm bench` prints them. */
      lines: z.array(z.string()),
      error: z.string().nullable(),
    })
    .nullable(),
});
export type BenchmarkStatus = z.infer<typeof benchmarkStatusSchema>;
