# Security gate: what was run, how, and what it found

This file records scanner runs made by hand on a Windows machine, with the commands and
the exit codes. Nothing here is a CI result. The workflow's own runs are the only CI
evidence, and they are listed at the end.

## Scope and status

| Item | Status |
| --- | --- |
| Workflow file on `main` | Original version. Pass/fail only, no machine-readable output. |
| Workflow file on `feature/completion-audit` | Adds JSON/SARIF output and uploads `scan-<scanner>-<run_id>` artifacts, `semgrep`, `conftest` and `sbom` jobs, and an aggregate gate that calls `scripts/ci/gate.py`. **Not pushed.** The `gh` token has no `workflow` scope, so GitHub rejects pushes that change `.github/workflows/`. |
| Workflow CI runs read from GitHub | Run `49136332377` on `main` (commit `4f3249d`, 2026-12-13 16:47Z): conclusion `success`, all five gate jobs and the security gate `success`. See "CI evidence" below. |
| Trivy 0.65.0 (gate 5) | **Not run locally.** Needs Docker to build and scan the image. Docker is not installed here, and the Windows binary for v0.65.0 is not published (the tag exists, the release has no assets, the download URL returns 404). CI gate 5 passed in run `49136332377`. |
| Semgrep 1.189.0 (gate 6) | **Not run.** No Windows build was attempted. |
| Syft (SBOM job) | **Not run.** Informational only, not gated. |

## Tools and provenance

Versions match the pins in the workflow. Binaries were downloaded from the upstream
release and checked against the published SHA-256 before use.

| Tool | Version | How it was obtained | SHA-256 of download |
| --- | --- | --- | --- |
| gitleaks | 8.24.3 | GitHub release `gitleaks_8.24.3_windows_x64.zip` (the workflow uses the Docker image instead) | `3f1a3557...6dcd2` (matches `gitleaks_8.24.3_checksums.txt`) |
| bandit | 1.8.3 | `pip install bandit==1.8.3` in its own venv | n/a |
| pip-audit | 2.7.3 | `pip install pip-audit==2.7.3` in its own venv | n/a |
| checkov | 3.4.15 | `pip install checkov==3.4.15` in its own venv (it conflicts with pip-audit in one venv) | n/a |
| conftest | 0.71.1 | GitHub release `conftest_0.71.1_Windows_x86_64.zip` | `34d62333...b922a` (matches release `checksums.txt`) |
| helm | v4.3.3 | `https://get.helm.sh/helm-v4.3.3-windows-amd64.zip` | `ba71dfd7...8d18` (matches the `.sha256sum` file) |

The helm version on this machine before this session was v3.18.6, which is not the
pinned version, so it was not used.

## Inputs

Targets are the two repos the workflow scans, cloned read-only (`git clone --depth 1`)
into a scratch directory outside this repo:

| Repo | Commit | Used for |
| --- | --- | --- |
| `hvs0/enterprise-gitops-platform` | `d3ebe7eea78cf71579c0484a136b53bac9408a2e` | gitleaks, bandit, pip-audit, checkov (Helm), conftest |
| `hvs0/aws-infrastructure-automation` | `07d0061c560c35a2c5dcd1a8a71569bcf26ccb37` | checkov (Terraform) |

This repo (`devsecops-security-platform`) was also scanned with gitleaks as a self-check.

## Runs

Commands are run from the scratch directory with the target repos as relative paths, the
same way the workflow runs them. Output paths are shown relative to the run folder.

### Gate 1: gitleaks 8.24.3

```
gitleaks detect --source enterprise-gitops-platform --no-git --redact \
  --report-format json --report-path gitleaks-target.json
```

- enterprise-gitops-platform: exit **0**, "scanned ~48.64 KB", "no leaks found".
- this repo (`devsecops-security-platform`, self-check): exit **0**, "no leaks found".
- deliberate failure, in a temp folder holding one line `aws_access_key_id = AKIA...` (a
  made-up key that matches the AWS pattern): exit **1**, one `aws-access-token` leak at
  `config.env:1`. The report has `"Secret": "REDACTED"`.

### Gate 2: bandit 1.8.3

```
bandit -r enterprise-gitops-platform/services/orders-api/app -ll -f json -o bandit.json
```

- enterprise-gitops-platform: exit **0**, 118 lines of code, **0** results. With all
  severity levels (no `-ll`), also 0 results.
- deliberate failure, `subprocess.call("ls " + cmd, shell=True)` in a temp file: exit **1**,
  one `B602` finding, severity HIGH.

### Gate 3: pip-audit 2.7.3

```
pip-audit -r enterprise-gitops-platform/services/orders-api/requirements.txt \
  --progress-spinner off -f json -o pip-audit.json
```

- enterprise-gitops-platform: exit **0**, "No known vulnerabilities found", 18 dependencies, 0 vulnerabilities.
- deliberate failure, `requests==2.19.0` in a temp folder: exit **1**, "Found 19 known
  vulnerabilities in 3 packages" (requests 5, idna 2, urllib3 12).

### Gate 4: checkov 3.4.15

```
checkov -d enterprise-gitops-platform/charts/orders-api --framework helm --quiet -o sarif --output-file-path reports/checkov-helm
checkov -d aws-infrastructure-automation/terraform --framework terraform --quiet -o sarif --output-file-path reports/checkov-terraform
```

- Helm chart: exit **0**. Passed 87, failed 0, skipped 3.
- Terraform: exit **1**. Passed 147, **failed 1**, skipped 30.
  - The one open failure is `CKV2_AWS_61` (error): S3 bucket has no lifecycle
    configuration, `terraform/inventory.tf:94`.
  - The 30 skipped checks carry an inline `#checkov:skip=...` with a reason. They are
    written to SARIF with a `suppressions` entry and are not counted as findings.
  - **This means the Terraform part of gate 4 fails on the current `main` of
    aws-infrastructure-automation.** The original workflow runs the same command, so it
    also fails there.

Note on output: `-o sarif` written to stdout is not valid JSON, because checkov prints its
banner and summary to stdout too. The workflow therefore uses `--output-file-path`,
which writes `results_sarif.sarif` into the folder and leaves stdout alone.

### Gate 5: trivy 0.65.0

Not run (see Scope). The workflow command is
`trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 orders-api:ci`
after `docker build`.

### Gate 7: conftest 0.71.1 with helm v4.3.3

```
conftest verify --policy policy                                   # in this repo
helm template orders-api enterprise-gitops-platform/charts/orders-api > rendered.yaml
conftest test rendered.yaml --policy <this repo>/policy --output json > conftest.json
```

- `conftest verify`: exit **0**, 6 tests, 6 passed.
- orders-api chart: exit **0**, 6 successful rules, 0 failures.
- deliberate failure, a Deployment with `privileged: true` and `runAsUser: 0` and no
  limits: exit **1**, 6 failures (NO-PRIV-ESC, NO-PRIVILEGED, NO-ROOT x2, RES-LIMITS x2).

### Aggregate gate

`scripts/ci/gate.py` takes one `NAME=RESULT` per gate job and exits 1 unless every
required gate is `success`. The workflow passes `needs.<job>.result`.

Demonstration with the real failing gitleaks run above (the other gates set to success):

```
python scripts/ci/gate.py secrets=failure sast=success dependencies=success iac=success container=success semgrep=success policy=success
```

Result: prints `secrets  failure  FAIL` and `FAILED: at least one required gate did not
succeed`, exit **1**.

## CI evidence

Read with `gh run list` and `gh run view --log` on `hvs0/devsecops-security-platform`:

- Run `49136332377` (push to `main`, commit `4f3249d`): conclusion `success`. Gate 1 (gitleaks),
  Gate 2 (bandit), Gate 3 (pip-audit), Gate 4 (checkov) and Gate 5 (trivy) all `success`, and the
  security gate `success`.
- Its checkov log for the Helm chart: `Passed checks: 87, Failed checks: 0, Skipped checks: 3`.
  For Terraform: `Passed checks: 137, Failed checks: 0, Skipped checks: 26`.
- The Terraform code is in `aws-infrastructure-automation`, which the workflow checks out at its
  default branch with no pinned SHA. That repo moved after the run (commit `09c1924` at 15:57Z
  was the newest commit before the run; `07d0061` came at 17:23Z). On `07d0061` the same
  checkov command gives `Passed 147, Failed 1, Skipped 30` (CKV2_AWS_61, see above). The gate
  result therefore changes without any change in this repo.
- Only the workflow file on `main` ran. The changes on `feature/completion-audit` have never run in CI.

## Scan summaries (`scan-summary/v1`)

`scripts/ci/normalize.py` turns each native report into a summary file. Summaries from
the runs above are stored in `dashboard/public/scan-results/` with `origin: "local"`
and `run_id: 0`. They show the clean results of the target repos and the one Terraform
finding:

| File | Scanner | Target commit | Status | high | other |
| --- | --- | --- | --- | --- | --- |
| summary-gitleaks.json | gitleaks 8.24.3 | d3ebe7e | passed | 0 | 0 |
| summary-bandit.json | bandit 1.8.3 | d3ebe7e | passed | 0 | 0 |
| summary-pip-audit.json | pip-audit 2.7.3 | d3ebe7e | passed | 0 | 0 |
| summary-checkov-helm.json | checkov 3.4.15 | d3ebe7e | passed | 0 | 0 |
| summary-checkov-terraform.json | checkov 3.4.15 | 07d0061 | failed | 1 | 0 |
| summary-conftest.json | conftest 0.71.1 | d3ebe7e | passed | 0 | 0 |

No summary exists for trivy or semgrep. The dashboard's Scanner findings page shows
them as "Not run locally". The failing-sample runs are not stored in the dashboard. They
are the fixtures for the tests.

The dashboard has no history. Each scanner has at most one stored summary, so no trend
is shown.

## Tests

Test fixtures in `tests/ci/fixtures/` are the native outputs above. The
`checkov-terraform.sarif` fixture has its `snippet` and `attachments` fields removed,
because they contain source text from the other repo.

```
python -m pytest -q                       # Python: normalize + gate
cd dashboard && npx vitest run            # Dashboard unit and component tests
cd dashboard && npm run build             # tsc -b && vite build
```

Results are listed in the completion report for this branch.

## Known gaps

- Trivy and Semgrep were not run, so there are no local results for gate 5 or gate 6.
- The Terraform checkov gate fails on the current target repo (see above).
- The dashboard's Gates and Overview cards still cover only gates 1 to 5, which means the
  Semgrep and conftest jobs are not shown as cards. The aggregate security-gate job still
  reflects them.
- Playwright end-to-end tests were not run.
- The workflow changes are not on GitHub. Until they are pushed, CI keeps producing
  pass/fail only.
