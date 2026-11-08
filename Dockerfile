FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data COOKIE_SECURE=1
EXPOSE 8080
CMD ["node","server.mjs"]
