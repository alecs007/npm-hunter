import { z } from 'zod';

const position = z.int().positive();

export const codeLocationSchema = z.strictObject({
  /** Path relative to the package root. */
  file: z.string().min(1),
  startLine: position,
  startColumn: position,
  endLine: position,
  /** Exclusive, as in SARIF. */
  endColumn: position,
  /** The surrounding lines. `startLine` is the line where the text begins. */
  snippet: z.strictObject({ startLine: position, text: z.string() }),
});
export type CodeLocation = z.infer<typeof codeLocationSchema>;

export const ruleMatchSchema = z.strictObject({
  ruleId: z.string().min(1),
  message: z.string(),
  /** Data flow from the untrusted input to the sink. */
  path: z.array(codeLocationSchema).min(1),
});
export type RuleMatch = z.infer<typeof ruleMatchSchema>;

/** One vulnerable-looking write. Produced only by static analysis. */
export const findingSchema = z.strictObject({
  id: z.string().min(1),
  sink: codeLocationSchema,
  /** Every rule that reported this sink. */
  matches: z.array(ruleMatchSchema).min(1),
  /** The same code in other builds of the package, such as `.js` and `.mjs`. */
  copies: z.array(codeLocationSchema),
});
export type Finding = z.infer<typeof findingSchema>;
