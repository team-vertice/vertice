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
# O servidor precisa apenas de ws; electron, Vite e afins ficam de fora. Um
# package.json próprio evita arrastar as dependências de desenvolvimento.
COPY --from=build /app/node_modules/ws ./node_modules/ws
RUN printf '{"name":"vertice-server","private":true,"type":"module"}\n' > package.json
COPY server ./server
COPY --from=build /app/client/dist ./client/dist
EXPOSE 8080
USER node
CMD ["node", "server/server.js"]
