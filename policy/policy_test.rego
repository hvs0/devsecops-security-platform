package main

import rego.v1

# Unit tests for the policies in this directory. Run with: conftest verify --policy policy
# All policies share package main, so the tests assert on the combined deny set.

good_deployment := {
	"kind": "Deployment",
	"metadata": {"name": "orders-api"},
	"spec": {"template": {"spec": {
		"securityContext": {"runAsNonRoot": true, "runAsUser": 10001},
		"containers": [{
			"name": "orders-api",
			"securityContext": {"allowPrivilegeEscalation": false, "readOnlyRootFilesystem": true},
			"resources": {"limits": {"cpu": "500m", "memory": "256Mi"}},
		}],
	}}},
}

# Violates all four rules: not non-root, UID 0, no CPU or memory limit,
# privileged, and privilege escalation not disabled.
bad_deployment := {
	"kind": "Deployment",
	"metadata": {"name": "orders-api"},
	"spec": {"template": {"spec": {
		"containers": [{
			"name": "orders-api",
			"securityContext": {"privileged": true, "runAsUser": 0},
		}],
	}}},
}

test_good_deployment_passes_all_policies if {
	count(deny) == 0 with input as good_deployment
}

test_bad_deployment_fails_each_policy if {
	count(deny) == 6 with input as bad_deployment
}

test_root_is_denied if {
	some msg in deny with input as bad_deployment
	contains(msg, "NO-ROOT")
}

test_missing_limits_are_denied if {
	some msg in deny with input as bad_deployment
	contains(msg, "RES-LIMITS")
}

test_privileged_is_denied if {
	some msg in deny with input as bad_deployment
	contains(msg, "NO-PRIVILEGED")
}

test_missing_priv_esc_flag_is_denied if {
	some msg in deny with input as bad_deployment
	contains(msg, "NO-PRIV-ESC")
}
