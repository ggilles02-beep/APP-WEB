# Image de l'application pour un serveur dédié (voir deploy/INSTALLATION.md).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Construction sans base de données : les migrations sont jouées au démarrage du conteneur.
RUN npx next build && npm prune --omit=dev && npm cache clean --force

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts/migrate.mjs ./scripts/migrate.mjs
# Sauvegardes des espaces (Paramètres › Administration › Sauvegardes), volume « sauvegardes-espaces ».
RUN mkdir -p /app/sauvegardes && chown node:node /app/sauvegardes
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD wget -qO- http://127.0.0.1:3000/connexion >/dev/null || exit 1
CMD ["sh", "-c", "node scripts/migrate.mjs && exec npx next start -p ${PORT}"]
