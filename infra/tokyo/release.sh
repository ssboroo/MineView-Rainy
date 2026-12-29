#!/bin/bash
set -euo pipefail
[[ "$1" =~ ^[0-9a-f]{40}$ ]]
cd /opt/mineview
mkdir -p "$1"
curl -fsSL "https://codeload.github.com/ssboroo/MineView-Rainy/tar.gz/$1" | tar -xz --strip-components=1 -C "$1"
cd "$1"
docker build -f infra/tokyo/Dockerfile -t mineview:live .
cd infra/tokyo
docker compose --env-file /opt/mineview/runtime.env up -d --wait --wait-timeout 240
ln -sfn "/opt/mineview/$1" /opt/mineview/current
