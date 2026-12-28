# =============================================================================
# Main web app (Next.js standalone output)
# =============================================================================
FROM node:20-alpine AS deps
WORKDIR /build
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=apps/web --workspace=packages/shared --include-workspace-root=false || npm install --no-audit --no-fund

FROM node:20-alpine AS build
WORKDIR /build
COPY --from=deps /build/node_modules ./node_modules
COPY package.json ./
COPY packages packages
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN cd packages/shared && npm run build \
 && cd ../../apps/web && npx next build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S insent && adduser -S insent -G insent
COPY --from=build --chown=insent:insent /build/apps/web/.next/standalone ./
COPY --from=build --chown=insent:insent /build/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=insent:insent /build/apps/web/public ./apps/web/public
USER insent
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
