#!/usr/bin/env sh
# Roda as migrations + testes do banco num Postgres temporário (requer Docker).
set -e
cd "$(dirname "$0")/.."
NAME=doemais-db-test
docker rm -f $NAME >/dev/null 2>&1 || true
docker run -d --name $NAME -e POSTGRES_PASSWORD=test postgres:16-alpine >/dev/null
trap 'docker rm -f $NAME >/dev/null 2>&1' EXIT
until docker exec $NAME pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 1
run() { docker exec -i $NAME psql -U postgres -v ON_ERROR_STOP=1 -q -t -o /dev/null "$@"; }
run < tests/auth_stub.sql
for f in migrations/*.sql; do run < "$f"; done
run < tests/stock_rpc_test.sql
