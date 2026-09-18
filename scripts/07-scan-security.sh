#!/bin/bash
docker run --rm --net host --pid host --userns host --cap-add audit_control -v /var/lib:/var/lib:ro -v /var/run/docker.sock:/var/run/docker.sock:ro -v /usr/lib/systemd:/usr/lib/systemd:ro -v /etc:/etc:ro docker/docker-bench-security
trivy image my-secure-app:v2
