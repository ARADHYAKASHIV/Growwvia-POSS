FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

COPY package.json pnpm-workspace.yaml ./
COPY packages/types/package.json packages/types/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile || pnpm install

COPY packages/types packages/types
COPY apps/web apps/web

ENV BACKEND_INTERNAL_URL=http://backend:4000
RUN pnpm --filter @growwvia/types build
RUN pnpm --filter @growwvia/web build

EXPOSE 3000
CMD ["pnpm", "--filter", "@growwvia/web", "start"]
