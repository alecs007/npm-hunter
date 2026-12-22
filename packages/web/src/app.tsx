import { useEffect } from 'react';
import { AnalysisPage } from './components/analysis-page';
import { BenchmarkPage } from './components/benchmark-page';
import { HomePage } from './components/home-page';
import { Logo } from './components/logo';
import { benchmarkLink, homeLink, parseRoute, useHash } from './routes';

export function App() {
  const hash = useHash();
  const route = parseRoute(hash);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <a href={homeLink} className="inline-block">
          <Logo />
        </a>
        <nav className="flex gap-4 text-sm">
          <a href={homeLink} className="hover:underline">
            Analyses
          </a>
          <a href={benchmarkLink} className="hover:underline">
            Benchmark
          </a>
        </nav>
      </header>
      <main>
        {route.page === 'home' ? (
          <HomePage />
        ) : route.page === 'benchmark' ? (
          <BenchmarkPage />
        ) : (
          <AnalysisPage
            key={route.analysisId}
            analysisId={route.analysisId}
            findingId={route.findingId}
          />
        )}
      </main>
    </div>
  );
}
