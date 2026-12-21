import { describe, expect, it } from 'vitest';
import { findEntryPoints } from './entry-points.js';

const files = new Set([
  'index.js',
  'lib/index.js',
  'lib/a.mjs',
  'lib/a.d.ts',
  'lib/b.mjs',
  'data.json',
]);

describe('findEntryPoints', () => {
  it.each<[string, object, string[]]>([
    ['the default', {}, ['index.js']],
    ['main', { main: './lib/index.js' }, ['lib/index.js']],
    ['main without an extension', { main: 'lib/index' }, ['lib/index.js']],
    ['main as a folder', { main: './lib/' }, ['lib/index.js']],
    [
      'module',
      { main: 'index.js', module: 'lib/a.mjs' },
      ['index.js', 'lib/a.mjs'],
    ],
    ['exports as a string', { exports: './index.js' }, ['index.js']],
    [
      'nested export conditions, without types or data',
      {
        exports: {
          '.': {
            types: './lib/a.d.ts',
            import: { node: './lib/a.mjs' },
            require: './index.js',
          },
          './data': './data.json',
          './internal': null,
        },
      },
      ['lib/a.mjs', 'index.js'],
    ],
    [
      'export patterns',
      { exports: { './*': './lib/*.mjs' } },
      ['lib/a.mjs', 'lib/b.mjs'],
    ],
  ])('finds %s', (_, manifest, found) => {
    expect(findEntryPoints(manifest, files)).toEqual({ found, missing: [] });
  });

  it('reports entry points that are not in the package', () => {
    expect(findEntryPoints({ main: 'dist/gone.js' }, files).missing).toEqual([
      'dist/gone.js',
    ]);
    expect(findEntryPoints({}, new Set(['readme.md'])).missing).toEqual([
      'index.js',
    ]);
  });
});
