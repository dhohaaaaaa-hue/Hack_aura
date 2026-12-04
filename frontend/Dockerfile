# Frontend R6 — Next.js 16 (sortie standalone)
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Adresse de l'API vue depuis le serveur Next (réécritures /api et rendu serveur)
ARG BACKEND_URL=http://backend:4000
# Tableau de bord de pilotage (application séparée), relayé sous /dashboard
ARG DASHBOARD_URL=http://dashboard:3001
ENV BACKEND_URL=$BACKEND_URL DASHBOARD_URL=$DASHBOARD_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 3000
CMD ["node", "server.js"]
