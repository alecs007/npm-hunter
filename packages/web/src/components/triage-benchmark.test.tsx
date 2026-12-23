import type {
  TriageBenchmarkStatus,
  TriageResults,
} from '@npm-hunter/core/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TriageBenchmarkView } from './triage-benchmark';

const counts = {
  'likely-exploitable': 0,
  uncertain: 0,
  'likely-safe': 0,
  failed: 0,
  'not-triaged': 0,
};
const results: TriageResults = {
  model: { name: 'model:7b', digest: 'abc' },
  promptVersion: 'triage/v2',
  queryPack: '2.5.2',
  summary: {
    answers: {
      real: { ...counts, 'likely-exploitable': 7, uncertain: 2 },
      'false-alarm': { ...counts, uncertain: 1 },
      unknown: { ...counts, failed: 1 },
    },
    review: { versions: 7, foundOrder: 7, rankedOrder: 7 },
  },
  findings: [],
};

const render = (status: TriageBenchmarkStatus) =>
  renderToStaticMarkup(
    <TriageBenchmarkView status={status} onRun={() => undefined} />,
  );

describe('TriageBenchmarkView', () => {
  it('shows each saved run and offers the models that Ollama serves', () => {
    const html = render({
      saved: [results],
      heldOut: [],
      models: ['model:7b', 'other:4b'],
      run: null,
    });
    expect(html).toContain('Real bugs (9)');
    expect(html).toContain('model:7b, triage/v2');
    expect(html).toContain('7 likely exploitable, 2 uncertain');
    expect(html).toContain('1 failed');
    expect(html).toContain('<option>other:4b</option>');
    expect(html).toContain('<option selected="">triage/v2</option>');
  });

  it('says how to start Ollama when it serves no model', () => {
    const html = render({ saved: [], heldOut: [], models: [], run: null });
    expect(html).toContain('Ollama is not running');
    expect(html).not.toContain('<select');
  });

  it('shows the progress of a run and blocks another', () => {
    const html = render({
      saved: [],
      heldOut: [],
      models: ['model:7b'],
      run: {
        model: 'model:7b',
        promptVersion: 'triage/v1',
        state: 'running',
        lines: ['dset@2.0.0  real: uncertain'],
        error: null,
      },
    });
    expect(html).toContain('Running… 1 version done');
    expect(html).toContain('dset@2.0.0  real: uncertain');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Run<\/button>/);
  });

  it('shows the held-out run apart from the comparison', () => {
    const html = render({
      saved: [],
      heldOut: [results],
      models: [],
      run: null,
    });
    expect(html).toContain('Held-out pairs');
    expect(html).toContain('7 likely exploitable, 2 uncertain');
  });
});
