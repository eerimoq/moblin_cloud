#!/bin/sh
set -eu

cat <<EOF > /srv/config.js
window.config = {
  backendUrl: "${BACKEND_URL:-/api}",
  landingPage: "${LANDING_PAGE:-default}",
  instanceName: "${INSTANCE_NAME:-}",
  mapTilesUrl: "${MAP_TILES_URL:-}",
  mapTilesAttribution: "${MAP_TILES_ATTRIBUTION:-}",
};
EOF

if [ -n "${FRONTEND_URL:-}" ]; then
  find /srv -name '*.html' -exec sed -i "s|property=\"og:image\" content=\"[^\"]*/logos/og-image.png\"|property=\"og:image\" content=\"${FRONTEND_URL%/}/logos/og-image.png\"|" {} +
fi

exec "$@"
