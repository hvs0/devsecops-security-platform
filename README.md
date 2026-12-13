# DevSecOps Security Platform

## Hosted dashboard

- **Results dashboard:** https://devsecops-dashboard.vercel.app (HTTP 200 on 14 Dec 2026). Read-only view of the gate results.

## What it does

A GitHub Actions pipeline with five security gates (secrets, Python SAST, dependency audit, IaC policy, container image scan) and an aggregate gate that fails if any gate fails. It scans the AWS infrastructure and enterprise GitOps repositories. The dashboard shows the results.

## Technologies

GitHub Actions, gitleaks, Bandit, pip-audit, Checkov, Trivy, Python, React, TypeScript, Vite, Tailwind CSS, Recharts, Vitest, Playwright.


A GitHub Actions pipeline with five security gates and a security gate that aggregates them, plus a read-only dashboard for the results.

**Dashboard:** https://devsecops-dashboard.vercel.app

## Gates

| Gate | Tool | Scans | Fails when |
| --- | --- | --- | --- |
| 1 | gitleaks 8.24.3 | secrets in `enterprise-gitops-platform` | any secret is detected |
| 2 | bandit 1.8.3 | Python SAST on `orders-api/app` | medium or higher severity |
| 3 | pip-audit 2.7.3 | `orders-api/requirements.txt` | known vulnerable dependency |
| 4 | checkov 3.4.15 | Helm chart and Terraform | any failed policy |
| 5 | trivy 0.65.0 | `orders-api` container image | HIGH or CRITICAL with a fix |
| - | security gate | all of the above | any gate is not `success` |

The workflow is `.github/workflows/devsecops.yml`. The dashboard's Docs page lists the exact local commands for each gate.

The gates publish pass/fail only. No SARIF or JSON results are uploaded yet, so the dashboard's Scanner findings page reports that no machine-readable findings have been published.

## Dashboard

A React, TypeScript, Vite and Tailwind app in `dashboard/`. It calls the public GitHub REST API from the browser without a token, so it is limited to GitHub's unauthenticated rate limit (60 requests per hour per IP). When that limit is hit, the page shows the reset time.

| Page | Data |
| --- | --- |
| Overview | latest run, branch, duration, each gate's job status |
| Pipeline history | last 20 runs, branch and conclusion filters, conclusion chart |
| Gates | one card per gate with its job status and log link |
| Scanner findings | artifacts of the latest run (none published yet) |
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
