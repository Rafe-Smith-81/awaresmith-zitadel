FROM node:24-alpine@sha256:a34ab6d7f6f4813f4d0c5469d74685604b962fbdbf5793a7bc7b4998ecb867c8
WORKDIR /app
# The app runs node only (entrypoint.sh -> node apps/login/server.js). The base image's npm, npx, corepack and
# yarn are never used, and npm's own node_modules carried this image's remaining HIGH findings (undici,
# brace-expansion; awaresmith as.5, 2026-11-06), so the runtime image drops all four.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
# Alpine security fixes newer than the base digest (awaresmith as.8.1, 2026-12-10): busybox CVE-2026-140044 and OpenSSL
# CVE-2026-107494 and -124709 were the image's 7 HIGH, and every node:24-alpine digest that ships them is under 14 days
# old. apk takes them from Alpine's signed repository. Bump APK_REFRESH to re-run the layer past a cache.
ARG APK_REFRESH=2026-12-10
RUN echo "apk refresh ${APK_REFRESH}" && apk upgrade --no-cache
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs
# If /.env-file/.env is mounted into the container, its variables are made available to the server before it starts up.
RUN mkdir -p /.env-file && touch /.env-file/.env && chown -R nextjs:nodejs /.env-file

COPY --chown=nextjs:nodejs .next/standalone ./

USER nextjs
ENV HOSTNAME="::" \
    PORT="3000" \
    NODE_ENV="production" \
    NODE_OPTIONS="--use-openssl-ca --require /app/load-ssl-cert-dir.cjs" \
    SSL_CERT_FILE="/etc/ssl/certs/ca-certificates.crt" \
    ZITADEL_TLS_ENABLED="false" \
    OTEL_SERVICE_NAME="zitadel-login" \
    OTEL_EXPORTER_OTLP_PROTOCOL="http/protobuf"

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD ["/usr/local/bin/node", "/app/healthcheck.mjs", "/ui/v2/login/ready"]
ENTRYPOINT ["/app/entrypoint.sh", "node", "apps/login/server.js"]
