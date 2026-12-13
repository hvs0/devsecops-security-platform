import type { WorkflowRun } from './github';

export const CONCLUSION_FILTERS = ['all', 'success', 'failure', 'cancelled', 'in_progress'] as const;
export type ConclusionFilter = (typeof CONCLUSION_FILTERS)[number];

export const CONCLUSION_FILTER_LABEL: Record<ConclusionFilter, string> = {
  all: 'All conclusions',
  success: 'Success',
  failure: 'Failure',
  cancelled: 'Cancelled',
  in_progress: 'In progress',
};

/** The single label for a run: its conclusion when finished, otherwise its status. */
export function runOutcome(run: WorkflowRun): string {
  if (run.status !== 'completed') return run.status;
  return run.conclusion ?? 'unknown';
}

/**
 * Duration of a run in milliseconds, computed as updated_at minus run_started_at.
 * Returns null when either timestamp is missing or unparseable, or the result is negative.
 */
export function runDurationMs(run: Pick<WorkflowRun, 'runStartedAt' | 'updatedAt'>): number | null {
  if (!run.runStartedAt) return null;
  const start = Date.parse(run.runStartedAt);
  const end = Date.parse(run.updatedAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  const diff = end - start;
  return diff >= 0 ? diff : null;
}

/** Formats milliseconds as "45s", "3m 07s" or "1h 02m". Null becomes an em dash. */
export function formatDuration(ms: number | null): string {
  if (ms === null) return '—';
  const totalSeconds = Math.round(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  return `${seconds}s`;
}

export interface RunFilters {
  branch: string; // 'all' or an exact branch name
  conclusion: ConclusionFilter;
}

export const DEFAULT_FILTERS: RunFilters = { branch: 'all', conclusion: 'all' };

export function filterRuns(runs: WorkflowRun[], filters: RunFilters): WorkflowRun[] {
  return runs.filter((run) => {
    if (filters.branch !== 'all' && run.headBranch !== filters.branch) return false;
    if (filters.conclusion === 'all') return true;
    if (filters.conclusion === 'in_progress') return run.status !== 'completed';
    return run.status === 'completed' && run.conclusion === filters.conclusion;
  });
}

/** Distinct branch names present in the runs, sorted, for the branch filter. */
export function branchOptions(runs: WorkflowRun[]): string[] {
  return [...new Set(runs.map((r) => r.headBranch).filter((b) => b !== ''))].sort();
}

export interface ConclusionPoint {
  label: string;
  branch: string;
  success: number;
  failure: number;
  other: number;
}

/**
 * One bar per run, oldest first. Each run contributes 1 to exactly one bucket:
 * success, failure, or other (cancelled, in progress, or unknown).
 */
export function conclusionSeries(runs: WorkflowRun[]): ConclusionPoint[] {
  return [...runs]
    .sort((a, b) => a.runNumber - b.runNumber)
    .map((run) => {
      const outcome = runOutcome(run);
      return {
        label: `#${run.runNumber}`,
        branch: run.headBranch,
        success: outcome === 'success' ? 1 : 0,
        failure: outcome === 'failure' ? 1 : 0,
        other: outcome !== 'success' && outcome !== 'failure' ? 1 : 0,
      };
    });
}

/** Human-readable relative age, e.g. "5 min ago". */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '—';
  const seconds = Math.max(0, Math.round((now.getTime() - then) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
