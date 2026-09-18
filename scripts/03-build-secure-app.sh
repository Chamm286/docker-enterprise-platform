#!/bin/bash
set -e
echo "=== Build secure app ==="
cd ../app
docker build -t my-secure-app:v2 .
docker run -d --name secure-app --read-only --tmpfs /tmp --cap-drop=ALL --security-opt=no-new-privileges:true -p 3000:3000 my-secure-app:v2
echo "✅ App đã chạy!"
docker exec secure-app whoami
