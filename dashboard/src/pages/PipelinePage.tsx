import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, StatusBadge } from '../components/ui';
import { mapJobStatus } from '../lib/gates';
import { listRuns, type WorkflowRun } from '../lib/github';
import {
  branchOptions,
  CONCLUSION_FILTERS,
  CONCLUSION_FILTER_LABEL,
  conclusionSeries,
  DEFAULT_FILTERS,
  filterRuns,
  formatDuration,
  runDurationMs,
  runOutcome,
  timeAgo,
  type ConclusionFilter,
  type RunFilters,
} from '../lib/runs';
import { useLoad } from '../lib/useLoad';

const HISTORY_SIZE = 20;

export default function PipelinePage() {
  const state = useLoad(() => listRuns(HISTORY_SIZE), []);
  const [filters, setFilters] = useState<RunFilters>(DEFAULT_FILTERS);

  return (
    <>
      <PageHeader
        title="Pipeline history"
        description={`The last ${HISTORY_SIZE} runs of the DevSecOps workflow, newest first. Filter by branch or conclusion.`}
      />

      {state.status === 'loading' && <LoadingBlock />}
      {state.status === 'error' && <ErrorState error={state.error} onRetry={state.reload} />}
      {state.status === 'ready' && state.data.length === 0 && (
        <EmptyState title="No workflow runs found">The DevSecOps workflow has not run in this repository yet.</EmptyState>
      )}
      {state.status === 'ready' && state.data.length > 0 && (
        <HistoryContent runs={state.data} filters={filters} onFiltersChange={setFilters} />
      )}
    </>
  );
}

function HistoryContent({
  runs,
  filters,
  onFiltersChange,
}: {
  runs: WorkflowRun[];
  filters: RunFilters;
  onFiltersChange: (f: RunFilters) => void;
}) {
  const branches = useMemo(() => branchOptions(runs), [runs]);
  const filtered = useMemo(() => filterRuns(runs, filters), [runs, filters]);
  const chart = useMemo(() => conclusionSeries(filtered), [filtered]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs text-console-muted">
          Branch
          <select
            aria-label="Filter by branch"
            value={filters.branch}
            onChange={(e) => onFiltersChange({ ...filters, branch: e.target.value })}
            className="rounded border border-console-border bg-console-panel px-3 py-2 text-sm text-console-text"
          >
            <option value="all">All branches</option>
            {branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-console-muted">
          Conclusion
          <select
            aria-label="Filter by conclusion"
            value={filters.conclusion}
            onChange={(e) => onFiltersChange({ ...filters, conclusion: e.target.value as ConclusionFilter })}
            className="rounded border border-console-border bg-console-panel px-3 py-2 text-sm text-console-text"
          >
            {CONCLUSION_FILTERS.map((c) => (
              <option key={c} value={c}>
                {CONCLUSION_FILTER_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <p className="pb-2 text-xs text-console-muted" data-testid="result-count">
          Showing {filtered.length} of {runs.length} runs
        </p>
      </div>

      <Panel title="Conclusions over time" className="min-w-0">
        {chart.length === 0 ? (
          <EmptyState title="No runs match these filters">Clear a filter to see more runs.</EmptyState>
        ) : (
          <div className="h-56 w-full" data-testid="conclusion-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2a37" vertical={false} />
                <XAxis dataKey="label" stroke="#7d8a9a" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} stroke="#7d8a9a" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ background: '#161e28', border: '1px solid #1f2a37', fontSize: 12 }}
                  labelStyle={{ color: '#d6dee8' }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="success" name="Success" stackId="c" fill="#3fb27f" />
                <Bar dataKey="failure" name="Failure" stackId="c" fill="#e5534b" />
                <Bar dataKey="other" name="Cancelled / in progress" stackId="c" fill="#6b7785" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>

      <Panel title="Runs" className="p-0">
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No runs match these filters" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-console-muted">
                <tr className="border-b border-console-border">
                  <th className="px-4 py-2 font-medium">Run</th>
                  <th className="px-4 py-2 font-medium">Conclusion</th>
                  <th className="px-4 py-2 font-medium">Branch</th>
                  <th className="px-4 py-2 font-medium">Event</th>
                  <th className="px-4 py-2 font-medium">Duration</th>
                  <th className="px-4 py-2 font-medium">Started</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((run) => (
                  <tr key={run.id} className="border-b border-console-border/60 last:border-0 hover:bg-console-raised/60">
                    <td className="px-4 py-2">
                      <a href={run.htmlUrl} target="_blank" rel="noreferrer" className="font-mono text-accent hover:underline">
                        #{run.runNumber}
                      </a>
                    </td>
                    <td className="px-4 py-2">
                      <StatusBadge status={mapJobStatus(run.status, run.conclusion)} />
                      <span className="ml-2 text-xs text-console-muted">{runOutcome(run)}</span>
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">{run.headBranch || '—'}</td>
                    <td className="px-4 py-2 text-xs text-console-muted">{run.event}</td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {run.status === 'completed' ? formatDuration(runDurationMs(run)) : 'in progress'}
                    </td>
                    <td className="px-4 py-2 text-xs text-console-muted">{timeAgo(run.runStartedAt ?? run.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
