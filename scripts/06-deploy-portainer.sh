#!/bin/bash
set -e
echo "=== Deploy Portainer ==="
docker volume create portainer_data 2>/dev/null || true
docker run -d --name portainer --restart=unless-stopped -p 9443:9443 -p 8000:8000 -v /var/run/docker.sock:/var/run/docker.sock -v portainer_data:/data portainer/portainer-ce:latest
