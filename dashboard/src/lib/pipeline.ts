import { listRunArtifacts, listRunJobs, listRuns, type WorkflowArtifact, type WorkflowJob, type WorkflowRun } from './github';

export interface LatestRun {
  run: WorkflowRun | null;
  jobs: WorkflowJob[];
}

/** The most recent run and its jobs. Two API calls, or zero when the repo has no runs. */
export async function loadLatestRun(): Promise<LatestRun> {
  const runs = await listRuns(1);
  const run = runs[0] ?? null;
  if (!run) return { run: null, jobs: [] };
  const jobs = await listRunJobs(run.id);
  return { run, jobs };
}

export interface FindingsData {
  run: WorkflowRun | null;
  artifacts: WorkflowArtifact[];
}

/** Latest run and the artifacts it published. Artifacts are the only place machine-readable output could live. */
export async function loadFindings(): Promise<FindingsData> {
  const runs = await listRuns(1);
  const run = runs[0] ?? null;
  if (!run) return { run: null, artifacts: [] };
  const artifacts = await listRunArtifacts(run.id);
  return { run, artifacts };
}
