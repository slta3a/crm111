# =============================================================================
# Main tenant API — multi-stage build (final image ~180MB)
# =============================================================================
FROM node:20-alpine AS deps
WORKDIR /build
COPY package.json package-lock.json* ./
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN npm ci --workspace=apps/api --workspace=packages/shared --workspace=packages/db --include-workspace-root=false || npm install --no-audit --no-fund

FROM node:20-alpine AS build
WORKDIR /build
COPY --from=deps /build/node_modules ./node_modules
COPY --from=deps /build/packages ./packages
COPY --from=deps /build/apps ./apps
COPY package.json ./
COPY packages packages
COPY apps/api apps/api
RUN cd packages/shared && npm run build \
 && cd ../db && npx prisma generate --schema prisma/schema.prisma \
 && cd ../api && npx nest build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S insent && adduser -S insent -G insent && mkdir -p /var/lib/insent/storage && chown -R insent:insent /var/lib/insent
COPY --from=build --chown=insent:insent /build/node_modules ./node_modules
COPY --from=build --chown=insent:insent /build/apps/api/dist ./dist
COPY --from=build --chown=insent:insent /build/packages/db/prisma ./prisma
USER insent
ENV STORAGE_DIR=/var/lib/insent/storage
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=5 CMD wget -qO- http://localhost:4000/v1/health || exit 1
CMD ["node", "dist/main.js"]
