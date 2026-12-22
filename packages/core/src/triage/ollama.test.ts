import { describe, expect, it } from 'vitest';
import { createOllamaModel, listOllamaModels } from './ollama.js';

describe('createOllamaModel', () => {
  it('finds the model and its digest on this computer only', async () => {
    const urls: string[] = [];
    const model = createOllamaModel('model:7b', (url) => {
      urls.push(url instanceof Request ? url.url : url.toString());
      return Promise.resolve(
        Response.json({ models: [{ name: 'model:7b', digest: 'abc' }] }),
      );
    });
    expect(await model.describe()).toEqual({ name: 'model:7b', digest: 'abc' });
    expect(urls).toEqual(['http://127.0.0.1:11434/api/tags']);
  });

  it.each([
    [
      'Ollama is not running',
      () => Promise.reject(new TypeError('fetch failed')),
    ],
    [
      'the model is not downloaded',
      () => Promise.resolve(Response.json({ models: [] })),
    ],
  ])('reports no model when %s', async (_, reply) => {
    expect(await createOllamaModel('model:7b', reply).describe()).toBeNull();
  });

  it('asks for a repeatable answer in the given shape', async () => {
    let sent: Record<string, unknown> = {};
    const model = createOllamaModel('model:7b', (_, init) => {
      sent = JSON.parse(init?.body as string) as Record<string, unknown>;
      return Promise.resolve(Response.json({ message: { content: '{}' } }));
    });
    const schema = { type: 'object' };
    const text = await model.answer({
      system: 'rules',
      user: 'code',
      schema,
      signal: AbortSignal.timeout(1000),
    });
    expect(text).toBe('{}');
    expect(sent).toMatchObject({
      model: 'model:7b',
      format: schema,
      stream: false,
      think: false,
      options: { temperature: 0, seed: 0, num_ctx: 8192 },
    });
  });
});

describe('listOllamaModels', () => {
  it('lists the downloaded models, or none when Ollama is not running', async () => {
    const tags = Response.json({
      models: [{ name: 'model:7b', digest: 'abc' }],
    });
    expect(await listOllamaModels(() => Promise.resolve(tags))).toEqual([
      'model:7b',
    ]);
    expect(
      await listOllamaModels(() =>
        Promise.reject(new TypeError('fetch failed')),
      ),
    ).toEqual([]);
  });
});
