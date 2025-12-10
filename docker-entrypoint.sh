#!/bin/sh
set -e

echo "========================================="
echo "  媒体资源库 Docker 容器启动中..."
echo "========================================="

# 确保目录存在
mkdir -p /app/backend/data /app/backend/thumbnails /app/contents /app/novel

# 写入配置文件供前端读取
cat > /app/frontend/config.json << EOF
{
  "apiBase": "/api",
  "version": "1.0.0",
  "buildTime": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF

# 设置后端环境变量
export NODE_ENV=production
export CONTENT_ROOT="${CONTENT_ROOT:-/app/contents}"
export NOVEL_ROOT="${NOVEL_ROOT:-/app/novel}"

# 启动后端服务
echo "启动后端服务..."
cd /app/backend
node server.js &
BACKEND_PID=$!

# 等待后端启动
sleep 2

# 检查后端是否成功启动
if ! kill -0 $BACKEND_PID 2>/dev/null; then
    echo "后端启动失败!"
    exit 1
fi

echo "后端服务已启动 (PID: $BACKEND_PID)"

# 启动 Nginx
echo "启动 Nginx..."
nginx -g "daemon off;" &
NGINX_PID=$!

echo "========================================="
echo "  服务已启动!"
echo "  访问: http://localhost:80"
echo "========================================="

# 捕获退出信号
trap "kill $BACKEND_PID $NGINX_PID 2>/dev/null" EXIT INT TERM

# 等待任一进程退出
wait -n $BACKEND_PID $NGINX_PID

echo "服务已停止"
