import { z } from 'zod';

const pairSchema = z.strictObject({
  advisory: z.string().regex(/^GHSA(-[a-z0-9]{4}){3}$/),
  package: z.string().min(1),
  vulnerable: z.string().min(1),
  patched: z.string().min(1),
  fix: z.string().regex(/^https:\/\/github\.com\/[^/]+\/[^/]+\/commit\/\w+$/),
  /** Queries may be tuned on `development`. `held-out` is only for the final test. */
  split: z.enum(['development', 'held-out']),
});
export type Pair = z.infer<typeof pairSchema>;

export const corpusSchema = z
  .array(pairSchema)
  .superRefine((pairs, context) => {
    for (const key of ['advisory', 'package'] as const) {
      if (new Set(pairs.map((pair) => pair[key])).size < pairs.length) {
        context.addIssue({ code: 'custom', message: `Duplicate ${key}` });
      }
    }
  });
