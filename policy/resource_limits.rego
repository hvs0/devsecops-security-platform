package main

import rego.v1

# [RES-LIMITS] Every container in a Deployment must set CPU and memory limits.

deny contains msg if {
	input.kind == "Deployment"
	c := input.spec.template.spec.containers[_]
	not c.resources.limits.cpu
	msg := sprintf("[RES-LIMITS] Deployment/%s container %s has no resources.limits.cpu", [input.metadata.name, c.name])
}

deny contains msg if {
	input.kind == "Deployment"
	c := input.spec.template.spec.containers[_]
	not c.resources.limits.memory
	msg := sprintf("[RES-LIMITS] Deployment/%s container %s has no resources.limits.memory", [input.metadata.name, c.name])
}
