# 媒体资源库 - Windows 11 桌面版

这是一个功能强大的本地媒体资源管理系统的 Windows 11 桌面版本，基于 Electron 开发，可以打包成独立的 .exe 可执行文件。

## 功能特性

- 📹 **视频管理**：支持 MP4、MOV、MKV、AVI 等主流视频格式
- 📚 **小说阅读**：内置小说阅读器，支持 TXT 格式
- 🤖 **AI 分类**：集成 AI 自动分类和内容摘要功能
- 🔍 **智能搜索**：快速搜索和过滤媒体内容
- 🎨 **缩略图生成**：自动生成视频缩略图
- 📤 **文件上传**：支持拖拽上传和分块上传大文件
- 🎯 **分类管理**：自定义分类标签
- 💾 **本地存储**：所有数据都存储在本地，保护隐私

## 系统要求

- **操作系统**：Windows 10 (1809+) / Windows 11
- **架构**：x64 (64位)
- **内存**：建议 4GB 以上
- **磁盘空间**：至少 500MB（不包括媒体文件）

## 快速开始

### 方式一：直接使用安装包（推荐）

1. 一键安装依赖（Node.js / FFmpeg）：
   在资源管理器进入 `win-desk`，右键“以管理员身份运行”以下脚本：
   ```bat
   install.bat
   ```
   如果你是从旧包拷贝过来的，可能缺少 `install.ps1`，但不影响：新版 `install.bat` 会自动回退处理。
   注意：在 Windows 上请使用 `install.bat`，不要点击根目录的 `install.sh`（该脚本仅适用于 macOS/Linux）。
   若提示权限受限，可手动执行 PowerShell：
   ```powershell
   Set-ExecutionPolicy Bypass -Scope Process -Force
   .\win-install-deps.ps1
   ```

2. 运行构建脚本生成安装包：
   ```bat
   build.bat
   ```

2. 在 `dist` 文件夹中找到生成的安装包：
   ```
   媒体资源库-1.0.0-Setup.exe
   ```

3. 双击安装包进行安装（`媒体资源库-*.exe`）

4. 安装完成后，从开始菜单或桌面快捷方式启动应用

### 方式二：开发模式运行

1. 确保已安装 [Node.js](https://nodejs.org/) (版本 16 或更高)

2. 安装依赖（自动安装 Node.js/FFmpeg）：
   ```bat
   install.bat
   ```
   或手动运行：
   ```bash
   npm install
   ```

3. 启动应用：
   ```bat
   start.bat
   ```
   或手动运行：
   ```bash
   npm start
   ```

## 目录结构

```
win-desk/
├── main.js              # Electron 主进程
├── preload.js           # 预加载脚本
├── package.json         # 项目配置
├── frontend/            # 前端页面
│   ├── index.html
│   ├── app.js
│   ├── style.css
│   └── responsive.css
├── backend/             # 后端服务器
│   ├── server.js
│   ├── package.json
│   └── data/           # 数据存储目录
├── assets/              # 应用资源
│   └── icon.ico        # 应用图标
├── dist/               # 构建输出目录
├── install.bat         # 安装脚本
├── start.bat           # 启动脚本
├── build.bat           # 构建脚本
└── README.md           # 说明文档
```

## 配置说明

### 环境变量配置

可以通过应用内的"设置"按钮配置以下选项：

- **API Key**：用于 AI 功能的 API 密钥
- **API Base**：API 服务器地址
- **Model**：AI 模型选择
- **Novel Summary Model**：小说摘要模型

### 内容目录

应用会自动在以下位置查找媒体内容：

- **视频内容**：`contents/` 目录
- **小说内容**：`novel/` 目录

在打包后的应用中，这些目录位于应用的资源文件夹中。

## 构建说明

### 构建 Windows 安装包

```bash
npm run build
```

构建完成后，安装包会生成在 `dist/` 目录中：
- `媒体资源库-1.0.0-Setup.exe` - NSIS 安装程序

### 构建选项

- **完整构建**：`npm run build`
- **仅构建目录**（不打包安装程序）：`npm run build:dir`

## 常见问题

### 1. 视频缩略图无法生成

**原因**：缺少 FFmpeg 依赖

**解决方案**：
- 下载 [FFmpeg for Windows](https://www.gyan.dev/ffmpeg/builds/)
- 将 ffmpeg.exe 放到以下任一位置：
  - `C:\ffmpeg\bin\ffmpeg.exe`
  - `C:\Program Files\ffmpeg\bin\ffmpeg.exe`
  - 或添加到系统环境变量 PATH 中

### 2. 应用启动失败

**检查项**：
1. 确保 Node.js 已正确安装
2. 检查是否有杀毒软件阻止
3. 查看应用日志了解详细错误信息

### 3. 打包失败

**常见原因**：
- 网络问题导致依赖下载失败
- 磁盘空间不足
- 权限不足

**解决方案**：
```bash
# 清理缓存后重试
npm cache clean --force
npm install
npm run build
```

### 4. AI 功能无法使用

确保在设置中配置了正确的：
- API Key
- API Base URL
- 模型名称

## 开发说明

### 技术栈

- **框架**：Electron 28
- **后端**：Node.js + Express
- **前端**：原生 JavaScript + HTML5 + CSS3
- **打包工具**：electron-builder
- **视频处理**：FFmpeg + fluent-ffmpeg

### 开发命令

```bash
# 安装依赖
npm install

# 开发模式（带开发者工具）
npm run dev

# 生产模式
npm start

# 构建应用
npm run build
```

### 添加新功能

1. 修改 `frontend/` 中的前端代码
2. 修改 `backend/server.js` 中的后端逻辑
3. 如需要新的 IPC 通信，在 `main.js` 和 `preload.js` 中添加

## 许可证

MIT License - 详见 LICENSE.txt

## 支持与反馈

如有问题或建议，欢迎通过以下方式联系：

- 提交 Issue
- 发送邮件
- 查看项目文档

## 更新日志

### v1.0.0 (2025-12-14)

- ✨ 初始版本
- 📦 支持打包成 Windows 可执行文件
- 🎯 完整的媒体管理功能
- 🤖 集成 AI 分类和摘要
- 📚 小说阅读器
- 🔍 搜索和过滤
- 📤 文件上传

---

**祝使用愉快！** 🎉
