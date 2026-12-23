import {
  triageBenchmarkInputSchema,
  type Split,
  type TriageBenchmarkStatus,
  type TriageResults,
} from '@npm-hunter/core/contract';
import type { FastifyInstance } from 'fastify';
import type { CodeqlLock } from './codeql-lock.js';

export type TriageBenchmark = {
  read: (split: Split) => Promise<TriageResults[]>;
  /** The models that Ollama serves now. */
  models: () => Promise<string[]>;
  run: (
    input: { model: string; promptVersion: TriageResults['promptVersion'] },
    onLine: (line: string) => void,
  ) => Promise<TriageResults>;
};

/**
 * Lets the user score a model and prompt on the saved findings from the web
 * interface. It waits for CodeQL's work, which writes those findings, and keeps
 * the GPU for one triage at a time.
 */
export function registerTriageBenchmarkRoutes(
  server: FastifyInstance,
  benchmark: TriageBenchmark,
  lock: CodeqlLock,
): void {
  let run: TriageBenchmarkStatus['run'] = null;

  const status = async (): Promise<TriageBenchmarkStatus> => ({
    saved: await benchmark.read('development'),
    heldOut: await benchmark.read('held-out'),
    models: await benchmark.models(),
    run,
  });

  server.get('/api/triage-benchmark', status);

  server.post('/api/triage-benchmark', async (request, reply) => {
    const input = triageBenchmarkInputSchema.parse(request.body);
    const release = lock.acquire('The benchmark is running');
    const current: NonNullable<TriageBenchmarkStatus['run']> = {
      ...input,
      state: 'running',
      lines: [],
      error: null,
    };
    run = current;
    void benchmark
      .run(input, (line) => current.lines.push(line))
      .then(
        () => {
          current.state = 'done';
        },
        (error: unknown) => {
          current.state = 'failed';
          current.error =
            error instanceof Error ? error.message : String(error);
        },
      )
      .finally(release);
    return reply.code(202).send(await status());
  });
}
