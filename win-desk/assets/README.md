# 图标文件说明

## 需要的图标文件

为了完整打包应用，请在此目录下放置以下图标文件：

### 必需文件

1. **icon.ico** (256x256 像素，Windows 图标)
   - 用于应用程序图标
   - 显示在任务栏、标题栏、文件资源管理器中

### 可选文件（用于安装程序美化）

2. **installerHeader.bmp** (150x57 像素)
   - NSIS 安装程序顶部横幅图片

3. **installerHeaderIcon.ico** (32x32 像素)
   - 安装程序标题栏图标

## 如何获取图标

### 方法一：使用在线工具生成

1. 访问 [favicon.io](https://favicon.io/) 或 [icoconvert.com](https://icoconvert.com/)
2. 上传你的 PNG/JPG 图片
3. 生成 256x256 的 .ico 文件

### 方法二：使用 Photoshop 或 GIMP

1. 创建 256x256 像素的图像
2. 保存为 .ico 格式

### 方法三：使用命令行工具

安装 ImageMagick 后：
```bash
convert input.png -define icon:auto-resize=256,128,64,48,32,16 icon.ico
```

## 临时解决方案

如果暂时没有图标，应用仍然可以正常运行和打包，但会使用 Electron 的默认图标。

创建一个简单的纯色图标：
1. 创建一个 256x256 的纯色图片
2. 使用在线工具转换为 .ico

## 注意事项

- 图标文件应该清晰、简洁
- 确保在不同尺寸下都清晰可见
- ICO 文件应包含多种尺寸（16, 32, 48, 64, 128, 256）
- 文件大小建议不超过 1MB
