import { z } from 'zod';

/** How many accepted pairs each split needs. */
export const TARGETS = { development: 12, 'held-out': 18 } as const;

const splitSchema = z.enum(['development', 'held-out']);
export type Split = z.infer<typeof splitSchema>;

/** A line in a published package, written as `file:line`. */
const locationSchema = z
  .string()
  .regex(/^.+:[1-9]\d*$/, 'Expected file:line, for example dist/index.js:12')
  .transform((text) => {
    const separator = text.lastIndexOf(':');
    return {
      file: text.slice(0, separator),
      line: Number(text.slice(separator + 1)),
    };
  });
export type Location = z.infer<typeof locationSchema>;

const labelSchema = z.discriminatedUnion('verdict', [
  z.strictObject({
    verdict: z.literal('accepted'),
    /** The write that pollutes the prototype, once per readable build. */
    vulnerable: z.array(locationSchema).min(1),
    /** The same write after the fix. Empty if the fix removed it. */
    patched: z.array(locationSchema),
  }),
  z.strictObject({
    verdict: z.literal('rejected'),
    reason: z.enum([
      'fix-incomplete',
      'not-a-pollution-write',
      'write-not-readable',
      'unclear',
    ]),
    note: z.string().min(1),
  }),
]);

const pairSchema = z.strictObject({
  advisory: z.string().regex(/^GHSA(-[a-z0-9]{4}){3}$/),
  package: z.string().min(1),
  vulnerable: z.string().min(1),
  patched: z.string().min(1),
  fix: z.string().regex(/^https:\/\/github\.com\/[^/]+\/[^/]+\/commit\/\w+$/),
  split: splitSchema,
  label: labelSchema.nullable(),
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
    // Skipping a pair would let the person labelling choose convenient ones.
    for (const split of splitSchema.options) {
      const candidates = pairs.filter((pair) => pair.split === split);
      const { next, accepted } = progress(candidates, split);
      const labelled = candidates.filter(({ label }) => label !== null);
      const end = next ? candidates.indexOf(next) : candidates.length;
      if (labelled.some((pair) => candidates.indexOf(pair) > end)) {
        context.addIssue({
          code: 'custom',
          message: `Label the ${split} pairs in order. ${next?.package ?? ''} comes first.`,
        });
      }
      if (accepted > TARGETS[split]) {
        context.addIssue({
          code: 'custom',
          message: `More than ${TARGETS[split].toString()} accepted ${split} pairs`,
        });
      }
    }
  });

/** Counts the accepted pairs of a split and finds the next one to label. */
export function progress(
  pairs: Pair[],
  split: Split,
): { accepted: number; next: Pair | undefined } {
  const candidates = pairs.filter((pair) => pair.split === split);
  const accepted = candidates.filter(
    ({ label }) => label?.verdict === 'accepted',
  ).length;
  const next =
    accepted < TARGETS[split]
      ? candidates.find(({ label }) => label === null)
      : undefined;
  return { accepted, next };
}
