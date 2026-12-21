#!/usr/bin/env node
import {
  analyzePackage,
  createCodeqlDetector,
  dataDirectory,
  parsePackageSpec,
  saveAnalysis,
} from '@npm-hunter/core';
import { join } from 'node:path';
import { formatAnalysis, printable } from './format-analysis.js';

const USAGE = 'Usage: npm-hunter analyze <name>@<version>';

async function analyze(input: string): Promise<void> {
  const spec = parsePackageSpec(input);
  const data = dataDirectory();
  const detector = await createCodeqlDetector(
    join(data, 'tools', 'codeql', 'codeql'),
  );

  console.error(`Analysing ${spec.name}@${spec.version}...`);
  const analysis = await analyzePackage(spec, {
    detector,
    workDirectory: join(data, 'work'),
  });
  const path = await saveAnalysis(analysis, join(data, 'analyses'));

  console.log(formatAnalysis(analysis));
  console.error(`Saved to ${path}`);
  if (analysis.status === 'failed') process.exitCode = 1;
}

const [command, input, ...rest] = process.argv.slice(2);
if (command !== 'analyze' || input === undefined || rest.length > 0) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    await analyze(input);
  } catch (error) {
    console.error(
      printable(
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    process.exitCode = 1;
  }
}
