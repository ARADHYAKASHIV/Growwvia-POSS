FROM node:22-alpine AS base
WORKDIR /app

COPY package.json ./
COPY packages/types/package.json packages/types/
COPY apps/backend/package.json apps/backend/
RUN npm install

COPY packages/types packages/types
COPY apps/backend apps/backend

RUN npm --workspace=@growwvia/types run build
RUN npm --workspace=@growwvia/backend run prisma:generate
RUN npm --workspace=@growwvia/backend run build

EXPOSE 4000
CMD ["sh", "-c", "npm --workspace=@growwvia/backend exec -- prisma db push --skip-generate && npm --workspace=@growwvia/backend run start"]
