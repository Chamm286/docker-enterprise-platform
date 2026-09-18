#!/bin/bash
set -e
echo "=== Deploy Vault ==="
cd ../config
docker compose -f docker-compose.vault.yml up -d
sleep 20
docker ps | grep vault
