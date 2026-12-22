import { expect, it } from 'vitest';
import { findFixedCode, fixedLineCount } from './fixed-code.js';

const compare = (before: string, after: string, file = 'index.js') =>
  findFixedCode(new Map([[file, before]]), new Map([[file, after]]));

const unrelated = `function unrelated(a, k) {
  a[k] = 1;
}
`;

it('finds the function that the fix changed, in both versions', () => {
  const before = `${unrelated}function set(o, k, v) {
  o[k] = v;
}
`;
  const after = before.replace(
    '  o[k]',
    "  if (k === '__proto__') return;\n  o[k]",
  );
  expect(compare(before, after)).toEqual({
    vulnerable: [{ file: 'index.js', start: 4, end: 6 }],
    patched: [{ file: 'index.js', start: 4, end: 7 }],
    writesDynamicKey: true,
  });
});

it.each([
  ['a helper function', "function safe(k) {\n  return k !== '__proto__';\n}\n"],
  [
    'a helper stored in a variable',
    "const safe = (k) =>\n  k !== '__proto__';\n",
  ],
  ['a list of keys', "const safe = [\n  '__proto__',\n];\n"],
])('includes the function that uses %s', (_, helper) => {
  const start = helper.split('\n').length + 3;
  const before = `${helper}${unrelated}function set(o, k, v) {
  if (check(safe, k)) o[k] = v;
}
`;
  const { vulnerable, writesDynamicKey } = compare(
    before,
    before.replace("'__proto__'", "'__proto__' + x"),
  );
  expect(vulnerable).toContainEqual({
    file: 'index.js',
    start,
    end: start + 2,
  });
  expect(vulnerable).not.toContainEqual(
    expect.objectContaining({ start: start - 3 }),
  );
  expect(writesDynamicKey).toBe(true);
});

it('does not follow a local name into other functions', () => {
  const before = `function other(o) {
  const key = 1;
  o[key] = key;
}
function set(o, path) {
  const key = path;
  o[key] = 1;
}
`;
  const after = before.replace('key = path', 'key = String(path)');
  expect(compare(before, after).vulnerable).toEqual([
    { file: 'index.js', start: 5, end: 8 },
  ]);
});

it('finds the inner function of a bundle, not the whole bundle', () => {
  const before = `(function () {
  function set(o, k) {
    o[k] = 1;
  }
  exports.set = set;
  function get(o, k) {
    return o[k];
  }
})();
`;
  const after = before.replace('o[k] = 1', 'o[String(k)] = 1');
  expect(compare(before, after).vulnerable).toEqual([
    { file: 'index.js', start: 2, end: 4 },
  ]);
});

it('ignores a new function between two others', () => {
  const before = `(function () {
  function set(o, k) {
    if (safe(k)) o[k] = 1;
  }
  function get(o, k) {
    return o[k];
  }
})();
`;
  const after = before.replace(
    '  function get',
    "  function safe(k) {\n    return k !== '__proto__';\n  }\n  function get",
  );
  expect(compare(before, after)).toMatchObject({
    vulnerable: [],
    patched: [
      { file: 'index.js', start: 2, end: 4 },
      { file: 'index.js', start: 5, end: 7 },
    ],
  });
});

it('counts each changed line once', () => {
  const fixed = {
    vulnerable: [
      { file: 'a.js', start: 1, end: 10 },
      { file: 'a.js', start: 5, end: 6 },
      { file: 'b.js', start: 1, end: 1 },
    ],
    patched: [],
    writesDynamicKey: true,
  };
  expect(fixedLineCount(fixed)).toBe(11);
});

it.each([
  ['reads a key', 'return o[k];', 'return Object.hasOwn(o, k) && o[k];'],
  ['writes a fixed key', "o['a'] = 1;", "o['b'] = 1;"],
])('says that code which only %s has no dynamic write', (_, from, to) => {
  const code = (body: string) => `function f(o, k) {\n  ${body}\n}\n`;
  expect(compare(code(from), code(to)).writesDynamicKey).toBe(false);
});

it('ignores formatting, equal files and new files', () => {
  const code = 'function set(o, k) {\n  o[k] = 1;\n}\n';
  const nothing = { vulnerable: [], patched: [], writesDynamicKey: false };
  expect(compare(code, code.replace('  o', '\t\to'))).toEqual(nothing);
  expect(compare(code, code)).toEqual(nothing);
  expect(findFixedCode(new Map(), new Map([['a.js', code]]))).toEqual(nothing);
});

it('understands TypeScript', () => {
  const before = `export function set<T>(o: T, k: keyof T, v: T[keyof T]): void {
  o[k] = v;
}
`;
  expect(
    compare(before, before.replace('= v', '= v!'), 'index.ts').vulnerable,
  ).toEqual([{ file: 'index.ts', start: 1, end: 3 }]);
});
