FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/types/package.json packages/types/
COPY apps/backend/package.json apps/backend/
RUN npm ci

COPY packages/types packages/types
COPY apps/backend apps/backend

RUN npm --workspace=@growwvia/types run build
RUN npm --workspace=@growwvia/backend run prisma:generate
RUN npm --workspace=@growwvia/backend run build

EXPOSE 4000
CMD ["sh", "-c", "npm --workspace=@growwvia/backend exec -- prisma db push --skip-generate && if [ \"$SEED_ON_BOOT\" = \"true\" ]; then npm --workspace=@growwvia/backend run prisma:seed; fi && npm --workspace=@growwvia/backend run start"]
