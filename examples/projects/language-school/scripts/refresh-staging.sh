#!/bin/sh
# Aligns staging with production, so the front office tests with real data.
set -e
pg_dump "$PROD_DATABASE_URL" --format=custom --file=/tmp/prod.dump
pg_restore --clean --no-owner --dbname="$STAGING_DATABASE_URL" /tmp/prod.dump
rclone sync nimbus:parlasubito-prod nimbus:parlasubito-staging
rm /tmp/prod.dump
