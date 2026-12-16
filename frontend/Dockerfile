# syntax=docker/dockerfile:1
#
# Builds the Vite SPA from the monorepo root (single root lockfile) and serves
# it through nginx, which also proxies /api/ to the backend.

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci
COPY frontend ./frontend
# VITE_API_URL is intentionally unset: production builds default to the
# same-origin /api/v1 path served by the nginx proxy.
RUN npm run build:frontend

FROM nginx:1.27-alpine AS runtime
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
