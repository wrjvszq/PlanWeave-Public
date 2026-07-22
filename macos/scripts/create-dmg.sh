#!/bin/bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
    echo "用法：create-dmg.sh <app路径> <dmg路径> <卷名称>"
    exit 1
fi

APP_PATH="$1"
DMG_PATH="$2"
VOLUME_NAME="$3"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
STAGING_DIR="$PROJECT_DIR/build/dmg-staging"

if [[ "$STAGING_DIR" != "$PROJECT_DIR/build/dmg-staging" ]]; then
    echo "镜像暂存目录校验失败"
    exit 1
fi

rm -rf "$STAGING_DIR"
mkdir -p "$STAGING_DIR"
ditto "$APP_PATH" "$STAGING_DIR/PlanWeave.app"
ln -s /Applications "$STAGING_DIR/Applications"
cp "$PROJECT_DIR/docs/安装说明.md" "$STAGING_DIR/安装说明.md"

hdiutil create \
    -volname "$VOLUME_NAME" \
    -srcfolder "$STAGING_DIR" \
    -ov \
    -format UDZO \
    "$DMG_PATH"
