#!/bin/bash
set -e
echo "=== Hardening Docker ==="
sudo cp ../config/daemon.json /etc/docker/daemon.json
sudo systemctl daemon-reload
sudo systemctl restart docker
echo "✅ Hardening xong!"
docker info | grep -E "Security Options|Storage Driver"
