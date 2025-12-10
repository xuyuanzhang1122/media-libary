# 媒体资源库

一个私人媒体资源管理系统，支持视频/图片/小说的管理、AI 智能分类和内容简介生成。

## 功能特点

- 📹 视频/图片管理：自动扫描、缩略图生成、分类筛选
- 📚 小说阅读器：支持 TXT/MD/RTF 格式
- 🤖 AI 智能分类：支持多种 AI 模型（Grok、GPT、Gemini 等 OpenAI 兼容接口）
- 🏷️ 自定义分类：灵活的分类管理
- 🔒 分类锁定：用户确认后 AI 不再修改
- 📝 AI 简介生成：自动生成视频/小说简介

## 快速安装

### 🚀 一键远程安装（最简单）

直接在终端执行以下命令，自动克隆并安装：

```bash
# 使用 curl
curl -fsSL https://raw.githubusercontent.com/xuyuanzhang1122/media-libary/main/remote-install.sh | bash

# 或使用 wget
wget -qO- https://raw.githubusercontent.com/xuyuanzhang1122/media-libary/main/remote-install.sh | bash
```

自定义安装目录：
```bash
INSTALL_DIR=/opt/media-library curl -fsSL https://raw.githubusercontent.com/xuyuanzhang1122/media-libary/main/remote-install.sh | bash
```

### 本地安装（已下载项目）

```bash
# 下载项目后执行
chmod +x install.sh
./install.sh
```

安装脚本支持两种模式：
- **Docker 安装**（推荐）：自动构建镜像并运行
- **本地安装**：自动安装 Node.js 和 ffmpeg 依赖

### Docker 手动安装

```bash
# 构建镜像
docker build -t media-library .

# 运行容器
docker run -d \
  --name media-library \
  --restart unless-stopped \
  -p 8080:80 \
  -v $(pwd)/contents:/app/contents \
  -v $(pwd)/novel:/app/novel \
  -v $(pwd)/data:/app/backend/data \
  -v $(pwd)/thumbnails:/app/backend/thumbnails \
  media-library

# 访问 http://localhost:8080
```

### 本地开发

```bash
# 安装后端依赖
cd backend
npm install

# 启动后端（端口 4000）
npm start

# 前端使用任意静态服务器
cd ../frontend
python3 -m http.server 5173
# 或 npx serve -p 5173
```

## 配置说明

### 方式一：网页配置（推荐）

启动服务后，点击右上角「设置」按钮，在 **AI API 配置** 区域填写：

| 配置项 | 说明 | 示例值 |
|--------|------|--------|
| API Key | 你的 AI 服务密钥 | sk-xxx... |
| API Endpoint | OpenAI 兼容接口地址 | https://api.x.ai/v1/chat/completions |
| 视觉模型 | 用于分类和简介生成 | grok-2-vision-1212 |
| 小说简介模型 | 用于小说摘要 | google/gemini-2.5-flash-lite |

配置后点击「保存配置」，可点击「测试连接」验证。

### 方式二：环境变量

适用于 Docker 或服务器部署：

```bash
# Docker 运行时传入
docker run -d \
  -e GROK_API_KEY="your-api-key" \
  -e GROK_API_BASE="https://api.x.ai/v1/chat/completions" \
  -e GROK_MODEL="grok-2-vision-1212" \
  ...

# 或使用 .env 文件（本地开发）
cat > backend/.env << EOF
GROK_API_KEY=your-api-key
GROK_API_BASE=https://api.x.ai/v1/chat/completions
GROK_MODEL=grok-2-vision-1212
NOVEL_SUMMARY_MODEL=google/gemini-2.5-flash-lite
CONTENT_ROOT=../contents
PORT=4000
EOF
```

## 目录结构

```
media-library/
├── contents/          # 媒体文件目录（视频/图片）
├── novel/             # 小说文件目录
├── backend/
│   ├── server.js      # 后端服务
│   ├── data/          # 数据存储（分类、配置等）
│   └── thumbnails/    # 缩略图缓存
├── frontend/
│   ├── index.html     # 前端页面
│   ├── app.js         # 前端逻辑
│   └── style.css      # 样式
├── Dockerfile         # Docker 构建文件
├── nginx.conf         # Nginx 配置
├── install.sh         # 一键安装脚本
└── docker-entrypoint.sh
```

## 支持的 AI 服务

任何兼容 OpenAI Chat Completions API 的服务都可使用：

- [x.ai (Grok)](https://console.x.ai/)
- [OpenAI (GPT-4V)](https://platform.openai.com/)
- [Google AI (Gemini)](https://aistudio.google.com/)
- [OpenRouter](https://openrouter.ai/)
- 其他兼容服务...

## API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/videos | 获取视频列表 |
| GET | /api/categories | 获取分类列表 |
| POST | /api/classify | AI 分类 |
| GET | /api/config | 获取配置 |
| POST | /api/config | 保存配置 |
| POST | /api/config/test | 测试 API 连接 |
| GET | /api/novels | 获取小说列表 |
| POST | /api/novels/summarize | 生成小说简介 |

## 常见问题

### 缩略图显示黑色

点击「设置」→「修复所有缩略图」

### AI 功能不可用

1. 检查是否配置了 API Key
2. 点击「测试连接」验证
3. 确认 API Endpoint 正确

### Docker 容器无法访问媒体文件

确保挂载目录权限正确：
```bash
chmod -R 755 contents novel
```

## 许可证

MIT License
