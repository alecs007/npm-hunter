import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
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
 * Keeps analyses as JSON files. Only the current user can read them, because
 * they may describe a vulnerability that is not public.
 *
 * File access is synchronous, so that two updates can never overwrite each other.
 */
export class AnalysisStore {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
    mkdirSync(directory, { recursive: true, mode: 0o700 });
  }

  /** Saves a new analysis and returns the path of its file. */
  add(analysis: Analysis): string {
    const path = this.#path(analysis.id);
    writeFileSync(path, serialize(analysis), { flag: 'wx', mode: 0o600 });
    return path;
  }

  get(id: string): Analysis | undefined {
    // The id can come from a URL, so it must match a file and never becomes a path by itself.
    if (!this.#ids().includes(id)) return undefined;
    return analysisSchema.parse(
      JSON.parse(readFileSync(this.#path(id), 'utf8')),
    );
  }

  /** Returns readable analyses, newest first, and the ids of files that are not readable. */
  list(): { analyses: Analysis[]; unreadable: string[] } {
    const analyses: Analysis[] = [];
    const unreadable: string[] = [];
    for (const id of this.#ids()) {
      try {
        const analysis = this.get(id);
        if (analysis) analyses.push(analysis);
      } catch {
        unreadable.push(id);
      }
    }
    analyses.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    return { analyses, unreadable };
  }

  /** Replaces a saved analysis. Throws if the result would break the contract. */
  update(analysis: Analysis): void {
    const path = this.#path(analysis.id);
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, serialize(analysis), { mode: 0o600 });
    renameSync(temporary, path);
  }

  #ids(): string[] {
    return readdirSync(this.#directory)
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length));
  }

  #path(id: string): string {
    return join(this.#directory, `${id}.json`);
  }
}

function serialize(analysis: Analysis): string {
  return `${JSON.stringify(analysisSchema.parse(analysis), null, 2)}\n`;
}
