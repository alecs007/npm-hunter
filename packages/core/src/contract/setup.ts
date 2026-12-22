import { z } from 'zod';

/** Whether CodeQL can analyse packages yet. */
export const codeqlStatusSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('ready') }),
  z.strictObject({
    state: z.literal('missing'),
    /** Where CodeQL comes from and goes, so that the user knows before accepting. */
    download: z.strictObject({
      url: z.url(),
      directory: z.string(),
      size: z.string(),
    }),
    /** Why the last attempt to install it failed. */
    error: z.string().nullable(),
  }),
  z.strictObject({
    state: z.literal('installing'),
    receivedBytes: z.int().nonnegative(),
    totalBytes: z.int().positive().nullable(),
  }),
]);
export type CodeqlStatus = z.infer<typeof codeqlStatusSchema>;

export const codeqlTermsSchema = z.strictObject({ terms: z.string() });

/** The user installs CodeQL only by accepting its terms. */
export const installInputSchema = z.strictObject({
  acceptTerms: z.literal(true, {
    error: 'Accept the terms of CodeQL to install it',
  }),
});
