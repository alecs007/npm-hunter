import { cn } from 'cn';
import { useEffect } from 'react';
import { AnalysisPage } from './components/analysis-page';
import { BenchmarkPage } from './components/benchmark-page';
import { GuidePage } from './components/guide/guide-page';
import { HomePage } from './components/home-page';
import { Logo } from './components/logo';
import {
  benchmarkLink,
  guideLink,
  homeLink,
  parseRoute,
  useHash,
  type Route,
} from './routes';

const NAV: { href: string; label: string; pages: Route['page'][] }[] = [
  { href: homeLink, label: 'Analyses', pages: ['home', 'analysis'] },
  { href: guideLink, label: 'How it works', pages: ['guide'] },
  { href: benchmarkLink, label: 'Benchmark', pages: ['benchmark'] },
];

export function App() {
  const hash = useHash();
  const route = parseRoute(hash);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [hash]);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-background/85 sticky top-0 z-10 border-b backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <a href={homeLink} className="inline-block">
            <Logo />
          </a>
          <nav aria-label="Main" className="flex gap-1 text-sm">
            {NAV.map(({ href, label, pages }) => {
              const current = pages.includes(route.page);
              return (
                <a
                  key={href}
                  href={href}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'rounded-lg px-3 py-1.5 transition-colors',
                    current
                      ? 'bg-muted font-medium'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  {label}
                </a>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        {/* The key replays the entrance when the page changes. */}
        <div
          key={route.page === 'analysis' ? route.analysisId : route.page}
          className="animate-enter"
        >
          <Page route={route} />
        </div>
      </main>

      <footer className="text-muted-foreground border-t text-xs">
        <p className="mx-auto max-w-5xl px-4 py-4">
          Everything runs on this computer. npm-hunter shows possible bugs, you
          confirm them, and nothing is sent to anyone for you.
        </p>
      </footer>
    </div>
  );
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case 'home':
      return <HomePage />;
    case 'guide':
      return <GuidePage />;
    case 'benchmark':
      return <BenchmarkPage />;
    case 'analysis':
      return (
        <AnalysisPage
          key={route.analysisId}
          analysisId={route.analysisId}
          findingId={route.findingId}
        />
      );
  }
}
