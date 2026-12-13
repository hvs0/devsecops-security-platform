import { describe, expect, it, vi } from 'vitest';
import {
  SCAN_RESULT_FILES,
  ScanSchemaError,
  loadScanResults,
  parseScanSummary,
  totalCounts,
  type ScanResultEntry,
} from './scanResults';
import { scanSummaryFixture } from '../test/fixtures';

describe('parseScanSummary', () => {
  it('converts a valid scan-summary/v1 document to camelCase', () => {
    const s = parseScanSummary(scanSummaryFixture());
    expect(s.scannerVersion).toBe('8.24.3');
    expect(s.runId).toBe(0);
    expect(s.origin).toBe('local');
    expect(s.counts.high).toBe(1);
    expect(s.findings[0].location).toBe('config.env:1');
  });

  it('rejects a document with the wrong schema', () => {
    expect(() => parseScanSummary(scanSummaryFixture({ schema: 'scan-summary/v2' }))).toThrow(ScanSchemaError);
  });

  it('rejects counts that do not add up to the findings', () => {
    const doc = scanSummaryFixture();
    doc.counts.high = 3;
    expect(() => parseScanSummary(doc)).toThrow(/counts add up to 3/);
  });

  it('rejects an unknown severity and an unknown origin', () => {
    const doc = scanSummaryFixture();
    (doc.findings[0] as { severity: string }).severity = 'severe';
    expect(() => parseScanSummary(doc)).toThrow(/unknown severity/);
    expect(() => parseScanSummary(scanSummaryFixture({ origin: 'laptop' }))).toThrow(/origin is/);
  });

  it('rejects a non-object body', () => {
    expect(() => parseScanSummary([])).toThrow(ScanSchemaError);
    expect(() => parseScanSummary(null)).toThrow(ScanSchemaError);
  });
});

function response(body: unknown, init: { status?: number; type?: string } = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return new Response(text, {
    status: init.status ?? 200,
    headers: { 'Content-Type': init.type ?? 'application/json' },
  });
}

describe('loadScanResults', () => {
  it('reports a missing file for a 404 and for a static host that answers with HTML', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('summary-bandit.json')) return response('not found', { status: 404, type: 'text/plain' });
      return response('<!doctype html><html></html>', { type: 'text/html' });
    }) as unknown as typeof fetch;
    const entries = await loadScanResults(fetcher, '/');
    expect(entries).toHaveLength(SCAN_RESULT_FILES.length);
    expect(entries.every((e) => e.state.status === 'missing')).toBe(true);
    expect(fetcher).toHaveBeenCalledWith('/scan-results/summary-bandit.json', expect.anything());
  });

  it('parses a stored summary and reports an invalid one without throwing for the whole page', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('summary-gitleaks.json')) return response(scanSummaryFixture());
      if (url.endsWith('summary-bandit.json')) return response({ schema: 'nope' });
      return response('', { status: 404, type: 'text/plain' });
    }) as unknown as typeof fetch;
    const entries = await loadScanResults(fetcher, '/');
    const byFile = Object.fromEntries(entries.map((e) => [e.file, e.state]));
    expect(byFile['summary-gitleaks.json'].status).toBe('loaded');
    expect(byFile['summary-bandit.json'].status).toBe('invalid');
    expect(byFile['summary-trivy.json'].status).toBe('missing');
  });

  it('rejects when the network fails, so the page can show an error', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(loadScanResults(fetcher, '/')).rejects.toThrow('Failed to fetch');
  });
});

describe('totalCounts', () => {
  it('sums loaded summaries only', () => {
    const entries: ScanResultEntry[] = [
      { file: 'a', label: 'a', gate: 'Gate 1', state: { status: 'loaded', summary: parseScanSummary(scanSummaryFixture()) } },
      { file: 'b', label: 'b', gate: 'Gate 2', state: { status: 'missing' } },
      { file: 'c', label: 'c', gate: 'Gate 3', state: { status: 'loaded', summary: parseScanSummary(scanSummaryFixture()) } },
    ];
    expect(totalCounts(entries).high).toBe(2);
    expect(totalCounts(entries).critical).toBe(0);
  });
});
