import { describe, expect, it } from 'vitest';
import { GATES, mapJobStatus, overallStatus, runVerdict, summarizeGates } from './gates';
import { parseJobList } from './github';
import { allPassingJobs, rawJob } from '../test/fixtures';

describe('mapJobStatus', () => {
  it('maps a successful completed job to pass', () => {
    expect(mapJobStatus('completed', 'success')).toBe('pass');
  });

  it('maps failure, timeout and action_required to fail', () => {
    expect(mapJobStatus('completed', 'failure')).toBe('fail');
    expect(mapJobStatus('completed', 'timed_out')).toBe('fail');
    expect(mapJobStatus('completed', 'action_required')).toBe('fail');
  });

  it('keeps skipped and cancelled distinct from pass', () => {
    expect(mapJobStatus('completed', 'skipped')).toBe('skipped');
    expect(mapJobStatus('completed', 'cancelled')).toBe('cancelled');
  });

  it('reports in-flight jobs as running or queued, never as pass', () => {
    expect(mapJobStatus('in_progress', null)).toBe('running');
    expect(mapJobStatus('queued', null)).toBe('queued');
    expect(mapJobStatus('waiting', null)).toBe('queued');
  });

  it('treats a completed job with no conclusion or an unknown conclusion as unknown', () => {
    expect(mapJobStatus('completed', null)).toBe('unknown');
    expect(mapJobStatus('completed', 'neutral')).toBe('unknown');
    expect(mapJobStatus('something_new', null)).toBe('unknown');
  });
});

describe('summarizeGates', () => {
  it('matches each gate job by its "Gate N" name and the security gate by name', () => {
    const jobs = parseJobList({ jobs: allPassingJobs() });
    const summary = summarizeGates(jobs);
    expect(summary.gates.map((g) => g.definition.number)).toEqual([1, 2, 3, 4, 5]);
    expect(summary.gates.every((g) => g.status === 'pass')).toBe(true);
    expect(summary.securityGate.status).toBe('pass');
    expect(summary.securityGate.job?.name).toMatch(/^Security gate/);
  });

  it('marks a gate as unknown when its job is missing from the run', () => {
    const jobs = parseJobList({ jobs: allPassingJobs().filter((j) => !j.name.startsWith('Gate 3')) });
    const summary = summarizeGates(jobs);
    const gate3 = summary.gates.find((g) => g.definition.number === 3);
    expect(gate3?.job).toBeNull();
    expect(gate3?.status).toBe('unknown');
  });

  it('reports a failing gate as fail and the security gate as fail when it failed', () => {
    const jobs = parseJobList({
      jobs: [
        ...allPassingJobs().slice(0, 4),
        rawJob('Gate 5 - container image scan (trivy, HIGH/CRITICAL with a fix fails)', 'failure'),
        rawJob('Security gate (all gates must pass)', 'failure'),
      ],
    });
    const summary = summarizeGates(jobs);
    expect(summary.gates.find((g) => g.definition.number === 5)?.status).toBe('fail');
    expect(summary.securityGate.status).toBe('fail');
    expect(overallStatus(summary)).toBe('fail');
  });

  it('defines exactly five gates, each with a tool and a reproduction rule', () => {
    expect(GATES).toHaveLength(5);
    for (const g of GATES) {
      expect(g.tool).not.toBe('');
      expect(g.rule).not.toBe('');
    }
  });
});

describe('overallStatus and runVerdict', () => {
  it('passes only when every gate and the security gate passed', () => {
    expect(overallStatus(summarizeGates(parseJobList({ jobs: allPassingJobs() })))).toBe('pass');
  });

  it('is running while any job is still in flight and nothing has failed', () => {
    const jobs = parseJobList({
      jobs: [...allPassingJobs().slice(0, 4), rawJob('Gate 5 - container image scan (trivy)', null), rawJob('Security gate (all gates must pass)', null)],
    });
    expect(overallStatus(summarizeGates(jobs))).toBe('running');
  });

  it('falls back to the run conclusion when the run has no jobs', () => {
    const empty = summarizeGates([]);
    expect(runVerdict({ status: 'completed', conclusion: 'success' }, empty)).toBe('pass');
    expect(runVerdict({ status: 'completed', conclusion: 'failure' }, empty)).toBe('fail');
    expect(runVerdict({ status: 'in_progress', conclusion: null }, empty)).toBe('running');
  });
});
