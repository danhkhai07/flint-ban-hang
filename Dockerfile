FROM node:24-slim
WORKDIR /app
RUN mkdir /data && chown node /data /app
USER node
COPY --chown=node package*.json ./
RUN npm ci
COPY --chown=node . .
RUN npm run build && npm prune --omit=dev
ENV HOST=0.0.0.0 PORT=5241 BANHANG_DB=/data/banhang.sqlite
VOLUME /data
EXPOSE 5241
CMD ["node", "server.mjs"]
