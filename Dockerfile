FROM node:22-slim AS base
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# NEXT_PUBLIC_* values are baked in at build time
ARG NEXT_PUBLIC_ORG_TIMEZONE=Asia/Kolkata
ARG NEXT_PUBLIC_CURRENCY=INR
ENV NEXT_PUBLIC_ORG_TIMEZONE=$NEXT_PUBLIC_ORG_TIMEZONE NEXT_PUBLIC_CURRENCY=$NEXT_PUBLIC_CURRENCY
# build needs a syntactically valid URL but never connects
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build" SESSION_SECRET="build-time-placeholder-secret"
RUN npm run build && npm prune --omit=dev

FROM base AS app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app /app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "run", "start:prod"]
