# Frontend da HOMOLOGAÇÃO servido pelo EasyPanel (03/12/2026).
# A produção continua na Vercel, que ignora este arquivo.
#
# Build: npm ci + vite build com as variáveis VITE_* que o EasyPanel passa como build args.
# Só as variáveis preenchidas vão para o .env.production.local: uma variável vazia
# viraria "" no bundle e quebraria os valores padrão do código.
FROM node:22 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_URL
ARG VITE_WS_URL
ARG VITE_AGENT_SERVER_URL
ARG VITE_COPILOTO_URL
ARG VITE_SITE_URL
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_SENTRY_DSN
ARG VITE_SENTRY_RELEASE
ARG VITE_SENTRY_TRACES_SAMPLE_RATE
ARG VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE
ARG VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE
ARG VITE_CANVA_CLIENT_ID
ARG VITE_SETTINGS_BILLING
ARG VITE_FLAGS_TODAS
RUN : > .env.production.local \
 && for v in VITE_API_URL VITE_WS_URL VITE_AGENT_SERVER_URL VITE_COPILOTO_URL VITE_SITE_URL \
             VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY VITE_SENTRY_DSN VITE_SENTRY_RELEASE \
             VITE_SENTRY_TRACES_SAMPLE_RATE VITE_SENTRY_REPLAYS_SESSION_SAMPLE_RATE \
             VITE_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE VITE_CANVA_CLIENT_ID VITE_SETTINGS_BILLING VITE_FLAGS_TODAS; do \
      eval "valor=\${$v}"; \
      if [ -n "$valor" ]; then echo "$v=$valor" >> .env.production.local; echo "build com $v"; fi; \
    done \
 && npm run build

FROM nginx:1.27-alpine
COPY deploy/homologacao/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/homologacao/seguranca.conf deploy/homologacao/oauth.conf /etc/nginx/snippets/
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
