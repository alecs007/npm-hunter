import type { Analysis } from '@npm-hunter/core/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { fixtures } from '../fixtures';
import { AnalysisView } from './analysis-view';

function render(
  name: string,
  change: (analysis: Analysis) => Analysis = (same) => same,
) {
  const analysis = fixtures[name];
  if (!analysis) throw new Error(`No fixture named ${name}`);
  return renderToStaticMarkup(<AnalysisView analysis={change(analysis)} />);
}

describe('AnalysisView', () => {
  it('shows every finding, including those the model calls safe', () => {
    const html = render('findings');
    expect(html.match(/<article/g)).toHaveLength(3);
    expect(html).toContain('Likely safe');
  });

  it('shows findings when triage failed or never ran', () => {
    expect(render('triage-failed')).toContain('Triage failed');
    expect(render('triage-failed', (a) => ({ ...a, triage: [] }))).toContain(
      'Not triaged',
    );
  });

  it('does not present an incomplete analysis as a clean result', () => {
    const html = render('incomplete');
    expect(html).toContain('Part of this package was not analysed');
    expect(html).not.toContain('Nothing found<');
    expect(render('nothing-found')).toContain('Nothing found<');
  });

  it.each(['running', 'failed'])('does not claim a result while %s', (name) => {
    expect(render(name)).not.toContain('Nothing found');
  });

  it('shows package code as text, never as HTML', () => {
    const html = render('triage-failed', (analysis) => ({
      ...analysis,
      findings: analysis.findings.map((finding) => ({
        ...finding,
        sink: {
          ...finding.sink,
          snippet: { startLine: 6, text: '<img src=x onerror=alert(1)>' },
        },
      })),
    }));
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});
