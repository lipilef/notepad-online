# Stage 1: Build frontend configured to use the bundled REST API
FROM node:22-alpine AS frontend-build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_STORAGE_DRIVER=api
ARG VITE_API_BASE_URL=/api
ENV VITE_STORAGE_DRIVER=$VITE_STORAGE_DRIVER
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

# Stage 2: Production runtime serving both frontend and /api backend
FROM node:22-alpine
WORKDIR /app
COPY server/package*.json ./server/
RUN cd server && npm install --omit=dev
COPY server ./server
COPY --from=frontend-build /app/dist ./dist

ENV PORT=4000
ENV STATIC_DIR=/app/dist
ENV DATA_DIR=/data
EXPOSE 4000

VOLUME ["/data"]
CMD ["node", "server/index.mjs"]
