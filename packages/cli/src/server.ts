import fastifyStatic from '@fastify/static';
import {
  draftReport,
  parsePackageSpec,
  prepareSandbox,
  scriptPath,
  type AnalysisStore,
  type PackageSpec,
  type StartedAnalysis,
} from '@npm-hunter/core';
import {
  decisionInputSchema,
  isReproduced,
  newAnalysisSchema,
  reportSchema,
  retriageInputSchema,
  scriptInputSchema,
  type Analysis,
  type AnalysisSummary,
  type Finding,
  type PromptVersion,
  type Report,
  type Triage,
} from '@npm-hunter/core/contract';
import { rankFindings } from '@npm-hunter/core';
import fastify, { type FastifyInstance } from 'fastify';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { registerBenchmarkRoutes, type Benchmark } from './benchmark-routes.js';
import { CodeqlLock } from './codeql-lock.js';
import { RequestError } from './request-error.js';
import {
  registerTriageBenchmarkRoutes,
  type TriageBenchmark,
} from './triage-benchmark-routes.js';
import { runAndSave } from './sandbox.js';
import { registerSetupRoutes, type CodeqlSetup } from './setup-routes.js';

type Options = {
  store: AnalysisStore;
  start: (spec: PackageSpec) => Promise<StartedAnalysis>;
  codeqlSetup: CodeqlSetup;
  benchmark: Benchmark;
  triageBenchmark: TriageBenchmark;
  /** The local models Ollama serves now, for picking one on a finding. */
  models: () => Promise<string[]>;
  /** Re-asks the model about one finding, from the package the sandbox installed. */
  retriage: (input: {
    finding: Finding;
    packageName: string;
    source: string;
    model: string;
    promptVersion: PromptVersion;
  }) => Promise<Triage>;
  sandboxDirectory: string;
  webDirectory: string;
  port: number;
};

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

/** Serves the web interface and its API to the user's own browser. */
export function createServer({
  store,
  start,
  codeqlSetup,
  benchmark,
  triageBenchmark,
  models,
  retriage,
  sandboxDirectory,
  webDirectory,
  port,
}: Options): FastifyInstance {
  const server = fastify();
  const lock = new CodeqlLock();
  let running: Analysis | undefined;

  const find = (id: string): Analysis => {
    const analysis = running?.id === id ? running : store.get(id);
    if (!analysis) throw new RequestError(404, 'This analysis does not exist');
    return analysis;
  };

  // Any website can make the browser send requests to this server. The Host check stops
  // sites that point their own domain at 127.0.0.1, and the Origin check stops the others.
  const hosts = [
    `127.0.0.1:${port.toString()}`,
    `localhost:${port.toString()}`,
  ];
  server.addHook('onRequest', async (request, reply) => {
    reply.headers(SECURITY_HEADERS);
    const { host = '', origin } = request.headers;
    const reads = request.method === 'GET' || request.method === 'HEAD';
    const sameOrigin = origin === `http://${host}`;
    if (
      !hosts.includes(host) ||
      !(sameOrigin || (reads && origin === undefined))
    ) {
      throw new RequestError(
        403,
        'Requests are only accepted from the npm-hunter page',
      );
    }
  });
  // Only JSON is accepted. A website cannot send that to another origin without permission.
  server.removeContentTypeParser('text/plain');

  server.setErrorHandler(
    (error: Error & { statusCode?: number }, _request, reply) => {
      const invalid = error instanceof z.ZodError;
      const message = invalid
        ? (error.issues[0]?.message ?? 'Invalid request')
        : error.message;
      return reply
        .code(invalid ? 400 : (error.statusCode ?? 500))
        .send({ message });
    },
  );

  void server.register(fastifyStatic, { root: webDirectory });
  registerSetupRoutes(server, codeqlSetup, lock);
  registerBenchmarkRoutes(server, benchmark, lock);
  registerTriageBenchmarkRoutes(server, triageBenchmark, lock);

  server.get('/api/models', () => models());

  server.get('/api/analyses', (): AnalysisSummary[] => {
    const { analyses, unreadable } = store.list();
    for (const id of unreadable)
      console.error(`Skipped a file that could not be read: ${id}`);
    return [...(running ? [running] : []), ...analyses].map(summarize);
  });

  server.post('/api/analyses', async (request, reply) => {
    const { package: input } = newAnalysisSchema.parse(request.body);
    const release = lock.acquire('Another package is being analysed');
    const started = await Promise.resolve(input)
      .then(parsePackageSpec)
      .then(start)
      .catch((error: unknown) => {
        release();
        throw new RequestError(
          422,
          error instanceof Error ? error.message : String(error),
        );
      });
    running = started.running;
    void finish(started.finished, release);
    return reply.code(202).send(started.running);
  });

  const finish = async (finished: Promise<Analysis>, release: () => void) => {
    try {
      store.add(await finished);
    } catch (error) {
      console.error('The analysis could not be saved:', error);
    } finally {
      running = undefined;
      release();
    }
  };

  server.get<{ Params: { id: string } }>('/api/analyses/:id', ({ params }) =>
    find(params.id),
  );

  server.put<{ Params: { id: string; findingId: string } }>(
    '/api/analyses/:id/findings/:findingId/decision',
    ({ params, body }) => {
      const { id, findingId } = params;
      const input = decisionInputSchema.parse(body);
      const analysis = find(id);
      const decision = {
        findingId,
        ...input,
        decidedAt: new Date().toISOString(),
      };
      const others = analysis.decisions.filter(
        (other) => other.findingId !== findingId,
      );
      const updated = { ...analysis, decisions: [...others, decision] };
      store.update(updated);
      return updated;
    },
  );

  type FindingRoute = { Params: { id: string; findingId: string } };
  const sandboxUrl = '/api/analyses/:id/findings/:findingId/sandbox';
  let sandboxBusy = false;

  const findScript = ({ id, findingId }: FindingRoute['Params']) => {
    const analysis = find(id);
    const index = analysis.findings.findIndex(({ id }) => id === findingId);
    if (index < 0) throw new RequestError(404, 'This finding does not exist');
    const number = index + 1;
    const path = scriptPath(sandboxDirectory, analysis, number);
    return { analysis, number, path };
  };

  /** Containers use much memory, so only one runs at a time. */
  const useSandbox = async <T>(action: () => Promise<T>): Promise<T> => {
    if (sandboxBusy) throw new RequestError(409, 'The sandbox is busy');
    sandboxBusy = true;
    try {
      return await action();
    } finally {
      sandboxBusy = false;
    }
  };

  // Synchronous, so that a run never reads a script that is only partly saved.
  const saveScript = (path: string, body: unknown) => {
    const { script } = scriptInputSchema.parse(body);
    if (!existsSync(path)) {
      throw new RequestError(409, 'Set up the sandbox first');
    }
    writeFileSync(path, script);
    return { script };
  };

  server.get<FindingRoute>(sandboxUrl, ({ params }) => {
    const { path } = findScript(params);
    return { script: existsSync(path) ? readFileSync(path, 'utf8') : null };
  });

  server.post<FindingRoute>(sandboxUrl, async ({ params }) => {
    const { analysis, number } = findScript(params);
    const path = await useSandbox(() =>
      prepareSandbox(sandboxDirectory, analysis, number),
    );
    return { script: readFileSync(path, 'utf8') };
  });

  server.put<FindingRoute>(sandboxUrl, ({ params, body }) =>
    saveScript(findScript(params).path, body),
  );

  server.post<FindingRoute>(`${sandboxUrl}/run`, ({ params, body }) => {
    const { path } = findScript(params);
    return useSandbox(async () => {
      saveScript(path, body);
      return runAndSave(store, params.id, path, params.findingId);
    });
  });

  server.post<FindingRoute>(
    '/api/analyses/:id/findings/:findingId/triage',
    async ({ params: { id, findingId }, body }) => {
      const analysis = find(id);
      const finding = analysis.findings.find(({ id }) => id === findingId);
      if (!finding) throw new RequestError(404, 'This finding does not exist');
      const source = join(
        sandboxDirectory,
        analysis.id,
        'node_modules',
        analysis.package.name,
      );
      if (!existsSync(source)) {
        throw new RequestError(
          409,
          'Set up the sandbox below first, so the model can read the real code',
        );
      }
      const { model, promptVersion } = retriageInputSchema.parse(body);
      const verdict = await retriage({
        finding,
        packageName: analysis.package.name,
        source,
        model,
        promptVersion,
      });
      const triage = [
        ...analysis.triage.filter((other) => other.findingId !== findingId),
        verdict,
      ];
      const updated = {
        ...analysis,
        triage,
        findings: rankFindings(analysis.findings, triage),
      };
      store.update(updated);
      return updated;
    },
  );

  const reportUrl = '/api/analyses/:id/findings/:findingId/report';

  const saveReport = (id: string, findingId: string, report?: Report) => {
    const analysis = find(id);
    const others = analysis.reports.filter(
      (other) => other.findingId !== findingId,
    );
    const reports = report ? [...others, report] : others;
    const updated = { ...analysis, reports };
    store.update(updated);
    return updated;
  };

  server.post<FindingRoute>(reportUrl, ({ params: { id, findingId } }) => {
    const analysis = find(id);
    if (analysis.reports.some((report) => report.findingId === findingId)) {
      throw new RequestError(409, 'This finding already has a report');
    }
    if (!isReproduced(analysis.runs, findingId)) {
      throw new RequestError(400, 'A report requires a confirmed finding');
    }
    return saveReport(id, findingId, draftReport(analysis, findingId));
  });

  server.put<FindingRoute>(reportUrl, ({ params: { id, findingId }, body }) => {
    const report = reportSchema.parse(body);
    if (report.findingId !== findingId) {
      throw new RequestError(400, 'The report belongs to another finding');
    }
    return saveReport(id, findingId, report);
  });

  server.delete<FindingRoute>(reportUrl, ({ params: { id, findingId } }) =>
    saveReport(id, findingId),
  );

  return server;
}

function summarize(analysis: Analysis): AnalysisSummary {
  const { id, startedAt, package: pkg, status, findings, warnings } = analysis;
  return {
    id,
    startedAt,
    name: pkg.name,
    version: pkg.version,
    status,
    findingCount: findings.length,
    incomplete: warnings.length > 0,
  };
}
