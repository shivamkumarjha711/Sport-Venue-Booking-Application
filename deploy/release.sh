#!/usr/bin/env bash
set -euo pipefail

sha="${1:?Pass a verified commit SHA}"
[[ "$sha" =~ ^[a-f0-9]{40}$ ]] || exit 2
git fetch --prune origin
git merge-base --is-ancestor "$sha" origin/main
git diff --quiet
git diff --cached --quiet

previous="$(git rev-parse HEAD)"
printf '%s\n' "$previous" > .last-release
git switch --detach "$sha"
docker compose up --build -d --wait --wait-timeout 240
curl --fail --silent --show-error http://127.0.0.1:"${WEB_PORT:-5173}"/api/v1/ready
