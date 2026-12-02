# Server image: builds the front end in one stage and carries only the result
# into the final stage, which has no build tooling and no devDependencies.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile --ignore-scripts
COPY client ./client
COPY shared ./shared
RUN pnpm run build:client

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# Only the server dependencies (ws, kysely, pg), from its own package.json:
# Electron, Vite and similar tools stay out.
COPY server/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY shared ./shared
COPY --from=build /app/client/dist ./client/dist
# SQLite database and chat files. Mount a volume here so they survive when the
# container is recreated.
ENV VERTICE_CHAT_DADOS=/app/dados
RUN mkdir -p /app/dados && chown node:node /app/dados
VOLUME /app/dados
EXPOSE 8081
USER node
CMD ["node", "server/server.js"]
