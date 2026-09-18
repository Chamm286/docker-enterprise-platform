FROM node:22-alpine
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
WORKDIR /app
COPY server.js .
COPY package.json .
USER appuser
EXPOSE 3000
CMD ["node", "server.js"]
