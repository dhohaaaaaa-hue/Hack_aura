# API R6 — Express + Prisma (Node 22)
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Dépendances de développement incluses : CLI Prisma (migrations) et tsx (jeu de démonstration)
RUN npm ci --include=dev
COPY . .
RUN npx prisma generate && npx tsc -p tsconfig.build.json
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=180s --retries=6 CMD node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["./scripts/docker-entrypoint.sh"]
