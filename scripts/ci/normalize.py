#!/usr/bin/env python3
"""Normalize a native scanner report into a scan-summary/v1 file.

The scanner runs first and writes its native report. The workflow then calls
this script with the scanner's exit code, which decides the summary status.

Usage:
  normalize.py --parser {gitleaks,bandit,pip-audit,sarif,trivy,conftest} \
      --scanner NAME --scanner-version X.Y.Z --report PATH --out PATH \
      --target TARGET --commit SHA --run-id N --exit-code RC [--origin ci|local]

Severity mapping (also documented in README.md):
  gitleaks  every detected secret -> high (gitleaks has no severity)
  bandit    native issue_severity (HIGH/MEDIUM/LOW)
  pip-audit no severity in the native output -> unknown
  sarif     error -> high, warning -> medium, note -> low, other -> unknown
            results with a "suppressions" entry are skipped (not counted)
  trivy     native Severity (CRITICAL/HIGH/MEDIUM/LOW/UNKNOWN)
  conftest  every failed deny rule -> high
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

SCHEMA = "scan-summary/v1"
SEVERITIES = ("critical", "high", "medium", "low", "unknown")
SARIF_LEVELS = {"error": "high", "warning": "medium", "note": "low"}
# Policy messages look like "[NO-ROOT] Deployment/x container y ...".
CONFTEST_ID = re.compile(r"^\[([A-Za-z0-9_-]+)\]\s*(.*)$", re.DOTALL)
# Fields that can carry a secret value. They are removed from the raw report.
GITLEAKS_SECRET_FIELDS = ("Secret", "Match")


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def normalize_severity(value) -> str:
    v = str(value or "").strip().lower()
    return v if v in SEVERITIES else "unknown"


def finding(id, severity, title, component, location=None, remediation=None) -> dict:
    return {
        "id": str(id),
        "severity": severity,
        "title": str(title or id),
        "component": str(component or ""),
        "location": location,
        "remediation": remediation,
    }


def redact_gitleaks(data) -> list:
    """Drop secret values from a gitleaks report before it is uploaded."""
    if data is None:
        return []
    cleaned = []
    for leak in data:
        cleaned.append({k: v for k, v in leak.items() if k not in GITLEAKS_SECRET_FIELDS})
    return cleaned


def parse_gitleaks(data) -> list:
    findings = []
    for leak in data or []:
        rule = leak.get("RuleID") or "gitleaks"
        path = leak.get("File") or ""
        line = leak.get("StartLine")
        findings.append(
            finding(
                id=rule,
                severity="high",
                title=leak.get("Description") or rule,
                component=path,
                location=f"{path}:{line}" if line else path,
                remediation="Revoke or rotate the credential, remove it from the file and from git history.",
            )
        )
    return findings


def parse_bandit(data) -> list:
    findings = []
    for r in data.get("results", []):
        path = r.get("filename") or ""
        line = r.get("line_number")
        more_info = r.get("more_info")
        findings.append(
            finding(
                id=r.get("test_id") or "bandit",
                severity=normalize_severity(r.get("issue_severity")),
                title=r.get("issue_text") or r.get("test_name"),
                component=path,
                location=f"{path}:{line}" if line else path,
                remediation=f"See {more_info}" if more_info else None,
            )
        )
    return findings


def parse_pip_audit(data) -> list:
    findings = []
    for dep in data.get("dependencies", []):
        for vuln in dep.get("vulns", []):
            fixes = vuln.get("fix_versions") or []
            description = (vuln.get("description") or "").strip().split("\n")[0][:200]
            findings.append(
                finding(
                    id=vuln.get("id"),
                    severity="unknown",
                    title=description or vuln.get("id"),
                    component=f"{dep.get('name')}=={dep.get('version')}",
                    location=None,
                    remediation=f"Upgrade to {', '.join(fixes)}" if fixes else None,
                )
            )
    return findings


def parse_sarif(data) -> list:
    findings = []
    for run in data.get("runs", []):
        driver = run.get("tool", {}).get("driver", {})
        rules = {r.get("id"): r for r in driver.get("rules", [])}
        for r in run.get("results", []):
            # A result with a suppression was skipped on purpose in the source (e.g. a
            # checkov:skip comment with a reason). It is not an open finding.
            if r.get("suppressions"):
                continue
            rule_id = r.get("ruleId") or "unknown"
            rule = rules.get(rule_id, {})
            level = r.get("level") or rule.get("defaultConfiguration", {}).get("level", "warning")
            loc = (r.get("locations") or [{}])[0].get("physicalLocation", {})
            uri = loc.get("artifactLocation", {}).get("uri", "")
            line = loc.get("region", {}).get("startLine")
            title = r.get("message", {}).get("text") or rule.get("shortDescription", {}).get("text")
            help_text = rule.get("help", {}).get("text") or None
            findings.append(
                finding(
                    id=rule_id,
                    severity=SARIF_LEVELS.get(level, "unknown"),
                    title=title,
                    component=uri,
                    location=f"{uri}:{line}" if line else uri,
                    remediation=help_text,
                )
            )
    return findings


def parse_trivy(data) -> list:
    findings = []
    for res in data.get("Results") or []:
        for v in res.get("Vulnerabilities") or []:
            fixed = v.get("FixedVersion")
            findings.append(
                finding(
                    id=v.get("VulnerabilityID"),
                    severity=normalize_severity(v.get("Severity")),
                    title=v.get("Title") or v.get("VulnerabilityID"),
                    component=f"{v.get('PkgName')}@{v.get('InstalledVersion')}",
                    location=res.get("Target"),
                    remediation=f"Upgrade to {fixed}" if fixed else None,
                )
            )
    return findings


def parse_conftest(data) -> list:
    findings = []
    for entry in data or []:
        for f in entry.get("failures") or []:
            msg = f.get("msg") or ""
            match = CONFTEST_ID.match(msg)
            if match:
                rule_id, title = match.group(1), match.group(2)
            else:
                rule_id, title = entry.get("namespace") or "conftest", msg
            findings.append(
                finding(
                    id=rule_id,
                    severity="high",
                    title=title,
                    component=entry.get("filename") or "",
                    location=None,
                    remediation=None,
                )
            )
    return findings


PARSERS = {
    "gitleaks": parse_gitleaks,
    "bandit": parse_bandit,
    "pip-audit": parse_pip_audit,
    "sarif": parse_sarif,
    "trivy": parse_trivy,
    "conftest": parse_conftest,
}


def count_by_severity(findings: list) -> dict:
    counts = {s: 0 for s in SEVERITIES}
    for f in findings:
        counts[f["severity"]] += 1
    return counts


def build_summary(
    *,
    scanner: str,
    scanner_version: str,
    run_id: int,
    commit: str,
    target: str,
    findings: list,
    exit_code: int,
    origin: str = "ci",
    generated_at: str | None = None,
) -> dict:
    return {
        "schema": SCHEMA,
        "scanner": scanner,
        "scanner_version": scanner_version,
        "run_id": int(run_id),
        "origin": origin,
        "commit": commit,
        "target": target,
        "generated_at": generated_at or utc_now(),
        "status": "passed" if exit_code == 0 else "failed",
        "counts": count_by_severity(findings),
        "findings": findings,
    }


def run(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--parser", required=True, choices=sorted(PARSERS))
    p.add_argument("--scanner", required=True)
    p.add_argument("--scanner-version", required=True)
    p.add_argument("--report", required=True, type=Path)
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--target", required=True)
    p.add_argument("--commit", required=True)
    p.add_argument("--run-id", required=True, type=int)
    p.add_argument("--exit-code", required=True, type=int)
    p.add_argument("--origin", default="ci", choices=("ci", "local"),
                   help="ci for a GitHub Actions run, local for a run made on a developer machine")
    args = p.parse_args(argv)

    data = json.loads(args.report.read_text(encoding="utf-8-sig"))
    if args.parser == "gitleaks":
        data = redact_gitleaks(data)
        args.report.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    findings = PARSERS[args.parser](data)
    summary = build_summary(
        scanner=args.scanner,
        scanner_version=args.scanner_version,
        run_id=args.run_id,
        commit=args.commit,
        target=args.target,
        findings=findings,
        exit_code=args.exit_code,
        origin=args.origin,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"{args.scanner}: status={summary['status']} counts={summary['counts']}")
    return 0


if __name__ == "__main__":
    sys.exit(run())
