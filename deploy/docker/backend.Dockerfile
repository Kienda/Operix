# syntax=docker/dockerfile:1.7
# musl build: Prisma engines and native modules (argon2) must match the Alpine runtime.
FROM node:26-alpine3.24@sha256:5ad993aa6dbdfde1ee44f2e9d3cfba127e9985815965d4269b7ade77b54a8392 AS build
RUN apk add --no-cache python3 make g++ openssl && npm install --global pnpm@11.1.3
WORKDIR /build/backend
COPY backend/ ./
RUN pnpm install --frozen-lockfile
RUN pnpm build --force
RUN node -e "require('fs').writeFileSync('/build/migrations.json',JSON.stringify(require('fs').readdirSync('packages/database/prisma/migrations').filter(n=>/^\\d{14}_/.test(n))))"
# deploy --legacy supports this repository's non-injected workspace packages.
RUN pnpm --filter @operix/api deploy --legacy --prod /out/api \
    && pnpm --filter @operix/worker deploy --legacy --prod /out/worker
# pnpm deploy omits Prisma's generated sibling directory. Copy the engine generated
# in this Linux build into each deployment's actual @prisma/client resolution.
COPY deploy/docker/copy-prisma.cjs /build/copy-prisma.cjs
RUN node /build/copy-prisma.cjs

FROM scratch AS runtime-packages
# busybox/busybox-binsh/ssl_client differ by architecture only because Alpine has not yet
# published 1.37.0-r35 for aarch64 (checked 2026-12-19; x86_64 r32 was withdrawn). Realign
# aarch64 to r35, and drop the per-architecture checks below, once it appears.
ADD --checksum=sha256:a3b1ce37f7196f6996a01815b530cbabbef2240880d453302b5a6e5bc9f24dc2 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/busybox-1.37.0-r35.apk /amd64/busybox.apk
ADD --checksum=sha256:be137b9cc3e728ce2535d1f32eaeb7700865e7595562c61a2962913e21bf7b6e https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/busybox-binsh-1.37.0-r35.apk /amd64/busybox-binsh.apk
ADD --checksum=sha256:80d68aab6e9dbab419e3c0b1db4ad09ba3bd383fcb70661508fc2f1a2625bbcf https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/ssl_client-1.37.0-r35.apk /amd64/ssl_client.apk
ADD --checksum=sha256:4d83ddbbfb98473a7a203abcef0388a1ded210d9e08d9605cc3efb1f5904c817 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/libcrypto3-3.5.10-r0.apk /amd64/libcrypto3.apk
ADD --checksum=sha256:f854b75592662f5cf4057386deda2af70b88cf24c688ab516c45bb08039534a4 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/libssl3-3.5.10-r0.apk /amd64/libssl3.apk
ADD --checksum=sha256:eaeb4010d202044699cf0d58dcf4359bc05091d30cc32f1697daa984a7ec1d00 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/busybox-1.37.0-r32.apk /arm64/busybox.apk
ADD --checksum=sha256:532756e34e7416f67a49a95823a37930657edb122b59c43f4c30488558ad52c5 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/busybox-binsh-1.37.0-r32.apk /arm64/busybox-binsh.apk
ADD --checksum=sha256:35ae2327d35ec12592ee3e46718dbcb42cac665ec16a1b0b430c331cd4628a97 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/ssl_client-1.37.0-r32.apk /arm64/ssl_client.apk
ADD --checksum=sha256:98038bb712e8e3e9c89e892760c509c4ae2f48a8052d5a5d10973b69c0379ee2 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/libcrypto3-3.5.10-r0.apk /arm64/libcrypto3.apk
ADD --checksum=sha256:48f49e5943321632c10d331fe6b27e4e5340df1573f5ee3a42fbe37b63311dc4 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/libssl3-3.5.10-r0.apk /arm64/libssl3.apk

# Node 24 on Alpine 3.24 by digest. Debian's libssl3t64 carries unfixed (fix_deferred)
# HIGH advisories; Alpine ships the fix. Only the listed packages change: official APKs,
# SHA256-pinned and signature-verified against the base's Alpine keys, installed offline
# with an exact inventory check. npm/npx/corepack/yarn are removed: the runtime never
# installs packages and their bundled dependencies carried the remaining findings.
FROM node:26-alpine3.24@sha256:5ad993aa6dbdfde1ee44f2e9d3cfba127e9985815965d4269b7ade77b54a8392 AS base
ARG TARGETARCH
RUN --network=none --mount=from=runtime-packages,target=/packages,readonly \
    case "$TARGETARCH" in amd64) bb=r35;; arm64) bb=r32;; *) exit 1;; esac \
    && apk info -v | sort > /tmp/packages.before \
    && apk add --no-cache --no-network "/packages/$TARGETARCH/busybox.apk" "/packages/$TARGETARCH/busybox-binsh.apk" "/packages/$TARGETARCH/ssl_client.apk" "/packages/$TARGETARCH/libcrypto3.apk" "/packages/$TARGETARCH/libssl3.apk" \
    && apk info -v | sed -e "s/^busybox-1\.37\.0-$bb\$/busybox-1.37.0-r31/" -e "s/^busybox-binsh-1\.37\.0-$bb\$/busybox-binsh-1.37.0-r31/" -e "s/^ssl_client-1\.37\.0-$bb\$/ssl_client-1.37.0-r31/" -e 's/^libcrypto3-3\.5\.10-r0$/libcrypto3-3.5.9-r0/' -e 's/^libssl3-3\.5\.10-r0$/libssl3-3.5.9-r0/' | sort | cmp - /tmp/packages.before \
    && apk info -v | grep -qx "busybox-1.37.0-$bb" \
    && apk info -v | grep -qx "busybox-binsh-1.37.0-$bb" \
    && apk info -v | grep -qx "ssl_client-1.37.0-$bb" \
    && apk info -v | grep -qx 'libcrypto3-3.5.10-r0' \
    && apk info -v | grep -qx 'libssl3-3.5.10-r0' \
    && rm /tmp/packages.before \
    && rm -rf /usr/local/lib/node_modules /opt/yarn-v* /usr/local/bin/npm /usr/local/bin/npx \
      /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/docker-entrypoint.sh \
    && addgroup -S -g 65532 nonroot && adduser -S -D -H -u 65532 -G nonroot -s /sbin/nologin nonroot
# Entrypoints and Compose health checks invoke `node` by name.
ENV PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=production SEED_DEMO_DATA=false
COPY deploy/docker/runtime-env.cjs /opt/operix/runtime-env.cjs
# Release identity is declared after the package layer so it never invalidates it.
ARG OPERIX_RELEASE_METADATA
ENV OPERIX_RELEASE_METADATA=$OPERIX_RELEASE_METADATA OPERIX_MIGRATION_MANIFEST=/opt/operix/migrations.json
LABEL com.operix.release=$OPERIX_RELEASE_METADATA
COPY --from=build /build/migrations.json /opt/operix/migrations.json
USER 65532:65532

FROM base AS api
WORKDIR /app
COPY --from=build --chown=nonroot:nonroot /out/api/ ./
EXPOSE 4000
ENTRYPOINT ["node", "--require", "/opt/operix/runtime-env.cjs"]
CMD ["dist/main.js"]

FROM base AS worker
WORKDIR /app
COPY --from=build --chown=nonroot:nonroot /out/worker/ ./
# The worker is built and scanned but not enabled by the staging deployment.
ENTRYPOINT ["node", "--require", "/opt/operix/runtime-env.cjs"]
CMD ["dist/main.js"]

FROM base AS migrate
WORKDIR /build/backend/packages/database
# Prisma CLI is a dev dependency. Keep it in a dedicated one-shot image only.
COPY --from=build --chown=nonroot:nonroot /build/backend /build/backend
COPY deploy/docker/migrate.cjs /opt/operix/migrate.cjs
ENTRYPOINT ["node", "--require", "/opt/operix/runtime-env.cjs", "/opt/operix/migrate.cjs"]
