# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.33.4 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

ARG STRAPI_URL
ARG STRAPI_API_TOKEN
ARG UMAMI_HOST
ARG STRAPI_PREVIEW_SECRET
ARG FEED_AUDIO_TRACKING_ENABLED
ARG NEXT_TELEMETRY_DISABLED=1
ARG CATEGORY_ACTIVE_MONTHS
ARG STRAPI_INVALIDATION_SECRET
ARG FEED_INVALIDATION_TOKEN
ARG NEXT_PUBLIC_DOMAIN
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID
ARG NOINDEX_HOSTS
ARG DIAGNOSTICS_TOKEN
ARG UMAMI_PASSWORD
ARG UMAMI_USERNAME
ARG UMAMI_WEBSITE_ID

COPY tsconfig.json next.config.ts instrumentation.ts CHANGELOG.md ./
COPY public public
COPY app app
COPY src src
RUN pnpm build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN chown node:node /app

COPY --chown=node:node --from=build /app/.next/standalone ./
COPY --chown=node:node --from=build /app/.next/static ./.next/static
COPY --chown=node:node --from=build /app/public ./public
COPY --chown=node:node --from=build /app/CHANGELOG.md ./CHANGELOG.md
RUN mkdir -p /app/.feed-cache && chown node:node /app/.feed-cache

USER node
EXPOSE 3000

CMD ["node", "server.js"]
