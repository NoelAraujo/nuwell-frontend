# Site oficial: build estático (Vite) servido por servidor/estatico.mjs.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
# URL do backend das atividades ao vivo, embutida no bundle (Railway repassa variáveis do serviço como ARG).
ARG VITE_API_URL=""
ARG VITE_BACKEND_ENABLED="true"
ENV VITE_API_URL=$VITE_API_URL VITE_BACKEND_ENABLED=$VITE_BACKEND_ENABLED
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY servidor/estatico.mjs ./servidor/estatico.mjs
ENV PORT=8080 NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "servidor/estatico.mjs"]
