import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Analysis } from './contract/index.js';
import {
  CODEQL_VERSION,
  QUERY_PACK_VERSION,
  type Detector,
} from './detect/codeql.js';
import { findCoverageWarnings } from './detect/coverage.js';
import { sarifToFindings } from './detect/sarif-to-findings.js';
import { intakePackage } from './intake/intake-package.js';
import type { PackageSpec } from './intake/package-spec.js';

type Options = {
  detector: Detector;
  workDirectory: string;
  fetcher?: typeof fetch;
};

/**
 * Analyses one package. Throws if the package cannot be accepted. If the scan
 * itself fails, the result is a failed analysis.
 */
export async function analyzePackage(
  spec: PackageSpec,
  { detector, workDirectory, fetcher }: Options,
): Promise<Analysis> {
  const startedAt = new Date().toISOString();
  await mkdir(workDirectory, { recursive: true, mode: 0o700 });
  const workspace = await mkdtemp(join(workDirectory, 'analysis-'));
  try {
    const source = join(workspace, 'package');
    const { ref, manifest, files } = await intakePackage(spec, source, fetcher);
    const analysis: Analysis = {
      schemaVersion: 1,
      id: `${spec.name.replace('/', '+')}@${spec.version}_${startedAt.replace(/\D/g, '')}`,
      package: ref,
      status: 'done',
      error: null,
      engine: { codeql: CODEQL_VERSION, queryPack: QUERY_PACK_VERSION },
      warnings: [],
      findings: [],
      triage: [],
      runs: [],
      decisions: [],
      reports: [],
    };
    try {
      const output = await detector(source, workspace);
      return {
        ...analysis,
        warnings: findCoverageWarnings({ ...output, manifest, files, source }),
        findings: sarifToFindings(output.sarif),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ...analysis, status: 'failed', error: message };
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
