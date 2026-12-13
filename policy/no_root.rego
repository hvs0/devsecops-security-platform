package main

import rego.v1

# [NO-ROOT] Every container in a Deployment must run as a non-root user.
# runAsNonRoot is read from the container first, then from the pod securityContext.

deny contains msg if {
	input.kind == "Deployment"
	c := input.spec.template.spec.containers[_]
	not non_root(c)
	msg := sprintf("[NO-ROOT] Deployment/%s container %s must set runAsNonRoot: true", [input.metadata.name, c.name])
}

deny contains msg if {
	input.kind == "Deployment"
	c := input.spec.template.spec.containers[_]
	c.securityContext.runAsUser == 0
	msg := sprintf("[NO-ROOT] Deployment/%s container %s runs as UID 0", [input.metadata.name, c.name])
}

non_root(c) if c.securityContext.runAsNonRoot == true

non_root(c) if {
	not container_sets_non_root(c)
	input.spec.template.spec.securityContext.runAsNonRoot == true
}

container_sets_non_root(c) if c.securityContext.runAsNonRoot != null
