import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { REPO_URL } from '../lib/github';

const NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/pipeline', label: 'Pipeline history' },
  { to: '/gates', label: 'Gates' },
  { to: '/findings', label: 'Scanner findings' },
  { to: '/architecture', label: 'Architecture' },
  { to: '/docs', label: 'Docs' },
];

export default function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `rounded px-3 py-2 text-sm transition-colors ${
              isActive
                ? 'bg-console-raised text-console-text shadow-[inset_2px_0_0_0_#4fb3bf]'
                : 'text-console-muted hover:bg-console-raised hover:text-console-text'
            }`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-console-bg text-console-text">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-console-border bg-console-panel px-4 py-3 lg:hidden">
        <span className="font-mono text-sm font-semibold">devsecops</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((o) => !o)}
          className="rounded border border-console-border px-3 py-1 text-xs text-console-text"
        >
          {open ? 'Close' : 'Menu'}
        </button>
      </header>

      {open && (
        <div id="mobile-nav" className="border-b border-console-border bg-console-panel p-3 lg:hidden">
          {nav}
        </div>
      )}

      <div className="mx-auto flex max-w-[1400px]">
        {/* Sidebar (desktop) */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-console-border bg-console-panel px-4 py-6 lg:flex">
          <div className="mb-8 px-3">
            <p className="font-mono text-sm font-semibold tracking-tight">devsecops</p>
            <p className="text-xs text-console-muted">security posture</p>
          </div>
          {nav}
          <div className="mt-auto space-y-2 px-3 text-xs text-console-muted">
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="block hover:text-console-text">
              Source repository
            </a>
            <p>Data: GitHub public REST API, read in your browser.</p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
