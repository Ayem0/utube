# syntax=docker/dockerfile:1

ARG BUN_VERSION=1.4.2
ARG ALPINE_VERSION=3.24

FROM oven/bun:${BUN_VERSION}-alpine AS bun-runtime

# --------------------------------------------------
# Base
# --------------------------------------------------
FROM alpine:${ALPINE_VERSION} AS base

RUN apk add --no-cache \
    ca-certificates \
    libgcc \
    libstdc++

COPY --from=bun-runtime /usr/local/bin/bun /usr/local/bin/bun

RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx \
    && mkdir -p /usr/local/bun-node-fallback-bin \
    && ln -s /usr/local/bin/bun /usr/local/bun-node-fallback-bin/node

ENV BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 \
    TURBO_TELEMETRY_DISABLED=1 \
    PATH="${PATH}:/usr/local/bun-node-fallback-bin"

WORKDIR /app

# --------------------------------------------------
# Stage 1: Prune the monorepo
# --------------------------------------------------
FROM base AS pruner

ARG TURBO_VERSION

ENV BUN_INSTALL=/root/.bun
ENV PATH="${BUN_INSTALL}/bin:${PATH}"

COPY package.json ./

# Use the Turbo version declared in the root package.json
# unless explicitly overridden with a build argument.
RUN set -eu; \
    turbo_version="${TURBO_VERSION:-$(bun -p 'require("./package.json").devDependencies?.turbo ?? require("./package.json").dependencies?.turbo ?? ""')}"; \
    test -n "${turbo_version}"; \
    bun add -g "turbo@${turbo_version}"

COPY . .

RUN turbo prune @repo/video-processing-container --docker

# --------------------------------------------------
# Stage 2: Install dependencies and build
# --------------------------------------------------
FROM base AS builder

COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/bun.lock* ./

RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --ignore-scripts

COPY --from=pruner /app/out/full/ .

RUN bunx --no-install turbo run build \
    --filter=@repo/video-processing-container

# --------------------------------------------------
# Stage 3: Production runtime
# --------------------------------------------------
FROM base AS runner

ARG TARGETARCH

ARG FFMPEG_VERSION=9.0.2
ARG FFMPEG_BUILD_DATE=20261112
ARG FFMPEG_RELEASE_TAG=v9.0.2-12Nov26-3a3c423a0185

ARG FFMPEG_SHA256_AMD64=2a5a3a7d5310c2ab12fce9f8b34bee6c10e71b995e0937383e6094611fb6a3a6
ARG FFMPEG_SHA256_ARM64=abd32cbf7fa666b25b7a3e144ec86a6cd7c59f5a9b5e98211ff06b4d6d73c837

# Download and verify the static FFmpeg binary.
RUN set -eux; \
    case "${TARGETARCH}" in \
        amd64) checksum="${FFMPEG_SHA256_AMD64}" ;; \
        arm64) checksum="${FFMPEG_SHA256_ARM64}" ;; \
        *) echo "Unsupported architecture: ${TARGETARCH}"; exit 1 ;; \
    esac; \
    apk add --no-cache --virtual .ffmpeg-install-deps curl; \
    curl -fsSL --retry 3 \
        "https://github.com/start-the-fire/ffmpeg-musl-forge/releases/download/${FFMPEG_RELEASE_TAG}/ffmpeg-${FFMPEG_VERSION}-${FFMPEG_BUILD_DATE}-${TARGETARCH}" \
        -o /usr/local/bin/ffmpeg; \
    echo "${checksum}  /usr/local/bin/ffmpeg" | sha256sum -c -; \
    chmod 755 /usr/local/bin/ffmpeg; \
    apk del .ffmpeg-install-deps; \
    ffmpeg -version

ENV NODE_ENV=production

# Create an unprivileged runtime user.
RUN addgroup -S app \
    && adduser -S -G app -h /home/app app

COPY --from=builder --chown=app:app /app .

WORKDIR /app/apps/video-processing-container

USER app

EXPOSE 8080

CMD ["bun", "run", "dist/index.mjs"]