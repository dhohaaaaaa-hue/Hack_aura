FROM node:22-alpine AS dashboard
WORKDIR /app/dashboard
COPY dashboard/package*.json ./
RUN npm ci
COPY dashboard/ ./
RUN npm run build

FROM node:22-alpine
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/ ./
COPY --from=dashboard /app/dashboard/dist /app/dashboard/dist
ENV PORT=3000 NODE_ENV=production
EXPOSE 3000
# Base de démonstration régénérée si absente, puis démarrage
CMD ["sh", "-c", "[ -f data/r6.db ] || npm run seed; npm start"]
