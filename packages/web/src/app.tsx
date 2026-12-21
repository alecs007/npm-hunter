import { useEffect } from 'react';
import { AnalysisPage } from './components/analysis-page';
import { HomePage } from './components/home-page';
import { homeLink, parseRoute, useHash } from './routes';

export function App() {
  const hash = useHash();
  const route = parseRoute(hash);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-8 text-sm">
        <a href={homeLink} className="font-semibold">
          npm-hunter
        </a>
      </header>
      <main>
        {route.page === 'home' ? (
          <HomePage />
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
