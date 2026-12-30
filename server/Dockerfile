FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY public ./public
COPY src ./src
EXPOSE 3000
CMD ["node", "src/index.js"]
