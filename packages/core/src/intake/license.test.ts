import { describe, expect, it } from 'vitest';
import { requireApprovedLicense } from './license.js';

describe('requireApprovedLicense', () => {
  it.each([
    [{ license: 'MIT' }, 'MIT'],
    [
      { license: '(MIT OR LicenseRef-Commercial)' },
      '(MIT OR LicenseRef-Commercial)',
    ],
    [{ license: 'MIT AND ISC' }, 'MIT AND ISC'],
    [
      { license: { type: 'BSD-3-Clause', url: 'https://example.com' } },
      'BSD-3-Clause',
    ],
    [{ licenses: [{ type: 'MIT' }, { type: 'GPL-2.0' }] }, 'MIT OR GPL-2.0'],
  ])('accepts %j', (manifest, expected) => {
    expect(requireApprovedLicense(manifest)).toBe(expected);
  });

  it.each([
    [{}, 'does not state a license'],
    [{ license: null }, 'does not state a license'],
    [{ licenses: [] }, 'does not state a license'],
    [{ license: 'UNLICENSED' }, 'not a valid SPDX license'],
    [{ license: 'SEE LICENSE IN LICENSE.md' }, 'not a valid SPDX license'],
    [{ license: 'LicenseRef-Commercial' }, 'not OSI-approved'],
    [{ license: 'CC-BY-NC-4.0' }, 'not OSI-approved'],
    [{ license: 'MIT AND CC-BY-NC-4.0' }, 'not OSI-approved'],
  ])('refuses %j', (manifest, reason) => {
    expect(() => requireApprovedLicense(manifest)).toThrow(reason);
  });
});
