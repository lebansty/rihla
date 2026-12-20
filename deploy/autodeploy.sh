#!/bin/sh
# Pull-based deploy for Rihla. Run every minute by rihla-autodeploy.timer as the `deploy` user.
# Pulls APP_IMAGE (from /opt/rihla/.env, default ghcr.io/lebansty/rihla:latest) and restarts the app
# when the pulled image differs from the one running. Pin APP_IMAGE to a :<sha> tag to roll back / freeze.
set -eu
cd /opt/rihla
IMAGE=$(sed -n 's/^APP_IMAGE=//p' .env | tail -1)
IMAGE=${IMAGE:-ghcr.io/lebansty/rihla:latest}

docker pull -q "$IMAGE" >/dev/null
want=$(docker image inspect -f '{{.Id}}' "$IMAGE")
cid=$(docker compose ps -q app 2>/dev/null || true)
have=$( [ -n "$cid" ] && docker inspect -f '{{.Image}}' "$cid" || echo none)

if [ "$want" != "$have" ]; then
  echo "deploying $IMAGE ($want), was $have"
  docker compose up -d app
  docker image prune -f >/dev/null
fi
