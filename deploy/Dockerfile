FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
 && npm i -g @anthropic-ai/claude-code@2.1.358 && npm cache clean --force
WORKDIR /app
COPY package.json server.js ./
COPY lib lib
COPY public public
RUN mkdir /data && chown node:node /data
USER node
CMD ["node", "server.js"]
