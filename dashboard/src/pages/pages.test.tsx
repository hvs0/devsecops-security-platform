import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OverviewPage from './OverviewPage';
import PipelinePage from './PipelinePage';
import GatesPage from './GatesPage';
import FindingsPage from './FindingsPage';
import { jsonResponse, allPassingJobs, rawJob, rawRun, scanRoutes, scanSummaryFixture, stubFetch } from '../test/fixtures';

function renderPage(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

const RUN_LATEST = '/actions/runs?per_page=1';
const RUN_HISTORY = '/actions/runs?per_page=20';
const JOBS_1001 = '/actions/runs/1001/jobs';
const ARTIFACTS_1001 = '/actions/runs/1001/artifacts';

describe('Overview page', () => {
  it('shows a loading state before data arrives', () => {
    stubFetch([[RUN_LATEST, () => new Promise<Response>(() => {}) as unknown as Response]]);
    renderPage(<OverviewPage />);
    expect(screen.getByRole('status', { name: /loading data from github/i })).toBeInTheDocument();
  });

  it('renders the latest run, each gate status and the security gate from the API', async () => {
    const jobs = allPassingJobs();
    jobs[2] = rawJob('Gate 3 - dependency vulnerabilities (pip-audit)', 'failure');
    jobs[5] = rawJob('Security gate (all gates must pass)', 'failure');
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun({ run_number: 42, conclusion: 'failure' })] })],
      [JOBS_1001, () => jsonResponse({ jobs })],
    ]);
    renderPage(<OverviewPage />);

    expect(await screen.findByText('Run #42 · failure')).toBeInTheDocument();
    const cards = await screen.findAllByTestId('gate-card');
    expect(cards).toHaveLength(5);
    const gate3 = cards.find((c) => c.getAttribute('data-gate') === '3')!;
    expect(within(gate3).getByTestId('status-badge')).toHaveAttribute('data-status', 'fail');
    const gate1 = cards.find((c) => c.getAttribute('data-gate') === '1')!;
    expect(within(gate1).getByTestId('status-badge')).toHaveAttribute('data-status', 'pass');
    expect(screen.getByText('Open run #42 on GitHub').closest('a')).toHaveAttribute(
      'href',
      'https://github.com/hvs0/devsecops-security-platform/actions/runs/1001',
    );
  });

  it('shows the rate-limit error with the reset time', async () => {
    const reset = 1797181526;
    stubFetch([
      [
        RUN_LATEST,
        () =>
          jsonResponse(
            { message: 'API rate limit exceeded' },
            { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } },
          ),
      ],
    ]);
    renderPage(<OverviewPage />);
    expect(await screen.findByText('GitHub API rate limit reached')).toBeInTheDocument();
    const expected = new Date(reset * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    expect(screen.getByText(new RegExp(`resets at ${expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))).toBeInTheDocument();
  });

  it('shows a generic error state with a retry button when the API fails', async () => {
    stubFetch([[RUN_LATEST, () => jsonResponse({ message: 'boom' }, { status: 500 })]]);
    renderPage(<OverviewPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load pipeline data');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('shows an empty state when the repo has no runs', async () => {
    stubFetch([[RUN_LATEST, () => jsonResponse({ workflow_runs: [] })]]);
    renderPage(<OverviewPage />);
    expect(await screen.findByText('No workflow runs found')).toBeInTheDocument();
  });
});

describe('Pipeline history page', () => {
  const history = [
    rawRun({ id: 1, run_number: 1, head_branch: 'main', conclusion: 'success' }),
    rawRun({ id: 2, run_number: 2, head_branch: 'feature', conclusion: 'failure' }),
    rawRun({ id: 3, run_number: 3, head_branch: 'main', conclusion: 'failure' }),
  ];

  it('lists runs and the bar chart container', async () => {
    stubFetch([[RUN_HISTORY, () => jsonResponse({ workflow_runs: history })]]);
    renderPage(<PipelinePage />);
    expect(await screen.findByTestId('result-count')).toHaveTextContent('Showing 3 of 3 runs');
    expect(screen.getByTestId('conclusion-chart')).toBeInTheDocument();
  });

  it('filters by branch', async () => {
    stubFetch([[RUN_HISTORY, () => jsonResponse({ workflow_runs: history })]]);
    renderPage(<PipelinePage />);
    await screen.findByTestId('result-count');
    fireEvent.change(screen.getByLabelText('Filter by branch'), { target: { value: 'feature' } });
    expect(screen.getByTestId('result-count')).toHaveTextContent('Showing 1 of 3 runs');
  });

  it('filters by conclusion and combines with branch', async () => {
    stubFetch([[RUN_HISTORY, () => jsonResponse({ workflow_runs: history })]]);
    renderPage(<PipelinePage />);
    await screen.findByTestId('result-count');
    fireEvent.change(screen.getByLabelText('Filter by conclusion'), { target: { value: 'failure' } });
    expect(screen.getByTestId('result-count')).toHaveTextContent('Showing 2 of 3 runs');
    fireEvent.change(screen.getByLabelText('Filter by branch'), { target: { value: 'main' } });
    expect(screen.getByTestId('result-count')).toHaveTextContent('Showing 1 of 3 runs');
  });

  it('shows a no-match state when filters exclude everything', async () => {
    stubFetch([[RUN_HISTORY, () => jsonResponse({ workflow_runs: history })]]);
    renderPage(<PipelinePage />);
    await screen.findByTestId('result-count');
    fireEvent.change(screen.getByLabelText('Filter by conclusion'), { target: { value: 'cancelled' } });
    expect(screen.getAllByText('No runs match these filters').length).toBeGreaterThan(0);
  });

  it('shows an empty state with no runs', async () => {
    stubFetch([[RUN_HISTORY, () => jsonResponse({ workflow_runs: [] })]]);
    renderPage(<PipelinePage />);
    expect(await screen.findByText('No workflow runs found')).toBeInTheDocument();
  });
});

describe('Gates page', () => {
  it('shows each gate status from the job conclusions and a link to each job log', async () => {
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })],
      [JOBS_1001, () => jsonResponse({ jobs: allPassingJobs().slice(0, 4).concat([rawJob('Gate 5 - container image scan (trivy)', 'skipped')]) })],
    ]);
    renderPage(<GatesPage />);
    const cards = await screen.findAllByTestId('gate-card');
    const statuses = cards.map((c) => within(c).getByTestId('status-badge').getAttribute('data-status'));
    expect(statuses).toEqual(['pass', 'pass', 'pass', 'pass', 'skipped']);
    expect(within(cards[0]).getByText('View job log').closest('a')).toHaveAttribute('href');
  });

  it('marks a gate with no job in the run as unknown', async () => {
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })],
      [JOBS_1001, () => jsonResponse({ jobs: [] })],
    ]);
    renderPage(<GatesPage />);
    const cards = await screen.findAllByTestId('gate-card');
    expect(cards).toHaveLength(5);
    for (const c of cards) {
      expect(within(c).getByTestId('status-badge')).toHaveAttribute('data-status', 'unknown');
    }
  });
});

describe('Scanner findings page', () => {
  it('shows the no-findings state when the latest run published no artifacts', async () => {
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })],
      [ARTIFACTS_1001, () => jsonResponse({ total_count: 0, artifacts: [] })],
      ...scanRoutes(),
    ]);
    renderPage(<FindingsPage />);
    expect(await screen.findByText('No machine-readable findings published yet')).toBeInTheDocument();
  });

  it('lists artifacts when a run published some, without parsing their contents', async () => {
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })],
      ...scanRoutes(),
      [
        ARTIFACTS_1001,
        () =>
          jsonResponse({
            total_count: 1,
            artifacts: [{ id: 7, name: 'bandit.sarif', size_in_bytes: 2048, expired: false, created_at: null }],
          }),
      ],
    ]);
    renderPage(<FindingsPage />);
    expect(await screen.findByText('bandit.sarif')).toBeInTheDocument();
    expect(screen.queryByText('No machine-readable findings published yet')).not.toBeInTheDocument();
  });
});

describe('Stored scanner results', () => {
  const pending = () => new Promise<Response>(() => {}) as unknown as Response;

  it('shows a loading state while the summary files load', () => {
    stubFetch([[RUN_LATEST, pending], ...scanRoutes()]);
    renderPage(<FindingsPage />);
    expect(screen.getByRole('status', { name: /loading scanner results/i })).toBeInTheDocument();
  });

  it('shows severity totals and per-scanner status from a stored summary, and marks the rest not run', async () => {
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })],
      [ARTIFACTS_1001, () => jsonResponse({ total_count: 0, artifacts: [] })],
      ...scanRoutes({ 'summary-gitleaks.json': scanSummaryFixture() }),
    ]);
    renderPage(<FindingsPage />);
    const rows = await screen.findAllByTestId('scanner-row');
    expect(rows).toHaveLength(8);
    const gitleaks = rows.find((r) => r.getAttribute('data-file') === 'summary-gitleaks.json')!;
    expect(within(gitleaks).getByTestId('status-badge')).toHaveAttribute('data-status', 'fail');
    expect(within(gitleaks).getByText('local run')).toBeInTheDocument();
    const trivy = rows.find((r) => r.getAttribute('data-file') === 'summary-trivy.json')!;
    expect(within(trivy).getByText(/not run locally/i)).toBeInTheDocument();
    expect(screen.getByText('aws-access-token')).toBeInTheDocument();
    expect(screen.getByTestId('severity-badge')).toHaveAttribute('data-severity', 'high');
    expect(screen.getByText('History: none. Each scanner has at most one stored result, so there is no trend to show.', { exact: false })).toBeInTheDocument();
  });

  it('shows the empty state when no scanner has a stored summary', async () => {
    stubFetch([[RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })], [ARTIFACTS_1001, () => jsonResponse({ total_count: 0, artifacts: [] })], ...scanRoutes()]);
    renderPage(<FindingsPage />);
    expect(await screen.findByText('No scanner results are stored')).toBeInTheDocument();
    expect(screen.queryByTestId('scanner-row')).not.toBeInTheDocument();
  });

  it('shows an invalid file as a row error instead of a fake result', async () => {
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })],
      [ARTIFACTS_1001, () => jsonResponse({ total_count: 0, artifacts: [] })],
      ...scanRoutes({ 'summary-bandit.json': { schema: 'other' } }),
    ]);
    renderPage(<FindingsPage />);
    expect(await screen.findByText(/Invalid file: Scanner summary does not match/)).toBeInTheDocument();
  });

  it('shows the error state with a retry when the request fails', async () => {
    stubFetch([
      [RUN_LATEST, () => jsonResponse({ workflow_runs: [rawRun()] })],
      [ARTIFACTS_1001, () => jsonResponse({ total_count: 0, artifacts: [] })],
      [
        'scan-results/',
        () => {
          throw new TypeError('Failed to fetch');
        },
      ],
    ]);
    renderPage(<FindingsPage />);
    expect(await screen.findByText('Could not load pipeline data')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('loading transitions', () => {
  it('moves from loading to ready without leaving the skeleton behind', async () => {
    stubFetch([[RUN_HISTORY, () => jsonResponse({ workflow_runs: [rawRun()] })]]);
    renderPage(<PipelinePage />);
    expect(screen.getByRole('status', { name: /loading data from github/i })).toBeInTheDocument();
    expect(await screen.findByTestId('result-count')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: /loading data from github/i })).not.toBeInTheDocument();
  });
});
