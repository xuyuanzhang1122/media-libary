#!/bin/bash

# 媒体资源库启动脚本
# 双击此文件即可启动服务

cd "$(dirname "$0")"

# 确保 ffmpeg 等工具在 PATH 中
export PATH=$PATH:/usr/local/bin:/opt/homebrew/bin

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

echo ""
echo -e "${CYAN}╔════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║      🎬 媒体资源库 Media Library       ║${NC}"
echo -e "${CYAN}╚════════════════════════════════════════╝${NC}"
echo ""

# 检查 Node.js 是否安装
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ 未检测到 Node.js，请先安装 Node.js${NC}"
    echo "下载地址: https://nodejs.org/"
    echo ""
    echo "按回车键退出..."
    read
    exit 1
fi

# 检查后端依赖
if [ ! -d "backend/node_modules" ]; then
    echo -e "${YELLOW}📦 首次运行，正在安装后端依赖...${NC}"
    cd backend
    npm install
    cd ..
    echo ""
fi

# 检查前端依赖
if [ ! -d "frontend/node_modules" ]; then
    echo -e "${YELLOW}📦 正在安装前端依赖...${NC}"
    cd frontend
    npm init -y 2>/dev/null
    npm install vite --save-dev
    cd ..
    echo ""
fi

# 配置文件路径
ENV_FILE="backend/.env"

# 检查是否需要配置
need_config=false
if [ ! -f "$ENV_FILE" ]; then
    need_config=true
else
    # 检查是否有有效的 API Key
    source "$ENV_FILE" 2>/dev/null
    if [ -z "$GROK_API_KEY" ] || [ "$GROK_API_KEY" = "your-api-key-here" ]; then
        need_config=true
    fi
fi

# 显示菜单
show_menu() {
    echo ""
    echo -e "${BLUE}请选择操作：${NC}"
    echo -e "  ${GREEN}1)${NC} 启动服务"
    echo -e "  ${GREEN}2)${NC} 配置设置"
    echo -e "  ${GREEN}3)${NC} 查看当前配置"
    echo -e "  ${GREEN}4)${NC} 退出"
    echo ""
    echo -n "请输入选项 [1-4]: "
    read choice
}

# 配置向导
run_config() {
    echo ""
    echo -e "${CYAN}═══════════════ 配置向导 ═══════════════${NC}"
    echo ""
    
    # 读取现有配置
    if [ -f "$ENV_FILE" ]; then
        source "$ENV_FILE" 2>/dev/null
    fi
    
    # 设置默认值
    current_port=${PORT:-4000}
    current_api_key=${GROK_API_KEY:-""}
    current_model=${GROK_MODEL:-"grok-2-vision-1212"}
    current_api_base=${GROK_API_BASE:-"https://api.x.ai/v1/chat/completions"}
    current_content_root=${CONTENT_ROOT:-"../contents"}
    current_categories=${CATEGORIES:-"私人,18+,未分类"}
    
    echo -e "${YELLOW}提示：直接按回车使用括号中的默认值${NC}"
    echo ""
    
    # 端口
    echo -n "服务端口 [${current_port}]: "
    read input_port
    new_port=${input_port:-$current_port}
    
    # API Key
    echo ""
    if [ -n "$current_api_key" ] && [ "$current_api_key" != "your-api-key-here" ]; then
        masked_key="${current_api_key:0:8}...${current_api_key: -4}"
        echo -n "API Key [${masked_key}]: "
        read input_api_key
    else
        echo -n "API Key (必填): "
        read input_api_key
    fi
    new_api_key=${input_api_key:-$current_api_key}
    
    # API 模型
    echo ""
    echo -n "API 模型 [${current_model}]: "
    read input_model
    new_model=${input_model:-$current_model}
    
    # API Base URL
    echo ""
    echo -n "API Base URL [${current_api_base}]: "
    read input_api_base
    new_api_base=${input_api_base:-$current_api_base}
    
    # 内容目录
    echo ""
    echo -n "视频目录路径 [${current_content_root}]: "
    read input_content_root
    new_content_root=${input_content_root:-$current_content_root}
    
    # 分类列表
    echo ""
    echo -n "分类列表(逗号分隔) [${current_categories}]: "
    read input_categories
    new_categories=${input_categories:-$current_categories}
    
    # 保存配置
    echo ""
    echo -e "${YELLOW}正在保存配置...${NC}"
    
    cat > "$ENV_FILE" << EOF
PORT=${new_port}
GROK_API_KEY=${new_api_key}
GROK_MODEL=${new_model}
GROK_API_BASE=${new_api_base}
CONTENT_ROOT=${new_content_root}
CATEGORIES=${new_categories}
EOF
    
    echo -e "${GREEN}✅ 配置已保存到 ${ENV_FILE}${NC}"
    echo ""
}

# 查看配置
show_config() {
    echo ""
    echo -e "${CYAN}═══════════════ 当前配置 ═══════════════${NC}"
    echo ""
    
    if [ -f "$ENV_FILE" ]; then
        while IFS='=' read -r key value; do
            # 跳过空行和注释
            [[ -z "$key" || "$key" =~ ^# ]] && continue
            
            # 隐藏 API Key 中间部分
            if [ "$key" = "GROK_API_KEY" ] && [ -n "$value" ]; then
                if [ ${#value} -gt 12 ]; then
                    value="${value:0:8}...${value: -4}"
                fi
            fi
            
            echo -e "  ${GREEN}${key}${NC} = ${value}"
        done < "$ENV_FILE"
    else
        echo -e "${YELLOW}  未找到配置文件${NC}"
    fi
    echo ""
}

# 启动服务
start_services() {
    # 检查配置
    if [ ! -f "$ENV_FILE" ]; then
        echo -e "${YELLOW}⚠️  未检测到配置文件，请先进行配置${NC}"
        run_config
    fi
    
    echo ""
    echo -e "${BLUE}🚀 正在启动服务...${NC}"
    echo ""
    
    # 杀死占用端口的进程
    lsof -ti:4000 | xargs kill -9 2>/dev/null
    lsof -ti:5173 | xargs kill -9 2>/dev/null
    
    # 启动后端
    echo -e "${GREEN}▶ 启动后端服务...${NC}"
    cd backend
    node server.js &
    BACKEND_PID=$!
    cd ..
    
    sleep 2
    
    # 启动前端
    echo -e "${GREEN}▶ 启动前端服务...${NC}"
    cd frontend
    npx vite --port 5173 --host &
    FRONTEND_PID=$!
    cd ..
    
    # 等待前端就绪
    echo -e "${YELLOW}⏳ 等待服务就绪...${NC}"
    for i in {1..30}; do
        if lsof -i:5173 > /dev/null 2>&1; then
            break
        fi
        sleep 1
    done
    sleep 2
    
    echo ""
    echo -e "${GREEN}╔════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║           ✅ 启动成功！                ║${NC}"
    echo -e "${GREEN}╠════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}║  📺 前端: http://localhost:5173        ║${NC}"
    echo -e "${GREEN}║  🔧 后端: http://localhost:4000        ║${NC}"
    echo -e "${GREEN}╚════════════════════════════════════════╝${NC}"
    echo ""
    
    # 打开浏览器
    open "http://localhost:5173"
    
    echo -e "${YELLOW}按 Ctrl+C 停止服务...${NC}"
    echo ""
    
    # 等待中断
    trap 'echo ""; echo -e "${YELLOW}正在停止服务...${NC}"; kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo -e "${GREEN}✅ 服务已停止${NC}"; exit 0' INT TERM
    
    wait
}

# 首次运行提示配置
if [ "$need_config" = true ]; then
    echo -e "${YELLOW}⚠️  检测到首次运行或配置不完整${NC}"
    run_config
fi

# 主循环
while true; do
    show_menu
    
    case $choice in
        1)
            start_services
            ;;
        2)
            run_config
            ;;
        3)
            show_config
            ;;
        4)
            echo ""
            echo -e "${GREEN}👋 再见！${NC}"
            echo ""
            exit 0
            ;;
        *)
            echo -e "${RED}无效选项，请重新选择${NC}"
            ;;
    esac
done
