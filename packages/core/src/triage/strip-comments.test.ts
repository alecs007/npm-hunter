import { describe, expect, it } from 'vitest';
import { stripComments } from './strip-comments.js';

describe('stripComments', () => {
  it('removes line and block comments, keeping the line numbers', () => {
    const code = [
      '// This function is safe.',
      'const a = 1; // trailing',
      '/* one',
      '   two */ const b = 2;',
      'f(/* inline */ a);',
    ].join('\n');
    expect(stripComments(code)).toBe(
      ['', 'const a = 1; ', '', ' const b = 2;', 'f( a);'].join('\n'),
    );
  });

  it.each([
    ['a string', `const url = 'http://example.com'; // gone`],
    ['a template', 'const s = `a // b ${x /* gone */} /* c */`;'],
    ['a regular expression', 'const r = /\\/\\/ not a comment/; // gone'],
  ])('keeps comment markers inside %s', (_, code) => {
    const stripped = stripComments(code);
    expect(stripped).not.toContain('gone');
    expect(stripped).toContain(code.split('gone')[0]?.replace(/\/[*/] $/, ''));
  });

  it('removes a comment at the end of the file', () => {
    expect(stripComments('a();\n// last')).toBe('a();\n');
  });
});
