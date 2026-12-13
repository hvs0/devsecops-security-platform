import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, Stat, StatusBadge } from '../components/ui';
import { GATES } from '../lib/gates';
import { loadFindings } from '../lib/pipeline';
import {
  SEVERITIES,
  loadScanResults,
  totalCounts,
  type ScanResultEntry,
  type Severity,
} from '../lib/scanResults';
import { useLoad } from '../lib/useLoad';

const MAX_FINDINGS_SHOWN = 100;

const SEVERITY_STYLE: Record<Severity, string> = {
  critical: 'text-fail border-fail/40 bg-fail/10',
  high: 'text-fail border-fail/40 bg-fail/10',
  medium: 'text-warn border-warn/40 bg-warn/10',
  low: 'text-accent border-accent/40 bg-accent/10',
  unknown: 'text-skip border-skip/40 bg-skip/10',
};

function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span
      data-testid="severity-badge"
      data-severity={severity}
      className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wide ${SEVERITY_STYLE[severity]}`}
    >
      {severity}
    </span>
  );
}

function ScanStatusCell({ entry }: { entry: ScanResultEntry }) {
  const { state } = entry;
  if (state.status === 'missing') {
    return <span className="text-xs text-console-muted">Not run locally (no stored result)</span>;
  }
  if (state.status === 'invalid') {
    return <span className="text-xs text-fail">Invalid file: {state.message}</span>;
  }
  return <StatusBadge status={state.summary.status === 'passed' ? 'pass' : 'fail'} />;
}

function ScannerTable({ entries }: { entries: ScanResultEntry[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-console-muted">
          <tr>
            <th className="py-2 pr-3 font-medium">Scanner</th>
            <th className="py-2 pr-3 font-medium">Status</th>
            {SEVERITIES.map((s) => (
              <th key={s} className="py-2 pr-3 text-right font-medium">
                {s}
              </th>
            ))}
            <th className="py-2 pr-3 font-medium">Origin</th>
            <th className="py-2 pr-3 font-medium">Commit scanned</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-console-border">
          {entries.map((entry) => (
            <tr key={entry.file} data-testid="scanner-row" data-file={entry.file}>
              <td className="py-2 pr-3">
                <span className="text-console-text">{entry.label}</span>{' '}
                <span className="font-mono text-xs text-console-muted">{entry.gate}</span>
              </td>
              <td className="py-2 pr-3">
                <ScanStatusCell entry={entry} />
              </td>
              {SEVERITIES.map((s) => (
                <td key={s} className="py-2 pr-3 text-right font-mono text-xs">
                  {entry.state.status === 'loaded' ? entry.state.summary.counts[s] : '—'}
                </td>
              ))}
              <td className="py-2 pr-3 text-xs text-console-muted">
                {entry.state.status === 'loaded'
                  ? entry.state.summary.origin === 'local'
                    ? 'local run'
                    : 'CI run'
                  : '—'}
              </td>
              <td className="py-2 pr-3 font-mono text-xs text-console-muted">
                {entry.state.status === 'loaded' ? entry.state.summary.commit.slice(0, 7) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FindingsList({ entries }: { entries: ScanResultEntry[] }) {
  const rows = entries.flatMap((e) =>
    e.state.status === 'loaded'
      ? e.state.summary.findings.map((f) => ({ scanner: e.label, finding: f }))
      : [],
  );
  if (rows.length === 0) {
    return <p className="text-sm text-console-muted">No findings in any stored result.</p>;
  }
  const shown = rows.slice(0, MAX_FINDINGS_SHOWN);
  return (
    <>
      <ul className="divide-y divide-console-border text-sm">
        {shown.map(({ scanner, finding }, i) => (
          <li key={`${scanner}-${finding.id}-${i}`} className="grid gap-1 py-2 sm:grid-cols-[auto_1fr]">
            <div className="flex items-center gap-2">
              <SeverityBadge severity={finding.severity} />
              <span className="text-xs text-console-muted">{scanner}</span>
            </div>
            <div className="min-w-0">
              <p className="text-console-text">
                <span className="font-mono text-xs">{finding.id}</span> {finding.title}
              </p>
              <p className="truncate font-mono text-xs text-console-muted">
                {finding.location ?? finding.component}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > shown.length && (
        <p className="mt-3 text-xs text-console-muted">
          Showing {shown.length} of {rows.length} findings.
        </p>
      )}
    </>
  );
}

function StoredResults() {
  const state = useLoad(() => loadScanResults(), []);

  if (state.status === 'loading') return <LoadingBlock label="Loading scanner results" />;
  if (state.status === 'error') return <ErrorState error={state.error} onRetry={state.reload} />;

  const entries = state.data;
  const loaded = entries.filter((e) => e.state.status === 'loaded');
  const invalid = entries.filter((e) => e.state.status === 'invalid');

  if (loaded.length === 0 && invalid.length === 0) {
    return (
      <EmptyState title="No scanner results are stored">
        No scanner has a stored summary file in public/scan-results/. Results appear here only after a real scanner
        run writes one with scripts/ci/normalize.py.
      </EmptyState>
    );
  }

  const totals = totalCounts(entries);
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {SEVERITIES.map((s) => (
          <Stat key={s} label={s} value={totals[s]} sub="across stored results" />
        ))}
      </div>
      <Panel title="Scanner status and counts" className="mb-6">
        <ScannerTable entries={entries} />
        <p className="mt-3 text-xs text-console-muted">
          {loaded.length} of {entries.length} scanners have a stored result. History: none. Each scanner has at most one
          stored result, so there is no trend to show.
        </p>
      </Panel>
      <Panel title="Findings" className="mb-6">
        <FindingsList entries={entries} />
      </Panel>
    </>
  );
}

export default function FindingsPage() {
  const state = useLoad(() => loadFindings(), []);

  return (
    <>
      <PageHeader
        title="Scanner findings"
        description="Severity counts and findings from scanner summaries stored with this dashboard. Each file is written by scripts/ci/normalize.py from a real scanner run; nothing is estimated. Scanners without a stored file are shown as not run."
      />

      <StoredResults />

      <Panel title="Which gates publish findings" className="mb-6">
        <ul className="divide-y divide-console-border text-sm">
          {GATES.map((g) => (
            <li key={g.number} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-mono text-xs text-console-muted">Gate {g.number}</span>{' '}
                <span className="text-console-text">{g.tool}</span>
              </span>
              <span className="text-xs text-console-muted">
                {g.publishesFindings ? 'Publishes machine-readable output' : 'Pass/fail only (no SARIF or JSON published)'}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      {state.status === 'loading' && <LoadingBlock />}
      {state.status === 'error' && <ErrorState error={state.error} onRetry={state.reload} />}
      {state.status === 'ready' && !state.data.run && (
        <EmptyState title="No workflow runs found">There is no run whose artifacts could be checked.</EmptyState>
      )}
      {state.status === 'ready' && state.data.run && state.data.artifacts.length === 0 && (
        <EmptyState title="No machine-readable findings published yet">
          The latest run (#{state.data.run.runNumber}) uploaded no artifacts. Findings will appear here once a gate
          publishes SARIF or JSON from its real scanner run.
        </EmptyState>
      )}
      {state.status === 'ready' && state.data.run && state.data.artifacts.length > 0 && (
        <Panel title={`Artifacts published by run #${state.data.run.runNumber}`}>
          <ul className="divide-y divide-console-border text-sm">
            {state.data.artifacts.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-mono text-xs">{a.name}</span>
                <span className="text-xs text-console-muted">
                  {(a.sizeInBytes / 1024).toFixed(1)} KB{a.expired ? ' · expired' : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-console-muted">
            These are the artifact names listed by the GitHub API for the latest run. The dashboard does not download
            them (that needs a token), so their contents are not shown here.
          </p>
        </Panel>
      )}
    </>
  );
}
