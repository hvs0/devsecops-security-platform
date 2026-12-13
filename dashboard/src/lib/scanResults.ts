// Scanner results as written by scripts/ci/normalize.py (schema scan-summary/v1).
// The files live in public/scan-results/ and are served as static assets. Nothing here
// calls a scanner: the dashboard only shows what a real scanner run produced and stored.

export const SCAN_SCHEMA = 'scan-summary/v1';

export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'unknown'] as const;
export type Severity = (typeof SEVERITIES)[number];
export type ScanCounts = Record<Severity, number>;

export type ScanOrigin = 'ci' | 'local';

export interface ScanFinding {
  id: string;
  severity: Severity;
  title: string;
  component: string;
  location: string | null;
  remediation: string | null;
}

export interface ScanSummary {
  schema: typeof SCAN_SCHEMA;
  scanner: string;
  scannerVersion: string;
  runId: number;
  origin: ScanOrigin;
  commit: string;
  target: string;
  generatedAt: string;
  status: 'passed' | 'failed';
  counts: ScanCounts;
  findings: ScanFinding[];
}

/** The summary files the dashboard looks for. A missing file means that scanner has no stored result. */
export const SCAN_RESULT_FILES: Array<{ file: string; label: string; gate: string }> = [
  { file: 'summary-gitleaks.json', label: 'gitleaks', gate: 'Gate 1' },
  { file: 'summary-bandit.json', label: 'bandit', gate: 'Gate 2' },
  { file: 'summary-pip-audit.json', label: 'pip-audit', gate: 'Gate 3' },
  { file: 'summary-checkov-helm.json', label: 'checkov (Helm chart)', gate: 'Gate 4' },
  { file: 'summary-checkov-terraform.json', label: 'checkov (Terraform)', gate: 'Gate 4' },
  { file: 'summary-trivy.json', label: 'trivy', gate: 'Gate 5' },
  { file: 'summary-semgrep.json', label: 'semgrep', gate: 'Gate 6' },
  { file: 'summary-conftest.json', label: 'conftest', gate: 'Gate 7' },
];

export type ScanResultState =
  | { status: 'loaded'; summary: ScanSummary }
  | { status: 'missing' }
  | { status: 'invalid'; message: string };

export interface ScanResultEntry {
  file: string;
  label: string;
  gate: string;
  state: ScanResultState;
}

export class ScanSchemaError extends Error {
  constructor(message: string) {
    super(`Scanner summary does not match ${SCAN_SCHEMA}: ${message}`);
    this.name = 'ScanSchemaError';
  }
}

type Json = unknown;
type Rec = Record<string, Json>;

function isRecord(value: Json): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function req(obj: Rec, key: string): Json {
  if (!(key in obj)) throw new ScanSchemaError(`missing field "${key}"`);
  return obj[key];
}

function reqStr(obj: Rec, key: string): string {
  const v = req(obj, key);
  if (typeof v !== 'string') throw new ScanSchemaError(`"${key}" is not a string`);
  return v;
}

function optStr(obj: Rec, key: string): string | null {
  const v = obj[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') throw new ScanSchemaError(`"${key}" is not a string or null`);
  return v;
}

function reqNonNegInt(obj: Rec, key: string): number {
  const v = req(obj, key);
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
    throw new ScanSchemaError(`"${key}" is not a non-negative integer`);
  }
  return v;
}

function parseCounts(raw: Json): ScanCounts {
  if (!isRecord(raw)) throw new ScanSchemaError('"counts" is not an object');
  const counts = {} as ScanCounts;
  for (const sev of SEVERITIES) counts[sev] = reqNonNegInt(raw, sev);
  return counts;
}

function parseFinding(raw: Json): ScanFinding {
  if (!isRecord(raw)) throw new ScanSchemaError('finding is not an object');
  const severity = reqStr(raw, 'severity');
  if (!(SEVERITIES as readonly string[]).includes(severity)) {
    throw new ScanSchemaError(`unknown severity "${severity}"`);
  }
  return {
    id: reqStr(raw, 'id'),
    severity: severity as Severity,
    title: reqStr(raw, 'title'),
    component: reqStr(raw, 'component'),
    location: optStr(raw, 'location'),
    remediation: optStr(raw, 'remediation'),
  };
}

/** Validates one parsed scan-summary/v1 document and returns it in camelCase. Throws ScanSchemaError. */
export function parseScanSummary(raw: Json): ScanSummary {
  if (!isRecord(raw)) throw new ScanSchemaError('document is not an object');
  const schema = reqStr(raw, 'schema');
  if (schema !== SCAN_SCHEMA) throw new ScanSchemaError(`schema is "${schema}"`);

  const origin = reqStr(raw, 'origin');
  if (origin !== 'ci' && origin !== 'local') throw new ScanSchemaError(`origin is "${origin}"`);

  const status = reqStr(raw, 'status');
  if (status !== 'passed' && status !== 'failed') throw new ScanSchemaError(`status is "${status}"`);

  const findingsRaw = req(raw, 'findings');
  if (!Array.isArray(findingsRaw)) throw new ScanSchemaError('"findings" is not an array');
  const counts = parseCounts(req(raw, 'counts'));
  const findings = findingsRaw.map(parseFinding);
  const total = SEVERITIES.reduce((n, s) => n + counts[s], 0);
  if (total !== findings.length) {
    throw new ScanSchemaError(`counts add up to ${total} but there are ${findings.length} findings`);
  }

  return {
    schema: SCAN_SCHEMA,
    scanner: reqStr(raw, 'scanner'),
    scannerVersion: reqStr(raw, 'scanner_version'),
    runId: reqNonNegInt(raw, 'run_id'),
    origin,
    commit: reqStr(raw, 'commit'),
    target: reqStr(raw, 'target'),
    generatedAt: reqStr(raw, 'generated_at'),
    status,
    counts,
    findings,
  };
}

/**
 * Fetches every summary file. A 404, or a response that is not JSON (static hosts often
 * answer a missing path with the app's index.html), counts as "missing": no stored result.
 * Network failures reject, so the page can show an error and a retry.
 */
export async function loadScanResults(
  fetcher: typeof fetch = fetch,
  baseUrl = '/',
): Promise<ScanResultEntry[]> {
  return Promise.all(
    SCAN_RESULT_FILES.map(async ({ file, label, gate }): Promise<ScanResultEntry> => {
      const res = await fetcher(`${baseUrl}scan-results/${file}`, { cache: 'no-cache' });
      const type = res.headers.get('content-type') ?? '';
      if (res.status === 404 || !res.ok || !type.includes('json')) {
        return { file, label, gate, state: { status: 'missing' } };
      }
      try {
        const summary = parseScanSummary(await res.json());
        return { file, label, gate, state: { status: 'loaded', summary } };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { file, label, gate, state: { status: 'invalid', message } };
      }
    }),
  );
}

/** Sum of counts across the loaded summaries, per severity. */
export function totalCounts(entries: ScanResultEntry[]): ScanCounts {
  const total = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as ScanCounts;
  for (const e of entries) {
    if (e.state.status !== 'loaded') continue;
    for (const s of SEVERITIES) total[s] += e.state.summary.counts[s];
  }
  return total;
}
