import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
  };
}

/** The part of the URL after `#`, including the `#`, or an empty string. */
export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash);
}

export function findingHash(findingId: string): string {
  return `#${encodeURIComponent(findingId)}`;
}
