import { z } from 'zod';

export const reportSchema = z.strictObject({
  findingId: z.string(),
  status: z.enum(['draft', 'ready', 'sent']),
  title: z.string().min(1),
  markdown: z.string(),
  checklist: z.array(
    z.strictObject({ label: z.string().min(1), done: z.boolean() }),
  ),
});
export type Report = z.infer<typeof reportSchema>;
