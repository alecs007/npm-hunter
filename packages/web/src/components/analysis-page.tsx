import type { Analysis } from '@npm-hunter/core/contract';
import { useEffect, useState } from 'react';
import {
  createReport,
  deleteReport,
  errorMessage,
  getAnalysis,
  loadScript,
  prepareSandbox,
  runScript,
  saveDecision,
  saveReport,
  saveScript,
} from '../api';
import { homeLink } from '../routes';
import { AnalysisView } from './analysis-view';
import { FindingDetail } from './finding-detail';

const POLL_INTERVAL_MS = 1000;

type Props = { analysisId: string; findingId: string | undefined };

export function AnalysisPage({ analysisId, findingId }: Props) {
  const [analysis, setAnalysis] = useState<Analysis>();
  const [error, setError] = useState<string>();

  // Loads the analysis, and keeps loading it while the scan is running.
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const loaded = await getAnalysis(analysisId);
        if (stopped) return;
        setAnalysis(loaded);
        if (loaded.status === 'running') {
          timer = window.setTimeout(() => void load(), POLL_INTERVAL_MS);
        }
      } catch (cause) {
        if (!stopped) setError(errorMessage(cause));
      }
    };
    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [analysisId]);

  if (error) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {error}
      </p>
    );
  }
  if (!analysis)
    return <p className="text-muted-foreground text-sm">Loading…</p>;

  const finding = analysis.findings.find(({ id }) => id === findingId);
  if (finding) {
    return (
      <FindingDetail
        key={finding.id}
        analysis={analysis}
        finding={finding}
        onDecide={async (decision) => {
          setAnalysis(await saveDecision(analysis.id, finding.id, decision));
        }}
        onRetriage={setAnalysis}
        sandbox={{
          load: () => loadScript(analysis.id, finding.id),
          prepare: () => prepareSandbox(analysis.id, finding.id),
          save: (script) => saveScript(analysis.id, finding.id, script),
          run: async (script) => {
            const result = await runScript(analysis.id, finding.id, script);
            setAnalysis(result.analysis);
            return result;
          },
        }}
        onCreateReport={async () => {
          setAnalysis(await createReport(analysis.id, finding.id));
        }}
        onSaveReport={async (report) => {
          setAnalysis(await saveReport(analysis.id, report));
        }}
        onDeleteReport={async () => {
          setAnalysis(await deleteReport(analysis.id, finding.id));
        }}
      />
    );
  }
  return (
    <>
      <a
        href={homeLink}
        className="text-muted-foreground mb-2 inline-block text-sm underline-offset-4 hover:underline"
      >
        ← All analyses
      </a>
      <AnalysisView analysis={analysis} />
    </>
  );
}
