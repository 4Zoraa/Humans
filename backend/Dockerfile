# syntax=docker/dockerfile:1
#
# The repository is an npm-workspaces monorepo with a single lockfile at the
# root, so every stage installs from the repository root context.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci

FROM deps AS build
WORKDIR /app
COPY backend ./backend
RUN npm run prisma:generate && npm run build:backend

# One-shot tooling image for `prisma migrate deploy` / seeding (dev deps kept).
FROM build AS migrate
WORKDIR /app/backend
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --omit=dev && npm cache clean --force
# The generated Prisma client (schema-specific) is a build artifact.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/backend/dist ./backend/dist
COPY backend/prisma ./backend/prisma
RUN chown -R node:node /app
USER node
WORKDIR /app/backend
EXPOSE 3000
CMD ["node", "dist/main"]
