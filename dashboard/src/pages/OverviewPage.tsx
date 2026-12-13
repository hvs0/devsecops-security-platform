import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, Stat, StatusBadge } from '../components/ui';
import { runVerdict, summarizeGates } from '../lib/gates';
import type { WorkflowJob, WorkflowRun } from '../lib/github';
import { loadLatestRun } from '../lib/pipeline';
import { formatDuration, runDurationMs, runOutcome, timeAgo } from '../lib/runs';
import { useLoad } from '../lib/useLoad';
import { GateCard } from './GatesPage';

export default function OverviewPage() {
  const state = useLoad(() => loadLatestRun(), []);

  return (
    <>
      <PageHeader
        title="Overview"
        description="Result of the most recent DevSecOps pipeline run, read from the GitHub Actions API. Each gate scans a target repo with a real tool; any failing gate fails the run."
      />

      {state.status === 'loading' && <LoadingBlock />}
      {state.status === 'error' && <ErrorState error={state.error} onRetry={state.reload} />}
      {state.status === 'ready' && !state.data.run && (
        <EmptyState title="No workflow runs found">The repository has no runs of the DevSecOps workflow yet.</EmptyState>
      )}
      {state.status === 'ready' && state.data.run && <OverviewContent run={state.data.run} jobs={state.data.jobs} />}
    </>
  );
}

function OverviewContent({ run, jobs }: { run: WorkflowRun; jobs: WorkflowJob[] }) {
  const summary = summarizeGates(jobs);
  const verdict = runVerdict(run, summary);
  const outcome = runOutcome(run);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Latest run" value={<StatusBadge status={verdict} />} sub={`Run #${run.runNumber} · ${outcome}`} />
        <Stat label="Branch" value={<span className="font-mono text-base">{run.headBranch || '—'}</span>} sub={`Trigger: ${run.event}`} />
        <Stat label="Started" value={timeAgo(run.runStartedAt ?? run.createdAt)} sub={new Date(run.createdAt).toLocaleString()} />
        <Stat label="Duration" value={formatDuration(runDurationMs(run))} sub={`Commit ${run.headSha.slice(0, 7)}`} />
      </div>

      <Panel
        title="Security gates"
        right={
          <a href={run.htmlUrl} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">
            Open run #{run.runNumber} on GitHub
          </a>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {summary.gates.map((g) => (
            <GateCard key={g.definition.number} result={g} compact />
          ))}
          <div className="rounded border border-console-border bg-console-raised p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-console-text">Security gate</p>
              <StatusBadge status={summary.securityGate.status} />
            </div>
            <p className="mt-1 text-xs text-console-muted">Passes only when all five gates pass.</p>
            {summary.securityGate.job ? (
              <a
                href={summary.securityGate.job.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block text-xs text-accent hover:underline"
              >
                View job log
              </a>
            ) : (
              <p className="mt-2 text-xs text-console-muted">No security gate job in this run.</p>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
