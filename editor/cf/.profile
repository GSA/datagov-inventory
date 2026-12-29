#!/bin/bash

set -o errexit
set -o pipefail

if [[ "${BASIC_AUTH_ENABLED}" == "false" ]]; then
    echo "Basic auth disabled"
    exit 0
fi

function vcap_get_secret () {
    echo "$VCAP_SERVICES" | jq --raw-output --arg key "$1" \
        '.[][] | select(.name == "datagov-inventory-secrets") | .credentials[$key] // empty'
}

PROXY_USER=$(vcap_get_secret PROXY_USER)
PROXY_PASSWORD=$(vcap_get_secret PROXY_PASSWORD)
if [[ -z "$PROXY_USER" || -z "$PROXY_PASSWORD" ]]; then
    echo "datagov-inventory-secrets must provide PROXY_USER and PROXY_PASSWORD" >&2
    exit 1
fi

echo "$PROXY_USER:$(openssl passwd -apr1 "$PROXY_PASSWORD")" > "${HOME}/.htpasswd"
