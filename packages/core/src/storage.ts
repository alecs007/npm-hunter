import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { analysisSchema, type Analysis } from './contract/index.js';

/** Where npm-hunter keeps its data, outside any repository. */
export function dataDirectory(): string {
  return join(
    process.env['XDG_DATA_HOME'] ?? join(homedir(), '.local', 'share'),
    'npm-hunter',
  );
}

/**
 * Saves a new analysis and returns the path of its file. Only the current user
 * can read it, because it may describe a vulnerability that is not public.
 */
export async function saveAnalysis(
  analysis: Analysis,
  directory: string,
): Promise<string> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, `${analysis.id}.json`);
  const content = `${JSON.stringify(analysisSchema.parse(analysis), null, 2)}\n`;
  await writeFile(path, content, { flag: 'wx', mode: 0o600 });
  return path;
}
