#!/bin/sh
# Lists your contacts. Permission: contacts:read.
set -eu
curl --fail-with-body --silent --show-error \
  -H "Authorization: Bearer ${MAILORA_API_KEY:?set MAILORA_API_KEY first}" \
  "https://api.mailora.me/v1/contacts"
