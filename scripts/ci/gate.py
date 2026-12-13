#!/usr/bin/env python3
"""Aggregate security gate: fails unless every required gate job succeeded.

The workflow passes the `needs.<job>.result` value of each gate job. A gate that is
missing from the arguments, or whose result is anything other than "success"
(failure, cancelled, skipped, ...), makes this script exit 1.

Usage:
  gate.py secrets=success sast=success dependencies=failure ...
"""

from __future__ import annotations

import argparse
import os
import sys

# Every gate job the aggregate gate depends on. Keep in sync with `needs:` in the workflow.
REQUIRED_GATES = ("secrets", "sast", "dependencies", "iac", "container", "semgrep", "policy")
PASS_RESULT = "success"


def evaluate(results: dict[str, str], required=REQUIRED_GATES) -> tuple[bool, list[str]]:
    """Return (passed, lines). `lines` is a human-readable table, one row per required gate."""
    lines = []
    passed = True
    for name in required:
        result = results.get(name)
        if result is None:
            shown, ok = "missing", False
        else:
            shown, ok = result, result == PASS_RESULT
        passed = passed and ok
        lines.append(f"{name:<14}{shown:<12}{'ok' if ok else 'FAIL'}")
    return passed, lines


def parse_pairs(pairs: list[str]) -> dict[str, str]:
    results = {}
    for pair in pairs:
        if "=" not in pair:
            raise argparse.ArgumentTypeError(f"expected NAME=RESULT, got {pair!r}")
        name, result = pair.split("=", 1)
        results[name.strip()] = result.strip()
    return results


def run(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("results", nargs="*", metavar="NAME=RESULT")
    args = p.parse_args(argv)
    try:
        results = parse_pairs(args.results)
    except argparse.ArgumentTypeError as exc:
        p.error(str(exc))

    passed, lines = evaluate(results)
    header = f"{'gate':<14}{'result':<12}verdict"
    table = "\n".join([header, *lines])
    verdict = "PASSED: all required gates succeeded" if passed else "FAILED: at least one required gate did not succeed"
    print(table)
    print(verdict)

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write("```\n" + table + "\n```\n\n" + verdict + "\n")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(run())
