FROM node:20-alpine

WORKDIR /app

# Copia só os arquivos de dependência primeiro (aproveita cache do Docker
# em rebuilds quando só o código muda, não as dependências)
COPY package.json package-lock.json* ./
RUN npm install --omit=dev

# Copia o resto do projeto
COPY server.js ./
COPY public ./public

EXPOSE 3000

CMD ["node", "server.js"]
