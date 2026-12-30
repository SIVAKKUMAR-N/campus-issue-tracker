FROM node:20-alpine

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

WORKDIR /usr/src/app

# Install production dependencies deterministically using package-lock.json
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy only required application files (never .env or node_modules)
COPY --chown=node:node config ./config
COPY --chown=node:node models ./models
COPY --chown=node:node routes ./routes
COPY --chown=node:node public ./public
COPY --chown=node:node server.js ./server.js

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/api/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["npm", "start"]
