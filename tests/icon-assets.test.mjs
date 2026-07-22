import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const png = "macos/Resources/AppIcon-1024.png";
const svg = "macos/Resources/AppIcon.svg";
const icns = "macos/Resources/AppIcon.icns";

test("ships a standalone transparent macOS icon", () => {
  assert.equal(existsSync(svg), true);
  assert.equal(existsSync(png), true);
  assert.equal(existsSync(icns), true);
  const source = readFileSync(svg, "utf8");
  assert.match(source, /viewBox="0 0 1024 1024"/);
  assert.match(source, /id="board-shadow"/);
  assert.doesNotMatch(source, /<rect[^>]+(?:width="1024"|height="1024")[^>]+fill=/);
  const properties = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", "-g", "hasAlpha", png], { encoding: "utf8" });
  assert.match(properties, /pixelWidth: 1024/);
  assert.match(properties, /pixelHeight: 1024/);
  assert.match(properties, /hasAlpha: yes/);
});
