import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { corpusSchema, progress } from './corpus.js';

const accepted = {
  verdict: 'accepted',
  vulnerable: ['index.js:2'],
  patched: [],
};
const rejected = { verdict: 'rejected', reason: 'unclear', note: 'Too long' };

function pair(index: number, label: unknown = null, split = 'development') {
  return {
    advisory: `GHSA-aaaa-bbbb-${index.toString().padStart(4, '0')}`,
    package: `example-${index.toString()}`,
    vulnerable: '1.0.0',
    patched: '1.0.1',
    fix: 'https://github.com/example/example/commit/abc1234',
    split,
    label,
  };
}

describe('corpusSchema', () => {
  it('accepts the corpus of this repository', () => {
    const path = join(import.meta.dirname, '..', 'corpus.json');
    const corpus = corpusSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
    expect(corpus).toHaveLength(45);
  });

  it('reads a location from the last colon', () => {
    const label = { ...accepted, vulnerable: ['a:b.js:12'] };
    expect(corpusSchema.parse([pair(1, label)])[0]?.label).toMatchObject({
      vulnerable: [{ file: 'a:b.js', line: 12 }],
    });
  });

  it.each([
    [
      'a location without a line',
      [pair(1, { ...accepted, vulnerable: ['a.js'] })],
    ],
    [
      'an accepted pair without a write',
      [pair(1, { ...accepted, vulnerable: [] })],
    ],
    ['a rejection without a note', [pair(1, { ...rejected, note: '' })]],
    ['a skipped pair', [pair(1), pair(2, accepted)]],
    ['a duplicate package', [pair(1), { ...pair(2), package: 'example-1' }]],
    [
      'a duplicate advisory',
      [pair(1), { ...pair(2), advisory: pair(1).advisory }],
    ],
    [
      'too many accepted pairs',
      Array.from({ length: 13 }, (_, i) => pair(i, accepted)),
    ],
  ])('refuses %s', (_, corpus) => {
    expect(corpusSchema.safeParse(corpus).success).toBe(false);
  });
});

describe('progress', () => {
  it('counts only accepted pairs of the split', () => {
    const corpus = corpusSchema.parse([
      pair(1, null, 'held-out'),
      pair(2, rejected),
      pair(3, accepted),
      pair(4),
    ]);
    expect(progress(corpus, 'development')).toEqual({
      accepted: 1,
      next: corpus[3],
    });
  });

  it('asks for no more pairs when the target is reached', () => {
    const corpus = corpusSchema.parse([
      ...Array.from({ length: 12 }, (_, i) => pair(i, accepted)),
      pair(12),
    ]);
    expect(progress(corpus, 'development').next).toBeUndefined();
  });
});
