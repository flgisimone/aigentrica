#!/bin/sh
# Updates the production stack to the latest image.
set -eu
KEY_FILE=$(mktemp)
trap 'rm -f "$KEY_FILE"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" > "$KEY_FILE"
chmod 600 "$KEY_FILE"
ssh -i "$KEY_FILE" -o StrictHostKeyChecking=yes deploy@warehouse.ortofrutta-emilia.example \
  "docker stack deploy --with-registry-auth -c /srv/warehouse/docker-compose.prod.yml warehouse"
