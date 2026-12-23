import {
  benchmarkInputSchema,
  type BenchmarkResults,
  type BenchmarkStatus,
  type QuerySet,
  type Split,
} from '@npm-hunter/core/contract';
import type { FastifyInstance } from 'fastify';
import type { CodeqlLock } from './codeql-lock.js';

export type Benchmark = {
  read: (split: Split, queries: QuerySet) => Promise<BenchmarkResults | null>;
  run: (
    queries: QuerySet,
    onLine: (line: string) => void,
  ) => Promise<BenchmarkResults>;
};

/**
 * Lets the user score the queries on the development pairs from the web interface,
 * and shows the single run on the held-out pairs.
 */
export function registerBenchmarkRoutes(
  server: FastifyInstance,
  benchmark: Benchmark,
  lock: CodeqlLock,
): void {
  let run: BenchmarkStatus['run'] = null;

  const status = async (): Promise<BenchmarkStatus> => ({
    saved: {
      stock: await benchmark.read('development', 'stock'),
      custom: await benchmark.read('development', 'custom'),
    },
    heldOut: {
      stock: await benchmark.read('held-out', 'stock'),
      custom: await benchmark.read('held-out', 'custom'),
    },
    run,
  });

  server.get('/api/benchmark', status);

  server.post('/api/benchmark', async (request, reply) => {
    const { queries } = benchmarkInputSchema.parse(request.body);
    const release = lock.acquire('The benchmark is running');
    const current: NonNullable<BenchmarkStatus['run']> = {
      queries,
      state: 'running',
      lines: [],
      error: null,
    };
    run = current;
    void benchmark
      .run(queries, (line) => current.lines.push(line))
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
