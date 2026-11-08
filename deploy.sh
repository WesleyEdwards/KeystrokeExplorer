#!/usr/bin/env bash
#
# Builds KeystrokeExplorer (client and server), uploads it to the server and restarts the service.
#
#   ./deploy.sh
#   DRY_RUN=1 ./deploy.sh      print what it would do on the server, change nothing there
#   SKIP_TESTS=1 ./deploy.sh
#
# On the server it ends up as:
#   $DEPLOY_PATH/server/bin/server   the API (needs Java 17+), run by deploy/keystroke-explorer.service
#   $DEPLOY_PATH/client/             the static web app, served by nginx (deploy/keystroke-explorer.nginx)
#
# The deploying user needs to be able to restart the service without a password, e.g. in sudoers:
#   <user> ALL=(root) NOPASSWD: /bin/systemctl restart keystroke-explorer.service

set -euo pipefail

DEPLOY_HOST="${DEPLOY_HOST:-edwardsDell}"
DEPLOY_PATH="${DEPLOY_PATH:-/srv/keystroke-explorer}"
SERVICE="${SERVICE:-keystroke-explorer.service}"
# Claude: Must match PORT in the service file and proxy_pass in the nginx site
PORT="${PORT:-8087}"

cd "$(dirname "$0")"

step() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
run() {
  if [[ -n "${DRY_RUN:-}" ]]; then
    printf '   (dry run) %s\n' "$*"
  else
    "$@"
  fi
}

if [[ -z "${SKIP_TESTS:-}" ]]; then
  step "Testing"
  (cd server && ./gradlew test)
  (cd client && npm run typecheck)
fi

step "Building"
(cd server && ./gradlew installDist)
# Claude: Uses client/.env.production: an empty VITE_BACKEND_URL calls the API on the page's own origin
(cd client && npm run build)

step "Uploading to $DEPLOY_HOST:$DEPLOY_PATH"
run ssh "$DEPLOY_HOST" "mkdir -p '$DEPLOY_PATH/server' '$DEPLOY_PATH/client'"
# Claude: --delete: jars and assets from old builds don't pile up
run rsync -az --delete server/build/install/server/ "$DEPLOY_HOST:$DEPLOY_PATH/server/"
run rsync -az --delete client/dist/ "$DEPLOY_HOST:$DEPLOY_PATH/client/"

step "Restarting $SERVICE"
run ssh "$DEPLOY_HOST" "sudo /bin/systemctl restart $SERVICE"

step "Checking it's up"
if [[ -n "${DRY_RUN:-}" ]]; then
  echo "   (dry run) would check http://localhost:$PORT/ on $DEPLOY_HOST"
  exit 0
fi
# Claude: The JVM takes a few seconds to start. Any HTTP response (even a 404) means it is listening
for attempt in $(seq 1 20); do
  sleep 1
  if ssh "$DEPLOY_HOST" "curl -s -o /dev/null http://localhost:$PORT/"; then
    echo "   Serving on port $PORT. Deployed!"
    exit 0
  fi
done
echo "   Not answering on port $PORT. The service's recent logs:"
ssh "$DEPLOY_HOST" "journalctl -u $SERVICE -n 30 --no-pager" || true
exit 1
