# Imagem do servidor: constrói o front-end em um estágio e leva só o resultado
# para o estágio final, que fica sem ferramenta de build e sem devDependencies.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile --ignore-scripts
COPY client ./client
RUN pnpm run build:client

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# Só as dependências do servidor (ws, kysely, pg), a partir do package.json
# dele: electron, Vite e afins ficam de fora.
COPY server/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY --from=build /app/client/dist ./client/dist
# Banco SQLite e arquivos do chat. Monte um volume aqui para não perdê-los ao
# recriar o container.
ENV VERTICE_CHAT_DADOS=/app/dados
RUN mkdir -p /app/dados && chown node:node /app/dados
VOLUME /app/dados
EXPOSE 8080
USER node
CMD ["node", "server/server.js"]
