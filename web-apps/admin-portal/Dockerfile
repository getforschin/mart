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

COPY packages/mart-app /app/packages/mart-app
COPY web-apps/admin-portal /app/web-apps/admin-portal

WORKDIR /app/web-apps/admin-portal
# Install admin deps, then hoist React so tsc can resolve it from packages/mart-app
# (node walks up to /app/node_modules from that package).
RUN npm install \
  && mkdir -p /app/node_modules \
  && ln -sfn /app/web-apps/admin-portal/node_modules/react /app/node_modules/react \
  && ln -sfn /app/web-apps/admin-portal/node_modules/react-dom /app/node_modules/react-dom \
  && ln -sfn /app/web-apps/admin-portal/node_modules/react-router-dom /app/node_modules/react-router-dom \
  && ln -sfn /app/web-apps/admin-portal/node_modules/@types /app/node_modules/@types \
  && ln -sfn /app/web-apps/admin-portal/node_modules/uqr /app/node_modules/uqr \
  && npm run build

FROM nginx:1.27-alpine AS runtime
# Railway injects PORT (often not 80). Only substitute PORT so $uri stays intact.
COPY web-apps/admin-portal/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/web-apps/admin-portal/dist /usr/share/nginx/html
ENV PORT=80
ENV NGINX_ENVSUBST_FILTER=^PORT$
EXPOSE 80
HEALTHCHECK CMD wget -qO- "http://127.0.0.1:${PORT:-80}/" >/dev/null || exit 1
