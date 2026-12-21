import {
  prepareSandbox,
  printable,
  runScript,
  scriptPath,
  type AnalysisStore,
  type PackageSpec,
} from '@npm-hunter/core';
import {
  describeRun,
  type Analysis,
  type SandboxResult,
} from '@npm-hunter/core/contract';
import { existsSync } from 'node:fs';

/** Installs the package for the sandbox and creates the script that the user completes. */
export async function prepare(
  store: AnalysisStore,
  directory: string,
  spec: PackageSpec,
  findingNumber: number,
): Promise<void> {
  const analysis = latestAnalysis(store, spec);
  console.error(
    'Preparing the sandbox. The first time, this downloads the package, its dependencies and Node.js...',
  );
  const path = await prepareSandbox(directory, analysis, findingNumber);
  console.log(`Write the attack in ${path}
Then run: npm-hunter sandbox run ${spec.name}@${spec.version} ${findingNumber.toString()}`);
}

/** Runs the script of a finding and saves what the sandbox observed. */
export async function run(
  store: AnalysisStore,
  directory: string,
  spec: PackageSpec,
  findingNumber: number,
): Promise<void> {
  const { id } = latestAnalysis(store, spec);
  const analysis = store.get(id);
  const finding = analysis?.findings[findingNumber - 1];
  const path = analysis && scriptPath(directory, analysis, findingNumber);
  if (!finding || !path || !existsSync(path)) {
    throw new Error(
      `There is no script for this finding. Create it with: npm-hunter sandbox prepare ${spec.name}@${spec.version} ${findingNumber.toString()}`,
    );
  }
  const { analysis: updated, output } = await runAndSave(
    store,
    id,
    path,
    finding.id,
  );
  const run = updated.runs.at(-1);

  if (output) console.log(`${output}\n`);
  if (run) console.log(printable(describeRun(run)));
  if (run && run.pollutedKeys.length > 0) {
    console.log('Decide whether this is a vulnerability: npm-hunter ui');
  }
}

/** Runs a script and adds what the sandbox observed to the saved analysis. */
export async function runAndSave(
  store: AnalysisStore,
  id: string,
  path: string,
  findingId: string,
): Promise<SandboxResult> {
  const { run, output } = await runScript(path, findingId);
  // Read again, because the user may have decided something while the script ran.
  const current = store.get(id);
  if (!current) {
    throw new Error('The analysis was deleted while the script ran');
  }
  const analysis = { ...current, runs: [...current.runs, run] };
  store.update(analysis);
  return { analysis, output: printable(output) };
}

function latestAnalysis(store: AnalysisStore, spec: PackageSpec): Analysis {
  const analysis = store
    .list()
    .analyses.find(
      ({ status, package: { name, version } }) =>
        status === 'done' && name === spec.name && version === spec.version,
    );
  if (!analysis) {
    throw new Error(
      `Analyse the package first: npm-hunter analyze ${spec.name}@${spec.version}`,
    );
  }
  return analysis;
}
