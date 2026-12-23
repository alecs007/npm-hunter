import type { Triage } from '@npm-hunter/core/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TriageSection } from './triage-section';

const triage: Triage = {
  status: 'ok',
  findingId: 'a',
  verdict: 'likely-exploitable',
  rationale: 'The key comes from a parameter and is not checked.',
  provenance: {
    model: 'qwen2.5-coder:7b',
    modelDigest: 'abc',
    promptVersion: 'triage/v2',
    inputHash: 'hash',
  },
};

describe('TriageSection', () => {
  it('shows the verdict and its provenance', () => {
    const html = renderToStaticMarkup(
      <TriageSection
        analysisId="a"
        findingId="a"
        triage={triage}
        onRetriage={() => undefined}
      />,
    );
    expect(html).toContain('Likely exploitable');
    expect(html).toContain('The key comes from a parameter');
    expect(html).toContain('qwen2.5-coder:7b');
    expect(html).toContain('prompt triage/v2');
  });

  it('shows the badge alone when nothing was triaged yet', () => {
    const html = renderToStaticMarkup(
      <TriageSection
        analysisId="a"
        findingId="a"
        triage={undefined}
        onRetriage={() => undefined}
      />,
    );
    expect(html).toContain('Not triaged');
  });
});
