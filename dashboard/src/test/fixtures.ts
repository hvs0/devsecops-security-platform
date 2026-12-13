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

/**
 * A raw scan-summary/v1 document shaped like scripts/ci/normalize.py output for the
 * gitleaks failure run recorded in docs/SECURITY-RUNS.md (one high finding).
 */
export function scanSummaryFixture(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    schema: 'scan-summary/v1',
    scanner: 'gitleaks',
    scanner_version: '8.24.3',
    run_id: 0,
    origin: 'local',
    commit: '0000000000000000000000000000000000000000',
    target: 'fixture',
    generated_at: '2026-12-14T00:00:00Z',
    status: 'failed',
    counts: { critical: 0, high: 1, medium: 0, low: 0, unknown: 0 },
    findings: [
      {
        id: 'aws-access-token',
        severity: 'high',
        title: 'Identified a pattern that may indicate AWS credentials',
        component: 'config.env',
        location: 'config.env:1',
        remediation: 'Revoke or rotate the credential, remove it from the file and from git history.',
      },
    ],
    ...overrides,
  };
}

/** Routes for every scan-results file: the given docs answer 200 JSON, all others 404. */
export function scanRoutes(docs: Record<string, any> = {}): Array<[string, () => Response]> {
  const files = ['summary-gitleaks.json', 'summary-bandit.json', 'summary-pip-audit.json',
    'summary-checkov-helm.json', 'summary-checkov-terraform.json', 'summary-trivy.json',
    'summary-semgrep.json', 'summary-conftest.json'];
  return files.map((file): [string, () => Response] => [
    `scan-results/${file}`,
    () => (file in docs ? jsonResponse(docs[file]) : new Response('not found', { status: 404 })),
  ]);
}
