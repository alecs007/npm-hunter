import { z } from 'zod';
import { findingSchema } from './finding.js';
import { reportSchema } from './report.js';
import { triageSchema } from './triage.js';
import {
  decisionSchema,
  isReproduced,
  sandboxRunSchema,
} from './verification.js';

export const packageRefSchema = z.strictObject({
  name: z.string().min(1),
  version: z.string().min(1),
  integrity: z.string().min(1),
  license: z.string().min(1),
  repositoryUrl: z.string().nullable(),
});
export type PackageRef = z.infer<typeof packageRefSchema>;

/** Separates "nothing found" from "could not analyse this". */
export const warningSchema = z.strictObject({
  code: z.enum(['minified-entry', 'entry-not-found', 'partial-extraction']),
  message: z.string().min(1),
});
export type Warning = z.infer<typeof warningSchema>;

export const analysisSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    id: z.string().min(1),
    startedAt: z.iso.datetime(),
    package: packageRefSchema,
    status: z.enum(['running', 'done', 'failed']),
    error: z.string().min(1).nullable(),
    engine: z.strictObject({
      codeql: z.string().min(1),
      queryPack: z.string().min(1),
    }),
    warnings: z.array(warningSchema),
    findings: z.array(findingSchema),
    triage: z.array(triageSchema),
    runs: z.array(sandboxRunSchema),
    decisions: z.array(decisionSchema),
    reports: z.array(reportSchema),
  })
  .superRefine((analysis, context) => {
    const reject = (path: (string | number)[], message: string) => {
      context.addIssue({ code: 'custom', path, message });
    };

    if ((analysis.status === 'failed') !== (analysis.error !== null)) {
      reject(
        ['error'],
        'An error is required when the analysis failed, and only then',
      );
    }

    const findingIds = new Set<string>();
    analysis.findings.forEach(({ id }, index) => {
      if (findingIds.has(id))
        reject(['findings', index], `Duplicate finding: ${id}`);
      findingIds.add(id);
    });

    for (const key of ['triage', 'runs', 'decisions', 'reports'] as const) {
      const seen = new Set<string>();
      analysis[key].forEach(({ findingId }, index) => {
        if (!findingIds.has(findingId)) {
          reject([key, index], `Unknown finding: ${findingId}`);
        }
        // A finding can be run many times, but has one triage, decision and report.
        if (key !== 'runs' && seen.has(findingId)) {
          reject([key, index], `More than one entry for finding: ${findingId}`);
        }
        seen.add(findingId);
      });
    }

    const confirmed = new Set<string>();
    analysis.decisions.forEach(({ findingId, outcome }, index) => {
      if (outcome !== 'confirmed') return;
      confirmed.add(findingId);
      if (!isReproduced(analysis.runs, findingId)) {
        reject(
          ['decisions', index],
          'Confirming requires a sandbox run that observed pollution',
        );
      }
    });

    analysis.reports.forEach(({ findingId }, index) => {
      if (!confirmed.has(findingId)) {
        reject(
          ['reports', index],
          'A report requires a confirmed finding. Delete the report before you reject the finding.',
        );
      }
    });
  });
export type Analysis = z.infer<typeof analysisSchema>;

/** The answer to a sandbox run: the updated analysis and what the script printed. */
export const sandboxResultSchema = z.strictObject({
  analysis: analysisSchema,
  output: z.string(),
});
export type SandboxResult = z.infer<typeof sandboxResultSchema>;

/** One row in the list of analyses. */
export const analysisSummarySchema = z.strictObject({
  id: z.string(),
  startedAt: z.iso.datetime(),
  name: z.string(),
  version: z.string(),
  status: analysisSchema.shape.status,
  findingCount: z.int(),
  /** Part of the package was not analysed. */
  incomplete: z.boolean(),
});
export type AnalysisSummary = z.infer<typeof analysisSummarySchema>;

export const newAnalysisSchema = z.strictObject({
  /** An exact `name@version`. */
  package: z.string(),
});
