import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel } from '../components/ui';
import { GATES } from '../lib/gates';
import { loadFindings } from '../lib/pipeline';
import { useLoad } from '../lib/useLoad';

export default function FindingsPage() {
  const state = useLoad(() => loadFindings(), []);

  return (
    <>
      <PageHeader
        title="Scanner findings"
        description="Individual scanner findings are only shown when the pipeline publishes them as machine-readable output. This page checks the artifacts of the latest run and does not invent results."
      />

      <Panel title="Which gates publish findings" className="mb-6">
        <ul className="divide-y divide-console-border text-sm">
          {GATES.map((g) => (
            <li key={g.number} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-mono text-xs text-console-muted">Gate {g.number}</span>{' '}
                <span className="text-console-text">{g.tool}</span>
              </span>
              <span className="text-xs text-console-muted">
                {g.publishesFindings ? 'Publishes machine-readable output' : 'Pass/fail only (no SARIF or JSON published)'}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-console-muted">
          All five gates currently report only an exit code. The job logs contain the tool output, but the workflow does
          not upload it as an artifact, so there is nothing structured for this page to display.
        </p>
      </Panel>

      {state.status === 'loading' && <LoadingBlock />}
      {state.status === 'error' && <ErrorState error={state.error} onRetry={state.reload} />}
      {state.status === 'ready' && !state.data.run && (
        <EmptyState title="No workflow runs found">There is no run whose artifacts could be checked.</EmptyState>
      )}
      {state.status === 'ready' && state.data.run && state.data.artifacts.length === 0 && (
        <EmptyState title="No machine-readable findings published yet">
          The latest run (#{state.data.run.runNumber}) uploaded no artifacts. Findings will appear here once a gate
          publishes SARIF or JSON from its real scanner run.
        </EmptyState>
      )}
      {state.status === 'ready' && state.data.run && state.data.artifacts.length > 0 && (
        <Panel title={`Artifacts published by run #${state.data.run.runNumber}`}>
          <ul className="divide-y divide-console-border text-sm">
            {state.data.artifacts.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-mono text-xs">{a.name}</span>
                <span className="text-xs text-console-muted">
                  {(a.sizeInBytes / 1024).toFixed(1)} KB{a.expired ? ' · expired' : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-console-muted">
            Artifacts are listed here, but their contents are not parsed yet. No gate currently produces them.
          </p>
        </Panel>
      )}
    </>
  );
}
