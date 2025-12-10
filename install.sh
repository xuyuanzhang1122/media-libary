#!/bin/bash
# 媒体资源库 - 一键安装脚本
# 支持 Docker 和本地安装两种方式

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 获取脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo -e "${BLUE}"
echo "╔═══════════════════════════════════════════╗"
echo "║       媒体资源库 - 一键安装脚本           ║"
echo "╚═══════════════════════════════════════════╝"
echo -e "${NC}"

# 检测系统类型
detect_os() {
    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo "macos"
    elif [[ -f /etc/debian_version ]]; then
        echo "debian"
    elif [[ -f /etc/redhat-release ]]; then
        echo "redhat"
    else
        echo "unknown"
    fi
}

OS_TYPE=$(detect_os)
echo -e "${GREEN}检测到系统类型: ${OS_TYPE}${NC}"

# 检查 Docker 是否可用
check_docker() {
    if command -v docker &> /dev/null; then
        if docker info &> /dev/null; then
            return 0
        fi
    fi
    return 1
}

# 检查 Node.js 是否可用
check_node() {
    if command -v node &> /dev/null; then
        NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
        if [[ $NODE_VERSION -ge 18 ]]; then
            return 0
        fi
    fi
    return 1
}

# 安装依赖（本地模式）
install_local_deps() {
    echo -e "${YELLOW}安装本地依赖...${NC}"
    
    case $OS_TYPE in
        macos)
            if ! command -v brew &> /dev/null; then
                echo -e "${RED}请先安装 Homebrew: https://brew.sh${NC}"
                exit 1
            fi
            
            if ! command -v node &> /dev/null; then
                echo "安装 Node.js..."
                brew install node
            fi
            
            if ! command -v ffmpeg &> /dev/null; then
                echo "安装 ffmpeg..."
                brew install ffmpeg
            fi
            ;;
        debian)
            echo "更新包管理器..."
            sudo apt-get update
            
            if ! command -v node &> /dev/null; then
                echo "安装 Node.js..."
                curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
                sudo apt-get install -y nodejs
            fi
            
            if ! command -v ffmpeg &> /dev/null; then
                echo "安装 ffmpeg..."
                sudo apt-get install -y ffmpeg
            fi
            ;;
        redhat)
            if ! command -v node &> /dev/null; then
                echo "安装 Node.js..."
                curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
                sudo yum install -y nodejs
            fi
            
            if ! command -v ffmpeg &> /dev/null; then
                echo "安装 ffmpeg..."
                sudo yum install -y epel-release
                sudo yum install -y ffmpeg
            fi
            ;;
        *)
            echo -e "${RED}不支持的操作系统，请手动安装 Node.js 18+ 和 ffmpeg${NC}"
            exit 1
            ;;
    esac
}

# 本地安装
install_local() {
    echo -e "${GREEN}开始本地安装...${NC}"
    
    install_local_deps
    
    # 安装后端依赖
    echo -e "${YELLOW}安装后端依赖...${NC}"
    cd "$SCRIPT_DIR/backend"
    npm install
    
    # 创建目录
    mkdir -p "$SCRIPT_DIR/contents"
    mkdir -p "$SCRIPT_DIR/novel"
    mkdir -p "$SCRIPT_DIR/backend/data"
    mkdir -p "$SCRIPT_DIR/backend/thumbnails"
    
    # 创建启动脚本
    cat > "$SCRIPT_DIR/start.sh" << 'EOF'
#!/bin/bash
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/backend"
echo "启动媒体资源库后端服务..."
echo "访问地址: http://localhost:4000"
echo "前端页面: 使用浏览器打开 frontend/index.html"
echo ""
echo "按 Ctrl+C 停止服务"
node server.js
EOF
    chmod +x "$SCRIPT_DIR/start.sh"
    
    echo -e "${GREEN}"
    echo "╔═══════════════════════════════════════════╗"
    echo "║            本地安装完成！                 ║"
    echo "╠═══════════════════════════════════════════╣"
    echo "║  启动方式: ./start.sh                     ║"
    echo "║  后端地址: http://localhost:4000          ║"
    echo "║  前端页面: frontend/index.html            ║"
    echo "║                                           ║"
    echo "║  将媒体文件放入 contents/ 目录            ║"
    echo "║  将小说文件放入 novel/ 目录               ║"
    echo "╚═══════════════════════════════════════════╝"
    echo -e "${NC}"
}

# Docker 安装
install_docker() {
    echo -e "${GREEN}开始 Docker 安装...${NC}"
    
    # 构建镜像
    echo -e "${YELLOW}构建 Docker 镜像...${NC}"
    docker build -t media-library:latest "$SCRIPT_DIR"
    
    # 创建数据目录
    mkdir -p "$SCRIPT_DIR/contents"
    mkdir -p "$SCRIPT_DIR/novel"
    mkdir -p "$SCRIPT_DIR/data"
    mkdir -p "$SCRIPT_DIR/thumbnails"
    
    # 生成运行脚本
    cat > "$SCRIPT_DIR/docker-run.sh" << EOF
#!/bin/bash
# 媒体资源库 Docker 启动脚本

docker run -d \\
  --name media-library \\
  --restart unless-stopped \\
  -p 8080:80 \\
  -v "$SCRIPT_DIR/contents:/app/contents" \\
  -v "$SCRIPT_DIR/novel:/app/novel" \\
  -v "$SCRIPT_DIR/data:/app/backend/data" \\
  -v "$SCRIPT_DIR/thumbnails:/app/backend/thumbnails" \\
  media-library:latest

echo "媒体资源库已启动！"
echo "访问地址: http://localhost:8080"
echo ""
echo "停止服务: docker stop media-library"
echo "启动服务: docker start media-library"
echo "查看日志: docker logs -f media-library"
EOF
    chmod +x "$SCRIPT_DIR/docker-run.sh"
    
    # 生成停止脚本
    cat > "$SCRIPT_DIR/docker-stop.sh" << 'EOF'
#!/bin/bash
docker stop media-library
docker rm media-library
echo "媒体资源库已停止并移除"
EOF
    chmod +x "$SCRIPT_DIR/docker-stop.sh"
    
    echo -e "${GREEN}"
    echo "╔═══════════════════════════════════════════╗"
    echo "║           Docker 安装完成！               ║"
    echo "╠═══════════════════════════════════════════╣"
    echo "║  启动容器: ./docker-run.sh                ║"
    echo "║  停止容器: ./docker-stop.sh               ║"
    echo "║  访问地址: http://localhost:8080          ║"
    echo "║                                           ║"
    echo "║  将媒体文件放入 contents/ 目录            ║"
    echo "║  将小说文件放入 novel/ 目录               ║"
    echo "║                                           ║"
    echo "║  API 配置请在网页设置中完成               ║"
    echo "╚═══════════════════════════════════════════╝"
    echo -e "${NC}"
    
    # 询问是否立即启动
    read -p "是否立即启动容器？(y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        "$SCRIPT_DIR/docker-run.sh"
    fi
}

# 主逻辑
main() {
    echo ""
    echo "请选择安装方式："
    echo "  1) Docker 安装 (推荐，需要 Docker)"
    echo "  2) 本地安装 (需要 Node.js 18+ 和 ffmpeg)"
    echo "  3) 退出"
    echo ""
    
    read -p "请输入选项 [1-3]: " choice
    
    case $choice in
        1)
            if check_docker; then
                install_docker
            else
                echo -e "${RED}Docker 未安装或未运行。请先安装 Docker。${NC}"
                echo "安装指南: https://docs.docker.com/get-docker/"
                exit 1
            fi
            ;;
        2)
            install_local
            ;;
        3)
            echo "退出安装"
            exit 0
            ;;
        *)
            echo -e "${RED}无效选项${NC}"
            exit 1
            ;;
    esac
}

main "$@"
