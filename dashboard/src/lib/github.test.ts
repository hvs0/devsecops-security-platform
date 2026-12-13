import { describe, expect, it, vi } from 'vitest';
import { fetchGitHubJson, listRuns, RateLimitError, ApiError, SchemaError, parseRunList, parseJobList } from './github';
import { jsonResponse, rawJob, rawRun, stubFetch } from '../test/fixtures';

describe('GitHub API access', () => {
  it('sends no credentials and asks for the JSON media type', async () => {
    const fn = stubFetch([['/actions/runs', () => jsonResponse({ total_count: 0, workflow_runs: [] })]]);
    await listRuns(20);
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.github.com/repos/hvs0/devsecops-security-platform/actions/runs?per_page=20');
    expect(init.headers).toEqual({ Accept: 'application/vnd.github+json' });
    expect(JSON.stringify(init)).not.toMatch(/authorization|token/i);
  });

  it('turns a 403 with X-RateLimit-Remaining 0 into a RateLimitError carrying the reset time', async () => {
    stubFetch([
      [
        '/actions/runs',
        () =>
          jsonResponse(
            { message: 'API rate limit exceeded' },
            { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1797181526' } },
          ),
      ],
    ]);
    const err = await fetchGitHubJson('https://api.github.com/x/actions/runs').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).resetAt?.getTime()).toBe(1797181526 * 1000);
  });

  it('treats a 403 with quota left as an ordinary API error, not a rate limit', async () => {
    stubFetch([['/actions/runs', () => jsonResponse({ message: 'Forbidden' }, { status: 403, headers: { 'x-ratelimit-remaining': '40' } })]]);
    const err = await listRuns().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(403);
  });

  it('reports a network failure as an ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const err = await listRuns().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toMatch(/Network request to GitHub failed/);
  });

  it('rejects a body with the wrong shape instead of rendering it', async () => {
    stubFetch([['/actions/runs', () => jsonResponse({ workflow_runs: [{ id: 'not-a-number' }] })]]);
    await expect(listRuns()).rejects.toBeInstanceOf(SchemaError);
  });

  it('rejects a body that is not JSON', async () => {
    stubFetch([['/actions/runs', () => new Response('<html>oops</html>', { status: 200 })]]);
    await expect(listRuns()).rejects.toBeInstanceOf(SchemaError);
  });

  it('serves a repeated request from the short-lived cache', async () => {
    const fn = stubFetch([['/actions/runs', () => jsonResponse({ workflow_runs: [rawRun()] })]]);
    await listRuns(1);
    await listRuns(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not cache a failed request, so a retry reaches the network', async () => {
    const fn = stubFetch([['/actions/runs', () => jsonResponse({ message: 'boom' }, { status: 500 })]]);
    await expect(listRuns(1)).rejects.toBeInstanceOf(ApiError);
    fn.mockImplementation(async () => jsonResponse({ workflow_runs: [rawRun()] }));
    await expect(listRuns(1)).resolves.toHaveLength(1);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('response parsers', () => {
  it('maps run fields to camelCase and keeps nullable fields nullable', () => {
    const [run] = parseRunList({ workflow_runs: [rawRun({ run_started_at: null, conclusion: null })] });
    expect(run.runNumber).toBe(12);
    expect(run.headBranch).toBe('main');
    expect(run.runStartedAt).toBeNull();
    expect(run.conclusion).toBeNull();
  });

  it('rejects a jobs list without a jobs array', () => {
    expect(() => parseJobList({ total_count: 1 })).toThrow(SchemaError);
  });

  it('parses jobs', () => {
    const [job] = parseJobList({ jobs: [rawJob('Gate 1 - secret scanning (gitleaks)', 'success')] });
    expect(job.conclusion).toBe('success');
    expect(job.htmlUrl).toMatch(/^https:\/\/github\.com\//);
  });
});
