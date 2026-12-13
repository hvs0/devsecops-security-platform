import { PageHeader, Panel } from '../components/ui';
import { GATES, SECURITY_GATE_NAME } from '../lib/gates';

const REPRODUCE: Record<number, string[]> = {
  1: [
    '# from a folder that contains a checkout of hvs0/enterprise-gitops-platform',
    'docker run --rm -v "$PWD/enterprise-gitops-platform:/repo" zricethezav/gitleaks:v8.24.3 detect --source /repo --no-git --redact',
  ],
  2: [
    'pip install bandit==1.8.3',
    '# run from the root of enterprise-gitops-platform',
    'bandit -r services/orders-api/app -ll',
  ],
  3: [
    'pip install pip-audit==2.7.3',
    '# run from the root of enterprise-gitops-platform',
    'pip-audit -r services/orders-api/requirements.txt --progress-spinner off',
  ],
  4: [
    'pip install checkov==3.4.15',
    '# charts/orders-api is in enterprise-gitops-platform; terraform/ is in aws-infrastructure-automation',
    'checkov -d charts/orders-api --framework helm --quiet',
    'checkov -d ../aws-infrastructure-automation/terraform --framework terraform --quiet',
  ],
  5: [
    '# requires Docker; run from the root of enterprise-gitops-platform',
    'docker build -t orders-api:ci services/orders-api',
    'docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:0.65.0 image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 orders-api:ci',
  ],
};

export default function DocsPage() {
  return (
    <>
      <PageHeader
        title="Docs"
        description="What each gate checks, when it fails, and how to run the same scan on your machine. The commands match the workflow file."
      />

      <div className="space-y-6">
        {GATES.map((g) => (
          <Panel key={g.number} title={`Gate ${g.number} · ${g.title} (${g.tool})`}>
            <dl className="grid gap-3 text-sm md:grid-cols-[140px_1fr]">
              <dt className="text-console-muted">Checks</dt>
              <dd>{g.checks}</dd>
              <dt className="text-console-muted">Fails when</dt>
              <dd>{g.rule}</dd>
              <dt className="text-console-muted">Scans</dt>
              <dd className="font-mono text-xs">{g.scans}</dd>
            </dl>
            <p className="mb-2 mt-4 text-xs uppercase tracking-wide text-console-muted">Reproduce locally</p>
            <pre className="overflow-x-auto rounded border border-console-border bg-console-bg p-3 font-mono text-xs leading-relaxed text-console-text">
              {REPRODUCE[g.number].join('\n')}
            </pre>
          </Panel>
        ))}

        <Panel title={SECURITY_GATE_NAME}>
          <p className="text-sm">
            The workflow's last job runs after gates 1 to 5 and fails unless every one of them reported success. There is
            nothing to reproduce locally for it: run the five commands above.
          </p>
        </Panel>

        <Panel title="Workflow and triggers">
          <p className="text-sm">
            Defined in <span className="font-mono text-xs">.github/workflows/devsecops.yml</span>. It runs on pushes to
            main, on pull requests, and on manual dispatch. Each gate checks out the target repo(s) at their default
            branch, so a run reflects the current state of those repos, not of this one.
          </p>
        </Panel>
      </div>
    </>
  );
}
