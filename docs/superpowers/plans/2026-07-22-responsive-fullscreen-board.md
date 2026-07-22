# Responsive Fullscreen Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the PlanWeave board fill the usable viewport with equal responsive columns and flexible direction rows while preserving readable minimum sizes and whole-board scrolling.

**Architecture:** Keep business state and drag behavior unchanged. Add one semantic row-container and CSS custom properties from React, then let CSS Grid/Flex distribute available width and height; when minimum readable dimensions are exceeded, the existing board container becomes the single horizontal and vertical scroll surface.

**Tech Stack:** React 19, TypeScript, CSS Grid/Flexbox, Next.js/vinext, Node.js built-in test runner, macOS AppKit wrapper.

---

## File structure

- Modify `app/page.tsx`: expose direction count, use a responsive grid template, and group all direction rows in one data-region container.
- Modify `app/globals.css`: fill the dynamic viewport, make columns and rows flexible, retain minimum readable dimensions, and centralize scrolling on `.board-scroll`.
- Modify `tests/rendered-html.test.mjs`: source-level regression coverage for the new structure and responsive CSS invariants.
- Modify `README.md`: document responsive viewport filling and whole-board overflow behavior.
- Build `macos/dist/PlanWeave-Apple-Silicon.zip`: refresh the local client after verification.

### Task 1: Lock the responsive structure and viewport contracts

**Files:**
- Modify: `tests/rendered-html.test.mjs`
- Modify: `app/page.tsx`

- [x] **Step 1: Write failing structural regression assertions**

In the existing source regression test, add assertions scoped to `app/page.tsx`:

```js
assert.match(page, /"--direction-count": visibleDirections\.length/);
assert.match(page, /gridTemplateColumns: `clamp\(154px, 15vw, 248px\) repeat\(\$\{visiblePeriods\.length\}, minmax\(250px, 1fr\)\)`/);
assert.match(page, /<div className="board-body" style=\{boardBodyStyle\}>/);
assert.match(page, /\{visibleDirections\.map\(\(direction\) => \{/);
```

Extract the source between `<div className="board-body"` and its matching closing marker using stable nearby strings, then assert the direction-row map occurs inside it. Also assert no `ResizeObserver`, `window.addEventListener("resize"`, or `transform: scale` is introduced in `page.tsx`.

- [x] **Step 2: Run the rendered-source test and verify RED**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
```

Expected: FAIL because `boardBodyStyle`, `--direction-count`, the `.board-body` wrapper, and the responsive column template do not exist.

- [x] **Step 3: Add the responsive grid properties and body wrapper**

Replace the fixed inline column template with:

```ts
const boardGridStyle = {
  "--period-count": visiblePeriods.length,
  gridTemplateColumns: `clamp(154px, 15vw, 248px) repeat(${visiblePeriods.length}, minmax(250px, 1fr))`,
} as CSSProperties;

const boardBodyStyle = {
  "--direction-count": visibleDirections.length,
} as CSSProperties;
```

Wrap only the direction row map, leaving the sticky header as the direct first child of `.board-scroll`:

```tsx
<div className="board-body" style={boardBodyStyle}>
  {visibleDirections.map((direction) => {
    // Existing row rendering remains byte-for-byte equivalent in behavior.
  })}
</div>
```

Do not change filters, task derivation, menus, mouse drag, touch drag, task editing, history behavior, or persistence.

- [x] **Step 4: Run source tests and targeted type validation**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npx tsc --noEmit --allowImportingTsExtensions --moduleResolution bundler --module esnext --target es2022 --jsx react-jsx --lib es2022,dom --skipLibCheck app/page.tsx app/period-management.ts
```

Expected: rendered-source tests PASS and targeted TypeScript exits 0.

- [x] **Step 5: Commit Task 1**

```bash
git add app/page.tsx tests/rendered-html.test.mjs
git commit -m "refactor: group responsive board rows"
```

### Task 2: Implement flexible fullscreen width and height

**Files:**
- Modify: `tests/rendered-html.test.mjs`
- Modify: `app/globals.css`

- [x] **Step 1: Write failing CSS contract assertions**

Read `app/globals.css` in the existing rendered-source test and add scoped assertions for these declarations:

```js
assert.match(css, /\.app-shell\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column[^}]*min-height:\s*100vh[^}]*min-height:\s*100dvh/s);
assert.match(css, /\.board-frame\s*\{[^}]*display:\s*flex[^}]*flex:\s*1[^}]*min-height:\s*0/s);
assert.match(css, /\.board-scroll\s*\{[^}]*display:\s*flex[^}]*flex:\s*1[^}]*flex-direction:\s*column[^}]*min-height:\s*0[^}]*overflow:\s*auto/s);
assert.match(css, /\.board-grid\s*\{[^}]*min-width:\s*calc\(154px \+ var\(--period-count\) \* 250px\)/s);
assert.match(css, /\.board-body\s*\{[^}]*display:\s*grid[^}]*flex:\s*1[^}]*grid-template-rows:\s*repeat\(var\(--direction-count\), minmax\(var\(--row-min-height\), 1fr\)\)/s);
assert.match(css, /\.board-row\s*\{[^}]*min-height:\s*var\(--row-min-height\)/s);
```

Add negative assertions:

```js
assert.doesNotMatch(css, /\.period-cell\s*\{[^}]*overflow-y:\s*(auto|scroll)/s);
assert.doesNotMatch(css, /\.task-stack\s*\{[^}]*overflow-y:\s*(auto|scroll)/s);
```

Scope both media-query source slices and assert they retain a `250px` minimum period track instead of fixed `258px` or `250px` tracks with `!important`.

- [x] **Step 2: Run the source test and verify RED**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
```

Expected: FAIL because the shell/body are not flex-filled, `.board-body` has no row tracks, `.board-scroll` does not own vertical overflow, and the breakpoints still force fixed columns.

- [x] **Step 3: Implement viewport and whole-board scrolling**

Change the core layout rules to the following behavior:

```css
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
}

.board-frame {
  display: flex;
  flex: 1;
  width: 100%;
  min-height: 0;
  margin: 0 auto;
  padding: 0 24px 24px;
}

.board-scroll {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  min-height: 0;
  overflow: auto;
}
```

Preserve the existing border, radius, background, shadow, and scrollbar styling. Keep `.topbar + .board-frame` top padding.

- [x] **Step 4: Implement responsive track sizing**

Set shared sizing variables and tracks:

```css
.board-scroll {
  --row-min-height: 112px;
}

.board-grid {
  display: grid;
  width: 100%;
  min-width: calc(154px + var(--period-count) * 250px);
}

.board-body {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-rows: repeat(var(--direction-count), minmax(var(--row-min-height), 1fr));
}

.board-row {
  min-height: var(--row-min-height);
}
```

Because each `.board-row` remains its own horizontal CSS Grid with the same `boardGridStyle`, cells in a direction remain equal height. Grid items have automatic minimum block size, so rows with many cards grow beyond their fractional share instead of clipping.

For an empty direction list, add:

```css
.board-body:empty {
  display: none;
}
```

This avoids applying `repeat(0, …)` as a meaningful layout surface.

- [x] **Step 5: Replace fixed breakpoint tracks with readable minimum tracks**

At `max-width: 900px`, remove the current fixed template and `!important`. Use:

```css
.board-grid {
  grid-template-columns: 210px repeat(var(--period-count), minmax(250px, 1fr)) !important;
  min-width: calc(210px + var(--period-count) * 250px);
}
```

At `max-width: 620px`, use:

```css
.board-grid {
  grid-template-columns: 154px repeat(var(--period-count), minmax(250px, 1fr)) !important;
  min-width: calc(154px + var(--period-count) * 250px);
}
```

The breakpoint `!important` remains necessary only because `boardGridStyle.gridTemplateColumns` is inline. The tracks are still flexible above their readable minimum; they are no longer fixed pixel tracks. Retain the existing mobile rule that makes direction header/cells non-sticky below 620px.

- [x] **Step 6: Verify CSS contracts, business regressions, and build**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs tests/time-status.test.mjs tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run build
git diff --check
```

Expected: 25 existing behavioral/source tests plus new layout assertions PASS, lint/build exit 0, and no whitespace errors.

- [x] **Step 7: Commit Task 2**

```bash
git add app/globals.css tests/rendered-html.test.mjs
git commit -m "feat: fill viewport with responsive board"
```

### Task 3: Document, verify, package, and deliver

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-22-responsive-fullscreen-board.md` (checkbox tracking only)
- Build: `macos/dist/PlanWeave-Apple-Silicon.zip`

- [x] **Step 1: Document responsive board behavior**

Add this concise paragraph after the default month-window section:

```md
看板会随窗口大小自动分配列宽和方向行高：空间充足时铺满工具栏以下区域，空间不足时保留卡片与文字的可读尺寸，并由整个看板统一横向或纵向滚动。展开历史年份、恢复自定义列或单个方向包含大量事项时，不会在单元格内部生成滚动条。
```

- [x] **Step 2: Run the full verification matrix**

Run and read every result:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run build
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npx tsc --noEmit --allowImportingTsExtensions --moduleResolution bundler --module esnext --target es2022 --jsx react-jsx --lib es2022,dom --skipLibCheck app/page.tsx app/period-management.ts
git diff --check
```

Expected: lint/build exit 0, all tests report zero failures, targeted TypeScript exits 0, and the diff check is clean. Run the local-server test with the required localhost-listen escalation if the sandbox returns `EPERM`.

- [x] **Step 3: Perform responsive runtime inspection**

Start the built local server:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run start
```

Inspect at desktop wide, desktop narrow, and mobile widths. Confirm:

- default five columns share remaining width at a wide viewport;
- narrowing stops at the minimum track and exposes horizontal scrolling;
- rows with little content share remaining height;
- a row with extra cards grows and the single `.board-scroll` surface scrolls vertically;
- sticky header, desktop sticky direction column, mobile non-sticky direction column, hover expansion, menus, and drag targets remain usable.

Record screenshots only as local verification artifacts; do not commit them.

- [x] **Step 4: Build and verify the Apple Silicon package**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH \
PLANWEAVE_NODE_BINARY=/Users/jack/.local/node-v24.16.0/bin/node \
./macos/scripts/build-apple-silicon.sh
unzip -t macos/dist/PlanWeave-Apple-Silicon.zip
file macos/build/PlanWeave.app/Contents/MacOS/RhythmBoard
lipo -archs macos/build/PlanWeave.app/Contents/Resources/Runtime/node
codesign --verify --deep --strict macos/build/PlanWeave.app
shasum -a 256 macos/dist/PlanWeave-Apple-Silicon.zip
```

Expected: ZIP integrity passes, executable and bundled Node report `arm64`, code signature verifies, and a SHA-256 is printed. If DMG creation alone fails with `hdiutil: 设备未配置`, retain the ZIP because it is created before the DMG step.

- [x] **Step 5: Commit documentation and plan completion**

```bash
git add README.md docs/superpowers/plans/2026-07-22-responsive-fullscreen-board.md
git commit -m "docs: record responsive board delivery"
git status --short --branch
```

Expected: the tracked worktree is clean after the commit.

- [x] **Step 6: Push verified commits to remote main**

```bash
git -c core.sshCommand='ssh -i /Users/jack/.ssh/id_rsa_personal -o IdentitiesOnly=yes' push origin HEAD:main
git ls-remote origin refs/heads/main
git rev-parse HEAD
```

Expected: the push succeeds and the remote `main` SHA equals local `HEAD`. Do not create or move a release tag unless separately requested.
