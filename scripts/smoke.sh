#!/usr/bin/env bash
# Negative checks against a deployed origin: ./scripts/smoke.sh https://<origin>
set -u
O="${1:?origin}"
code() { curl -s -o /dev/null -w "%{http_code}" "$@"; }
fail=0
check() { [ "$2" = "$3" ] && echo "ok   $1 ($2)" || { echo "FAIL $1: got $2 want $3"; fail=1; }; }
check "no token on /mcp" "$(code -X POST "$O/mcp" -H 'content-type: application/json' -d '{}')" 401
check "garbage token on /mcp" "$(code -X POST "$O/mcp" -H 'authorization: Bearer nope' -d '{}')" 401
check "bad redirect_uri on /authorize" "$(code "$O/authorize?response_type=code&client_id=x&redirect_uri=https://evil.example/cb&code_challenge=x&code_challenge_method=S256")" 400
exit $fail
