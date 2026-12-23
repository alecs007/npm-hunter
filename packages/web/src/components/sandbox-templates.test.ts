import { describe, expect, it } from 'vitest';
import { applyTemplate, SANDBOX_TEMPLATES } from './sandbox-templates';

const script = `import * as target from "dset";

export default async function attack() {
  // TODO: call the package with input that an attacker could control.
  // The input may enter at dist/dset.js:1.
  // Do not write to Object.prototype yourself, because that would prove nothing.
}
`;

describe('applyTemplate', () => {
  it('inserts the snippet right after the TODO comment, indented to match', () => {
    const [template] = SANDBOX_TEMPLATES;
    if (!template) throw new Error('No templates');
    const result = applyTemplate(script, template.snippet);
    const lines = result.split('\n');
    const marker = lines.findIndex((line) =>
      line.includes('Do not write to Object.prototype yourself'),
    );
    const [firstLine] = template.snippet.split('\n');
    expect(lines[marker + 1]).toBe(`  ${firstLine ?? ''}`);
    expect(result).toContain('// TODO: call the package');
  });

  it('leaves the script unchanged when there is no TODO to anchor on', () => {
    expect(applyTemplate('no todo here', 'x();')).toBe('no todo here');
  });
});
