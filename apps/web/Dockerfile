FROM node:22-alpine AS base
WORKDIR /app

COPY package.json ./
COPY packages/types/package.json packages/types/
COPY apps/web/package.json apps/web/
RUN npm install

COPY packages/types packages/types
COPY apps/web apps/web

ENV BACKEND_INTERNAL_URL=http://backend:4000
RUN npm --workspace=@growwvia/types run build
RUN npm --workspace=@growwvia/web run build

EXPOSE 3000
CMD ["npm", "--workspace=@growwvia/web", "run", "start"]
