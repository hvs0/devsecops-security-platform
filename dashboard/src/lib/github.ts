// Read-only access to the public GitHub REST API for the pipeline repo.
// No token is used or needed: unauthenticated calls are limited to 60 per hour per IP,
// so responses are cached briefly and rate-limit responses are surfaced as a dedicated error.

export const REPO_OWNER = 'hvs0';
export const REPO_NAME = 'devsecops-security-platform';
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const API_BASE = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;

const CACHE_TTL_MS = 60_000;

export interface WorkflowRun {
  id: number;
  runNumber: number;
  name: string;
  displayTitle: string;
  event: string;
  status: string;
  conclusion: string | null;
  headBranch: string;
  headSha: string;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
  runStartedAt: string | null;
}

export interface WorkflowJob {
  id: number;
  runId: number;
  name: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface WorkflowArtifact {
  id: number;
  name: string;
  sizeInBytes: number;
  expired: boolean;
  createdAt: string | null;
}

/** Thrown when GitHub answers with a rate-limit response (403/429 with no remaining quota). */
export class RateLimitError extends Error {
  readonly resetAt: Date | null;
  constructor(resetAt: Date | null) {
    super('GitHub API rate limit reached for this browser.');
    this.name = 'RateLimitError';
    this.resetAt = resetAt;
  }
}

/** Thrown when a response does not match the shape the dashboard expects. */
export class SchemaError extends Error {
  constructor(message: string) {
    super(`Unexpected GitHub API response: ${message}`);
    this.name = 'SchemaError';
  }
}

/** Thrown for any other non-2xx response or network failure. */
export class ApiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type Json = unknown;
type Rec = Record<string, Json>;

function isRecord(value: Json): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(obj: Rec, key: string, where: string): string {
  const v = obj[key];
  if (typeof v !== 'string') throw new SchemaError(`${where}.${key} is not a string`);
  return v;
}

function optStr(obj: Rec, key: string, where: string): string | null {
  const v = obj[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') throw new SchemaError(`${where}.${key} is not a string or null`);
  return v;
}

function num(obj: Rec, key: string, where: string): number {
  const v = obj[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new SchemaError(`${where}.${key} is not a number`);
  return v;
}

function bool(obj: Rec, key: string, where: string): boolean {
  const v = obj[key];
  if (typeof v !== 'boolean') throw new SchemaError(`${where}.${key} is not a boolean`);
  return v;
}

function arr(obj: Json, key: string): Json[] {
  if (!isRecord(obj)) throw new SchemaError('response body is not an object');
  const v = obj[key];
  if (!Array.isArray(v)) throw new SchemaError(`${key} is not an array`);
  return v;
}

export function parseRun(raw: Json): WorkflowRun {
  if (!isRecord(raw)) throw new SchemaError('run is not an object');
  const w = 'run';
  return {
    id: num(raw, 'id', w),
    runNumber: num(raw, 'run_number', w),
    name: str(raw, 'name', w),
    displayTitle: optStr(raw, 'display_title', w) ?? '',
    event: str(raw, 'event', w),
    status: str(raw, 'status', w),
    conclusion: optStr(raw, 'conclusion', w),
    headBranch: optStr(raw, 'head_branch', w) ?? '',
    headSha: str(raw, 'head_sha', w),
    htmlUrl: str(raw, 'html_url', w),
    createdAt: str(raw, 'created_at', w),
    updatedAt: str(raw, 'updated_at', w),
    runStartedAt: optStr(raw, 'run_started_at', w),
  };
}

export function parseJob(raw: Json): WorkflowJob {
  if (!isRecord(raw)) throw new SchemaError('job is not an object');
  const w = 'job';
  return {
    id: num(raw, 'id', w),
    runId: num(raw, 'run_id', w),
    name: str(raw, 'name', w),
    status: str(raw, 'status', w),
    conclusion: optStr(raw, 'conclusion', w),
    htmlUrl: str(raw, 'html_url', w),
    startedAt: optStr(raw, 'started_at', w),
    completedAt: optStr(raw, 'completed_at', w),
  };
}

export function parseArtifact(raw: Json): WorkflowArtifact {
  if (!isRecord(raw)) throw new SchemaError('artifact is not an object');
  const w = 'artifact';
  return {
    id: num(raw, 'id', w),
    name: str(raw, 'name', w),
    sizeInBytes: num(raw, 'size_in_bytes', w),
    expired: bool(raw, 'expired', w),
    createdAt: optStr(raw, 'created_at', w),
  };
}

/** Parses the three list endpoints. Exported for tests. */
export function parseRunList(body: Json): WorkflowRun[] {
  return arr(body, 'workflow_runs').map(parseRun);
}
export function parseJobList(body: Json): WorkflowJob[] {
  return arr(body, 'jobs').map(parseJob);
}
export function parseArtifactList(body: Json): WorkflowArtifact[] {
  return arr(body, 'artifacts').map(parseArtifact);
}

interface CacheEntry {
  at: number;
  promise: Promise<Json>;
}
const cache = new Map<string, CacheEntry>();

/** Clears the in-memory response cache. Used by tests and the retry button. */
export function clearApiCache(): void {
  cache.clear();
}

function rateLimitReset(headers: Headers): Date | null {
  const raw = headers.get('x-ratelimit-reset');
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) ? new Date(seconds * 1000) : null;
}

/** Fetches JSON from the GitHub API. No credentials are sent. */
export async function fetchGitHubJson(url: string): Promise<Json> {
  const now = Date.now();
  const hit = cache.get(url);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.promise;

  const promise = (async () => {
    let res: Response;
    try {
      res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
    } catch (err) {
      throw new ApiError(`Network request to GitHub failed: ${(err as Error).message}`, null);
    }

    const remaining = res.headers.get('x-ratelimit-remaining');
    const limited =
      ((res.status === 403 || res.status === 429) && remaining === '0') || res.status === 429;
    if (limited) throw new RateLimitError(rateLimitReset(res.headers));

    if (!res.ok) throw new ApiError(`GitHub API returned HTTP ${res.status} for ${url}`, res.status);

    try {
      return (await res.json()) as Json;
    } catch {
      throw new SchemaError('body is not valid JSON');
    }
  })();

  cache.set(url, { at: now, promise });
  // Do not keep failed requests cached, so a retry hits the network again.
  promise.catch(() => {
    if (cache.get(url)?.promise === promise) cache.delete(url);
  });
  return promise;
}

export async function listRuns(perPage = 20): Promise<WorkflowRun[]> {
  const body = await fetchGitHubJson(`${API_BASE}/actions/runs?per_page=${perPage}`);
  return parseRunList(body);
}

export async function listRunJobs(runId: number): Promise<WorkflowJob[]> {
  const body = await fetchGitHubJson(`${API_BASE}/actions/runs/${runId}/jobs?per_page=100`);
  return parseJobList(body);
}

export async function listRunArtifacts(runId: number): Promise<WorkflowArtifact[]> {
  const body = await fetchGitHubJson(`${API_BASE}/actions/runs/${runId}/artifacts?per_page=100`);
  return parseArtifactList(body);
}
