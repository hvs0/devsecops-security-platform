package main

import rego.v1

# [NO-PRIVILEGED] No container in a Deployment may run privileged.

deny contains msg if {
	input.kind == "Deployment"
	c := input.spec.template.spec.containers[_]
	c.securityContext.privileged == true
	msg := sprintf("[NO-PRIVILEGED] Deployment/%s container %s runs privileged", [input.metadata.name, c.name])
}

# [NO-PRIV-ESC] Privilege escalation must be disabled explicitly.
deny contains msg if {
	input.kind == "Deployment"
	c := input.spec.template.spec.containers[_]
	not c.securityContext.allowPrivilegeEscalation == false
	msg := sprintf("[NO-PRIV-ESC] Deployment/%s container %s must set allowPrivilegeEscalation: false", [input.metadata.name, c.name])
}
