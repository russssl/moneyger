FROM node:22-alpine AS builder

ARG PUBLIC_ENVIRONMENT

ENV SKIP_ENV_VALIDATION=true
ENV PUBLIC_ENVIRONMENT=${PUBLIC_ENVIRONMENT}

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN corepack enable && pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build

FROM node:22-alpine AS deps

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN corepack enable && pnpm install --frozen-lockfile --prod

FROM node:22-alpine

# The release this image was built from, shown in the app
ARG APP_VERSION
ENV APP_VERSION=${APP_VERSION}
ENV NODE_ENV=production
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/src/server/db/migrations ./src/server/db/migrations

USER node

EXPOSE 3000

CMD ["sh", "-c", "node dist-server/migrate.mjs && exec node dist-server/index.mjs"]
