# Short-link store for Tube Amp CAD's Share link (server.mjs): no packages, only Node itself
FROM node:22-alpine
WORKDIR /app
COPY server.mjs access.mjs revisions.mjs keys.mjs ./
# where keys.mjs puts Cloudflare's keys: a new volume here takes this folder's owner
RUN mkdir /keys && chown node:node /keys
USER node
ENV DATA=/data REVS=/revs PORT=8080
VOLUME /data /revs
EXPOSE 8080
CMD ["node", "server.mjs"]
