#!/usr/bin/env bash
# DOCKER-FE-1: builds the two front-end images (docker/Dockerfile targets app and career) against a throw-away API host,
# runs each one the way the compose stack will (read-only root filesystem, tmpfs for /tmp and the nginx cache) and probes
# what the image promises: 200 on /, the build-time CSP <meta> carrying the build-arg origin (admin only), the four
# static-host security headers on the document, on the SPA fallback, on a hashed asset, on a plain file, on a dotfile 404 and on an asset 404, immutable caching on
# /assets and none on index.html, the SPA fallback on a deep route, no directory listing, no dotfile, a non-root nginx and
# no server version. A build without the mandatory build-arg must fail. Tears everything down (KEEP_IMAGES=1 keeps the
# images). Needs docker and curl; touches no other container, volume or network on this machine.
set -euo pipefail
cd "$(dirname "$0")/.."

TAG="${SMOKE_TAG:-smoke}"
PORT="${SMOKE_PORT:-8090}"
API_ORIGIN="${SMOKE_API_ORIGIN:-https://api.smoke.invalid}"
APP_IMAGE="koiosmatch-app:${TAG}"
CAREER_IMAGE="koiosmatch-career:${TAG}"
NOARG_IMAGE="koiosmatch-app:${TAG}-noarg"
NAME="koiosmatch-fe-smoke-$$"
BODY_FILE="$(mktemp)"

# Tear down the container, the body file and the images this run built, whatever happened.
cleanup() {
    status=$?
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    rm -f "$BODY_FILE"
    if [ "${KEEP_IMAGES:-0}" != "1" ]; then
        docker image rm -f "$APP_IMAGE" "$CAREER_IMAGE" "$NOARG_IMAGE" >/dev/null 2>&1 || true
    fi
    if [ "$status" -eq 0 ]; then echo "SMOKE GREEN"; else echo "SMOKE RED (exit $status)"; fi
}
trap cleanup EXIT

step() { echo; echo "== $*"; }
ok() { echo "  ✓ $*"; }
fail() { echo "  ✗ $*" >&2; exit 1; }

# Fetches one path: HDR holds the response headers, BODY the body, CODE the status code.
probe() {
    local url="http://127.0.0.1:${PORT}$1"
    HDR="$(curl -sS -D - -o "$BODY_FILE" "$url" | tr -d '\r')"
    BODY="$(cat "$BODY_FILE")"
    CODE="$(printf '%s\n' "$HDR" | head -1 | awk '{print $2}')"
}

# Asserts that the last probe carried header $1 with exactly the value $2 ($3 names the probe in the failure).
header_is() {
    local got count
    count="$(printf '%s\n' "$HDR" | grep -ic "^$1:" || true)"
    [ "$count" = "1" ] || fail "$3: $1 appears $count times, expected once"
    got="$(printf '%s\n' "$HDR" | grep -i "^$1:" | cut -d' ' -f2-)"
    [ "$got" = "$2" ] || fail "$3: $1 is '$got', expected '$2'"
}

# The expected security headers come from the snippet the image ships; vitest pins that snippet to
# STATIC_HOST_SECURITY_HEADERS (src/lib/securityHeaders.nginx.test.ts), so there is one chain from constant to response.
assert_security_headers() {
    local n=0
    while read -r name value; do header_is "$name" "$value" "$1"; n=$((n + 1)); done \
        < <(sed -nE 's/^[[:space:]]*add_header[[:space:]]+([^[:space:]]+)[[:space:]]+"([^"]*)"[[:space:]]+always;.*/\1 \2/p' docker/nginx/security-headers.conf)
    [ "$n" -eq 4 ] || fail "$1: expected 4 security headers in the snippet, parsed $n"
    ok "$1: the four security headers"
}

# Starts an image as the compose stack will and waits until it answers.
run_image() {
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker run -d --name "$NAME" --read-only --tmpfs /tmp --tmpfs /var/cache/nginx \
        -p "127.0.0.1:${PORT}:8080" "$1" >/dev/null
    for _ in $(seq 1 40); do
        if curl -sf -o /dev/null "http://127.0.0.1:${PORT}/"; then return 0; fi
        sleep 0.5
    done
    docker logs "$NAME" >&2 || true
    fail "$1 did not answer on :${PORT} within 20 s"
}

# The checks both images share.
probe_common() {
    local label=$1
    probe /
    [ "$CODE" = "200" ] || fail "$label: GET / answered $CODE"
    printf '%s' "$BODY" | grep -q '<div id="root">' || fail "$label: / is not the SPA document"
    header_is "Cache-Control" "no-cache" "$label /"
    assert_security_headers "$label /"
    printf '%s\n' "$HDR" | grep -qiE '^server: nginx$' || fail "$label: server header leaks a version"
    ok "$label: 200 on /, no-cache, no server version"
    local root_body="$BODY"

    probe /candidates/0f1e2d3c-smoke-route
    [ "$CODE" = "200" ] || fail "$label: deep route answered $CODE (SPA fallback broken)"
    [ "$BODY" = "$root_body" ] || fail "$label: deep route did not serve the entry document"
    header_is "Cache-Control" "no-cache" "$label deep route"
    assert_security_headers "$label deep route"
    ok "$label: SPA fallback serves the entry document"

    local asset
    asset="$(printf '%s' "$root_body" | grep -oE '/assets/[^"]+\.js' | head -1)"
    [ -n "$asset" ] || fail "$label: no /assets/*.js reference in the entry document"
    probe "$asset"
    [ "$CODE" = "200" ] || fail "$label: asset $asset answered $CODE"
    printf '%s\n' "$HDR" | grep -i '^cache-control:' | grep -q 'immutable' || fail "$label: asset is not immutable"
    assert_security_headers "$label asset"
    ok "$label: hashed asset immutable"

    probe /assets/
    [ "$CODE" != "200" ] || fail "$label: /assets/ answered 200"
    printf '%s' "$BODY" | grep -qi 'index of' && fail "$label: directory listing on /assets/"
    assert_security_headers "$label /assets/"
    probe /.env
    [ "$CODE" = "404" ] || fail "$label: /.env answered $CODE"
    assert_security_headers "$label /.env"
    # A real file served by `location /` inherits the server-level include; a commented-out include would show here.
    probe /favicon.png
    [ "$CODE" = "200" ] || fail "$label: /favicon.png answered $CODE"
    assert_security_headers "$label /favicon.png"
    probe /assets/does-not-exist.js
    [ "$CODE" = "404" ] || fail "$label: missing asset answered $CODE"
    assert_security_headers "$label 404"
    ok "$label: no listing, no dotfiles, headers on a 404"

    # The uid of PID 1 (the nginx master), not of an exec shell.
    local uid
    uid="$(docker exec "$NAME" awk '/^Uid:/{print $2}' /proc/1/status)"
    case "$uid" in 0|10001|10002|'') fail "$label: nginx runs as uid '$uid'";; esac
    ok "$label: non-root nginx (uid $uid) on a read-only rootfs"
}

step "build without the mandatory build-arg must fail, for the right reason"
out="$(docker build -q -f docker/Dockerfile --target app -t "$NOARG_IMAGE" . 2>&1)" && fail "the app target built without VITE_API_URL"
printf '%s' "$out" | grep -q "VITE_API_URL build-arg is required" || fail "the app target failed for another reason: $(printf '%s' "$out" | tail -3)"
out="$(docker build -q -f docker/Dockerfile --target career -t "$NOARG_IMAGE" . 2>&1)" && fail "the career target built without VITE_CAREER_API_URL"
printf '%s' "$out" | grep -q "VITE_CAREER_API_URL build-arg is required" || fail "the career target failed for another reason: $(printf '%s' "$out" | tail -3)"
ok "both targets refused with the build-arg message"

step "build app image"
docker build -f docker/Dockerfile --target app --build-arg "VITE_API_URL=${API_ORIGIN}/api" -t "$APP_IMAGE" .
step "build career image"
docker build -f docker/Dockerfile --target career --build-arg "VITE_CAREER_API_URL=${API_ORIGIN}/api" -t "$CAREER_IMAGE" .

step "probe app image"
run_image "$APP_IMAGE"
probe_common "app"
probe /
printf '%s' "$BODY" | grep -q '<meta http-equiv="Content-Security-Policy"' || fail "app: no CSP meta in the entry document"
printf '%s' "$BODY" | grep -oE '<meta http-equiv="Content-Security-Policy" content="[^"]*"' | grep -q "connect-src[^;]*${API_ORIGIN}" \
    || fail "app: connect-src does not carry the build-arg origin ${API_ORIGIN}"
ok "app: CSP meta carries ${API_ORIGIN} in connect-src"

step "probe career image"
run_image "$CAREER_IMAGE"
probe_common "career"
