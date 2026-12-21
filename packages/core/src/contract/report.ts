import { z } from 'zod';

export const reportSchema = z
  .strictObject({
    findingId: z.string(),
    /** npm-hunter never sends a report. `sent` records that the user did. */
    status: z.enum(['draft', 'ready', 'sent']),
    title: z.string().min(1),
    markdown: z.string(),
    checklist: z.array(
      z.strictObject({ label: z.string().min(1), done: z.boolean() }),
    ),
  })
  .superRefine(({ status, title, markdown, checklist }, context) => {
    if (status === 'draft') return;
    if (/\bTODO\b/.test(title + '\n' + markdown)) {
      context.addIssue({
        code: 'custom',
        path: ['markdown'],
        message: 'Complete every TODO before the report is ready',
      });
    }
    if (checklist.some(({ done }) => !done)) {
      context.addIssue({
        code: 'custom',
        path: ['checklist'],
        message: 'Complete the checklist before the report is ready',
      });
    }
  });
export type Report = z.infer<typeof reportSchema>;
