import fastifyStatic from '@fastify/static';
import {
  draftReport,
  parsePackageSpec,
  type AnalysisStore,
  type PackageSpec,
  type StartedAnalysis,
} from '@npm-hunter/core';
import {
  decisionInputSchema,
  isReproduced,
  newAnalysisSchema,
  reportSchema,
  type Analysis,
  type AnalysisSummary,
  type Report,
} from '@npm-hunter/core/contract';
import fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';

type Options = {
  store: AnalysisStore;
  start: (spec: PackageSpec) => Promise<StartedAnalysis>;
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

class RequestError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

/** Serves the web interface and its API to the user's own browser. */
export function createServer({
  store,
  start,
  webDirectory,
  port,
}: Options): FastifyInstance {
  const server = fastify();
  let scanning = false;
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

  server.get('/api/analyses', (): AnalysisSummary[] => {
    const { analyses, unreadable } = store.list();
    for (const id of unreadable)
      console.error(`Skipped a file that could not be read: ${id}`);
    return [...(running ? [running] : []), ...analyses].map(summarize);
  });

  server.post('/api/analyses', async (request, reply) => {
    const { package: input } = newAnalysisSchema.parse(request.body);
    if (scanning)
      throw new RequestError(409, 'Another package is being analysed');
    scanning = true;
    const started = await Promise.resolve(input)
      .then(parsePackageSpec)
      .then(start)
      .catch((error: unknown) => {
        scanning = false;
        throw new RequestError(
          422,
          error instanceof Error ? error.message : String(error),
        );
      });
    running = started.running;
    void finish(started.finished);
    return reply.code(202).send(started.running);
  });

  const finish = async (finished: Promise<Analysis>) => {
    try {
      store.add(await finished);
    } catch (error) {
      console.error('The analysis could not be saved:', error);
    } finally {
      running = undefined;
      scanning = false;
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
