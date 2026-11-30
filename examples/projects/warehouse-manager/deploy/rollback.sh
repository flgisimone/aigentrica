#!/bin/sh
# Goes back to the previous version if the deploy goes wrong.
set -eu
ssh deploy@warehouse.ortofrutta-emilia.example \
  "docker service update --image ghcr.io/ortofrutta-emilia/warehouse:previous warehouse_app"
