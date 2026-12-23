import {
  analysisSchema,
  analysisSummarySchema,
  benchmarkStatusSchema,
  codeqlStatusSchema,
  codeqlTermsSchema,
  sandboxResultSchema,
  scriptInputSchema,
  scriptSchema,
  triageBenchmarkStatusSchema,
  type Analysis,
  type AnalysisSummary,
  type BenchmarkStatus,
  type CodeqlStatus,
  type DecisionInput,
  type QuerySet,
  type Report,
  type RetriageInput,
  type SandboxResult,
  type TriageBenchmarkInput,
  type TriageBenchmarkStatus,
} from '@npm-hunter/core/contract';
import { z } from 'zod';

const errorSchema = z.object({ message: z.string() });

async function request<T>(
  schema: z.ZodType<T>,
  path: string,
  init?: RequestInit,
): Promise<T> {
  // The development server answers without JSON when the engine is not running.
  const { response, body } = await fetch(`/api${path}`, init)
    .then(async (response) => ({
      response,
      body: (await response.json()) as unknown,
    }))
    .catch(() => {
      throw new Error(
        'The npm-hunter engine is not running. Start it with: pnpm npm-hunter ui',
      );
    });
  if (!response.ok) throw new Error(errorSchema.parse(body).message);
  return schema.parse(body);
}

function sendJson(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export function listAnalyses(): Promise<AnalysisSummary[]> {
  return request(z.array(analysisSummarySchema), '/analyses');
}

export function startAnalysis(spec: string): Promise<Analysis> {
  return request(
    analysisSchema,
    '/analyses',
    sendJson('POST', { package: spec }),
  );
}

export function getAnalysis(id: string): Promise<Analysis> {
  return request(analysisSchema, `/analyses/${encodeURIComponent(id)}`);
}

export function saveDecision(
  analysisId: string,
  findingId: string,
  decision: DecisionInput,
): Promise<Analysis> {
  const path = `${findingPath(analysisId, findingId)}/decision`;
  return request(analysisSchema, path, sendJson('PUT', decision));
}

export function createReport(
  analysisId: string,
  findingId: string,
): Promise<Analysis> {
  const path = `${findingPath(analysisId, findingId)}/report`;
  return request(analysisSchema, path, { method: 'POST' });
}

export function saveReport(
  analysisId: string,
  report: Report,
): Promise<Analysis> {
  const path = `${findingPath(analysisId, report.findingId)}/report`;
  return request(analysisSchema, path, sendJson('PUT', report));
}

export function deleteReport(
  analysisId: string,
  findingId: string,
): Promise<Analysis> {
  const path = `${findingPath(analysisId, findingId)}/report`;
  return request(analysisSchema, path, { method: 'DELETE' });
}

export async function loadScript(
  analysisId: string,
  findingId: string,
): Promise<string | null> {
  const path = `${findingPath(analysisId, findingId)}/sandbox`;
  return (await request(scriptSchema, path)).script;
}

export async function prepareSandbox(
  analysisId: string,
  findingId: string,
): Promise<string> {
  const path = `${findingPath(analysisId, findingId)}/sandbox`;
  return (await request(scriptInputSchema, path, { method: 'POST' })).script;
}

export async function saveScript(
  analysisId: string,
  findingId: string,
  script: string,
): Promise<void> {
  const path = `${findingPath(analysisId, findingId)}/sandbox`;
  await request(scriptInputSchema, path, sendJson('PUT', { script }));
}

export function runScript(
  analysisId: string,
  findingId: string,
  script: string,
): Promise<SandboxResult> {
  const path = `${findingPath(analysisId, findingId)}/sandbox/run`;
  return request(sandboxResultSchema, path, sendJson('POST', { script }));
}

export function getModels(): Promise<string[]> {
  return request(z.array(z.string()), '/models');
}

export function retriageFinding(
  analysisId: string,
  findingId: string,
  input: RetriageInput,
): Promise<Analysis> {
  const path = `${findingPath(analysisId, findingId)}/triage`;
  return request(analysisSchema, path, sendJson('POST', input));
}

export function getCodeqlStatus(): Promise<CodeqlStatus> {
  return request(codeqlStatusSchema, '/codeql');
}

export async function loadCodeqlTerms(): Promise<string> {
  return (await request(codeqlTermsSchema, '/codeql/terms')).terms;
}

export function installCodeql(): Promise<CodeqlStatus> {
  return request(
    codeqlStatusSchema,
    '/codeql/install',
    sendJson('POST', { acceptTerms: true }),
  );
}

export function getBenchmark(): Promise<BenchmarkStatus> {
  return request(benchmarkStatusSchema, '/benchmark');
}

export function runBenchmark(queries: QuerySet): Promise<BenchmarkStatus> {
  return request(
    benchmarkStatusSchema,
    '/benchmark',
    sendJson('POST', { queries }),
  );
}

export function getTriageBenchmark(): Promise<TriageBenchmarkStatus> {
  return request(triageBenchmarkStatusSchema, '/triage-benchmark');
}

export function runTriageBenchmark(
  input: TriageBenchmarkInput,
): Promise<TriageBenchmarkStatus> {
  return request(
    triageBenchmarkStatusSchema,
    '/triage-benchmark',
    sendJson('POST', input),
  );
}

function findingPath(analysisId: string, findingId: string): string {
  return `/analyses/${encodeURIComponent(analysisId)}/findings/${encodeURIComponent(findingId)}`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
