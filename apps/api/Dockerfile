# Build context is the repo root: docker build -f apps/api/Dockerfile .
FROM node:26.13.1-alpine AS build
RUN npm install --global pnpm@12.21.0
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/schemas/package.json packages/schemas/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @nocturne/api...

COPY tsconfig.base.json ./
COPY packages/schemas packages/schemas
COPY apps/api apps/api
RUN pnpm --filter @nocturne/api build

# Stub: ships the build stage's node_modules. Slimming to prod-only deps comes with the production compose slice.
FROM node:26.13.1-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app /app
USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "dist/main.cjs"]
