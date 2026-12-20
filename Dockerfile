# Build
FROM node:24-alpine AS build
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Run: one process, one data folder
FROM node:24-alpine
# The version, from the release (CI passes the tag). /api/health says it; the updater checks it.
ARG OPENWARD_VERSION=dev
LABEL org.opencontainers.image.title=OpenWard \
      org.opencontainers.image.version=$OPENWARD_VERSION
WORKDIR /app
ENV NODE_ENV=production \
    NUXT_DATA_DIR=/data \
    NUXT_RELEASE=$OPENWARD_VERSION \
    PORT=3000
COPY --from=litestream/litestream:0.3.13 /usr/local/bin/litestream /usr/local/bin/litestream
COPY --from=build /app/.output ./.output
COPY docker/litestream.yml /etc/litestream.yml
COPY docker/entrypoint.sh /usr/local/bin/openward
COPY docker/db-tool.mjs /app/db-tool.mjs
RUN chmod +x /usr/local/bin/openward && mkdir -p /data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --start-interval=2s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
ENTRYPOINT ["openward"]
