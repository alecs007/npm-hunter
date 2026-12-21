import { describe, expect, it } from 'vitest';
import { parsePackageSpec } from './package-spec.js';

describe('parsePackageSpec', () => {
  it.each([
    ['minimist@1.2.5', 'minimist', '1.2.5'],
    ['@babel/core@7.0.0-beta.4', '@babel/core', '7.0.0-beta.4'],
    ['JSONStream@1.3.5', 'JSONStream', '1.3.5'],
  ])('accepts %s', (input, name, version) => {
    expect(parsePackageSpec(input)).toEqual({ name, version });
  });

  it.each(['minimist', '@babel/core', '', '@1.0.0'])(
    'rejects a missing name or version: "%s"',
    (input) => {
      expect(() => parsePackageSpec(input)).toThrow('Expected name@version');
    },
  );

  it.each([
    'minimist@latest',
    'minimist@^1.2.0',
    'minimist@*',
    'minimist@v1.2.5',
    'minimist@',
  ])('rejects a range or tag: %s', (input) => {
    expect(() => parsePackageSpec(input)).toThrow('exact version');
  });

  it.each([
    '../evil@1.0.0',
    '@a/../b@1.0.0',
    'a/b@1.0.0',
    'https://x.test/a@1.0.0',
    'a b@1.0.0',
  ])('rejects a name that is not a registry package: %s', (input) => {
    expect(() => parsePackageSpec(input)).toThrow('Invalid npm package name');
  });
});
