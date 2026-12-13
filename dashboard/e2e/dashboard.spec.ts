import { expect, test } from '@playwright/test';

// The same public endpoints the dashboard calls. Fetched from Node to compare against the rendered page.
const API = 'https://api.github.com/repos/hvs0/devsecops-security-platform/actions';
const headers = { Accept: 'application/vnd.github+json' };

interface ApiRun {
  id: number;
  run_number: number;
  head_branch: string;
  conclusion: string | null;
}
interface ApiJob {
  name: string;
  status: string;
  conclusion: string | null;
}

function expectedStatus(job: ApiJob | undefined): string {
  if (!job) return 'unknown';
  if (job.status !== 'completed') return job.status === 'in_progress' ? 'running' : 'queued';
  switch (job.conclusion) {
    case 'success':
      return 'pass';
    case 'failure':
    case 'timed_out':
    case 'action_required':
      return 'fail';
    case 'skipped':
      return 'skipped';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'unknown';
  }
}

test('overview renders real run data, pipeline filter works, and there are no console errors', async ({ page }) => {
  // Ground truth from the API.
  const runsRes = await fetch(`${API}/runs?per_page=20`, { headers });
  expect(runsRes.ok, `GitHub runs API returned ${runsRes.status}`).toBeTruthy();
  const runs = ((await runsRes.json()) as { workflow_runs: ApiRun[] }).workflow_runs;
  expect(runs.length).toBeGreaterThan(0);
  const latest = runs[0];

  const jobsRes = await fetch(`${API}/runs/${latest.id}/jobs?per_page=100`, { headers });
  expect(jobsRes.ok, `GitHub jobs API returned ${jobsRes.status}`).toBeTruthy();
  const jobs = ((await jobsRes.json()) as { jobs: ApiJob[] }).jobs;
  const gateJob = (n: number) => jobs.find((j) => j.name.startsWith(`Gate ${n} `));

  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

  // Overview: latest run number and every gate card match the API.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByText(`Run #${latest.run_number} ·`)).toBeVisible({ timeout: 30_000 });

  const cards = page.getByTestId('gate-card');
  await expect(cards).toHaveCount(5);
  for (let n = 1; n <= 5; n++) {
    const card = page.locator(`[data-testid="gate-card"][data-gate="${n}"]`);
    await expect(card.getByTestId('status-badge')).toHaveAttribute('data-status', expectedStatus(gateJob(n)));
  }

  // Pipeline: apply a branch filter and check every visible row is on that branch.
  await page.goto('/pipeline');
  await expect(page.getByTestId('result-count')).toBeVisible({ timeout: 30_000 });
  const branch = latest.head_branch;
  await page.getByLabel('Filter by branch').selectOption(branch);
  const expectedCount = runs.filter((r) => r.head_branch === branch).length;
  await expect(page.getByTestId('result-count')).toContainText(`Showing ${expectedCount} of ${runs.length} runs`);
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(expectedCount);
  for (const cell of await page.locator('tbody tr td:nth-child(3)').allTextContents()) {
    expect(cell.trim()).toBe(branch);
  }

  expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
});
