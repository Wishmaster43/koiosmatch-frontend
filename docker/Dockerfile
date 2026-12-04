# syntax=docker/dockerfile:1
# DOCKER-FE-1: the two static front-end images of KoiosMatch, built from this repository (build context = repo root).
#   --target app     the admin SPA (`npm run build`, dist/)
#   --target career  the public career site (`npm run build:career`, dist-careersite/)
# Both run nginx 1.28 (the current STABLE line, the same rule as the API web image) from the official unprivileged image:
# non-root (uid 101, never 10001/10002, which are the api and gateway users), listening on 8080, pid and temp files
# under /tmp, so a container runs with a read-only root filesystem plus tmpfs on /tmp and /var/cache/nginx.
# Build-time configuration: VITE_* values are PUBLIC (CLAUDE.md §7) and are baked into the bundle and into the CSP
# <meta> that vite.config.js (app) and careersite/vite.config.ts (career, CAREERSITE-CSP-META-1) write at build time,
# so there is ONE IMAGE PER ENVIRONMENT, tagged per environment:
#   docker build -f docker/Dockerfile --target app --build-arg VITE_API_URL=https://api.example.nl/api \
#     [--build-arg VITE_WORKFLOW_API_URL=… --build-arg VITE_CSRF_URL=… --build-arg VITE_MAP_TILE_URL=… \
#      --build-arg VITE_MAP_TILE_ATTRIBUTION=…] -t koiosmatch-app:<env> .
#   docker build -f docker/Dockerfile --target career --build-arg VITE_CAREER_API_URL=https://api.example.nl/api \
#     -t koiosmatch-career:<env> .
# The career image serves at `/` (VITE_CAREER_BASE stays its default; a sub-path deployment needs its own nginx location
# and is not offered here). Build-args reach Vite as process env (loadEnv merges prefixed process env); an optional arg
# that is unset OR passed empty is removed before the build, so the app keeps its own fallback (workflow base = API base,
# CSRF derived from the API base, OSM tiles) where an empty string would not. scripts/docker-smoke.sh probes both targets.
ARG NODE_IMAGE=node:22-alpine
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.28-alpine

# ---- deps stage: the full dependency tree (vite and its plugins are devDependencies), cached on the lock file ----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# Hard security floor: package.json "engines.node" is the source of truth (DEPS-AUDIT-FE-1; the API mirrors it in
# config/security.php min_node_versions). A base image below it fails here with a readable message, before .npmrc
# engine-strict would refuse npm ci with a less specific one.
RUN node -e 'const f=require("./package.json").engines.node.replace(/[^0-9.]/g,"").split(".").map(Number);const v=process.versions.node.split(".").map(Number);const ok=v[0]>f[0]||(v[0]===f[0]&&(v[1]>f[1]||(v[1]===f[1]&&v[2]>=f[2])));if(!ok){console.error("Node "+process.versions.node+" is below the package.json engines floor "+f.join("."));process.exit(1)}'
# `prepare` only points git at .githooks (|| true): harmless without git and without .git in the context.
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---- source stage: the checkout minus what .dockerignore drops (tests, e2e, env files, build output) ----
FROM deps AS source
COPY . .

# ---- admin build: the API base is mandatory and absolute (its origin lands in connect-src/img-src of the CSP) ----
FROM source AS build-app
ARG VITE_API_URL
ARG VITE_WORKFLOW_API_URL
ARG VITE_CSRF_URL
ARG VITE_MAP_TILE_URL
ARG VITE_MAP_TILE_ATTRIBUTION
RUN case "$VITE_API_URL" in https://*|http://*) ;; *) echo "VITE_API_URL build-arg is required and must be an absolute URL (got '$VITE_API_URL')" >&2; exit 1;; esac
# An empty optional arg is removed from the environment before the build (an empty string would defeat the `||` fallbacks).
RUN for v in VITE_WORKFLOW_API_URL VITE_CSRF_URL VITE_MAP_TILE_URL VITE_MAP_TILE_ATTRIBUTION; do \
      eval "val=\${$v:-}"; if [ -z "$val" ]; then unset "$v"; fi; \
    done && npm run build

# ---- career-site build: its own Vite app (careersite/vite.config.ts; the API base arrives as process env) ----
FROM source AS build-career
ARG VITE_CAREER_API_URL
RUN case "$VITE_CAREER_API_URL" in https://*|http://*) ;; *) echo "VITE_CAREER_API_URL build-arg is required and must be an absolute URL (got '$VITE_CAREER_API_URL')" >&2; exit 1;; esac
RUN npm run build:career

# ---- runtime: one SPA site for both targets (the dist differs, the server does not) ----
FROM ${NGINX_IMAGE} AS runtime
# The security headers are an included snippet, guarded by src/lib/securityHeaders.nginx.test.ts against
# STATIC_HOST_SECURITY_HEADERS; no templates, so the entrypoint writes nothing and the rootfs can be read-only.
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

FROM runtime AS app
COPY --from=build-app /app/dist /usr/share/nginx/html

FROM runtime AS career
COPY --from=build-career /app/dist-careersite /usr/share/nginx/html
