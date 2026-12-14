FROM node:22-alpine

WORKDIR /app

COPY package.json ./
RUN npm_config_cache=/dev/shm/npm-cache npm install --omit=dev --no-audit --no-fund

RUN addgroup -S appgroup && adduser -S -D appuser -G appgroup
COPY --chown=appuser:appgroup server.js index.html employee.html hr.html security.html ./

USER appuser
EXPOSE 3000
CMD ["node", "server.js"]
