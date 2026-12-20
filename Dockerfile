# Rihla investor demo — production image (linux/amd64).
# A full Node runtime is kept (not Next "standalone") so the container can run
# `prisma migrate deploy` and the demo seed on start; dev-only packages and the
# Next build cache are stripped to keep the image small.

FROM node:26-alpine AS deps
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --ignore-scripts && npx prisma generate

FROM node:26-alpine AS build
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Build-time placeholder only; the real URL comes from the runtime environment.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run build
# Runtime needs: next, @prisma/client (+ generated client), prisma CLI (migrate) and tsx (seed).
RUN npm prune --omit=dev --ignore-scripts \
  && npx prisma generate \
  && rm -rf .next/cache node_modules/.cache

FROM node:26-alpine AS run
RUN apk add --no-cache openssl libc6-compat tini
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json /app/next.config.ts /app/tsconfig.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/src ./src
# /app itself must be writable: the seed / "Reset demo" deletes and recreates .uploads.
RUN mkdir -p /app/.uploads && chown node:node /app /app/.uploads
# Set late so a new commit does not invalidate the cached layers above.
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
USER node
EXPOSE 3000
ENTRYPOINT ["/sbin/tini", "--"]
# Apply migrations, seed demo data on first boot (no-op if data exists), then serve.
CMD ["sh", "-c", "npx prisma migrate deploy && npm run seed:if-empty && npm start"]
