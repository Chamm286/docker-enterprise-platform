#!/bin/bash
set -e
echo "=== Deploy monitoring ==="
cd ../config
docker compose -f docker-compose.secure.yml up -d
sleep 30
docker ps
