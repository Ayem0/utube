ARG BUN_VERSION=1.4.2
ARG ALPINE_VERSION=3.24

FROM oven/bun:${BUN_VERSION}-alpine AS bun-runtime

FROM alpine:${ALPINE_VERSION} AS base

ARG FFMPEG_VERSION=8.1.3-r0

RUN apk add --no-cache \
    "ffmpeg=${FFMPEG_VERSION}" \
    ca-certificates \
    libgcc \
    libstdc++

COPY --from=bun-runtime /usr/local/bin/bun /usr/local/bin/bun

RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx \
    && mkdir -p /usr/local/bun-node-fallback-bin \
    && ln -s /usr/local/bin/bun /usr/local/bun-node-fallback-bin/node

ENV BUN_INSTALL_BIN=/usr/local/bin
ENV BUN_RUNTIME_TRANSPILER_CACHE_PATH=0
ENV PATH="${PATH}:/usr/local/bun-node-fallback-bin"


WORKDIR /app

# Stage 1: Prune the monorepo
FROM base AS pruner
RUN bun add -g turbo
COPY . .

RUN turbo telemetry disable

# video-processing-container is the name of the app in package.json
RUN turbo prune @repo/video-processing-worker --docker

# Stage 2: Install dependencies and build
FROM base AS builder
# Copy json and lockfile to install dependencies first (Docker cache optimization)
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/bun.lock* ./

# Install dependencies using Bun
RUN bun install --frozen-lockfile

# Copy actual source files
COPY --from=pruner /app/out/full/ .

# Build the app using Turbo
RUN bunx turbo run build --filter=@repo/video-processing-worker



# Stage 3: Runner
FROM base AS runner

# Copy built application from builder stage
COPY --from=builder /app .

# Set the working directory to the worker's application folder
WORKDIR /app/apps/video-processing-worker

# Expose 8080 port (match src/index.ts VideoProcessingContainer default port)
EXPOSE 8080

# Run the index.ts file using the bun runtime
CMD ["bun", "run", "dist/index.mjs"]
