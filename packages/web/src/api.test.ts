import { afterEach, expect, it, vi } from 'vitest';
import { listAnalyses } from './api';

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
