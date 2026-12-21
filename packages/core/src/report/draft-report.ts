import type { Analysis, CodeLocation, Report } from '../contract/index.js';
import { printable } from '../printable.js';

/**
 * Writes a first version of the private report to the maintainer. It states only
 * what was observed. What needs judgement is left to the user as a TODO.
 */
export function draftReport(analysis: Analysis, findingId: string): Report {
  const finding = analysis.findings.find(({ id }) => id === findingId);
  const run = analysis.runs.findLast(
    (run) => run.findingId === findingId && run.pollutedKeys.length > 0,
  );
  if (!finding || !run) {
    throw new Error('A report requires a finding that was reproduced');
  }
  const { name, version, repositoryUrl } = analysis.package;
  const { sink, matches, copies } = finding;
  const source = matches[0]?.path[0] ?? sink;
  const target = `${name}@${version}`;

  const markdown = `## Summary

${code(target)} lets a caller change ${code('Object.prototype')}. Every object in the application is then affected.

TODO: say which function is affected, and who controls its input. If only trusted code can choose the input, this may not be a vulnerability.

## Affected versions

Confirmed in ${version}.

TODO: check the latest version and the first affected one.

## Cause

The input enters at ${place(source)} and is written at ${place(sink)} without a sufficient check of the key.

${block(sink.snippet.text)}
${copies.length > 0 ? `\nThe same code is in ${copies.map(place).join(', ')}.\n` : ''}
## Reproduction

On ${run.ranAt.slice(0, 10)}, a script that calls the package changed these keys of ${code('Object.prototype')}: ${run.pollutedKeys.map(code).join(', ')}. It ran on Node.js 24 in an isolated container.

TODO: add the shortest script that shows the problem.

## Impact

TODO: describe what an attacker can realistically achieve.

## Suggested fix

TODO: suggest a fix, for example refusing the keys ${code('__proto__')}, ${code('constructor')} and ${code('prototype')} after converting them to strings.

## Disclosure

I am reporting this privately and will not publish details before a fix is available. Please tell me how you would like to coordinate.
`;

  const channel = repositoryUrl?.startsWith('https://github.com/')
    ? `, for example at ${printable(repositoryUrl)}/security`
    : '';
  return {
    findingId,
    status: 'draft',
    title: `Prototype pollution in ${name}`,
    markdown,
    checklist: [
      'I checked that no published advisory or CVE already covers this',
      'I checked whether the latest version is affected',
      'The report says who the attacker is and what they control',
      `I found a private way to reach the maintainer${channel}`,
      'I will not publish a proof of concept before there is a fix',
    ].map((label) => ({ label, done: false })),
  };
}

function place({ file, startLine }: CodeLocation): string {
  return code(`${file}:${startLine.toString()}`);
}

/** Package text is untrusted, so it must not be able to end the code formatting. */
function code(text: string): string {
  return `\`${printable(text).replace(/[`\s]+/g, ' ')}\``;
}

function block(text: string): string {
  const runs = text.match(/`+/g) ?? [];
  const fence = '`'.repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
  return `${fence}js\n${printable(text).trimEnd()}\n${fence}`;
}
