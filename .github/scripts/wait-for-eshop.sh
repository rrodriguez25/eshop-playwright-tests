#!/usr/bin/env bash
# Waits until eShop, started by the Regression workflow with ESHOP_USE_HTTP_ENDPOINTS=1, serves
# what the suite needs. Fails early if the AppHost exits, and prints its log on any failure.
# The ports are each service's http launch profile in eShop's source.
set -uo pipefail

TIMEOUT_SECONDS=${TIMEOUT_SECONDS:-300}
LOG=eshop.log
PID=$(cat eshop.pid)

# eshop.log holds only the Aspire CLI's banner: the services' own output is in Aspire's logs
# (uploaded by the workflow) and the containers' in Docker, so a failure prints both.
fail() {
  echo "::error::$1"
  echo "--- last 200 lines of $LOG ---"
  tail -n 200 "$LOG"
  echo "--- containers ---"
  docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
  local container
  for container in $(docker ps -a --format '{{.Names}}'); do
    echo "--- last 50 lines of container $container ---"
    docker logs --tail 50 "$container" 2>&1
  done
  echo "--- Aspire's logs (also in the eshop-log artifact) ---"
  find ~/.aspire/logs -type f -print -exec tail -n 100 {} \; 2> /dev/null
  exit 1
}

# Whether the JSON on stdin satisfies a JavaScript expression of `body`.
body_matches() {
  node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const body=JSON.parse(s);process.exit(($1)?0:1)}catch{process.exit(1)}})"
}

# name|url|condition on the JSON body (empty: any 200)
CHECKS=(
  "Identity|http://localhost:5223/.well-known/openid-configuration|"
  "Catalog API, seeded|http://localhost:5222/api/catalog/items?api-version=1.0|body.count > 0"
  "Ordering API|http://localhost:5224/health|"
  "Web app|http://localhost:5045/|"
)

deadline=$(( SECONDS + TIMEOUT_SECONDS ))
for check in "${CHECKS[@]}"; do
  IFS='|' read -r name url filter <<< "$check"
  echo "Waiting for $name ($url)"
  until body=$(curl -fsS --max-time 10 "$url" 2> /dev/null) \
    && { [[ -z $filter ]] || body_matches "$filter" <<< "$body"; }; do
    kill -0 "$PID" 2> /dev/null || fail "eShop's AppHost exited before $name was ready"
    (( SECONDS < deadline )) || fail "$name wasn't ready after ${TIMEOUT_SECONDS}s"
    sleep 5
  done
  echo "$name is ready (${SECONDS}s)"
done
