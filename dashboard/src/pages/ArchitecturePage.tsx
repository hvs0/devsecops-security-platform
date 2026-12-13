import { PageHeader, Panel } from '../components/ui';

// Diagram geometry. Edges follow the scan targets named in .github/workflows/devsecops.yml.
const GATE_Y = [40, 120, 200, 280, 360];
const GATE_H = 56;
const GATES = [
  { n: 1, label: 'Gate 1 · gitleaks', sub: 'secret scanning' },
  { n: 2, label: 'Gate 2 · bandit', sub: 'Python SAST (-ll)' },
  { n: 3, label: 'Gate 3 · pip-audit', sub: 'dependency CVEs' },
  { n: 4, label: 'Gate 4 · checkov', sub: 'Helm + Terraform IaC' },
  { n: 5, label: 'Gate 5 · trivy', sub: 'container image scan' },
];

export default function ArchitecturePage() {
  return (
    <>
      <PageHeader
        title="Architecture"
        description="How the pipeline is wired. Each gate runs a real scanner against a target repo. The security gate passes only when every gate succeeds, and the run verdict is what this dashboard reads."
      />

      <Panel className="overflow-x-auto p-2">
        <svg
          role="img"
          aria-labelledby="arch-title arch-desc"
          viewBox="0 0 900 470"
          className="mx-auto block min-w-[760px] text-console-text"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          <title id="arch-title">DevSecOps gate flow</title>
          <desc id="arch-desc">
            Two target repositories feed five scanner gates. All five gates feed the security gate, which feeds the GitHub
            Actions run verdict that this dashboard reads.
          </desc>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#7d8a9a" />
            </marker>
            <marker id="arrow-accent" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#4fb3bf" />
            </marker>
          </defs>

          {/* Target repos */}
          <g>
            <rect x="20" y="130" width="200" height="74" rx="6" fill="#111820" stroke="#1f2a37" strokeWidth="1.5" />
            <text x="120" y="158" textAnchor="middle" fontSize="13" fontWeight="600" fill="#d6dee8">
              enterprise-gitops-platform
            </text>
            <text x="120" y="180" textAnchor="middle" fontSize="11" fill="#7d8a9a">
              app code, Helm chart, image
            </text>

            <rect x="20" y="340" width="200" height="74" rx="6" fill="#111820" stroke="#1f2a37" strokeWidth="1.5" />
            <text x="120" y="368" textAnchor="middle" fontSize="13" fontWeight="600" fill="#d6dee8">
              aws-infrastructure-automation
            </text>
            <text x="120" y="390" textAnchor="middle" fontSize="11" fill="#7d8a9a">
              Terraform
            </text>
          </g>

          {/* Edges: gitops repo to gates 1-5 */}
          {GATE_Y.map((y) => (
            <line
              key={`gitops-${y}`}
              x1="220"
              y1="167"
              x2="338"
              y2={y + GATE_H / 2}
              stroke="#2b6b73"
              strokeWidth="1.25"
              markerEnd="url(#arrow-accent)"
            />
          ))}
          {/* Edge: aws repo to gate 4 */}
          <line x1="220" y1="377" x2="338" y2={GATE_Y[3] + GATE_H / 2} stroke="#2b6b73" strokeWidth="1.25" markerEnd="url(#arrow-accent)" />

          {/* Gates */}
          {GATES.map((g, i) => (
            <g key={g.n} data-gate={g.n}>
              <rect
                x="340"
                y={GATE_Y[i]}
                width="230"
                height={GATE_H}
                rx="6"
                fill="#161e28"
                stroke="#4fb3bf"
                strokeOpacity="0.35"
                strokeWidth="1.5"
              />
              <text x="355" y={GATE_Y[i] + 24} fontSize="13" fontWeight="600" fill="#d6dee8">
                {g.label}
              </text>
              <text x="355" y={GATE_Y[i] + 43} fontSize="11" fill="#7d8a9a">
                {g.sub}
              </text>
              {/* Edge to security gate */}
              <line
                x1="570"
                y1={GATE_Y[i] + GATE_H / 2}
                x2="648"
                y2={230 + (i - 2) * 12}
                stroke="#7d8a9a"
                strokeWidth="1.25"
                markerEnd="url(#arrow)"
              />
            </g>
          ))}

          {/* Security gate */}
          <rect x="650" y="190" width="200" height="80" rx="6" fill="#0b0f14" stroke="#4fb3bf" strokeWidth="2" />
          <text x="750" y="220" textAnchor="middle" fontSize="13" fontWeight="600" fill="#d6dee8">
            Security gate
          </text>
          <text x="750" y="240" textAnchor="middle" fontSize="11" fill="#7d8a9a">
            passes only if all 5 succeed
          </text>

          {/* Run verdict */}
          <line x1="750" y1="270" x2="750" y2="318" stroke="#7d8a9a" strokeWidth="1.25" markerEnd="url(#arrow)" />
          <rect x="650" y="320" width="200" height="56" rx="6" fill="#111820" stroke="#1f2a37" strokeWidth="1.5" />
          <text x="750" y="344" textAnchor="middle" fontSize="13" fontWeight="600" fill="#d6dee8">
            GitHub Actions run
          </text>
          <text x="750" y="362" textAnchor="middle" fontSize="11" fill="#7d8a9a">
            conclusion + job results
          </text>

          {/* Dashboard reads the API */}
          <line x1="650" y1="348" x2="520" y2="420" stroke="#4fb3bf" strokeWidth="1.25" strokeDasharray="4 4" markerEnd="url(#arrow-accent)" />
          <rect x="300" y="404" width="220" height="50" rx="6" fill="#0b0f14" stroke="#4fb3bf" strokeDasharray="4 3" strokeWidth="1.25" />
          <text x="410" y="427" textAnchor="middle" fontSize="13" fontWeight="600" fill="#d6dee8">
            This dashboard
          </text>
          <text x="410" y="444" textAnchor="middle" fontSize="11" fill="#7d8a9a">
            reads runs and jobs via the public API
          </text>
        </svg>
      </Panel>

      <div className="mt-6 grid gap-4 text-sm text-console-muted md:grid-cols-2">
        <p>
          Solid arrows show what each gate scans. Gate 4 is the only gate that reads both repos: the Helm chart from the
          GitOps repo and the Terraform code from the AWS repo. Gate 5 builds the orders-api image from the GitOps repo
          before scanning it.
        </p>
        <p>
          The dashed box is this dashboard. It runs in your browser and calls the GitHub REST API without a token. It
          does not write to or control the pipeline.
        </p>
      </div>
    </>
  );
}
