import { expect, it } from 'vitest';
import { readResults } from './development.js';

it.each(['stock', 'custom'] as const)(
  'reads the committed results of the %s queries',
  async (queries) => {
    const results = await readResults(queries);
    expect(results?.pairs.length).toBeGreaterThan(0);
  },
);
