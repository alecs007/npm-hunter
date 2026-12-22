import {
  installInputSchema,
  type CodeqlStatus,
} from '@npm-hunter/core/contract';
import type { FastifyInstance } from 'fastify';
import type { CodeqlLock } from './codeql-lock.js';
import { RequestError } from './request-error.js';

export type CodeqlSetup = {
  /** Where CodeQL is downloaded from and installed to. */
  download: { url: string; directory: string; size: string };
  isInstalled: () => Promise<boolean>;
  loadTerms: () => Promise<string>;
  install: (
    onProgress: (receivedBytes: number, totalBytes: number | undefined) => void,
  ) => Promise<void>;
};

type Progress = { receivedBytes: number; totalBytes: number | null };

/** Lets the user install CodeQL from the web interface. */
export function registerSetupRoutes(
  server: FastifyInstance,
  setup: CodeqlSetup,
  lock: CodeqlLock,
): void {
  let progress: Progress | undefined;
  let error: string | null = null;

  const status = async (): Promise<CodeqlStatus> => {
    if (progress) return { state: 'installing', ...progress };
    if (await setup.isInstalled()) return { state: 'ready' };
    return { state: 'missing', download: setup.download, error };
  };

  server.get('/api/codeql', status);

  server.get('/api/codeql/terms', async () => ({
    terms: await setup.loadTerms().catch((cause: unknown) => {
      throw new RequestError(502, messageOf(cause));
    }),
  }));

  server.post('/api/codeql/install', async (request, reply) => {
    installInputSchema.parse(request.body);
    if (!progress && (await setup.isInstalled())) {
      throw new RequestError(409, 'CodeQL is already installed');
    }
    const release = lock.acquire('CodeQL is being installed');
    progress = { receivedBytes: 0, totalBytes: null };
    error = null;
    void setup
      .install((receivedBytes, totalBytes) => {
        progress = { receivedBytes, totalBytes: totalBytes ?? null };
      })
      .catch((cause: unknown) => {
        error = messageOf(cause);
      })
      .finally(() => {
        progress = undefined;
        release();
      });
    return reply.code(202).send(await status());
  });
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
