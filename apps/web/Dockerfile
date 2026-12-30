FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/types/package.json packages/types/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY packages/types packages/types
COPY apps/web apps/web

ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV BACKEND_INTERNAL_URL=http://backend:4000
RUN npm --workspace=@growwvia/types run build
RUN npm --workspace=@growwvia/web run build

EXPOSE 3000
CMD ["sh", "-c", "npx --workspace=@growwvia/web next start -H 0.0.0.0 -p ${PORT:-3000}"]
