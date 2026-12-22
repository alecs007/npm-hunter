import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Analysis, Finding, Triage } from './contract/index.js';
import { CODEQL_VERSION, type Detector } from './detect/codeql.js';
import { findCoverageWarnings } from './detect/coverage.js';
import { sarifToFindings } from './detect/sarif-to-findings.js';
import { intakePackage } from './intake/intake-package.js';
import { rankFindings } from './triage/rank.js';
import type { PackageSpec } from './intake/package-spec.js';

type Options = {
  detector: Detector;
  workDirectory: string;
  /** Runs while the package's files still exist, which the model's input quotes. */
  triage?: (
    findings: Finding[],
    source: string,
    packageName: string,
  ) => Promise<Triage[]>;
};

export type StartedAnalysis = {
  /** The analysis while the scan is running. */
  running: Analysis;
  /** Resolves when the scan ends. If the scan fails, the result is a failed analysis. */
  finished: Promise<Analysis>;
};

/** Fetches and checks a package, then scans it. Throws if the package cannot be accepted. */
export async function startAnalysis(
  spec: PackageSpec,
  { detector, workDirectory, triage }: Options,
): Promise<StartedAnalysis> {
  const startedAt = new Date().toISOString();
  await mkdir(workDirectory, { recursive: true, mode: 0o700 });
  const workspace = await mkdtemp(join(workDirectory, 'analysis-'));
  const cleanUp = () => rm(workspace, { recursive: true, force: true });

  const source = join(workspace, 'package');
  const { ref, manifest, files } = await intakePackage(spec, source).catch(
    async (error: unknown) => {
      await cleanUp();
      throw error;
    },
  );

  const running: Analysis = {
    schemaVersion: 1,
    id: `${spec.name.replace('/', '+')}@${spec.version}_${startedAt.replace(/\D/g, '')}`,
    startedAt,
    package: ref,
    status: 'running',
    error: null,
    engine: { codeql: CODEQL_VERSION, queryPack: detector.queryPack },
    warnings: [],
    findings: [],
    triage: [],
    runs: [],
    decisions: [],
    reports: [],
  };

  const scan = async (): Promise<Analysis> => {
    try {
      const output = await detector(source, workspace);
      const findings = sarifToFindings(output.sarif);
      const verdicts = (await triage?.(findings, source, ref.name)) ?? [];
      return {
        ...running,
        status: 'done',
        warnings: findCoverageWarnings({ ...output, manifest, files, source }),
        findings: rankFindings(findings, verdicts),
        triage: verdicts,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ...running, status: 'failed', error: message };
    }
  };
  return { running, finished: scan().finally(cleanUp) };
}
