import { expect, it } from 'vitest';
import { toRepositoryUrl } from './repository-url.js';

it.each([
  'lukeed/dset',
  'github:lukeed/dset',
  'git://github.com/lukeed/dset.git',
  'git+https://github.com/lukeed/dset.git',
  'git+ssh://git@github.com/lukeed/dset.git',
  'git@github.com:lukeed/dset.git',
  'https://github.com/lukeed/dset#readme',
])('links to GitHub from %s', (repository) => {
  expect(toRepositoryUrl(repository)).toBe('https://github.com/lukeed/dset');
});

it.each([
  'https://gitlab.com/a/b.git',
  'gitlab:a/b',
  'https://github.com.evil.test/a/b',
])('leaves %s unchanged', (repository) => {
  expect(toRepositoryUrl(repository)).toBe(repository);
});
