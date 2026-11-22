# Build context is the repo root: docker build -f apps/web/Dockerfile .
FROM node:26.13.1-alpine AS build
RUN npm install --global pnpm@12.21.0
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/api-client/package.json packages/api-client/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @nocturne/web...

COPY tsconfig.base.json ./
COPY packages/api-client packages/api-client
COPY apps/web apps/web
RUN pnpm --filter @nocturne/web build

FROM nginx:1.29-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/build/client /usr/share/nginx/html
EXPOSE 80
