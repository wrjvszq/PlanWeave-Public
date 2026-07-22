#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BUILD_DIR="$PROJECT_DIR/build"
SDK_PATH="$(xcrun --sdk macosx --show-sdk-path)"
TEST_APP="$BUILD_DIR/PlanWeave导出测试.app"
TEST_CONTENTS="$TEST_APP/Contents"
TEST_EXECUTABLE="$TEST_CONTENTS/MacOS/ExportSmoke"
TEST_OUTPUT="/private/tmp/planweave-export-smoke.jpg"

rm -rf "$TEST_APP"
rm -f "$TEST_OUTPUT" /private/tmp/planweave-export-smoke.log
mkdir -p "$TEST_CONTENTS/MacOS" "$BUILD_DIR/TestModuleCache"

clang \
    -fobjc-arc \
    -O1 \
    -arch x86_64 \
    -mmacosx-version-min=12.0 \
    -isysroot "$SDK_PATH" \
    -fmodules-cache-path="$BUILD_DIR/TestModuleCache" \
    -framework AppKit \
    -framework PDFKit \
    -framework UniformTypeIdentifiers \
    -framework WebKit \
    "$PROJECT_DIR/tests/export-smoke.m" \
    -o "$TEST_EXECUTABLE"

cp "$PROJECT_DIR/tests/Info.plist" "$TEST_CONTENTS/Info.plist"
codesign --force --deep --sign - "$TEST_APP"
open -W -n "$TEST_APP"

if [[ ! -f "$TEST_OUTPUT" ]]; then
    cat /private/tmp/planweave-export-smoke.log 2>/dev/null || true
    echo "导出测试未生成 JPG"
    exit 1
fi

file "$TEST_OUTPUT"
sips -g pixelWidth -g pixelHeight "$TEST_OUTPUT"
