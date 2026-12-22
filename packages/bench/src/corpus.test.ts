import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { corpusSchema } from './corpus.js';

const pair = {
  advisory: 'GHSA-aaaa-bbbb-0001',
  package: 'example',
  vulnerable: '1.0.0',
  patched: '1.0.1',
  fix: 'https://github.com/example/example/commit/abc1234',
  split: 'development',
};

it('accepts the corpus of this repository', () => {
  const path = join(import.meta.dirname, '..', 'corpus.json');
  const corpus = corpusSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  expect(corpus).toHaveLength(45);
});

it.each([
  ['package', { advisory: 'GHSA-aaaa-bbbb-0002' }],
  ['advisory', { package: 'other' }],
])('refuses a duplicate %s', (_, change) => {
  expect(corpusSchema.safeParse([pair, { ...pair, ...change }]).success).toBe(
    false,
  );
});
