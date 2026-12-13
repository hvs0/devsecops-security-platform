"""Tests for scripts/ci/normalize.py.

Fixture files under tests/ci/fixtures/ are native scanner outputs captured from a
real run of the devsecops workflow (artifacts scan-<scanner>-<run_id>). Inline dicts
cover mapping rules that the captured run does not exercise.
"""

import json
from pathlib import Path

import pytest

import normalize

FIXTURES = Path(__file__).parent / "fixtures"
SEVERITIES = {"critical", "high", "medium", "low", "unknown"}
TOP_KEYS = {
    "schema", "scanner", "scanner_version", "run_id", "commit", "target",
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


# --- captured outputs from the real run -----------------------------------

CAPTURED = [
    ("gitleaks", "gitleaks", ["gitleaks", "gitleaks.json"]),
    ("bandit", "bandit", ["bandit", "bandit.json"]),
    ("pip-audit", "pip-audit", ["pip-audit", "pip-audit.json"]),
    ("sarif", "checkov-helm", ["checkov", "checkov-helm.sarif"]),
    ("sarif", "checkov-terraform", ["checkov", "checkov-terraform.sarif"]),
    ("trivy", "trivy", ["trivy", "trivy.json"]),
    ("sarif", "semgrep", ["semgrep", "semgrep.sarif"]),
    ("conftest", "conftest", ["conftest", "conftest.json"]),
]


@pytest.mark.parametrize("parser,label,path", CAPTURED, ids=[c[1] for c in CAPTURED])
def test_captured_output_normalizes_to_schema(parser, label, path):
    data = load(*path)
    doc = summary(parser, data, exit_code=0)
    assert_schema(doc)
    assert doc["status"] == "passed"


@pytest.mark.parametrize("parser,label,path", CAPTURED, ids=[c[1] for c in CAPTURED])
def test_captured_output_with_failing_gate_is_failed(parser, label, path):
    doc = summary(parser, load(*path), exit_code=1)
    assert doc["status"] == "failed"


def test_gitleaks_captured_report_has_no_secret_fields():
    cleaned = normalize.redact_gitleaks(load("gitleaks", "gitleaks.json"))
    for leak in cleaned:
        assert "Secret" not in leak and "Match" not in leak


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
