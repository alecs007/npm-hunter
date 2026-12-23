import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'home' }
  | { page: 'benchmark' }
  | { page: 'guide' }
  | { page: 'analysis'; analysisId: string; findingId: string | undefined };

export const homeLink = '#/';
export const benchmarkLink = '#/benchmark';
export const guideLink = '#/how-it-works';

export function analysisLink(analysisId: string): string {
  return `#/analyses/${encodeURIComponent(analysisId)}`;
}

export function findingLink(analysisId: string, findingId: string): string {
  return `${analysisLink(analysisId)}/findings/${encodeURIComponent(findingId)}`;
}

/** Reads the route from the part of the URL after `#`. Unknown addresses lead home. */
export function parseRoute(hash: string): Route {
  if (hash === benchmarkLink) return { page: 'benchmark' };
  if (hash === guideLink) return { page: 'guide' };
  const match = /^#\/analyses\/([^/]+)(?:\/findings\/([^/]+))?$/.exec(hash);
  try {
    if (match?.[1] !== undefined) {
      return {
        page: 'analysis',
        analysisId: decodeURIComponent(match[1]),
        findingId:
          match[2] === undefined ? undefined : decodeURIComponent(match[2]),
      };
    }
  } catch {
    // The address contains a broken escape such as %zz.
  }
  return { page: 'home' };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
  };
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash);
}
