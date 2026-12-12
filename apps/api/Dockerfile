FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm install --workspace=@documind/shared --workspace=@documind/api --include-workspace-root

COPY tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npm run build --workspace=@documind/shared && npm run build --workspace=@documind/api

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV UPLOAD_DIRECTORY=/app/uploads

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/dist ./apps/api/dist

RUN mkdir -p /app/uploads

EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
