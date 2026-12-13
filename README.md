# DevSecOps Security Platform

A GitHub Actions pipeline with security gates that scan two other repos and an aggregate gate that fails if any of them fails, plus a read-only dashboard for the results.

**Dashboard:** https://devsecops-dashboard.vercel.app

## Gates

| Gate | Tool | Scans | Fails when |
| --- | --- | --- | --- |
| 1 | gitleaks 8.24.3 | secrets in `enterprise-gitops-platform` | any secret is detected |
| 2 | bandit 1.8.3 | Python SAST on `orders-api/app` | medium or higher severity |
| 3 | pip-audit 2.7.3 | `orders-api/requirements.txt` | known vulnerable dependency |
| 4 | checkov 3.4.15 | Helm chart and Terraform | any failed policy |
| 5 | trivy 0.65.0 | `orders-api` container image | HIGH or CRITICAL with a fix |
| 6 | semgrep 1.189.0 | Python SAST on `orders-api` (p/python, p/owasp-top-ten) | any ERROR-severity finding |
| 7 | conftest 0.71.1 + helm v4.3.3 | OPA policies on the rendered orders-api chart | any failed deny rule |
| - | security gate | all of the above | any gate is not `success` |

The workflow is `.github/workflows/devsecops.yml`. The dashboard's Docs page lists the exact local commands for each gate.

The workflow on `feature/completion-audit` writes each scanner's native report (JSON or SARIF) and a normalized `scan-summary/v1` file, and uploads them as `scan-<scanner>-<run_id>` artifacts, even when a gate fails. The aggregate gate runs `scripts/ci/gate.py`, which fails unless every gate job succeeded. That branch is not on `main` yet: pushing workflow changes needs the `workflow` token scope.

Which scanner runs are real, with their exact commands and exit codes, is recorded in `docs/SECURITY-RUNS.md`. Trivy and Semgrep were not run locally.

## Dashboard

A React, TypeScript, Vite and Tailwind app in `dashboard/`. It calls the public GitHub REST API from the browser without a token, so it is limited to GitHub's unauthenticated rate limit (60 requests per hour per IP). When that limit is hit, the page shows the reset time.

| Page | Data |
| --- | --- |
| Overview | latest run, branch, duration, each gate's job status |
| Pipeline history | last 20 runs, branch and conclusion filters, conclusion chart |
| Gates | one card per gate with its job status and log link |
| Scanner findings | stored `scan-summary/v1` results from `public/scan-results/` (local runs, see `docs/SECURITY-RUNS.md`) and the latest run's artifact names |
| Architecture | SVG of the gate flow |
| Docs | what each gate checks and how to reproduce it |

![Overview, desktop](docs/screenshots/overview-desktop.png)
![Pipeline history, desktop](docs/screenshots/pipeline-desktop.png)
![Gates, desktop](docs/screenshots/gates-desktop.png)
![Overview, mobile 390px](docs/screenshots/overview-mobile-390.png)

### Develop and test

```bash
cd dashboard
npm install
npm run dev          # local server
npm test             # Vitest + Testing Library (unit and component tests, mocked fetch)
npm run build        # typecheck and production build
npx playwright install chromium
DASHBOARD_URL=https://devsecops-dashboard.vercel.app npm run e2e
```

The end-to-end test loads the Overview, compares the gate cards to the live API, applies a branch filter on the Pipeline page, and fails on any console error.
