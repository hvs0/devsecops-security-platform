// Raw API-shaped fixtures (snake_case, as GitHub returns them) and helpers that stub fetch.
import { vi } from 'vitest';

export function rawRun(overrides: Record<string, unknown> = {}) {
  return {
    id: 1001,
    run_number: 12,
    name: 'DevSecOps gates',
    display_title: 'Merge pull request #2',
    event: 'push',
    status: 'completed',
    conclusion: 'success',
    head_branch: 'main',
    head_sha: '1b82152f34ddac8a74a8d4ca961288b6fd2f93ad',
    html_url: 'https://github.com/hvs0/devsecops-security-platform/actions/runs/1001',
    created_at: '2026-12-13T15:43:08Z',
    updated_at: '2026-12-13T15:44:00Z',
    run_started_at: '2026-12-13T15:43:08Z',
    ...overrides,
  };
}

export function rawJob(name: string, conclusion: string | null, overrides: Record<string, unknown> = {}) {
  return {
    id: Math.floor(Math.random() * 1e9),
    run_id: 1001,
    name,
    status: conclusion === null ? 'in_progress' : 'completed',
    conclusion,
    html_url: `https://github.com/hvs0/devsecops-security-platform/actions/runs/1001/job/${name.length}`,
    started_at: '2026-12-13T15:43:10Z',
    completed_at: '2026-12-13T15:43:40Z',
    ...overrides,
  };
}

/** The five gates plus the security gate, all passing. */
export function allPassingJobs() {
  return [
    rawJob('Gate 1 - secret scanning (gitleaks)', 'success'),
    rawJob('Gate 2 - Python SAST (bandit, medium+ severity fails)', 'success'),
    rawJob('Gate 3 - dependency vulnerabilities (pip-audit)', 'success'),
    rawJob('Gate 4 - IaC policy (checkov)', 'success'),
    rawJob('Gate 5 - container image scan (trivy, HIGH/CRITICAL with a fix fails)', 'success'),
    rawJob('Security gate (all gates must pass)', 'success'),
  ];
}

export function jsonResponse(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

/**
 * Stubs global fetch. `routes` maps a URL substring to a response factory; the first match wins.
 * Unmatched URLs fail the test, so a test cannot quietly hit the network.
 */
export function stubFetch(routes: Array<[string, () => Response]>) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    for (const [needle, make] of routes) {
      if (url.includes(needle)) return make();
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
