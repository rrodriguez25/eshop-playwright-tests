#!/usr/bin/env bash
# Writes the .env the suite reads (config/env.ts) for eShop started by the Regression workflow.
# The URLs are each service's http launch profile; the database's port and password are generated
# per container by eShop's AppHost, so they are read from the container (as .env.example says).
# USER_PASSWORD comes from the repository secret of the same name.
set -euo pipefail

if [[ -z ${USER_PASSWORD:-} ]]; then
  echo "::error::The USER_PASSWORD secret isn't set. Add it under Settings > Secrets and variables > Actions: the static users' password from eShop's src/Identity.API/UsersSeed.cs."
  exit 1
fi

container=$(docker ps --filter ancestor=ankane/pgvector:latest --format '{{.Names}}' | head -n 1)
if [[ -z $container ]]; then
  echo "::error::No PostgreSQL container from eShop's AppHost is running."
  docker ps
  exit 1
fi
db_port=$(docker port "$container" 5432/tcp | head -n 1 | sed 's/.*://')
db_password=$(docker exec "$container" printenv POSTGRES_PASSWORD)
echo "::add-mask::$db_password"

cat > .env << EOF
BASE_URL=http://localhost:5045
API_CATALOG_URL=http://localhost:5222
API_ORDERING_URL=http://localhost:5224
IDENTITY_URL=http://localhost:5223
DB_HOST=127.0.0.1
DB_PORT=$db_port
DB_USER=postgres
DB_PASSWORD=$db_password
USER_PASSWORD=$USER_PASSWORD
EOF
echo "Wrote .env: eShop on http, PostgreSQL in $container on port $db_port"
