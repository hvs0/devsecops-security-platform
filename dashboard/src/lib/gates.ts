import type { WorkflowJob } from './github';

export type GateStatus = 'pass' | 'fail' | 'skipped' | 'cancelled' | 'running' | 'queued' | 'unknown';

/**
 * Maps a GitHub job (status + conclusion) to a gate status.
 * Only completed jobs with success are "pass"; anything else that finished is a fail or
 * a visible non-pass state, never silently treated as green.
 */
export function mapJobStatus(status: string, conclusion: string | null): GateStatus {
  if (status === 'in_progress') return 'running';
  if (status === 'queued' || status === 'waiting' || status === 'pending' || status === 'requested') {
    return 'queued';
  }
  if (status !== 'completed') return 'unknown';

  switch (conclusion) {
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

export const STATUS_LABEL: Record<GateStatus, string> = {
  pass: 'Pass',
  fail: 'Fail',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
  running: 'Running',
  queued: 'Queued',
  unknown: 'Unknown',
};

export interface GateDefinition {
  number: number;
  tool: string;
  title: string;
  /** What the gate checks, in one line. */
  checks: string;
  /** Pass/fail rule as implemented in the workflow. */
  rule: string;
  /** Whether the workflow definition in this repo writes SARIF/JSON for this gate and uploads it as an artifact. */
  publishesFindings: boolean;
  /** Repo(s) the gate scans, as named in the workflow. */
  scans: string;
}

export const GATES: GateDefinition[] = [
  {
    number: 1,
    tool: 'gitleaks',
    title: 'Secret scanning',
    checks: 'Hard-coded secrets, tokens and keys in the files of the GitOps target repo.',
    rule: 'Any detected secret fails the job (gitleaks exit code 1).',
    publishesFindings: true,
    scans: 'hvs0/enterprise-gitops-platform',
  },
  {
    number: 2,
    tool: 'bandit',
    title: 'Python SAST',
    checks: 'Common Python security issues in the orders-api application code.',
    rule: 'Fails on medium-or-higher severity findings (bandit -ll).',
    publishesFindings: true,
    scans: 'enterprise-gitops-platform: services/orders-api/app',
  },
  {
    number: 3,
    tool: 'pip-audit',
    title: 'Dependency vulnerabilities',
    checks: 'Known CVEs in the pinned Python requirements of orders-api.',
    rule: 'Fails if any requirement has a known vulnerability.',
    publishesFindings: true,
    scans: 'enterprise-gitops-platform: services/orders-api/requirements.txt',
  },
  {
    number: 4,
    tool: 'checkov',
    title: 'IaC policy',
    checks: 'Misconfigurations in the Helm chart and the Terraform code.',
    rule: 'Fails on any failed checkov policy in either scan.',
    publishesFindings: true,
    scans: 'enterprise-gitops-platform: charts/orders-api (Helm); aws-infrastructure-automation: terraform (Terraform)',
  },
  {
    number: 5,
    tool: 'trivy',
    title: 'Container image scan',
    checks: 'OS and library vulnerabilities in the orders-api image built in the job.',
    rule: 'Fails on HIGH or CRITICAL vulnerabilities that have a fix (--ignore-unfixed).',
    publishesFindings: true,
    scans: 'enterprise-gitops-platform: services/orders-api (built image)',
  },
];

export const SECURITY_GATE_NAME = 'Security gate';

const GATE_JOB_PATTERN = /^Gate (\d+) /;

export interface GateResult {
  definition: GateDefinition;
  job: WorkflowJob | null;
  status: GateStatus;
}

export interface GateSummary {
  gates: GateResult[];
  securityGate: { job: WorkflowJob | null; status: GateStatus };
}

/** Finds the job for each gate by its "Gate N - ..." name. A gate with no job is "unknown". */
export function summarizeGates(jobs: WorkflowJob[]): GateSummary {
  const byNumber = new Map<number, WorkflowJob>();
  let securityJob: WorkflowJob | null = null;

  for (const job of jobs) {
    const match = GATE_JOB_PATTERN.exec(job.name);
    if (match) {
      byNumber.set(Number(match[1]), job);
    } else if (job.name.startsWith(SECURITY_GATE_NAME)) {
      securityJob = job;
    }
  }

  const gates = GATES.map((definition): GateResult => {
    const job = byNumber.get(definition.number) ?? null;
    return {
      definition,
      job,
      status: job ? mapJobStatus(job.status, job.conclusion) : 'unknown',
    };
  });

  return {
    gates,
    securityGate: {
      job: securityJob,
      status: securityJob ? mapJobStatus(securityJob.status, securityJob.conclusion) : 'unknown',
    },
  };
}

/** Overall verdict for the run: pass only when every gate and the security gate passed. */
export function overallStatus(summary: GateSummary): GateStatus {
  const all = [...summary.gates.map((g) => g.status), summary.securityGate.status];
  if (all.some((s) => s === 'fail')) return 'fail';
  if (all.some((s) => s === 'running' || s === 'queued')) return 'running';
  if (all.every((s) => s === 'pass')) return 'pass';
  return 'unknown';
}

/**
 * Verdict for the run header. Uses the gate jobs when the API returned them; otherwise
 * falls back to the run's own status and conclusion (e.g. a run with no jobs yet).
 */
export function runVerdict(
  run: { status: string; conclusion: string | null },
  summary: GateSummary,
): GateStatus {
  const hasJobs = summary.gates.some((g) => g.job !== null) || summary.securityGate.job !== null;
  if (hasJobs) return overallStatus(summary);
  return mapJobStatus(run.status, run.conclusion);
}
