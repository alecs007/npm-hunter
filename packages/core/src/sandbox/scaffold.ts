import type { Finding, PackageRef } from '../contract/index.js';
import { printable } from '../printable.js';

/** Writes the start of a script that reproduces a finding. The attack itself is left to the user. */
export function scaffold(
  { name, version }: PackageRef,
  finding: Finding,
): string {
  const { sink, matches } = finding;
  const source = matches[0]?.path[0];
  return `${comment(`${name}@${version}
Possible prototype pollution at ${sink.file}:${sink.startLine.toString()}

${sink.snippet.text}`)}
import * as target from ${JSON.stringify(name)};

export default async function attack() {
${comment(
  `TODO: call the package with input that an attacker could control.
The input may enter at ${source ? `${source.file}:${source.startLine.toString()}` : 'an exported function'}.
Do not write to Object.prototype yourself, because that would prove nothing.`,
  '  ',
)}
}
`;
}

/** Package code is untrusted, so no line break in it may end the comment. */
function comment(text: string, indent = ''): string {
  return printable(text)
    .trimEnd()
    .split(/[\n\u2028\u2029]/)
    .map((line) => `${indent}// ${line}`.trimEnd())
    .join('\n');
}
