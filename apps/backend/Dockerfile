FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

COPY package.json pnpm-workspace.yaml ./
COPY packages/types/package.json packages/types/
COPY apps/backend/package.json apps/backend/
RUN pnpm install --frozen-lockfile || pnpm install

COPY packages/types packages/types
COPY apps/backend apps/backend

RUN pnpm --filter @growwvia/types build
RUN pnpm --filter @growwvia/backend prisma:generate
RUN pnpm --filter @growwvia/backend build

EXPOSE 4000
CMD ["sh", "-c", "pnpm --filter @growwvia/backend exec prisma db push --skip-generate && pnpm --filter @growwvia/backend start"]
