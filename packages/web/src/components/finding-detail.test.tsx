import type { Analysis } from '@npm-hunter/core/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { fixtures } from '../fixtures';
import { FindingDetail } from './finding-detail';

function render(name: string, change: Partial<Analysis> = {}) {
  const analysis = fixtures[name];
  const finding = analysis?.findings[0];
  if (!analysis || !finding) throw new Error(`No finding in fixture ${name}`);
  return renderToStaticMarkup(
    <FindingDetail
      analysis={{ ...analysis, ...change }}
      finding={finding}
      onDecide={() => Promise.resolve()}
      sandbox={{
        load: () => Promise.resolve(null),
        prepare: () => Promise.resolve(''),
        save: () => Promise.resolve(),
        run: () => Promise.reject(new Error('Not used')),
      }}
      onCreateReport={() => Promise.resolve()}
      onSaveReport={() => Promise.resolve()}
      onDeleteReport={() => Promise.resolve()}
      onRetriage={() => undefined}
    />,
  );
}

function confirmIsDisabled(html: string) {
  return /<button[^>]*\sdisabled=""[^>]*>Confirm</.test(html);
}

describe('FindingDetail', () => {
  it('allows confirming only after a run that observed pollution', () => {
    const runs = fixtures['findings']?.runs ?? [];
    expect(confirmIsDisabled(render('findings'))).toBe(false);
    expect(confirmIsDisabled(render('findings', { runs: [] }))).toBe(true);
    expect(
      confirmIsDisabled(
        render('findings', {
          runs: runs.map((run) => ({ ...run, pollutedKeys: [] })),
        }),
      ),
    ).toBe(true);
  });

  it('shows the result of the last sandbox run', () => {
    expect(render('findings')).toContain(
      'Object.prototype was polluted: polluted',
    );
    expect(render('triage-failed')).not.toContain('Last run');
  });

  it('offers a report only for a confirmed finding', () => {
    expect(render('findings')).toContain('Create a draft');
    expect(render('findings', { decisions: [] })).not.toContain('report');
    const [decision] = fixtures['findings']?.decisions ?? [];
    if (!decision) throw new Error('No decision in the fixture');
    const rejected = { ...decision, outcome: 'rejected' as const };
    expect(render('findings', { decisions: [rejected] })).not.toContain(
      'report',
    );
  });

  it('shows one step per line of code, ending at the write', () => {
    const steps = render('findings').match(/\d\. dist\/index\.js:\d+/g);
    expect(steps).toEqual([
      '1. dist/index.js:1',
      '2. dist/index.js:5',
      '3. dist/index.js:7',
    ]);
  });

  it('marks the exact expression the value moves through', () => {
    expect(render('findings')).toMatch(/<mark[^>]*>keys<\/mark>, val\) \{/);
  });

  it('shows a path for every rule that matched', () => {
    const html = render('triage-failed');
    expect(html).toContain('(js/prototype-polluting-assignment)');
    expect(html).toContain('(js/prototype-pollution-utility)');
  });
});
