import type { Analysis, Decision } from '@npm-hunter/core/contract';
import { useEffect, useState } from 'react';
import { AnalysisView } from './components/analysis-view';
import { FindingDetail } from './components/finding-detail';
import { fixtures } from './fixtures';
import { findingHash, useHash } from './use-hash';

// Until the engine is connected, the page shows a fixture chosen here or with ?fixture=name.
export function App() {
  const [name, setName] = useState(
    () =>
      new URLSearchParams(window.location.search).get('fixture') ?? 'findings',
  );
  const analysis = fixtures[name];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-8 flex items-center justify-between gap-4 text-sm">
        <span className="font-semibold">npm-hunter</span>
        <label className="text-muted-foreground flex items-center gap-2">
          Sample data
          <select
            className="text-foreground bg-background rounded-md border px-2 py-1"
            value={name}
            onChange={(event) => {
              window.location.hash = '';
              setName(event.target.value);
            }}
          >
            {Object.keys(fixtures).map((key) => (
              <option key={key}>{key}</option>
            ))}
          </select>
        </label>
      </header>
      <main>
        {analysis ? (
          <Page key={name} initial={analysis} />
        ) : (
          `No sample named "${name}"`
        )}
      </main>
    </div>
  );
}

function Page({ initial }: { initial: Analysis }) {
  // Decisions are lost on reload until the engine can save them.
  const [analysis, setAnalysis] = useState(initial);
  const hash = useHash();
  const finding = analysis.findings.find(({ id }) => findingHash(id) === hash);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash]);

  if (!finding) return <AnalysisView analysis={analysis} />;

  const decide = (decision: Decision) => {
    setAnalysis((current) => ({
      ...current,
      decisions: [
        ...current.decisions.filter(
          ({ findingId }) => findingId !== decision.findingId,
        ),
        decision,
      ],
    }));
  };
  return (
    <FindingDetail
      key={finding.id}
      analysis={analysis}
      finding={finding}
      onDecide={decide}
    />
  );
}
