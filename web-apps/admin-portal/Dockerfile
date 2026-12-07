# Build from monorepo root:
#   docker build -f web-apps/admin-portal/Dockerfile .
#
# Railway: Root Directory = / (repo root), Dockerfile path = web-apps/admin-portal/Dockerfile
FROM node:20-bookworm-slim AS build
WORKDIR /app

ARG VITE_API_BASE_URL=https://mart-production-cdeb28ec.up.railway.app
ARG VITE_TENANT_ID=00000000-0000-0000-0000-000000000001
ARG VITE_FACILITY_ID=00000000-0000-0000-0000-000000000002
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_TENANT_ID=$VITE_TENANT_ID
ENV VITE_FACILITY_ID=$VITE_FACILITY_ID

# Minimal workspace so React is hoisted to /app/node_modules
# (tsc resolves imports from packages/mart-app via parent node_modules).
COPY packages/mart-app /app/packages/mart-app
COPY web-apps/admin-portal /app/web-apps/admin-portal
RUN printf '%s\n' \
  '{' \
  '  "name": "mart-admin-build",' \
  '  "private": true,' \
  '  "workspaces": ["packages/mart-app", "web-apps/admin-portal"]' \
  '}' > /app/package.json \
  && npm install \
  && npm run build -w admin-portal

FROM nginx:1.27-alpine AS runtime
# Railway injects PORT (often not 80). Only substitute PORT so $uri stays intact.
COPY web-apps/admin-portal/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/web-apps/admin-portal/dist /usr/share/nginx/html
ENV PORT=80
ENV NGINX_ENVSUBST_FILTER=^PORT$
EXPOSE 80
HEALTHCHECK CMD wget -qO- "http://127.0.0.1:${PORT:-80}/" >/dev/null || exit 1
