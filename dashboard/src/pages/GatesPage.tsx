import { EmptyState, ErrorState, LoadingBlock, PageHeader, StatusBadge } from '../components/ui';
import { summarizeGates, type GateResult } from '../lib/gates';
import type { WorkflowJob, WorkflowRun } from '../lib/github';
import { loadLatestRun } from '../lib/pipeline';
import { formatDuration } from '../lib/runs';
import { useLoad } from '../lib/useLoad';

function jobDurationMs(job: WorkflowJob): number | null {
  if (!job.startedAt || !job.completedAt) return null;
  const diff = Date.parse(job.completedAt) - Date.parse(job.startedAt);
  return Number.isNaN(diff) || diff < 0 ? null : diff;
}

export function GateCard({ result, compact = false }: { result: GateResult; compact?: boolean }) {
  const { definition, job, status } = result;
  return (
    <article
      data-testid="gate-card"
      data-gate={definition.number}
      className="flex flex-col rounded border border-console-border bg-console-raised p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-console-muted">
            Gate {definition.number} · {definition.tool}
          </p>
          <p className="text-sm font-medium text-console-text">{definition.title}</p>
        </div>
        <StatusBadge status={status} />
      </div>

      {!compact && (
        <>
          <p className="mt-3 text-sm text-console-text">{definition.checks}</p>
          <p className="mt-2 text-xs text-console-muted">
            <span className="text-console-text">Fails when:</span> {definition.rule}
          </p>
          <p className="mt-2 break-all font-mono text-[11px] text-console-muted">Scans: {definition.scans}</p>
        </>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-console-muted">
        <span>{job ? `Job ${formatDuration(jobDurationMs(job))}` : 'No job found for this run'}</span>
        {job ? (
          <a href={job.htmlUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
            View job log
          </a>
        ) : null}
      </div>
    </article>
  );
}

export default function GatesPage() {
  const state = useLoad(() => loadLatestRun(), []);

  return (
    <>
      <PageHeader
        title="Gates"
        description="One card per gate. Status and job links come from the jobs of the most recent run in the GitHub Actions API."
      />

      {state.status === 'loading' && <LoadingBlock />}
      {state.status === 'error' && <ErrorState error={state.error} onRetry={state.reload} />}
      {state.status === 'ready' && !state.data.run && (
        <EmptyState title="No workflow runs found">Gate results appear after the first run.</EmptyState>
      )}
      {state.status === 'ready' && state.data.run && (
        <GatesContent run={state.data.run} jobs={state.data.jobs} />
      )}
    </>
  );
}

function GatesContent({ run, jobs }: { run: WorkflowRun; jobs: WorkflowJob[] }) {
  const summary = summarizeGates(jobs);
  return (
    <div className="space-y-4">
      <p className="text-sm text-console-muted">
        Showing run #{run.runNumber} on <span className="font-mono text-console-text">{run.headBranch}</span> ·{' '}
        <a href={run.htmlUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
          open run
        </a>
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {summary.gates.map((g) => (
          <GateCard key={g.definition.number} result={g} />
        ))}
      </div>
      <div className="flex items-center justify-between rounded border border-console-border bg-console-panel p-4">
        <div>
          <p className="text-sm font-medium">Security gate</p>
          <p className="text-xs text-console-muted">Aggregates the five gates above. Passes only if all pass.</p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={summary.securityGate.status} />
          {summary.securityGate.job && (
            <a href={summary.securityGate.job.htmlUrl} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">
              View job log
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
