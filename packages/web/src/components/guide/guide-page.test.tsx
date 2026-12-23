import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GuidePage } from './guide-page';

describe('GuidePage', () => {
  it('covers every concept and tool', () => {
    const html = renderToStaticMarkup(<GuidePage />);
    for (const text of [
      'prototype pollution',
      'CodeQL',
      'Ollama',
      'Podman',
      'disclosure',
      'Object.prototype',
    ]) {
      expect(html).toContain(text);
    }
  });
});
