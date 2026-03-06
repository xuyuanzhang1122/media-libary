# 部署到飞牛 NAS（Debian）

## 1. NAS 上安装依赖

```bash
sudo apt update
sudo apt install -y ffmpeg unrtf
```

## 2. 在 Mac 上编译

```bash
cd backend-go

# 先确认 NAS 架构（大多数飞牛是 x86_64）
# 登录 NAS 后运行：uname -m

# x86_64 NAS：
./build.sh linux-amd64

# ARM64 NAS：
./build.sh linux-arm64

# 同时编译迁移工具：
./build.sh migrate-linux-amd64
```

## 3. 上传到 NAS

```bash
# 创建目录
ssh user@a.xumy.org "sudo mkdir -p /opt/media-server/data && sudo chown -R $USER /opt/media-server"

# 上传二进制
scp dist/media-server-linux-amd64 user@a.xumy.org:/opt/media-server/media-server
scp dist/migrate-linux-amd64 user@a.xumy.org:/opt/media-server/migrate
ssh user@a.xumy.org "chmod +x /opt/media-server/media-server /opt/media-server/migrate"
```

## 4. 迁移旧数据（可选，若有旧的 Node.js JSON 数据）

```bash
# 先上传旧 data/ 目录
scp -r old-data/ user@a.xumy.org:/opt/media-server/old-data/

# 在 NAS 上运行迁移
ssh user@a.xumy.org "/opt/media-server/migrate --data /opt/media-server/old-data --db /opt/media-server/data/media.db"
```

## 5. 配置 systemd 服务

```bash
# 修改 deploy/media-server.service 中的路径，然后：
scp deploy/media-server.service user@a.xumy.org:/tmp/

ssh user@a.xumy.org "
  sudo mv /tmp/media-server.service /etc/systemd/system/
  sudo useradd -r -s /bin/false media 2>/dev/null || true
  sudo chown -R media:media /opt/media-server
  sudo systemctl daemon-reload
  sudo systemctl enable media-server
  sudo systemctl start media-server
  sudo systemctl status media-server
"
```

## 6. 验证

```bash
curl http://a.xumy.org:7588/api/health
# 期望: {"ok":true,"service":"media-server-go"}

curl http://a.xumy.org:7588/api/videos
# 期望: [] 或媒体列表（首次扫描后）

curl http://a.xumy.org:7588/api/categories
# 期望: {"items":["私人","18+","未分类"]}
```

## 7. 配置 AI 分类（通过 API）

```bash
curl -X POST http://a.xumy.org:7588/api/config \
  -H "Content-Type: application/json" \
  -d '{"grokApiKey":"your-key","grokApiBase":"https://api.x.ai/v1/chat/completions","grokModel":"grok-2-vision-1212"}'
```

## 目录结构（NAS 上）

```
/opt/media-server/
├── media-server          # 主程序
├── migrate               # 迁移工具（可删）
└── data/
    ├── media.db          # SQLite 数据库
    ├── thumbnails/       # 视频缩略图
    ├── uploads_tmp/      # 上传临时文件
    └── hls_cache/        # HLS 转码缓存
        └── {video-id}/
            ├── index.m3u8
            └── seg_000.ts ...

/vol1/media/
├── contents/             # 视频 & 图片（CONTENT_ROOT）
│   ├── 私人/
│   ├── 18+/
│   └── 未分类/
└── novel/                # 小说文本（NOVEL_ROOT）
```

## 查看日志

```bash
sudo journalctl -u media-server -f
```

## 更新程序

```bash
# Mac 上重新编译，上传替换即可
scp dist/media-server-linux-amd64 user@a.xumy.org:/opt/media-server/media-server
ssh user@a.xumy.org "sudo systemctl restart media-server"
```
