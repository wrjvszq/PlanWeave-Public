import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function read(path) {
  return readFile(new URL(path, root), "utf8");
}

test("uses Release Please to turn main commits into releases", async () => {
  const [workflow, configSource, manifestSource, packageSource] = await Promise.all([
    read(".github/workflows/release-macos.yml"),
    read("release-please-config.json"),
    read(".release-please-manifest.json"),
    read("package.json"),
  ]);
  const config = JSON.parse(configSource);
  const manifest = JSON.parse(manifestSource);
  const packageJson = JSON.parse(packageSource);

  assert.match(workflow, /name: Release Native Clients/);
  assert.match(workflow, /push:\s*\n\s+branches:\s*\[main\]/);
  assert.doesNotMatch(workflow, /tags:|inputs:\s*\n\s+tag:/);
  assert.match(workflow, /contents: write/);
  assert.match(workflow, /issues: write/);
  assert.match(workflow, /pull-requests: write/);
  assert.match(workflow, /googleapis\/release-please-action@v4/);
  assert.match(workflow, /config-file: release-please-config\.json/);
  assert.match(workflow, /manifest-file: \.release-please-manifest\.json/);
  assert.match(workflow, /release_created: \$\{\{ steps\.release\.outputs\.release_created \}\}/);
  assert.match(workflow, /tag_name: \$\{\{ steps\.release\.outputs\.tag_name \}\}/);
  assert.match(workflow, /sha: \$\{\{ steps\.release\.outputs\.sha \}\}/);

  assert.deepEqual(config.packages["."], {
    "release-type": "node",
    "include-component-in-tag": false,
    "include-v-in-tag": true,
    "extra-files": [
      { type: "generic", path: "macos/Resources/Info.plist" },
      { type: "generic", path: "windows/PlanWeave/PlanWeave.csproj" },
    ],
  });
  assert.match(config["bootstrap-sha"], /^[0-9a-f]{40}$/);
  assert.equal(config["bootstrap-sha"], "92a96fecd84e829c712f790f24aa523493940693");
  assert.deepEqual(manifest, { ".": packageJson.version });
});

test("builds and uploads macOS clients only after a release is created", async () => {
  const workflow = await read(".github/workflows/release-macos.yml");

  assert.match(workflow, /needs: release-please/);
  assert.match(workflow, /if: \$\{\{ needs\.release-please\.outputs\.release_created == 'true' \}\}/);
  assert.match(workflow, /ref: \$\{\{ needs\.release-please\.outputs\.sha \}\}/);
  assert.match(workflow, /PLANWEAVE_BUILD_NUMBER: \$\{\{ github\.run_number \}\}/);
  assert.match(workflow, /runner: macos-15-intel/);
  assert.match(workflow, /script: \.\/macos\/scripts\/build-intel\.sh/);
  assert.match(workflow, /runner: macos-15(?:\s|$)/m);
  assert.match(workflow, /script: \.\/macos\/scripts\/build-apple-silicon\.sh/);
  assert.match(workflow, /PlanWeave-\$\{\{ matrix\.slug \}\}\.dmg/);
  assert.match(workflow, /PlanWeave-\$\{\{ matrix\.slug \}\}\.zip/);
  assert.match(workflow, /SHA256SUMS\.txt/);
  assert.match(workflow, /INSTALL\.md/);
  assert.match(workflow, /gh release upload "\$RELEASE_TAG"/);
  assert.match(workflow, /find \. -maxdepth 1 -type f/);
  assert.match(workflow, /release-assets\/PlanWeave-Apple-Silicon\.\*/);
  assert.match(workflow, /release-assets\/PlanWeave-Intel\.\*/);
  assert.match(workflow, /--clobber/);
  assert.doesNotMatch(workflow, /gh release create|Verify release version|expected_tag/);
});

test("builds and publishes portable Windows client", async () => {
  const [ci, releaseWorkflow] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".github/workflows/release-macos.yml"),
  ]);

  assert.match(ci, /^\s{2}windows:/m);
  assert.match(ci, /name: Windows portable build/);
  assert.match(ci, /runs-on: windows-2025/);
  assert.match(ci, /actions\/setup-node@v6/);
  assert.match(ci, /node-version: 22\.13\.0/);
  assert.match(ci, /actions\/setup-dotnet@v5/);
  assert.match(ci, /dotnet-version: 8\.0\.x/);
  assert.match(ci, /run: npm ci/);
  assert.match(ci, /run: npm run build/);
  assert.match(ci, /run: \.\/windows\/scripts\/build-windows\.ps1 -BuildNumber \$\{\{ github\.run_number \}\}/);
  assert.match(ci, /run: \.\/windows\/scripts\/test-portable\.ps1 -PackageDirectory \.\/windows\/build\/package -SkipLauncher/);
  assert.match(ci, /name: PlanWeave-Windows-x64-\$\{\{ github\.sha \}\}/);
  assert.match(ci, /windows\/dist\/PlanWeave-Windows-x64\.zip/);
  assert.match(ci, /windows\/dist\/SHA256SUMS-Windows-x64\.txt/);
  assert.match(ci, /windows\/docs\/安装说明\.md/);

  assert.match(releaseWorkflow, /name: Release Native Clients/);
  assert.match(releaseWorkflow, /^\s{2}build-windows:/m);
  assert.match(releaseWorkflow, /name: Build Windows portable client/);
  assert.match(releaseWorkflow, /needs: release-please/);
  assert.match(releaseWorkflow, /if: \$\{\{ needs\.release-please\.outputs\.release_created == 'true' \}\}/);
  assert.match(releaseWorkflow, /runs-on: windows-2025/);
  assert.match(releaseWorkflow, /ref: \$\{\{ needs\.release-please\.outputs\.sha \}\}/);
  assert.match(releaseWorkflow, /actions\/setup-node@v6/);
  assert.match(releaseWorkflow, /node-version: 22\.13\.0/);
  assert.match(releaseWorkflow, /actions\/setup-dotnet@v5/);
  assert.match(releaseWorkflow, /dotnet-version: 8\.0\.x/);
  assert.match(releaseWorkflow, /run: npm ci/);
  assert.match(releaseWorkflow, /run: npm run build/);
  assert.match(releaseWorkflow, /run: \.\/windows\/scripts\/build-windows\.ps1 -BuildNumber \$\{\{ github\.run_number \}\}/);
  assert.match(releaseWorkflow, /name: PlanWeave-Windows-x64-\$\{\{ env\.RELEASE_TAG \}\}/);
  assert.match(releaseWorkflow, /windows\/dist\/PlanWeave-Windows-x64\.zip/);
  assert.match(releaseWorkflow, /windows\/dist\/SHA256SUMS-Windows-x64\.txt/);
  assert.match(releaseWorkflow, /needs: \[release-please, build, build-windows\]/);
  assert.match(releaseWorkflow, /pattern: PlanWeave-\*-\$\{\{ env\.RELEASE_TAG \}\}/);
  assert.match(releaseWorkflow, /find \. -maxdepth 1 -type f .* -name 'PlanWeave-\*\.dmg'.* -name 'PlanWeave-\*\.zip'/s);
  assert.match(releaseWorkflow, /release-assets\/PlanWeave-Windows-x64\.zip/);
  assert.match(releaseWorkflow, /release-assets\/PlanWeave-Apple-Silicon\.\*/);
  assert.match(releaseWorkflow, /release-assets\/PlanWeave-Intel\.\*/);
  assert.match(releaseWorkflow, /release-assets\/SHA256SUMS\.txt/);
  assert.match(releaseWorkflow, /release-assets\/INSTALL\.md/);
  assert.match(releaseWorkflow, /name: Publish native client release/);
});

test("builds the embedded web app before every native client", async () => {
  const [ci, releaseWorkflow, buildScript] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".github/workflows/release-macos.yml"),
    read("macos/scripts/build-macos.sh"),
  ]);

  for (const workflow of [ci, releaseWorkflow]) {
    const installIndex = workflow.indexOf("run: npm ci");
    const webBuildIndex = workflow.indexOf("run: npm run build", installIndex);
    const nativeBuildIndex = workflow.indexOf("run: ${{ matrix.script }}", webBuildIndex);
    assert.notEqual(installIndex, -1);
    assert.notEqual(webBuildIndex, -1);
    assert.notEqual(nativeBuildIndex, -1);
    assert.equal(installIndex < webBuildIndex && webBuildIndex < nativeBuildIndex, true);
  }

  assert.match(buildScript, /WEB_DIST_DIR="\$PROJECT_DIR\/\.\.\/dist"/);
  assert.match(buildScript, /网页产物不存在，请先运行 npm run build/);
  assert.match(buildScript, /DMG 创建失败，保留可直接安装的 ZIP 产物/);
});

test("builds the embedded web app on Windows without POSIX environment syntax", async () => {
  const [ci, releaseWorkflow, packageSource] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".github/workflows/release-macos.yml"),
    read("package.json"),
  ]);
  const packageJson = JSON.parse(packageSource);

  assert.doesNotMatch(packageJson.scripts.build, /^WRANGLER_LOG_PATH=/);
  for (const workflow of [ci, releaseWorkflow]) {
    const windowsJob = workflow.match(/^  (?:windows|build-windows):[\s\S]*?(?=^  [\w-]+:|(?![\s\S]))/m)?.[0];
    assert.ok(windowsJob, "expected a Windows native-client job");
    assert.match(windowsJob, /shell: pwsh\s*\n\s*env:\s*\n\s*WRANGLER_LOG_PATH: \.wrangler\/wrangler\.log\s*\n\s*run: npm run build/);
  }
});

test("keeps package and native client versions synchronized", async () => {
  const [packageSource, lockSource, manifestSource, plist, project, buildScript] = await Promise.all([
    read("package.json"),
    read("package-lock.json"),
    read(".release-please-manifest.json"),
    read("macos/Resources/Info.plist"),
    read("windows/PlanWeave/PlanWeave.csproj"),
    read("macos/scripts/build-macos.sh"),
  ]);
  const packageJson = JSON.parse(packageSource);
  const packageLock = JSON.parse(lockSource);
  const manifest = JSON.parse(manifestSource);
  const plistVersion = plist.match(/CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>\s*<!-- x-release-please-version -->/)?.[1];
  const windowsVersion = project.match(/<Version>([^<]+)<\/Version>\s*<!-- x-release-please-version -->/)?.[1];

  assert.match(packageJson.version, /^\d+\.\d+\.\d+$/);
  assert.equal(packageLock.version, packageJson.version);
  assert.equal(packageLock.packages[""].version, packageJson.version);
  assert.equal(manifest["."], packageJson.version);
  assert.equal(plistVersion, packageJson.version);
  assert.equal(windowsVersion, packageJson.version);
  assert.match(buildScript, /PLANWEAVE_BUILD_NUMBER/);
  assert.match(buildScript, /Set :CFBundleVersion/);
});

test("documents conventional commits instead of manual tag pushes", async () => {
  const [readme, ci, packageSource] = await Promise.all([
    read("README.md"),
    read(".github/workflows/ci.yml"),
    read("package.json"),
  ]);
  const packageJson = JSON.parse(packageSource);

  assert.match(readme, /Release Please/);
  assert.match(readme, /fix:/);
  assert.match(readme, /feat:/);
  assert.match(readme, /BREAKING CHANGE|feat!:/);
  assert.match(readme, /Release PR|发布 PR/);
  assert.doesNotMatch(readme, /git tag|git push origin v\d/);
  assert.match(ci, /node --test tests\/rendered-html\.test\.mjs tests\/release-workflow\.test\.mjs tests\/windows-client\.test\.mjs/);
  assert.match(packageJson.scripts.test, /node --test tests\/\*\.test\.mjs/);
});
