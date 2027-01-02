# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.33.4 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
RUN pnpm install --frozen-lockfile

COPY config config
COPY database database
COPY types types
COPY src src
COPY public public
COPY favicon.png ./
RUN pnpm build && pnpm prune --prod

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN chown node:node /app

COPY --chown=node:node --from=build /app/package.json ./
COPY --chown=node:node --from=build /app/tsconfig.json ./
COPY --chown=node:node --from=build /app/node_modules node_modules
COPY --chown=node:node --from=build /app/dist dist
COPY --chown=node:node --from=build /app/public public
COPY --chown=node:node --from=build /app/config/sync config/sync
COPY --chown=node:node --from=build /app/src/plugins/umami-stats src/plugins/umami-stats
COPY --chown=node:node --from=build /app/favicon.png ./

USER node
EXPOSE 3000

CMD ["node_modules/.bin/strapi", "start"]
