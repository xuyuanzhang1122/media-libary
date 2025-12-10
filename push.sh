#!/bin/bash

# 检查参数
if [ -z "$1" ]; then
  echo "错误: 请提供提交信息"
  echo "用法: ./push.sh \"提交信息\""
  exit 1
fi

COMMIT_MSG="$1"

# 获取当前版本
CURRENT_VERSION=$(grep '"version":' backend/package.json | cut -d '"' -f 4)

# 拆分版本号
IFS='.' read -r -a VERSION_PARTS <<< "$CURRENT_VERSION"
MAJOR="${VERSION_PARTS[0]}"
MINOR="${VERSION_PARTS[1]}"
PATCH="${VERSION_PARTS[2]}"

# 增加 Patch 版本
NEW_PATCH=$((PATCH + 1))
NEW_VERSION="$MAJOR.$MINOR.$NEW_PATCH"

# 更新 package.json
sed -i '' "s/\"version\": \"$CURRENT_VERSION\"/\"version\": \"$NEW_VERSION\"/" backend/package.json
sed -i '' "s/\"version\": \"$CURRENT_VERSION\"/\"version\": \"$NEW_VERSION\"/" frontend/package.json 2>/dev/null || true

echo "版本已更新: $CURRENT_VERSION -> $NEW_VERSION"

# 更新 CHANGELOG.md
DATE=$(date "+%Y-%m-%d")
CHANGELOG_ENTRY="## [$NEW_VERSION] - $DATE\n\n- $COMMIT_MSG\n"

if [ ! -f CHANGELOG.md ]; then
  echo "# Changelog\n\n$CHANGELOG_ENTRY" > CHANGELOG.md
else
  # 在第二行插入新日志（保留标题）
  sed -i '' "2i\\
\\
$CHANGELOG_ENTRY\\
" CHANGELOG.md
fi

echo "CHANGELOG.md 已更新"

# Git 操作
git add .
git commit -m "chore(release): v$NEW_VERSION - $COMMIT_MSG"
git push origin main

echo "已推送到 GitHub"
