import { describe, expect, it } from 'vitest';
import {
  branchOptions,
  conclusionSeries,
  filterRuns,
  formatDuration,
  runDurationMs,
  runOutcome,
  timeAgo,
  DEFAULT_FILTERS,
  type ConclusionFilter,
} from './runs';
import { parseRunList, type WorkflowRun } from './github';
import { rawRun } from '../test/fixtures';

function run(overrides: Record<string, unknown>): WorkflowRun {
  return parseRunList({ workflow_runs: [rawRun(overrides)] })[0];
}

describe('runDurationMs', () => {
  it('is updated_at minus run_started_at', () => {
    const r = run({ run_started_at: '2026-12-13T15:43:08Z', updated_at: '2026-12-13T15:44:01Z' });
    expect(runDurationMs(r)).toBe(53_000);
  });

  it('returns null when run_started_at is missing', () => {
    expect(runDurationMs(run({ run_started_at: null }))).toBeNull();
  });

  it('returns null for an end before the start instead of a negative duration', () => {
    expect(runDurationMs(run({ run_started_at: '2026-12-13T15:44:00Z', updated_at: '2026-12-13T15:43:00Z' }))).toBeNull();
  });

  it('returns null for unparseable timestamps', () => {
    expect(runDurationMs(run({ run_started_at: 'not-a-date' }))).toBeNull();
  });
});

describe('formatDuration', () => {
  it('formats seconds, minutes and hours', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(0)).toBe('0s');
    expect(formatDuration(45_000)).toBe('45s');
    expect(formatDuration(187_000)).toBe('3m 07s');
    expect(formatDuration(3_720_000)).toBe('1h 02m');
  });
});

describe('filterRuns', () => {
  const runs = [
    run({ id: 1, run_number: 1, head_branch: 'main', status: 'completed', conclusion: 'success' }),
    run({ id: 2, run_number: 2, head_branch: 'feature', status: 'completed', conclusion: 'failure' }),
    run({ id: 3, run_number: 3, head_branch: 'main', status: 'completed', conclusion: 'failure' }),
    run({ id: 4, run_number: 4, head_branch: 'feature', status: 'in_progress', conclusion: null }),
    run({ id: 5, run_number: 5, head_branch: 'main', status: 'completed', conclusion: 'cancelled' }),
  ];

  it('returns everything with default filters', () => {
    expect(filterRuns(runs, DEFAULT_FILTERS)).toHaveLength(5);
  });

  it('filters by branch', () => {
    expect(filterRuns(runs, { branch: 'feature', conclusion: 'all' }).map((r) => r.id)).toEqual([2, 4]);
    expect(filterRuns(runs, { branch: 'main', conclusion: 'all' }).map((r) => r.id)).toEqual([1, 3, 5]);
  });

  it.each<[ConclusionFilter, number[]]>([
    ['success', [1]],
    ['failure', [2, 3]],
    ['cancelled', [5]],
    ['in_progress', [4]],
  ])('filters by conclusion %s', (conclusion, ids) => {
    expect(filterRuns(runs, { branch: 'all', conclusion }).map((r) => r.id)).toEqual(ids);
  });

  it('combines branch and conclusion filters', () => {
    expect(filterRuns(runs, { branch: 'main', conclusion: 'failure' }).map((r) => r.id)).toEqual([3]);
  });

  it('returns an empty list when nothing matches', () => {
    expect(filterRuns(runs, { branch: 'feature', conclusion: 'success' })).toEqual([]);
  });

  it('lists distinct branches sorted', () => {
    expect(branchOptions(runs)).toEqual(['feature', 'main']);
  });
});

describe('conclusionSeries', () => {
  it('orders runs oldest first and puts each run in one bucket', () => {
    const runs = [
      run({ id: 3, run_number: 3, status: 'completed', conclusion: 'failure', head_branch: 'main' }),
      run({ id: 1, run_number: 1, status: 'completed', conclusion: 'success', head_branch: 'main' }),
      run({ id: 2, run_number: 2, status: 'completed', conclusion: 'cancelled', head_branch: 'x' }),
    ];
    const series = conclusionSeries(runs);
    expect(series.map((p) => p.label)).toEqual(['#1', '#2', '#3']);
    expect(series[0]).toMatchObject({ success: 1, failure: 0, other: 0 });
    expect(series[1]).toMatchObject({ success: 0, failure: 0, other: 1 });
    expect(series[2]).toMatchObject({ success: 0, failure: 1, other: 0 });
  });

  it('counts an in-progress run as other', () => {
    expect(runOutcome(run({ status: 'in_progress', conclusion: null }))).toBe('in_progress');
    expect(conclusionSeries([run({ status: 'in_progress', conclusion: null })])[0].other).toBe(1);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-13T16:00:00Z');
  it('describes age in coarse units', () => {
    expect(timeAgo('2026-12-13T15:59:30Z', now)).toBe('30s ago');
    expect(timeAgo('2026-12-13T15:50:00Z', now)).toBe('10 min ago');
    expect(timeAgo('2026-12-13T10:00:00Z', now)).toBe('6 h ago');
    expect(timeAgo('garbage', now)).toBe('—');
  });
});
