import { z } from 'zod';

export const verdictSchema = z.enum([
  'likely-exploitable',
  'uncertain',
  'likely-safe',
]);
export type Verdict = z.infer<typeof verdictSchema>;

/** The versions of the prompt in packages/core/prompts. A version never changes once used. */
export const promptVersionSchema = z.enum(['triage/v1', 'triage/v2']);
export type PromptVersion = z.infer<typeof promptVersionSchema>;

const provenanceSchema = z.strictObject({
  model: z.string().min(1),
  modelDigest: z.string().min(1),
  promptVersion: z.string().min(1),
  inputHash: z.string().min(1),
});

/** The model's opinion on an existing finding. A failure is recorded, never hidden. */
export const triageSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('ok'),
    findingId: z.string(),
    verdict: verdictSchema,
    rationale: z.string().min(1),
    provenance: provenanceSchema,
  }),
  z.strictObject({
    status: z.literal('failed'),
    findingId: z.string(),
    reason: z.enum(['model-unavailable', 'invalid-output', 'timeout']),
  }),
]);
export type Triage = z.infer<typeof triageSchema>;

/** Asks the model about one existing finding again, with a chosen model and prompt. */
export const retriageInputSchema = z.strictObject({
  model: z.string().min(1).max(200),
  promptVersion: promptVersionSchema,
});
export type RetriageInput = z.infer<typeof retriageInputSchema>;
