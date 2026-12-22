import { z } from 'zod';
import type { TriageModel } from './model.js';

/** Ollama on this computer only, so that no package code leaves it. */
const OLLAMA_URL = 'http://127.0.0.1:11434';
/** The model that npm-hunter uses unless another one is chosen. */
export const DEFAULT_TRIAGE_MODEL = 'qwen2.5-coder:7b';
/** Room for the prompt and up to 300 lines of code. Ollama's default can cut inputs short. */
const CONTEXT_TOKENS = 8192;

const tagsSchema = z.object({
  models: z.array(z.object({ name: z.string(), digest: z.string() })),
});
const chatSchema = z.object({ message: z.object({ content: z.string() }) });

/** The models that Ollama serves, or an empty list when it is not running. */
export async function listOllamaModels(
  fetcher: typeof fetch = fetch,
): Promise<string[]> {
  return ((await fetchModels(fetcher)) ?? []).map(({ name }) => name);
}

async function fetchModels(fetcher: typeof fetch) {
  const response = await fetcher(`${OLLAMA_URL}/api/tags`).catch(
    () => undefined,
  );
  if (!response?.ok) return null;
  return tagsSchema.parse(await response.json()).models;
}

/** Uses a model that Ollama serves, with settings that make answers repeatable. */
export function createOllamaModel(
  model: string,
  fetcher: typeof fetch = fetch,
): TriageModel {
  return {
    describe: async () => {
      const found = (await fetchModels(fetcher))?.find(
        ({ name }) => name === model,
      );
      return found ? { name: found.name, digest: found.digest } : null;
    },
    answer: async ({ system, user, schema, signal }) => {
      const response = await fetcher(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          format: schema,
          stream: false,
          /** Thinking takes minutes on a laptop GPU. The prompt asks for reasons instead. */
          think: false,
          options: { temperature: 0, seed: 0, num_ctx: CONTEXT_TOKENS },
        }),
        signal,
      });
      if (!response.ok) {
        throw new Error(
          `Ollama answered with status ${response.status.toString()}`,
        );
      }
      return chatSchema.parse(await response.json()).message.content;
    },
  };
}
