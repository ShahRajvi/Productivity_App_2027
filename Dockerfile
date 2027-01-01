FROM node:24-alpine
WORKDIR /srv
COPY server.mjs bridge.mjs foods.json ./
COPY web ./web
ENV NODE_ENV=production DATA_DIR=/data PORT=8080
EXPOSE 8080
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server.mjs"]
