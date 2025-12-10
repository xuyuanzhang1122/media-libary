#!/bin/bash
# 媒体资源库 - 远程一键安装脚本
# 用法: curl -fsSL https://raw.githubusercontent.com/xuyuanzhang1122/media-libary/main/remote-install.sh | bash
#   或: wget -qO- https://raw.githubusercontent.com/xuyuanzhang1122/media-libary/main/remote-install.sh | bash

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

REPO_URL="https://github.com/xuyuanzhang1122/media-libary.git"
INSTALL_DIR="${INSTALL_DIR:-$HOME/media-library}"

echo -e "${BLUE}"
echo "╔═══════════════════════════════════════════╗"
echo "║     媒体资源库 - 一键安装                 ║"
echo "╚═══════════════════════════════════════════╝"
echo -e "${NC}"

# 检查 git
if ! command -v git &> /dev/null; then
    echo -e "${RED}错误: 未安装 git${NC}"
    echo "请先安装 git:"
    echo "  macOS: brew install git"
    echo "  Ubuntu/Debian: sudo apt install git"
    echo "  CentOS/RHEL: sudo yum install git"
    exit 1
fi

# 检查目标目录
if [[ -d "$INSTALL_DIR" ]]; then
    echo -e "${YELLOW}目录 $INSTALL_DIR 已存在${NC}"
    read -p "是否删除并重新安装？(y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        rm -rf "$INSTALL_DIR"
    else
        echo "安装取消"
        exit 0
    fi
fi

# 克隆仓库
echo -e "${GREEN}克隆仓库到 $INSTALL_DIR ...${NC}"
git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"

cd "$INSTALL_DIR"

# 设置执行权限
chmod +x install.sh docker-entrypoint.sh 2>/dev/null || true

# 运行安装脚本
echo ""
echo -e "${GREEN}开始安装...${NC}"
./install.sh
