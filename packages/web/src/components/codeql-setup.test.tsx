import type { CodeqlStatus } from '@npm-hunter/core/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CodeqlSetup } from './codeql-setup';

const download = {
  url: 'https://example.com/codeql.tar.zst',
  directory: '/home/user/.local/share/npm-hunter/tools/codeql',
  size: 'about 140 MB',
};

const render = (status: Exclude<CodeqlStatus, { state: 'ready' }>) =>
  renderToStaticMarkup(
    <CodeqlSetup status={status} onChange={() => undefined} />,
  );

describe('CodeqlSetup', () => {
  it('says where CodeQL comes from and asks to read its terms first', () => {
    const html = render({ state: 'missing', download, error: null });
    expect(html).toContain(download.url);
    expect(html).toContain(download.directory);
    expect(html).toContain('Read the terms of CodeQL');
    expect(html).not.toContain('Install CodeQL');
  });

  it('shows why the last attempt failed', () => {
    const html = render({ state: 'missing', download, error: 'Status 503' });
    expect(html).toContain('The last attempt failed: Status 503');
  });

  it.each([
    [50, 200, 'Downloading 25%'],
    [200, 200, 'Checking and unpacking…'],
  ])(
    'shows progress after %i of %i bytes',
    (receivedBytes, totalBytes, text) => {
      const html = render({ state: 'installing', receivedBytes, totalBytes });
      expect(html).toContain(text);
    },
  );
});
