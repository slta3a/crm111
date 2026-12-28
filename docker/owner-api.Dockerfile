# =============================================================================
# Owner console API — SEPARATE application, separate image, isolated realm.
# =============================================================================
FROM node:20-alpine AS deps
WORKDIR /build
COPY package.json package-lock.json* ./
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY apps/owner-api/package.json apps/owner-api/
RUN npm ci --workspace=apps/owner-api --workspace=packages/shared --workspace=packages/db --include-workspace-root=false || npm install --no-audit --no-fund

FROM node:20-alpine AS build
WORKDIR /build
COPY --from=deps /build/node_modules ./node_modules
COPY package.json ./
COPY packages packages
COPY apps/owner-api apps/owner-api
RUN cd packages/shared && npm run build \
 && cd ../db && npx prisma generate --schema prisma/schema.prisma \
 && cd ../owner-api && npx nest build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S insent && adduser -S insent -G insent
COPY --from=build --chown=insent:insent /build/node_modules ./node_modules
COPY --from=build --chown=insent:insent /build/apps/owner-api/dist ./dist
COPY --from=build --chown=insent:insent /build/packages/db/prisma ./prisma
USER insent
EXPOSE 4100
HEALTHCHECK --interval=30s --timeout=5s --retries=5 CMD wget -qO- http://localhost:4100/v1/health || exit 1
CMD ["node", "dist/main.js"]
