/**
 * Fills in `script`'s TODO with a generic call-and-check pattern for one way a value
 * can reach an object write: a function call, a path set on an object, or parsed
 * text. These are detection probes, not exploits for any specific package — you
 * still choose which finding's call to make, with which attacker-controlled input.
 */
export type SandboxTemplate = { label: string; hint: string; snippet: string };

export const SANDBOX_TEMPLATES: SandboxTemplate[] = [
  {
    label: 'Call with an attacker object',
    hint: 'For a function that merges, assigns or sets keys from an object you pass in.',
    snippet: `const victim = {};
const payload = JSON.parse('{"__proto__": {"polluted": "yes"}}');
target.default(victim, payload);`,
  },
  {
    label: 'Call with an attacker path',
    hint: 'For a function that takes a path such as "a.b.c" or ["a", "b"] and a value.',
    snippet: `const victim = {};
target.default(victim, '__proto__.polluted', 'yes');`,
  },
  {
    label: 'Parse attacker text',
    hint: 'For a parser (JSON, query strings, INI, YAML) that builds an object from text.',
    snippet: `const payload = '{"__proto__": {"polluted": "yes"}}';
target.default(payload);`,
  },
];

const MARKER = 'Do not write to Object.prototype yourself';

/** Inserts `snippet` right after the script's TODO comment, matching its indent. */
export function applyTemplate(script: string, snippet: string): string {
  const lines = script.split('\n');
  const at = lines.findIndex((line) => line.includes(MARKER));
  if (at === -1) return script;
  const indent = /^\s*/.exec(lines[at] ?? '')?.[0] ?? '';
  const inserted = snippet.split('\n').map((line) => `${indent}${line}`);
  lines.splice(at + 1, 0, ...inserted);
  return lines.join('\n');
}
