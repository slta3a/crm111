# Public landing site (Next.js standalone)
FROM node:20-alpine AS deps
WORKDIR /build
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY apps/site/package.json apps/site/
RUN npm ci --workspace=apps/site --workspace=packages/shared --include-workspace-root=false || npm install --no-audit --no-fund

FROM node:20-alpine AS build
WORKDIR /build
COPY --from=deps /build/node_modules ./node_modules
COPY package.json ./
COPY packages packages
COPY apps/site apps/site
ENV NEXT_TELEMETRY_DISABLED=1
RUN cd apps/site && npx next build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S insent && adduser -S insent -G insent
COPY --from=build --chown=insent:insent /build/apps/site/.next/standalone ./
COPY --from=build --chown=insent:insent /build/apps/site/.next/static ./apps/site/.next/static
COPY --from=build --chown=insent:insent /build/apps/site/public ./apps/site/public
USER insent
EXPOSE 3000
CMD ["node", "apps/site/server.js"]
