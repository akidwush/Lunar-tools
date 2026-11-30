FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund --ignore-scripts
COPY server/ ./server/
USER node
EXPOSE 3000
CMD ["node","--experimental-strip-types","server/index.mjs"]
