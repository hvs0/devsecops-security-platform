"""Tests for scripts/ci/gate.py, the aggregate security gate."""

import subprocess
import sys
from pathlib import Path

import pytest

import gate

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "ci" / "gate.py"


def all_success():
    return {name: "success" for name in gate.REQUIRED_GATES}


def test_passes_when_every_required_gate_succeeded():
    passed, _ = gate.evaluate(all_success())
    assert passed is True


@pytest.mark.parametrize("name", gate.REQUIRED_GATES)
@pytest.mark.parametrize("bad", ["failure", "cancelled", "skipped"])
def test_any_non_success_result_fails_the_gate(name, bad):
    results = all_success()
    results[name] = bad
    passed, lines = gate.evaluate(results)
    assert passed is False
    assert any(line.startswith(name) and line.endswith("FAIL") for line in lines)


@pytest.mark.parametrize("name", gate.REQUIRED_GATES)
def test_missing_gate_fails_the_gate(name):
    results = all_success()
    del results[name]
    passed, lines = gate.evaluate(results)
    assert passed is False
    assert any(line.startswith(name) and "missing" in line for line in lines)


def test_cli_exit_codes(tmp_path, monkeypatch):
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    ok_args = [f"{n}=success" for n in gate.REQUIRED_GATES]
    assert gate.run(ok_args) == 0
    bad_args = ok_args[:-1] + [f"{gate.REQUIRED_GATES[-1]}=failure"]
    assert gate.run(bad_args) == 1


def test_cli_run_as_subprocess_exits_nonzero_on_failure():
    args = [sys.executable, str(SCRIPT)] + [f"{n}=success" for n in gate.REQUIRED_GATES]
    args[-1] = f"{gate.REQUIRED_GATES[-1]}=failure"
    proc = subprocess.run(args, capture_output=True, text=True)
    assert proc.returncode == 1
    assert "FAILED" in proc.stdout


def test_writes_step_summary_when_running_in_actions(tmp_path, monkeypatch):
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    gate.run([f"{n}=success" for n in gate.REQUIRED_GATES])
    assert "PASSED" in summary.read_text(encoding="utf-8")


def test_malformed_argument_is_rejected():
    with pytest.raises(SystemExit):
        gate.run(["secrets"])
