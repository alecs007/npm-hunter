import { expect, it } from 'vitest';
import { analysisLink, findingLink, homeLink, parseRoute } from './routes';

const analysisId = '@babel+core@7.0.0_1';
const findingId = 'dist/a b%.js:1:2:3:4';

it('reads back the links it creates', () => {
  expect(parseRoute(homeLink)).toEqual({ page: 'home' });
  expect(parseRoute(analysisLink(analysisId))).toEqual({
    page: 'analysis',
    analysisId,
    findingId: undefined,
  });
  expect(parseRoute(findingLink(analysisId, findingId))).toEqual({
    page: 'analysis',
    analysisId,
    findingId,
  });
});

it.each(['', '#', '#/analyses/', '#/analyses/%zz', '#/other/a'])(
  'leads home from "%s"',
  (hash) => {
    expect(parseRoute(hash)).toEqual({ page: 'home' });
  },
);
