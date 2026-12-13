import type { ReactNode } from 'react';
import { STATUS_LABEL, type GateStatus } from '../lib/gates';
import { RateLimitError } from '../lib/github';

const STATUS_STYLE: Record<GateStatus, string> = {
  pass: 'text-pass border-pass/40 bg-pass/10',
  fail: 'text-fail border-fail/40 bg-fail/10',
  skipped: 'text-skip border-skip/40 bg-skip/10',
  cancelled: 'text-warn border-warn/40 bg-warn/10',
  running: 'text-accent border-accent/40 bg-accent/10',
  queued: 'text-accent border-accent/40 bg-accent/10',
  unknown: 'text-skip border-skip/40 bg-skip/10',
};

export function StatusBadge({ status }: { status: GateStatus }) {
  return (
    <span
      data-testid="status-badge"
      data-status={status}
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs uppercase tracking-wide ${STATUS_STYLE[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function Panel({
  title,
  right,
  children,
  className = '',
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-console-border bg-console-panel ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-console-border px-4 py-3">
          <h2 className="text-sm font-semibold text-console-text">{title}</h2>
          {right}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold text-console-text">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-console-muted">{description}</p>
      </div>
      {actions}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-console-raised ${className}`} aria-hidden="true" />;
}

export function LoadingBlock({ label = 'Loading data from GitHub' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" aria-label={label} className="space-y-3">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="status" className="rounded border border-dashed border-console-border px-6 py-10 text-center">
      <p className="text-sm font-medium text-console-text">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-xl text-sm text-console-muted">{children}</div>}
    </div>
  );
}

function formatReset(date: Date | null): string {
  if (!date) return 'at an unknown time (GitHub did not send a reset header)';
  return `at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${date.toLocaleDateString()})`;
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const isRate = error instanceof RateLimitError;
  return (
    <div role="alert" className="rounded border border-fail/40 bg-fail/10 p-4">
      <p className="text-sm font-semibold text-fail">
        {isRate ? 'GitHub API rate limit reached' : 'Could not load pipeline data'}
      </p>
      <p className="mt-1 text-sm text-console-text">
        {isRate
          ? `Unauthenticated requests to GitHub are limited. The limit resets ${formatReset((error as RateLimitError).resetAt)}.`
          : error.message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded border border-console-border px-3 py-1 text-xs text-console-text hover:border-accent"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border border-console-border bg-console-panel p-4">
      <p className="text-xs uppercase tracking-wide text-console-muted">{label}</p>
      <div className="mt-1 text-lg font-semibold text-console-text">{value}</div>
      {sub && <div className="mt-1 text-xs text-console-muted">{sub}</div>}
    </div>
  );
}
