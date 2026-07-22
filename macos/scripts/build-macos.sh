#!/bin/bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
    echo "用法：build-macos.sh <intel|apple-silicon>"
    exit 1
fi

TARGET="$1"
case "$TARGET" in
    intel)
        ARCH="x86_64"
        PRODUCT_SLUG="Intel"
        PRODUCT_NAME="Intel"
        ;;
    apple-silicon)
        ARCH="arm64"
        PRODUCT_SLUG="Apple-Silicon"
        PRODUCT_NAME="Apple Silicon"
        ;;
    *)
        echo "不支持的构建目标：$TARGET"
        exit 1
        ;;
esac

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
WEB_DIST_DIR="$PROJECT_DIR/../dist"
BUILD_DIR="$PROJECT_DIR/build"
DIST_DIR="$PROJECT_DIR/dist"
APP_DIR="$BUILD_DIR/PlanWeave.app"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
EXECUTABLE="$MACOS_DIR/RhythmBoard"
DMG_PATH="$DIST_DIR/PlanWeave-$PRODUCT_SLUG.dmg"
ZIP_PATH="$DIST_DIR/PlanWeave-$PRODUCT_SLUG.zip"
CHECKSUM_PATH="$DIST_DIR/SHA256SUMS-$PRODUCT_SLUG.txt"

if [[ "$BUILD_DIR" != "$PROJECT_DIR/build" || "$DIST_DIR" != "$PROJECT_DIR/dist" ]]; then
    echo "构建目录校验失败"
    exit 1
fi

for tool in clang xcrun codesign ditto hdiutil lipo; do
    if ! command -v "$tool" >/dev/null 2>&1; then
        echo "缺少构建工具：$tool"
        exit 1
    fi
done

if [[ ! -d "$WEB_DIST_DIR/server" || ! -d "$WEB_DIST_DIR/client" ]]; then
    echo "网页产物不存在，请先运行 npm run build"
    exit 1
fi

rm -rf "$BUILD_DIR" "$DIST_DIR"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR" "$DIST_DIR"

plutil -lint "$PROJECT_DIR/Resources/Info.plist"

SDK_PATH="$(xcrun --sdk macosx --show-sdk-path)"

clang \
    -fobjc-arc \
    -O2 \
    -arch "$ARCH" \
    -mmacosx-version-min=12.0 \
    -isysroot "$SDK_PATH" \
    -fmodules-cache-path="$BUILD_DIR/ModuleCache" \
    -framework AppKit \
    -framework PDFKit \
    -framework UniformTypeIdentifiers \
    -framework WebKit \
    "$PROJECT_DIR/Sources/main.m" \
    -o "$EXECUTABLE"

cp "$PROJECT_DIR/Resources/Info.plist" "$CONTENTS_DIR/Info.plist"
if [[ -n "${PLANWEAVE_BUILD_NUMBER:-}" ]]; then
    if [[ ! "$PLANWEAVE_BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]]; then
        echo "构建编号必须是正整数：$PLANWEAVE_BUILD_NUMBER"
        exit 1
    fi
    /usr/libexec/PlistBuddy -c "Set :CFBundleVersion $PLANWEAVE_BUILD_NUMBER" "$CONTENTS_DIR/Info.plist"
fi
cp "$PROJECT_DIR/Resources/AppIcon.icns" "$RESOURCES_DIR/AppIcon.icns"
cp "$PROJECT_DIR/docs/安装说明.md" "$RESOURCES_DIR/安装说明.md"
mkdir -p "$RESOURCES_DIR/Runtime" "$RESOURCES_DIR/Web"
NODE_BINARY="${PLANWEAVE_NODE_BINARY:-$(command -v node || true)}"
if [[ -z "$NODE_BINARY" || ! -f "$NODE_BINARY" ]]; then
    echo "缺少 Node.js 运行时；可通过 PLANWEAVE_NODE_BINARY 指定 arm64 Node 可执行文件"
    exit 1
fi
NODE_ARCHS="$(lipo -archs "$NODE_BINARY")"
if [[ "$ARCH" != "$NODE_ARCHS" ]]; then
    echo "Node.js 架构校验失败：期望 $ARCH，实际 $NODE_ARCHS"
    exit 1
fi
cp "$NODE_BINARY" "$RESOURCES_DIR/Runtime/node"
cp -R "$WEB_DIST_DIR" "$RESOURCES_DIR/Web/dist"
cp "$PROJECT_DIR/runtime/server.mjs" "$RESOURCES_DIR/Web/server.mjs"
cp "$PROJECT_DIR/runtime/board-store.mjs" "$RESOURCES_DIR/Web/board-store.mjs"

codesign --force --deep --sign - "$APP_DIR"
codesign --verify --deep --strict "$APP_DIR"

file "$EXECUTABLE"
ACTUAL_ARCHS="$(lipo -archs "$EXECUTABLE")"
if [[ "$ACTUAL_ARCHS" != "$ARCH" ]]; then
    echo "架构校验失败：期望 $ARCH，实际 $ACTUAL_ARCHS"
    exit 1
fi

ditto -c -k --sequesterRsrc --keepParent "$APP_DIR" "$ZIP_PATH"
cp "$PROJECT_DIR/docs/安装说明.md" "$DIST_DIR/INSTALL.md"

if "$PROJECT_DIR/scripts/create-dmg.sh" "$APP_DIR" "$DMG_PATH" "PlanWeave $PRODUCT_NAME"; then
    hdiutil verify "$DMG_PATH"
    shasum -a 256 "$DMG_PATH" "$ZIP_PATH" > "$CHECKSUM_PATH"
else
    echo "DMG 创建失败，保留可直接安装的 ZIP 产物"
    rm -f "$DMG_PATH"
    shasum -a 256 "$ZIP_PATH" > "$CHECKSUM_PATH"
fi

echo "$PRODUCT_NAME 版构建完成：$DIST_DIR"
