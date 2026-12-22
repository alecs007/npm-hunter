import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import type { Code } from './fetch-pair.js';

/** Lines `start` to `end` of a file, counted from 1. */
export type Region = { file: string; start: number; end: number };
type Lines = { start: number; end: number };

export type FixedCode = {
  vulnerable: Region[];
  patched: Region[];
  /** The vulnerable regions contain a write such as `target[key] = value`. */
  writesDynamicKey: boolean;
};

/**
 * More changed code than a fix needs, for example because a bundled library was
 * rebuilt. A finding somewhere in it would say little about the bug.
 */
export const MAX_FIXED_LINES = 500;

/** Lines in the vulnerable regions, counting each line once. */
export function fixedLineCount({ vulnerable }: FixedCode): number {
  const lines = new Set(
    vulnerable.flatMap(({ file, start, end }) =>
      Array.from(
        { length: end - start + 1 },
        (_, i) => `${file}:${(start + i).toString()}`,
      ),
    ),
  );
  return lines.size;
}

/**
 * Finds where the bug was, using only the difference between the two versions.
 * A region is a function that the fix changed, or one that directly uses a
 * function or variable that the fix changed.
 */
export function findFixedCode(vulnerable: Code, patched: Code): FixedCode {
  const result: FixedCode = {
    vulnerable: [],
    patched: [],
    writesDynamicKey: false,
  };
  for (const [file, before] of vulnerable) {
    const after = patched.get(file);
    if (after === undefined || after === before) continue;
    const changes = changedLines(before, after);
    const functions = affectedFunctions(file, before, changes.before);
    result.vulnerable.push(...functions.map(({ region }) => region));
    result.writesDynamicKey ||= functions.some(({ node }) =>
      hasDynamicWrite(node),
    );
    result.patched.push(
      ...affectedFunctions(file, after, changes.after).map(
        ({ region }) => region,
      ),
    );
  }
  return result;
}

/**
 * Compares two texts with git. Returns every changed line. Where lines were only
 * added, the other side gets the two lines around that place.
 */
function changedLines(
  before: string,
  after: string,
): { before: Lines[]; after: Lines[] } {
  const directory = mkdtempSync(join(tmpdir(), 'npm-hunter-diff-'));
  try {
    writeFileSync(join(directory, 'before'), before);
    writeFileSync(join(directory, 'after'), after);
    const { stdout, status, stderr } = spawnSync(
      'git',
      [
        ...['diff', '--no-index', '--no-ext-diff', '--no-color', '--text'],
        ...['--unified=0', '--ignore-all-space', '--', 'before', 'after'],
      ],
      { cwd: directory, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 },
    );
    // Git exits with 1 when the files differ.
    if (status !== 0 && status !== 1) throw new Error(stderr);
    const hunks = [
      ...stdout.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm),
    ];
    return {
      before: hunks.flatMap(([, start, count]) => lines(start, count)),
      after: hunks.flatMap(([, , , start, count]) => lines(start, count)),
    };
  } finally {
    rmSync(directory, { recursive: true });
  }
}

function lines(start = '0', count = '1'): Lines[] {
  const first = Number(start);
  if (count === '0') return [{ start: first, end: first + 1 }];
  return Array.from({ length: Number(count) }, (_, index) => ({
    start: first + index,
    end: first + index,
  }));
}

type Affected = { node: ts.Node; region: Region };

function affectedFunctions(
  file: string,
  code: string,
  changes: Lines[],
): Affected[] {
  const source = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    /\.[cm]?js$/.test(file) ? ts.ScriptKind.JSX : undefined,
  );
  const linesOf = (node: ts.Node): Lines => ({
    start: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
    end: source.getLineAndCharacterOfPosition(node.end).line + 1,
  });
  const candidates: (Affected & { plain: boolean })[] = [];
  visit(source, (node) => {
    const plain = isPlainVariable(node);
    if (plain || ts.isFunctionLike(node)) {
      candidates.push({ node, plain, region: { file, ...linesOf(node) } });
    }
  });

  // Lines added between two functions change neither of them.
  const betweenFunctions = ({ start, end }: Lines) =>
    end === start + 1 &&
    candidates.some(
      ({ plain, region }) =>
        !plain && (region.end === start || region.start === end),
    );

  const affected = new Set<ts.Node>();
  for (const change of changes) {
    if (betweenFunctions(change)) continue;
    // Inner nodes come after the nodes that contain them, so the last match is the smallest.
    const owner = candidates.findLast(
      ({ region }) => region.start <= change.start && change.end <= region.end,
    );
    if (!owner) continue;
    if (!owner.plain) affected.add(owner.node);
    for (const user of usersOf(owner.node)) affected.add(user);
  }
  return candidates.filter(({ node }) => affected.has(node));
}

/** Finds the functions that directly use a named function or variable, inside the scope that declares it. */
function usersOf(declaration: ts.Node): ts.Node[] {
  const name = nameOf(declaration);
  const scope =
    ts.findAncestor(declaration.parent, ts.isFunctionLike) ??
    declaration.getSourceFile();
  const users: ts.Node[] = [];
  visit(scope, (node) => {
    if (!name || !ts.isIdentifier(node) || node.text !== name) return;
    const user = ts.findAncestor(node.parent, ts.isFunctionLike);
    // A bundle that only declares and exports a function does not use it.
    const exportsOnly = user === scope && ts.isFunctionLike(declaration);
    if (user && !exportsOnly) users.push(user);
  });
  return users;
}

/** A variable such as a list of forbidden keys, but not one that holds a function. */
function isPlainVariable(node: ts.Node): boolean {
  if (!ts.isVariableDeclaration(node)) return false;
  let holdsFunction = false;
  visit(node, (child) => {
    holdsFunction ||= ts.isFunctionLike(child);
  });
  return !holdsFunction;
}

/** The name that other code uses for a function or variable. */
function nameOf(node: ts.Node): string | undefined {
  const { name } = node as { name?: ts.Node };
  if (name && ts.isIdentifier(name)) return name.text;
  const { parent } = node;
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
    return parent.name.text;
  }
  return undefined;
}

function hasDynamicWrite(node: ts.Node): boolean {
  let found = false;
  visit(node, (child) => {
    found ||=
      ts.isBinaryExpression(child) &&
      child.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      child.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
      ts.isElementAccessExpression(child.left) &&
      !ts.isLiteralExpression(child.left.argumentExpression);
  });
  return found;
}

function visit(node: ts.Node, action: (node: ts.Node) => void): void {
  action(node);
  ts.forEachChild(node, (child) => {
    visit(child, action);
  });
}
