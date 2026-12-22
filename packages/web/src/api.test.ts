import { afterEach, expect, it, vi } from 'vitest';
import { getCodeqlStatus, listAnalyses, loadScript } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

const answer = (reply: () => Promise<Response>) => {
  vi.stubGlobal('fetch', reply);
};

it.each([
  ['cannot be reached', () => Promise.reject(new TypeError('Failed'))],
  ['has no engine', () => Promise.resolve(new Response('', { status: 502 }))],
])('says what to start when the server %s', async (_, reply) => {
  answer(reply);
  await expect(listAnalyses()).rejects.toThrow('pnpm npm-hunter ui');
});

it('shows the reason that the engine gives', async () => {
  answer(() =>
    Promise.resolve(Response.json({ message: 'Refused' }, { status: 422 })),
  );
  await expect(listAnalyses()).rejects.toThrow('Refused');
});

it('sends each request to its address on the engine', async () => {
  const urls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(url);
    const body = url === '/api/codeql' ? { state: 'ready' } : { script: null };
    return Promise.resolve(Response.json(body));
  });
  await getCodeqlStatus();
  await loadScript('a@1.0.0_1', 'index.js:1');
  expect(urls).toEqual([
    '/api/codeql',
    '/api/analyses/a%401.0.0_1/findings/index.js%3A1/sandbox',
  ]);
});
