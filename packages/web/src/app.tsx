import { useState } from 'react';
import { AnalysisView } from './components/analysis-view';
import { fixtures } from './fixtures';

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
          <AnalysisView analysis={analysis} />
        ) : (
          `No sample named "${name}"`
        )}
      </main>
    </div>
  );
}
