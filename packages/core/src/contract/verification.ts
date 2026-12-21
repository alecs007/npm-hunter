import { z } from 'zod';

/** What the sandbox observed. */
export const sandboxRunSchema = z.strictObject({
  findingId: z.string(),
  scriptHash: z.string().min(1),
  imageDigest: z.string().min(1),
  /** Keys of `Object.prototype` that the script added or replaced. */
  pollutedKeys: z.array(z.string()),
  /** Null when the process was killed. */
  exitCode: z.int().nullable(),
  timedOut: z.boolean(),
  ranAt: z.iso.datetime(),
});
export type SandboxRun = z.infer<typeof sandboxRunSchema>;

/** What the user concluded. */
export const decisionSchema = z.strictObject({
  findingId: z.string(),
  outcome: z.enum(['confirmed', 'rejected']),
  note: z.string(),
  decidedAt: z.iso.datetime(),
});
export type Decision = z.infer<typeof decisionSchema>;

/** What the user sends. The server adds the finding and the time. */
export const decisionInputSchema = decisionSchema.pick({
  outcome: true,
  note: true,
});
export type DecisionInput = z.infer<typeof decisionInputSchema>;

/** Whether any sandbox run observed pollution. Required before confirming a finding. */
export function isReproduced(runs: SandboxRun[], findingId: string): boolean {
  return runs.some(
    (run) => run.findingId === findingId && run.pollutedKeys.length > 0,
  );
}
