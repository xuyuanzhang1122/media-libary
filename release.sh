#!/bin/bash

# 颜色定义
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

# 检查参数
if [ -z "$1" ]; then
  echo -e "${RED}错误: 请提供更新说明${NC}"
  echo "用法: ./release.sh \"更新内容描述\""
  exit 1
fi

MSG="$1"

# --- 1. 版本号处理 ---
echo -e "${YELLOW}正在处理版本号...${NC}"
CURRENT_VERSION=$(grep '"version":' backend/package.json | cut -d '"' -f 4)
IFS='.' read -r -a VERSION_PARTS <<< "$CURRENT_VERSION"
MAJOR="${VERSION_PARTS[0]}"
MINOR="${VERSION_PARTS[1]}"
PATCH="${VERSION_PARTS[2]}"
NEW_PATCH=$((PATCH + 1))
NEW_VERSION="$MAJOR.$MINOR.$NEW_PATCH"

# 更新 package.json
sed -i '' "s/\"version\": \"$CURRENT_VERSION\"/\"version\": \"$NEW_VERSION\"/" backend/package.json
sed -i '' "s/\"version\": \"$CURRENT_VERSION\"/\"version\": \"$NEW_VERSION\"/" frontend/package.json 2>/dev/null || true

echo -e "${GREEN}版本已更新: $CURRENT_VERSION -> $NEW_VERSION${NC}"

# --- 2. 更新 CHANGELOG ---
DATE=$(date "+%Y-%m-%d")
CHANGELOG_ENTRY="## [v$NEW_VERSION] - $DATE\n\n- $MSG\n"

if [ ! -f CHANGELOG.md ]; then
  echo -e "# Changelog\n\n$CHANGELOG_ENTRY" > CHANGELOG.md
else
  sed -i '' "2i\\
\\
$CHANGELOG_ENTRY\\
" CHANGELOG.md
fi

# --- 3. Git 提交与推送 ---
echo -e "${YELLOW}正在提交代码...${NC}"
git add .
git commit -m "chore(release): v$NEW_VERSION - $MSG"
git push origin main

# --- 4. 打标签 (Tag) ---
echo -e "${YELLOW}正在创建标签 v$NEW_VERSION ...${NC}"
git tag "v$NEW_VERSION"
git push origin "v$NEW_VERSION"

# --- 5. 创建 GitHub Release ---
echo -e "${YELLOW}正在创建 GitHub Release...${NC}"

# 获取仓库信息
REMOTE_URL=$(git config --get remote.origin.url)
if [[ "$REMOTE_URL" =~ github\.com[:/]([^/]+)/([^/.]+)(\.git)? ]]; then
    OWNER="${BASH_REMATCH[1]}"
    REPO="${BASH_REMATCH[2]}"
else
    echo -e "${RED}无法解析 GitHub 仓库地址，跳过 Release 创建${NC}"
    exit 0
fi

# 检查 Token
if [ -z "$GITHUB_TOKEN" ]; then
    echo -e "${YELLOW}提示: 未检测到 GITHUB_TOKEN 环境变量${NC}"
    echo "请输入 GitHub Token (输入时不可见):"
    read -s GITHUB_TOKEN
fi

if [ -z "$GITHUB_TOKEN" ]; then
    echo -e "${RED}未提供 Token，仅完成了代码推送和打标签，未创建 Release 页面。${NC}"
    exit 0
fi

# 构造 Release Body (JSON 转义)
BODY="- $MSG"
BODY_JSON=$(echo "$BODY" | sed 's/\\/\\\\/g' | sed 's/"/\\"/g' | sed ':a;N;$!ba;s/\n/\\n/g')

# 调用 GitHub API
API_URL="https://api.github.com/repos/$OWNER/$REPO/releases"
DATA="{\"tag_name\":\"v$NEW_VERSION\",\"target_commitish\":\"main\",\"name\":\"v$NEW_VERSION\",\"body\":\"$BODY_JSON\",\"draft\":false,\"prerelease\":false}"

RESPONSE=$(curl -s -X POST "$API_URL" \
    -H "Authorization: token $GITHUB_TOKEN" \
    -H "Accept: application/vnd.github.v3+json" \
    -d "$DATA")

# 检查结果
if echo "$RESPONSE" | grep -q "html_url"; then
    RELEASE_URL=$(echo "$RESPONSE" | grep "html_url" | head -1 | cut -d '"' -f 4)
    echo -e "${GREEN}🎉 发布成功！${NC}"
    echo -e "Release 页面: ${BLUE}$RELEASE_URL${NC}"
else
    echo -e "${RED}发布失败，API 返回:${NC}"
    echo "$RESPONSE"
fi
