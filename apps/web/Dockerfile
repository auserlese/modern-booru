# Build context is the repo root: docker build -f apps/web/Dockerfile .
FROM node:26.13.1-alpine AS build
RUN npm install --global pnpm@12.21.0
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/api-client/package.json packages/api-client/
COPY packages/schemas/package.json packages/schemas/
COPY packages/query/package.json packages/query/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @unibooru/web...

COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
# The browser calls its own origin: /api is proxied to the API by the nginx below.
ENV VITE_API_BASE_URL=/api
# Vite inlines VITE_ variables into the browser bundle at build time, so PostHog needs them here, not at runtime.
# Blank leaves analytics off.
ARG VITE_PUBLIC_POSTHOG_PROJECT_TOKEN=
ARG VITE_PUBLIC_POSTHOG_HOST=
ENV VITE_PUBLIC_POSTHOG_PROJECT_TOKEN=$VITE_PUBLIC_POSTHOG_PROJECT_TOKEN \
    VITE_PUBLIC_POSTHOG_HOST=$VITE_PUBLIC_POSTHOG_HOST
RUN pnpm --filter @unibooru/web build \
 && pnpm --filter @unibooru/web deploy --prod --legacy /out

# Renders every page on the server. It is not published: nginx (the `web` target) is the only way in.
FROM node:26.13.1-alpine AS server
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    API_INTERNAL_URL=http://api:3000
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/build ./build
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/healthz"]
CMD ["node_modules/.bin/react-router-serve", "./build/server/index.js"]

FROM nginxinc/nginx-unprivileged:1.29-alpine AS web
ENV API_UPSTREAM=api:3000 \
    IMAGOR_UPSTREAM=imagor:8000 \
    SSR_UPSTREAM=ssr:3000 \
    NGINX_RESOLVER=127.0.0.11 \
    TRUSTED_PROXY_CIDR=172.16.0.0/12 \
    NGINX_ENVSUBST_FILTER='^(API_UPSTREAM|IMAGOR_UPSTREAM|SSR_UPSTREAM|NGINX_RESOLVER|TRUSTED_PROXY_CIDR)$'
COPY apps/web/docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY apps/web/docker/snippets/ /etc/nginx/snippets/
# Only the hashed assets and the favicon: every page comes from the server.
COPY --from=build /app/apps/web/build/client /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=5 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
