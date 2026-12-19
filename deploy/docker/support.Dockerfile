# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
# Verified internal supporting images. Publication and host deployment need separate approval.
ARG SOURCE_DATE_EPOCH=1792485048
FROM --platform=$BUILDPLATFORM golang:1.27.5-bookworm@sha256:d4287285014a0f2664e06158c254c19ac707abbdc2120e66cf6a5b6b6d29ed8f AS gosu-builder
ENV GOTOOLCHAIN=local CGO_ENABLED=0 GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org
WORKDIR /src
ADD --checksum=sha256:33d7537d588ea49458b9509bcf4554bdf5ceacc66da71e5caa1058ea3b689c3b https://codeload.github.com/tianon/gosu/tar.gz/6456aaa0f3c854d199d0f037f068eb97515b7513 /source.tar.gz
RUN tar -xzf /source.tar.gz --strip-components=1 -C /src && rm /source.tar.gz
COPY deploy/docker/support/go.mod deploy/docker/support/go.sum deploy/docker/support/locks.sha256 /locks/
RUN cmp go.mod /locks/go.mod && cmp go.sum /locks/go.sum \
    && cd /locks && sha256sum -c locks.sha256 \
    && cd /src && go mod download && go mod verify && go test -mod=readonly ./...
ARG TARGETOS
ARG TARGETARCH
# Preserve symbols/build metadata for vulnerability analysis (do not use -s).
RUN test "$TARGETOS" = linux && case "$TARGETARCH" in amd64|arm64) ;; *) exit 1;; esac \
    && GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -mod=readonly -trimpath -buildvcs=false \
      -ldflags='-w -buildid=' -o /out/gosu . \
    && go version -m /out/gosu | tee /out/build-info.txt \
    && grep -q 'go1.27.5' /out/build-info.txt \
    && cmp go.mod /locks/go.mod && cmp go.sum /locks/go.sum

FROM scratch AS postgres-packages
# busybox/busybox-binsh/ssl_client differ by architecture only because Alpine has not yet
# published 1.37.0-r35 for aarch64 (checked 2026-12-19; x86_64 r32 was withdrawn). Realign
# aarch64 to r35, and drop the per-architecture checks below, once it appears.
ADD --checksum=sha256:a3b1ce37f7196f6996a01815b530cbabbef2240880d453302b5a6e5bc9f24dc2 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/busybox-1.37.0-r35.apk /amd64/busybox.apk
ADD --checksum=sha256:be137b9cc3e728ce2535d1f32eaeb7700865e7595562c61a2962913e21bf7b6e https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/busybox-binsh-1.37.0-r35.apk /amd64/busybox-binsh.apk
ADD --checksum=sha256:80d68aab6e9dbab419e3c0b1db4ad09ba3bd383fcb70661508fc2f1a2625bbcf https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/ssl_client-1.37.0-r35.apk /amd64/ssl_client.apk
ADD --checksum=sha256:4d83ddbbfb98473a7a203abcef0388a1ded210d9e08d9605cc3efb1f5904c817 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/libcrypto3-3.5.10-r0.apk /amd64/libcrypto3.apk
ADD --checksum=sha256:f854b75592662f5cf4057386deda2af70b88cf24c688ab516c45bb08039534a4 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/libssl3-3.5.10-r0.apk /amd64/libssl3.apk
ADD --checksum=sha256:b7d56295eab909875e724992b53ccc242fa792b40d682f303595f958a97b0224 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/libxml2-2.13.9-r5.apk /amd64/libxml2.apk
ADD --checksum=sha256:c5a1ead1ac402f4afe3974f4d10c2de3d29bd48c04bfb62501202c88dccc1b37 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86_64/krb5-libs-1.22.4-r0.apk /amd64/krb5-libs.apk
ADD --checksum=sha256:eaeb4010d202044699cf0d58dcf4359bc05091d30cc32f1697daa984a7ec1d00 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/busybox-1.37.0-r32.apk /arm64/busybox.apk
ADD --checksum=sha256:532756e34e7416f67a49a95823a37930657edb122b59c43f4c30488558ad52c5 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/busybox-binsh-1.37.0-r32.apk /arm64/busybox-binsh.apk
ADD --checksum=sha256:35ae2327d35ec12592ee3e46718dbcb42cac665ec16a1b0b430c331cd4628a97 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/ssl_client-1.37.0-r32.apk /arm64/ssl_client.apk
ADD --checksum=sha256:98038bb712e8e3e9c89e892760c509c4ae2f48a8052d5a5d10973b69c0379ee2 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/libcrypto3-3.5.10-r0.apk /arm64/libcrypto3.apk
ADD --checksum=sha256:48f49e5943321632c10d331fe6b27e4e5340df1573f5ee3a42fbe37b63311dc4 https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/libssl3-3.5.10-r0.apk /arm64/libssl3.apk
ADD --checksum=sha256:1b955e97abfb07f24a1d6d4b7699be8f4f55fc180fd1f8191408335c36bf603c https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/libxml2-2.13.9-r5.apk /arm64/libxml2.apk
ADD --checksum=sha256:7f2a9e3f392569faa3c74fe97d4349cc69052e1036c4a0b39d528431e027425d https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/krb5-libs-1.22.4-r0.apk /arm64/krb5-libs.apk

FROM postgres:16.16-alpine3.24@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d AS postgres-candidate
ARG TARGETARCH
COPY --from=gosu-builder --chmod=0755 /out/gosu /usr/local/bin/gosu
COPY --from=gosu-builder /out/build-info.txt /usr/local/share/operix/gosu-build-info.txt
# Official Alpine fixes for busybox, OpenSSL, libxml2 and krb5 HIGH advisories. Local APKs are
# checksum-pinned AND verified against the base's Alpine keys. No --allow-untrusted,
# repository rewrite, general upgrade, or other package changes.
RUN --network=none --mount=from=postgres-packages,target=/packages,readonly \
    case "$TARGETARCH" in amd64) bb=r35;; arm64) bb=r32;; *) exit 1;; esac \
    && apk info -v | sort > /tmp/packages.before \
    && apk add --no-cache --no-network "/packages/$TARGETARCH/busybox.apk" "/packages/$TARGETARCH/busybox-binsh.apk" "/packages/$TARGETARCH/ssl_client.apk" "/packages/$TARGETARCH/libcrypto3.apk" "/packages/$TARGETARCH/libssl3.apk" "/packages/$TARGETARCH/libxml2.apk" "/packages/$TARGETARCH/krb5-libs.apk" \
    && apk info -v | sed -e "s/^busybox-1\.37\.0-$bb\$/busybox-1.37.0-r31/" -e "s/^busybox-binsh-1\.37\.0-$bb\$/busybox-binsh-1.37.0-r31/" -e "s/^ssl_client-1\.37\.0-$bb\$/ssl_client-1.37.0-r31/" -e 's/^libcrypto3-3\.5\.10-r0$/libcrypto3-3.5.9-r0/' -e 's/^libssl3-3\.5\.10-r0$/libssl3-3.5.9-r0/' -e 's/^libxml2-2\.13\.9-r5$/libxml2-2.13.9-r2/' -e 's/^krb5-libs-1\.22\.4-r0$/krb5-libs-1.22.3-r0/' | sort | cmp - /tmp/packages.before \
    && apk info -v | grep -qx "busybox-1.37.0-$bb" \
    && apk info -v | grep -qx "busybox-binsh-1.37.0-$bb" \
    && apk info -v | grep -qx "ssl_client-1.37.0-$bb" \
    && apk info -v | grep -qx 'libcrypto3-3.5.10-r0' \
    && apk info -v | grep -qx 'libssl3-3.5.10-r0' \
    && apk info -v | grep -qx 'libxml2-2.13.9-r5' \
    && apk info -v | grep -qx 'krb5-libs-1.22.4-r0' \
    && rm /tmp/packages.before
# Preserve Alpine's upstream UID/GID (70). GID 999 belongs to ping on this base;
# never repurpose it. Physical reuse of Bookworm databases is not authorized.
RUN test "$(id -u postgres)" = 70 && test "$(id -g postgres)" = 70 \
    && gosu --version | grep -q '1.19 (go1.27.5' \
    && test "$(gosu postgres id -u)" = 70
LABEL org.opencontainers.image.title="Operix internal PostgreSQL 16.16 candidate" \
      org.opencontainers.image.version="16.16-operix.3" \
      io.operix.gosu.source="6456aaa0f3c854d199d0f037f068eb97515b7513" \
      io.operix.alpine.packages="busybox=amd64:1.37.0-r35|arm64:1.37.0-r32,busybox-binsh=amd64:1.37.0-r35|arm64:1.37.0-r32,ssl_client=amd64:1.37.0-r35|arm64:1.37.0-r32,libcrypto3=3.5.10-r0,libssl3=3.5.10-r0,libxml2=2.13.9-r5,krb5-libs=1.22.4-r0" \
      io.operix.adoption="fresh volume or separately approved logical restore"

FROM scratch AS redis-packages
ADD --checksum=sha256:67e1e173513bb4d066b8961c3c3c445822567a744d5ed3b3a2c1eb384077cd5c https://dl-cdn.alpinelinux.org/alpine/v3.21/main/x86_64/busybox-1.37.0-r15.apk /amd64/busybox.apk
ADD --checksum=sha256:4954cf9708800af5ec91606b746e08e1553ea13b0e3a807e6147c06c5cdaa5bd https://dl-cdn.alpinelinux.org/alpine/v3.21/main/x86_64/busybox-binsh-1.37.0-r15.apk /amd64/busybox-binsh.apk
ADD --checksum=sha256:478b3e128a19f09bd77344101f0ee212dfb7e9a4a4fa0044df6c308cda2778b9 https://dl-cdn.alpinelinux.org/alpine/v3.21/main/x86_64/ssl_client-1.37.0-r15.apk /amd64/ssl_client.apk
ADD --checksum=sha256:2e68f256500e52f2a99b82d19a9499fa8bd8c4ef5621eeec0a575618811b9130 https://dl-cdn.alpinelinux.org/alpine/v3.21/main/aarch64/busybox-1.37.0-r15.apk /arm64/busybox.apk
ADD --checksum=sha256:172a21fac20f22e96424f187bf5bc8a57bf515180693df1f0225c19aeffd13d5 https://dl-cdn.alpinelinux.org/alpine/v3.21/main/aarch64/busybox-binsh-1.37.0-r15.apk /arm64/busybox-binsh.apk
ADD --checksum=sha256:2667d7f96ede5377d11888c7c9d2c2aa10465beac6febccd44e4ce34c368e102 https://dl-cdn.alpinelinux.org/alpine/v3.21/main/aarch64/ssl_client-1.37.0-r15.apk /arm64/ssl_client.apk

FROM redis:7.4.12-alpine3.21@sha256:c5d34a98396a4775e223c74e929162c35c5a2182901ba26b50ade939941ce14b AS redis-candidate
ARG TARGETARCH
# Base already ships libcrypto3/libssl3 3.3.7-r2. Only busybox packages change here.
# Local APKs are checksum-pinned above AND verified against the base's Alpine keys.
# No --allow-untrusted, repository rewrite, general upgrade, or other package changes.
RUN --network=none --mount=from=redis-packages,target=/packages,readonly \
    case "$TARGETARCH" in amd64|arm64) ;; *) exit 1;; esac \
    && apk info -v | sort > /tmp/packages.before \
    && apk add --no-cache --no-network "/packages/$TARGETARCH/busybox.apk" "/packages/$TARGETARCH/busybox-binsh.apk" "/packages/$TARGETARCH/ssl_client.apk" \
    && apk info -v | sed -e 's/^busybox-1\.37\.0-r15$/busybox-1.37.0-r14/' -e 's/^busybox-binsh-1\.37\.0-r15$/busybox-binsh-1.37.0-r14/' -e 's/^ssl_client-1\.37\.0-r15$/ssl_client-1.37.0-r14/' | sort | cmp - /tmp/packages.before \
    && apk info -v | grep -qx 'busybox-1.37.0-r15' \
    && apk info -v | grep -qx 'busybox-binsh-1.37.0-r15' \
    && apk info -v | grep -qx 'ssl_client-1.37.0-r15' \
    && rm /tmp/packages.before
LABEL org.opencontainers.image.title="Operix internal Redis 7.4.12 candidate" \
      org.opencontainers.image.version="7.4.12-operix.2" \
      io.operix.alpine.packages="busybox=1.37.0-r15,busybox-binsh=1.37.0-r15,ssl_client=1.37.0-r15" \
      io.operix.adoption="candidate-only; separate publication approval required"
