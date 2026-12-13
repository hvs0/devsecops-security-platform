"""Tests for scripts/ci/normalize.py.

Fixture files under tests/ci/fixtures/ are native scanner outputs from real local runs
(see docs/SECURITY-RUNS.md). Inline dicts cover mapping rules the fixtures do not exercise.
"""

import json
from pathlib import Path

import pytest

import normalize

FIXTURES = Path(__file__).parent / "fixtures"
SEVERITIES = {"critical", "high", "medium", "low", "unknown"}
TOP_KEYS = {
    "schema", "scanner", "scanner_version", "run_id", "origin", "commit", "target",
    "generated_at", "status", "counts", "findings",
}
FINDING_KEYS = {"id", "severity", "title", "component", "location", "remediation"}


def load(*parts):
    return json.loads((FIXTURES.joinpath(*parts)).read_text(encoding="utf-8-sig"))


def summary(parser, data, exit_code=0):
    findings = normalize.PARSERS[parser](data)
    return normalize.build_summary(
        scanner=parser,
        scanner_version="1.0.0",
        run_id=123,
        commit="0" * 40,
        target="owner/repo",
        findings=findings,
        exit_code=exit_code,
        generated_at="2026-01-01T00:00:00Z",
    )


def assert_schema(doc):
    assert set(doc) == TOP_KEYS
    assert doc["schema"] == "scan-summary/v1"
    assert isinstance(doc["run_id"], int)
    assert doc["status"] in {"passed", "failed"}
    assert set(doc["counts"]) == SEVERITIES
    assert all(isinstance(v, int) and v >= 0 for v in doc["counts"].values())
    for f in doc["findings"]:
        assert set(f) == FINDING_KEYS
        assert f["severity"] in SEVERITIES
    assert sum(doc["counts"].values()) == len(doc["findings"])


# --- native outputs from real scanner runs --------------------------------
# Clean runs were made against the target repos at the commits recorded in
# docs/SECURITY-RUNS.md. Failing runs were made on small sample inputs that were
# written on purpose to trigger one finding each (see the same document).

CLEAN = [
    ("gitleaks", ["gitleaks", "gitleaks-clean.json"]),
    ("bandit", ["bandit", "bandit-clean.json"]),
    ("pip-audit", ["pip-audit", "pip-audit-clean.json"]),
    ("conftest", ["conftest", "conftest-clean.json"]),
]


@pytest.mark.parametrize("parser,path", CLEAN, ids=[c[1][-1] for c in CLEAN])
def test_clean_run_normalizes_to_schema_and_passes(parser, path):
    doc = summary(parser, load(*path), exit_code=0)
    assert_schema(doc)
    assert doc["status"] == "passed"
    assert doc["findings"] == []


@pytest.mark.parametrize("parser,path", CLEAN, ids=[c[1][-1] for c in CLEAN])
def test_clean_run_with_failing_exit_code_is_failed(parser, path):
    doc = summary(parser, load(*path), exit_code=1)
    assert doc["status"] == "failed"


def test_real_gitleaks_failure_maps_to_one_high_finding():
    cleaned = normalize.redact_gitleaks(load("gitleaks", "gitleaks.json"))
    doc = summary("gitleaks", cleaned, exit_code=1)
    assert_schema(doc)
    assert doc["counts"]["high"] == 1
    assert doc["findings"][0]["id"] == "aws-access-token"
    assert doc["findings"][0]["location"] == "config.env:1"


def test_real_gitleaks_failure_output_has_no_secret_fields():
    cleaned = normalize.redact_gitleaks(load("gitleaks", "gitleaks.json"))
    for leak in cleaned:
        assert "Secret" not in leak and "Match" not in leak


def test_real_bandit_failure_maps_to_one_high_finding():
    doc = summary("bandit", load("bandit", "bandit.json"), exit_code=1)
    assert_schema(doc)
    assert doc["counts"]["high"] == 1
    assert doc["findings"][0]["id"] == "B602"


def test_real_pip_audit_failure_counts_every_vulnerability_as_unknown_severity():
    doc = summary("pip-audit", load("pip-audit", "pip-audit-fail.json"), exit_code=1)
    assert_schema(doc)
    assert doc["counts"]["unknown"] == 19
    assert doc["status"] == "failed"
    assert {f["component"] for f in doc["findings"]} >= {"requests==2.19.0", "urllib3==1.23"}


def test_real_conftest_failure_maps_all_deny_rules_to_high():
    doc = summary("conftest", load("conftest", "conftest-fail.json"), exit_code=1)
    assert_schema(doc)
    assert doc["counts"]["high"] == 6
    ids = {f["id"] for f in doc["findings"]}
    assert {"NO-ROOT", "NO-PRIVILEGED", "NO-PRIV-ESC", "RES-LIMITS"} <= ids


# --- mapping rules -----------------------------------------------------------

def test_gitleaks_redaction_removes_secret_values():
    raw = [{"RuleID": "aws-access-token", "File": "a.env", "StartLine": 3,
            "Description": "AWS", "Secret": "AKIAXXXX", "Match": "AKIAXXXX"}]
    cleaned = normalize.redact_gitleaks(raw)
    assert cleaned == [{"RuleID": "aws-access-token", "File": "a.env", "StartLine": 3,
                        "Description": "AWS"}]
    doc = summary("gitleaks", cleaned, exit_code=1)
    assert doc["counts"]["high"] == 1
    assert doc["findings"][0]["location"] == "a.env:3"
    assert "AKIA" not in json.dumps(doc)


def test_gitleaks_null_report_means_no_findings():
    assert summary("gitleaks", None)["counts"] == {s: 0 for s in SEVERITIES}


def test_bandit_severity_is_lowercased_and_mapped():
    raw = {"results": [{"test_id": "B608", "issue_severity": "MEDIUM", "issue_text": "sql",
                        "filename": "app/db.py", "line_number": 9, "more_info": "https://x"}]}
    doc = summary("bandit", raw, exit_code=1)
    assert doc["counts"]["medium"] == 1
    assert doc["findings"][0]["location"] == "app/db.py:9"
    assert doc["findings"][0]["remediation"] == "See https://x"


def test_pip_audit_vulns_become_findings_with_fix_versions():
    raw = {"dependencies": [
        {"name": "starlette", "version": "1.0.0", "vulns": [
            {"id": "GHSA-1", "fix_versions": ["1.0.1"], "description": "Line one\nline two"}]},
        {"name": "uvicorn", "version": "0.32.1", "vulns": []},
    ]}
    doc = summary("pip-audit", raw, exit_code=1)
    assert len(doc["findings"]) == 1
    f = doc["findings"][0]
    assert f["id"] == "GHSA-1"
    assert f["component"] == "starlette==1.0.0"
    assert f["title"] == "Line one"
    assert f["remediation"] == "Upgrade to 1.0.1"
    assert doc["counts"]["unknown"] == 1


def test_sarif_level_mapping():
    raw = {"runs": [{"tool": {"driver": {"rules": [{"id": "R2"}]}}, "results": [
        {"ruleId": "R1", "level": "error", "message": {"text": "e"},
         "locations": [{"physicalLocation": {"artifactLocation": {"uri": "a.py"},
                                             "region": {"startLine": 4}}}]},
        {"ruleId": "R2", "level": "warning", "message": {"text": "w"}, "locations": [{}]},
        {"ruleId": "R3", "level": "note", "message": {"text": "n"}, "locations": [{}]},
    ]}]}
    doc = summary("sarif", raw, exit_code=1)
    assert doc["counts"]["high"] == 1
    assert doc["counts"]["medium"] == 1
    assert doc["counts"]["low"] == 1
    assert doc["findings"][0]["location"] == "a.py:4"


def test_suppressed_sarif_results_are_not_counted_as_findings():
    raw = {"runs": [{"tool": {"driver": {"rules": []}}, "results": [
        {"ruleId": "CKV_AWS_18", "level": "warning", "message": {"text": "skipped"},
         "locations": [{}], "suppressions": [{"kind": "inSource"}]},
        {"ruleId": "CKV2_AWS_61", "level": "error", "message": {"text": "open"}, "locations": [{}]},
    ]}]}
    doc = summary("sarif", raw, exit_code=1)
    assert doc["counts"] == {"critical": 0, "high": 1, "medium": 0, "low": 0, "unknown": 0}
    assert [f["id"] for f in doc["findings"]] == ["CKV2_AWS_61"]


def test_real_checkov_terraform_output_counts_only_open_findings():
    doc = summary("sarif", load("checkov", "checkov-terraform.sarif"), exit_code=1)
    assert_schema(doc)
    assert doc["counts"]["high"] == 1
    assert doc["counts"]["medium"] == 0
    assert doc["findings"][0]["id"] == "CKV2_AWS_61"


def test_trivy_unknown_severity_and_fix_version():
    raw = {"Results": [{"Target": "orders-api:ci (debian 12)", "Vulnerabilities": [
        {"VulnerabilityID": "CVE-1", "Severity": "HIGH", "PkgName": "openssl",
         "InstalledVersion": "1.0", "FixedVersion": "1.1", "Title": "bad"},
        {"VulnerabilityID": "CVE-2", "Severity": "WEIRD", "PkgName": "zlib",
         "InstalledVersion": "1.2"},
    ]}, {"Target": "empty"}]}
    doc = summary("trivy", raw, exit_code=1)
    assert doc["counts"]["high"] == 1
    assert doc["counts"]["unknown"] == 1
    assert doc["findings"][0]["remediation"] == "Upgrade to 1.1"
    assert doc["findings"][1]["remediation"] is None
    assert doc["findings"][0]["location"] == "orders-api:ci (debian 12)"


def test_conftest_policy_id_is_parsed_from_message():
    raw = [{"filename": "rendered.yaml", "namespace": "main", "failures": [
        {"msg": "[NO-ROOT] Deployment/orders-api container x must set runAsNonRoot: true"},
        {"msg": "untagged message"},
    ]}]
    doc = summary("conftest", raw, exit_code=1)
    assert doc["findings"][0]["id"] == "NO-ROOT"
    assert doc["findings"][0]["title"].startswith("Deployment/orders-api")
    assert doc["findings"][1]["id"] == "main"
    assert doc["counts"]["high"] == 2


def test_empty_reports_produce_empty_findings_list():
    for parser, raw in [("bandit", {"results": []}), ("pip-audit", {"dependencies": []}),
                        ("sarif", {"runs": [{"results": []}]}), ("trivy", {"Results": []}),
                        ("conftest", []), ("gitleaks", [])]:
        doc = summary(parser, raw)
        assert_schema(doc)
        assert doc["findings"] == []
        assert doc["counts"] == {s: 0 for s in SEVERITIES}


def test_cli_writes_summary_file(tmp_path):
    report = tmp_path / "bandit.json"
    report.write_text(json.dumps({"results": []}), encoding="utf-8")
    out = tmp_path / "summary-bandit.json"
    rc = normalize.run([
        "--parser", "bandit", "--scanner", "bandit", "--scanner-version", "1.8.3",
        "--report", str(report), "--out", str(out), "--target", "owner/repo",
        "--commit", "abc123", "--run-id", "42", "--exit-code", "0",
    ])
    assert rc == 0
    doc = json.loads(out.read_text(encoding="utf-8"))
    assert_schema(doc)
    assert doc["run_id"] == 42 and doc["status"] == "passed" and doc["commit"] == "abc123"
