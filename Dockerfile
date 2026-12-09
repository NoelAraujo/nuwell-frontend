# Site oficial: build estático (Vite) servido por servidor/estatico.mjs.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
# URL do backend das atividades ao vivo, embutida no bundle (Railway repassa variáveis do serviço como ARG).
ARG VITE_API_URL=""
ARG VITE_BACKEND_ENABLED="true"
ARG VITE_COLAB="false"
ENV VITE_API_URL=$VITE_API_URL VITE_BACKEND_ENABLED=$VITE_BACKEND_ENABLED VITE_COLAB=$VITE_COLAB
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY servidor/estatico.mjs ./servidor/estatico.mjs
# Catálogo 3D e distros do unkernel: o servidor reutiliza os módulos do plugin do Vite (Node 24 lê .ts sem compilar).
COPY vite/catalogos3d.ts ./vite/catalogos3d.ts
COPY vite/unkernelDistros.ts ./vite/unkernelDistros.ts
COPY src/lib/blocos/objeto3d/catalogos.ts ./src/lib/blocos/objeto3d/catalogos.ts
COPY package.json ./package.json
ENV PORT=8080 NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "servidor/estatico.mjs"]
