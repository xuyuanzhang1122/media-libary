# Video AI Library

前后端分离的 demo：
- 后端：Express API，扫描并挂载 `contents` 目录的本地视频/图片为静态资源，提供搜索与分类接口，支持 Grok 调用。
- 前端：纯静态页面，中文 UI，支持搜索/筛选、文件小窗预览、Grok 截图分类，以及用户手动修改分类。

## 运行方式

### 后端 (Node.js 18+)
```bash
cd backend
cp .env.example .env   # 填写 GROK_API_KEY （x.ai）
npm install
npm run dev
```
服务默认运行在 `http://localhost:4000`，会自动静态挂载 `../contents` 到 `/contents`。

### 前端 (纯静态)
```bash
cd frontend
python3 -m http.server 5173
# 或用任意静态服务器，如 live-server
```
前端打开 `http://localhost:5173`，默认请求 `http://localhost:4000/api`。
将视频/照片放在仓库根目录的 `contents/` 下（可通过 `.env` 的 `CONTENT_ROOT` 改路径），页面会显示并可预览。

## Grok 接入说明
- 在 `.env` 写入 `GROK_API_KEY`（或 `XAI_API_KEY`），`GROK_MODEL` 默认为 `x-ai/grok-4-fast-non-reasoning`。
- 默认接口地址 `GROK_API_BASE=https://open.cherryin.net/v1/chat/completions`，可按需改为官方网关。
- `/api/classify` 会将截图 URL 作为 `image_url` 发送到上面的接口。
- 若无密钥，会用 `mockClassification` 根据 URL 关键字返回演示结果。

## API
- `GET /api/videos?q=&category=`：搜索/筛选挂载目录扫描出的文件。
- `GET /api/categories`：返回可用分类（可通过 `.env` 的 `CATEGORIES` 调整）。
- `PATCH /api/videos/:id`：更新单条文件的分类。
- `POST /api/classify`：请求体 `{ imageUrl, prompt? }`，返回 `{ classification: { category, reason } }`。

## 下一步可做
- 增量扫描目录、持久化用户分类（当前为内存刷新，重启会重置）。
- 为视频生成/缓存缩略图与帧截图，传给 Grok 进行真正的多模态识别。
- 增加鉴黄阈值、审核日志、多用户权限。
- 前端增加播放进度、批量标注、分类标签编辑。
