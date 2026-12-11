# Build context is the repo root: docker build -f docker/api.Dockerfile .
FROM node:26.13.1-alpine AS build
RUN npm install --global pnpm@12.21.0
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/schemas/package.json packages/schemas/
COPY packages/query/package.json packages/query/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @unibooru/api...

COPY tsconfig.base.json ./
COPY packages/schemas packages/schemas
COPY packages/query packages/query
COPY apps/api apps/api
RUN pnpm --filter @unibooru/api build
# The bundle inlines the workspace packages; only the npm dependencies stay external, so ship those and nothing else.
RUN pnpm --filter @unibooru/api --prod deploy --legacy /prod/api \
 && cd /prod/api \
 && rm -rf src test scripts dist Dockerfile drizzle.config.ts tsconfig.json vite.config.ts openapi.json node_modules/@unibooru \
 && cp -r /app/apps/api/dist /app/apps/api/drizzle . \
 && rm -f dist/*.map

FROM node:26.13.1-alpine
# ffmpeg (with ffprobe) builds the video storyboards.
RUN apk add --no-cache ffmpeg
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /prod/api /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.API_PORT ?? 3000}/health/live`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# The same image runs the one-shot migration (`node dist/migrate.cjs`) and the standalone worker (`node dist/worker.cjs`).
CMD ["node", "dist/main.cjs"]
