import {
  analysisSchema,
  analysisSummarySchema,
  type Analysis,
  type AnalysisSummary,
  type DecisionInput,
  type Report,
} from '@npm-hunter/core/contract';
import { z } from 'zod';

const errorSchema = z.object({ message: z.string() });

async function request<T>(
  schema: z.ZodType<T>,
  path: string,
  init?: RequestInit,
): Promise<T> {
  // The development server answers without JSON when the engine is not running.
  const { response, body } = await fetch(`/api/analyses${path}`, init)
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
  return request(z.array(analysisSummarySchema), '');
}

export function startAnalysis(spec: string): Promise<Analysis> {
  return request(analysisSchema, '', sendJson('POST', { package: spec }));
}

export function getAnalysis(id: string): Promise<Analysis> {
  return request(analysisSchema, `/${encodeURIComponent(id)}`);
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

function findingPath(analysisId: string, findingId: string): string {
  return `/${encodeURIComponent(analysisId)}/findings/${encodeURIComponent(findingId)}`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
