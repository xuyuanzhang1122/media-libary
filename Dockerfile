# 媒体资源库 Docker 镜像
# 单容器运行前后端 + Nginx 反向代理

FROM node:20-alpine AS builder

WORKDIR /app

# 安装后端依赖
COPY backend/package*.json ./backend/
RUN cd backend && npm install --production

# 复制后端代码
COPY backend/ ./backend/

# 复制前端静态文件
COPY frontend/ ./frontend/

# 最终镜像
FROM node:20-alpine

# 安装 ffmpeg 和 nginx
RUN apk add --no-cache ffmpeg nginx

WORKDIR /app

# 复制构建产物
COPY --from=builder /app/backend ./backend
COPY --from=builder /app/frontend ./frontend

# 创建数据和内容目录
RUN mkdir -p /app/backend/data /app/backend/thumbnails /app/contents /app/novel

# Nginx 配置
RUN mkdir -p /run/nginx
COPY nginx.conf /etc/nginx/nginx.conf

# 启动脚本
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# 暴露端口
EXPOSE 80

# 环境变量（可在运行时覆盖）
ENV PORT=4000 \
    CONTENT_ROOT=/app/contents \
    NOVEL_ROOT=/app/novel \
    GROK_API_KEY="" \
    GROK_API_BASE="https://api.x.ai/v1/chat/completions" \
    GROK_MODEL="grok-2-vision-1212"

# 数据卷
VOLUME ["/app/backend/data", "/app/backend/thumbnails", "/app/contents", "/app/novel"]

ENTRYPOINT ["/docker-entrypoint.sh"]
