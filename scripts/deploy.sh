#!/usr/bin/env bash
set -euo pipefail

app_dir=${1:?Usage: deploy.sh /absolute/app/path commit-sha}
revision=${2:?Pass the full commit SHA}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || { echo 'Invalid commit SHA' >&2; exit 1; }
release_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
cd -- "$app_dir"
app_dir=$PWD
[[ -f .env && -f compose.yaml ]] || { echo 'The server must already have .env and compose.yaml.' >&2; exit 1; }

# Reuse the current deployment settings, including the repaired account JSON.
compose=(docker compose --project-directory "$app_dir" --env-file "$app_dir/.env")
if [[ -f .env.auth ]]; then compose+=(--env-file "$app_dir/.env.auth"); fi
compose+=(-f "$app_dir/compose.yaml")
previous_container=$("${compose[@]}" ps --all --quiet runway)
[[ -n "$previous_container" && "$previous_container" != *$'\n'* ]] || {
  echo 'Expected one existing runway container. Start the initial Docker deployment first.' >&2
  exit 1
}

# Read the real project and volume from the container, so a release cannot seed a new empty volume.
project=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$previous_container")
export RUNWAY_DATA_VOLUME
RUNWAY_DATA_VOLUME=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/app/data"}}{{if eq .Type "volume"}}{{.Name}}{{end}}{{end}}{{end}}' "$previous_container")
[[ -n "$project" && -n "$RUNWAY_DATA_VOLUME" ]] || { echo 'Cannot identify the existing Compose project and SQLite volume.' >&2; exit 1; }
previous_image=$(docker inspect --format '{{.Image}}' "$previous_container")
rollback_image="runway-catalog:rollback-$revision"
docker image tag "$previous_image" "$rollback_image"

docker image load --input "$release_dir/runway-image.tar.gz"
export RUNWAY_IMAGE="runway-catalog:$revision"
docker image inspect "$RUNWAY_IMAGE" > /dev/null
compose+=(--project-name "$project" -f "$release_dir/compose.deploy.yaml")
"${compose[@]}" config --quiet

# Validate accounts in the new image before replacing the running application.
"${compose[@]}" run --rm --no-deps -T --entrypoint node runway -e 'require("./srv/auth")'

if "${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 120 runway; then
  mkdir -p -- "$app_dir/.deploy"
  cp -- "$release_dir/compose.deploy.yaml" "$app_dir/.deploy/compose.deploy.yaml"
  printf 'COMPOSE_PROJECT_NAME=%s\nRUNWAY_IMAGE=%s\nRUNWAY_DATA_VOLUME=%s\n' \
    "$project" "$RUNWAY_IMAGE" "$RUNWAY_DATA_VOLUME" > "$app_dir/.deploy/current.env"
  # Retain images for rollback; the uploaded archive is no longer needed.
  rm -f -- "$release_dir/runway-image.tar.gz"
  echo "Deployed $revision successfully."
else
  echo 'New container did not become healthy; restoring the previous image.' >&2
  "${compose[@]}" logs --no-color --tail 60 runway || true
  if RUNWAY_IMAGE="$rollback_image" "${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 120 runway; then
    echo 'Previous image restored.' >&2
  else
    echo 'Rollback failed; inspect the runway container on the server.' >&2
  fi
  exit 1
fi
