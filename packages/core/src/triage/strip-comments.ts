import ts from 'typescript';

/**
 * Removes the comments from JavaScript code. A package could use them to tell the
 * model that its code is safe. Line breaks stay, so that line numbers do not change.
 */
export function stripComments(code: string): string {
  const file = ts.createSourceFile('code.js', code, ts.ScriptTarget.Latest);
  const comments = new Map<number, number>();
  const collect = (node: ts.Node) => {
    // Every comment is trivia before some token, or before the end of the file.
    // TypeScript calls it trailing when it is on the line of the previous token.
    const ranges = [
      ...(ts.getLeadingCommentRanges(code, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(code, node.pos) ?? []),
    ];
    for (const range of ranges) comments.set(range.pos, range.end);
    for (const child of node.getChildren(file)) collect(child);
  };
  collect(file);

  let result = '';
  let next = 0;
  for (const [start, end] of [...comments].sort(([a], [b]) => a - b)) {
    result +=
      code.slice(next, start) + code.slice(start, end).replace(/[^\n]/g, '');
    next = end;
  }
  return result + code.slice(next);
}
