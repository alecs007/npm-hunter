import type { Report } from '@npm-hunter/core/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReportEditor } from './report-editor';

const report: Report = {
  findingId: 'a',
  status: 'draft',
  title: 'Prototype pollution in example@1.0.0',
  markdown: 'Fix the TODO here.',
  checklist: [
    { label: 'Checked existing advisories', done: true },
    { label: 'Found a private channel', done: false },
  ],
};

const noop = () => Promise.resolve();

describe('ReportEditor', () => {
  it('offers to create a draft when there is none', () => {
    const html = renderToStaticMarkup(
      <ReportEditor
        report={undefined}
        onCreate={noop}
        onSave={noop}
        onDelete={noop}
      />,
    );
    expect(html).toContain('Create a draft');
  });

  it('shows how many TODOs and checklist items are left', () => {
    const html = renderToStaticMarkup(
      <ReportEditor
        report={report}
        onCreate={noop}
        onSave={noop}
        onDelete={noop}
      />,
    );
    expect(html).toContain('1 TODO left to fill in');
    expect(html).toContain('1 of 2 checklist items done');
    expect(html).toContain('Open in mail');
  });

  it('shows no TODOs left once every one is replaced', () => {
    const html = renderToStaticMarkup(
      <ReportEditor
        report={{ ...report, markdown: 'All done.' }}
        onCreate={noop}
        onSave={noop}
        onDelete={noop}
      />,
    );
    expect(html).toContain('No TODOs left');
  });
});
