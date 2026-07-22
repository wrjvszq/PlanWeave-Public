# Automatic Year Month Columns Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically maintain complete natural-year month columns, hide historical years by default, and show unfinished tasks from hidden history in a virtual summary column before the current month.

**Architecture:** Add a pure period-normalization module that migrates legacy month labels to explicit `kind/year/month` metadata, fills missing months, preserves task references, and derives historical visibility. Keep the virtual “未完成” column out of persisted data; `app/page.tsx` derives it from normalized board data and routes all card actions back to the original task and month.

**Tech Stack:** TypeScript, React 19, Next.js/vinext, Node.js built-in test runner, CSS, Objective-C macOS wrapper with embedded Node runtime.

---

## File structure

- Create `app/period-management.ts`: pure migration, yearly completion, sorting, visibility, and historical unfinished derivation.
- Create `tests/period-management.test.mjs`: fixed-year behavioral tests for migration and virtual summary inputs.
- Modify `app/time-status.ts`: use explicit year/month metadata before legacy label parsing.
- Modify `tests/time-status.test.mjs`: cross-year current/past/future tests.
- Modify `app/page.tsx`: normalize loaded/restored data, render system-managed months, history-year controls, and the virtual unfinished column.
- Modify `app/globals.css`: year/history/summary/source badges and responsive controls.
- Modify `app/api/board/route.ts`: accept explicit month metadata and `visibleHistoryYears`, expand the period capacity, and ship a full current release-year template.
- Modify `macos/runtime/server.mjs`: ship the same full current release-year template.
- Modify `tests/rendered-html.test.mjs`: source-level regression coverage for schema, UI behavior, and templates.
- Modify `tests/local-server.test.mjs`: persist new metadata and history visibility through restart.
- Modify `README.md`: document automatic annual generation, history visibility, and the virtual unfinished view.

### Task 1: Period migration and yearly normalization

**Files:**
- Create: `tests/period-management.test.mjs`
- Create: `app/period-management.ts`

- [x] **Step 1: Write failing migration and completion tests**

Create tests that call `normalizeBoardPeriods(board, 2026)` and assert all of the following concrete behaviors:

```js
const migrated = normalizeBoardPeriods(legacyBoard, 2026);
assert.equal(migrated.periods.length, 13); // twelve months plus 待排期
assert.deepEqual(migrated.periods.slice(0, 12).map(({ year, month }) => [year, month]),
  Array.from({ length: 12 }, (_, index) => [2026, index + 1]));
assert.equal(migrated.periods.find((period) => period.month === 1).id, "legacy-jan");
assert.equal(migrated.tasks[0].periodId, "legacy-jan");
assert.equal(migrated.periods.at(-1).id, "unscheduled");
```

Add separate tests proving that only the first duplicate legacy month migrates, generated IDs use `month-2026-05` with deterministic suffixes on collision, and a second normalization produces deep-equal data.

- [x] **Step 2: Run tests and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs`

Expected: FAIL because `app/period-management.ts` does not exist.

- [x] **Step 3: Implement explicit month types and normalization**

Implement these exported structures and helpers:

```ts
export type ManagedPeriod = {
  id: string;
  name: string;
  subtitle: string;
  kind?: "month";
  year?: number;
  month?: number;
};

export type PeriodBoard<TTask = { periodId: string; done: boolean }> = {
  periods: ManagedPeriod[];
  tasks: TTask[];
  hiddenPeriodIds?: string[];
  visibleHistoryYears?: number[];
};

export function isMonthPeriod(period: ManagedPeriod): period is ManagedPeriod & { kind: "month"; year: number; month: number };
export function createYearPeriods(year: number, occupiedIds?: Iterable<string>): ManagedPeriod[];
export function normalizeBoardPeriods<T extends PeriodBoard>(board: T, currentYear: number): T;
```

Migration must preserve legacy IDs, downgrade duplicate explicit months to custom periods without deleting them, fill every explicit year plus the current year to twelve months, sort managed months by year/month, retain custom relative order, remove managed IDs from `hiddenPeriodIds`, and sanitize `visibleHistoryYears` to unique existing historical years.

- [x] **Step 4: Run migration tests and verify GREEN**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs`

Expected: all migration, collision, sorting, and idempotency tests PASS.

- [x] **Step 5: Write failing history visibility and unfinished derivation tests**

Add fixed 2027 tests for:

```js
assert.deepEqual(getHistoricalYears(board.periods, 2027), [2026]);
assert.deepEqual(getVisiblePeriods(board, 2027).map((period) => period.year), Array(12).fill(2027));
assert.deepEqual(getVisiblePeriods({ ...board, visibleHistoryYears: [2026] }, 2027).length, 24);
assert.deepEqual(getHiddenHistoryTaskIds(board, 2027), ["old-todo", "old-progress"]);
assert.deepEqual(getHiddenHistoryTaskIds({ ...board, visibleHistoryYears: [2026] }, 2027), []);
assert.equal(formatPeriodSource(monthPeriod), "2026年11月");
```

- [x] **Step 6: Run derivation tests and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs`

Expected: FAIL because visibility, hidden-history, or source-format exports are missing.

- [x] **Step 7: Implement visibility and summary-input helpers**

Add:

```ts
export function getHistoricalYears(periods: ManagedPeriod[], currentYear: number): number[];
export function getVisiblePeriods(board: PeriodBoard, currentYear: number): ManagedPeriod[];
export function getHiddenHistoryTaskIds<T extends { id: string; periodId: string; done: boolean }>(board: PeriodBoard<T>, currentYear: number): string[];
export function formatPeriodSource(period: ManagedPeriod): string;
```

Only unfinished tasks in managed months earlier than the current year and not listed in `visibleHistoryYears` belong to the virtual summary.

- [x] **Step 8: Verify Task 1 and commit**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
git diff --check
git add app/period-management.ts tests/period-management.test.mjs
git commit -m "feat: normalize automatic yearly month columns"
```

Expected: tests PASS, no whitespace errors, and the commit succeeds.

### Task 2: Metadata-aware time status and board persistence schema

**Files:**
- Modify: `tests/time-status.test.mjs`
- Modify: `app/time-status.ts`
- Modify: `tests/rendered-html.test.mjs`
- Modify: `app/page.tsx`
- Modify: `app/api/board/route.ts`

- [x] **Step 1: Write failing metadata-aware time tests**

Add assertions proving a `2025-12` managed month is past in January 2026, `2026-01` is current, `2026-02` is future, and a managed period’s metadata overrides misleading legacy labels.

- [x] **Step 2: Run time tests and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs`

Expected: FAIL because current status compares only a parsed month number.

- [x] **Step 3: Implement year/month-aware time comparison**

Extend `TimePeriod` with optional `kind/year/month`. For a valid managed month compare `year * 12 + month` with `now.getFullYear() * 12 + now.getMonth() + 1`; otherwise retain strict legacy parsing compatibility.

- [x] **Step 4: Verify metadata-aware time tests**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs`

Expected: all tests PASS.

- [x] **Step 5: Write failing source regression assertions for the new board schema**

In `tests/rendered-html.test.mjs`, require `kind?: "month"`, `year?: number`, `month?: number`, `visibleHistoryYears?: number[]`, `normalizeBoardPeriods`, validation of month bounds and unique history years, and a period limit above 60.

- [x] **Step 6: Run source tests and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs`

Expected: FAIL on missing schema and normalization integration.

- [x] **Step 7: Extend board types, validation, and load normalization**

Update client and API `Period`/`BoardData` types. Validate either a legacy/custom period without metadata or a complete managed month with `kind === "month"`, integer year in `1970..9999`, and month in `1..12`. Validate `visibleHistoryYears` as unique integer years.

Every board entering client state—from local recovery, initial API load, conflict reload, polling refresh, and version restore—must pass through `normalizeBoardPeriods(board, new Date().getFullYear())`. Add an effect keyed by `now.getFullYear()` so a running app appends the new year exactly when the system year changes.

- [x] **Step 8: Verify schema and load integration**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
```

Expected: tests and lint PASS.

- [x] **Step 9: Commit Task 2**

```bash
git add app/time-status.ts tests/time-status.test.mjs app/page.tsx app/api/board/route.ts tests/rendered-html.test.mjs
git commit -m "feat: persist managed month metadata"
```

### Task 3: Historical year controls and virtual unfinished column

**Files:**
- Modify: `tests/rendered-html.test.mjs`
- Modify: `app/page.tsx`
- Modify: `app/globals.css`

- [x] **Step 1: Write failing UI source assertions**

Require source markers for `历史年份`, `toggleHistoryYear`, `INCOMPLETE_COLUMN_ID`, `getHiddenHistoryTaskIds`, `task-source-period`, and conditions proving managed month menus/add targets are disabled while custom columns retain their actions.

- [x] **Step 2: Run UI source tests and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs`

Expected: FAIL on the new history and summary UI assertions.

- [x] **Step 3: Derive visible real periods and historical unfinished tasks**

Replace direct `hiddenPeriodIds` filtering with `getVisiblePeriods(board, currentYear)`. Derive `historicalYears`, a task-ID set from `getHiddenHistoryTaskIds`, and `historicalIncompleteTasks` after existing direction/label/status/search filtering.

Create a display-column list that inserts `{ id: INCOMPLETE_COLUMN_ID, virtual: "incomplete" }` immediately before the current managed month only when filtered historical unfinished tasks exist.

- [x] **Step 4: Implement whole-year history controls**

Change the topbar menu to “历史年份”. Each year button toggles membership in `visibleHistoryYears`; show “展开” or “隐藏” according to state. Keep hidden custom-column restore controls in a separate section of the same menu. Add a direct “添加列” control for creating custom columns because managed month headers expose no action menu.

- [x] **Step 5: Render system-managed and virtual columns**

For managed month headers derive the displayed `01` and `2026年 · 一月`, suppress edit/delete/hide/adjacent-insert controls, and keep the “本月” badge.

For the virtual column:

- render header “未完成” with filtered task count;
- render only matching hidden-history tasks per direction;
- show `formatPeriodSource(originalPeriod)` on each card;
- omit add target and dropzone handlers so tasks cannot move into it;
- keep cards draggable so they can move to current-year real months;
- reuse original task IDs so edit/status/complete/delete operations update persisted source tasks.

- [x] **Step 6: Add history and summary styles**

Add compact styles for `.history-year-options`, `.history-year-option`, `.period-header.is-incomplete-summary`, `.period-summary-count`, and `.task-source-period`, including responsive wrapping that preserves current card hover/menu behavior.

- [x] **Step 7: Verify Task 3 and commit**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs tests/time-status.test.mjs tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
git diff --check
git add app/page.tsx app/globals.css tests/rendered-html.test.mjs
git commit -m "feat: add historical unfinished summary"
```

Expected: all targeted checks PASS and the commit succeeds.

### Task 4: Complete templates, local persistence coverage, and documentation

**Files:**
- Modify: `app/api/board/route.ts`
- Modify: `macos/runtime/server.mjs`
- Modify: `tests/local-server.test.mjs`
- Modify: `tests/rendered-html.test.mjs`
- Modify: `README.md`

- [x] **Step 1: Write failing template and persistence assertions**

Require both web and macOS default templates to contain twelve `kind: "month", year: 2026` periods. Extend the local-store restart fixture with managed metadata and `visibleHistoryYears: [2025]`, then assert both survive save and restart.

- [x] **Step 2: Run tests and verify RED**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
```

Expected: template assertions FAIL before defaults are expanded; the local server test may require sandbox escalation because it binds a loopback port.

- [x] **Step 3: Expand bundled templates and README**

Replace four-month defaults with complete 2026 managed months in `app/page.tsx`, `app/api/board/route.ts`, and `macos/runtime/server.mjs`, followed by the existing `待排期` custom period. Document annual generation, default-hidden history, whole-year expansion, managed-month restrictions, and the virtual unfinished summary.

- [x] **Step 4: Verify Task 4 and commit**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
git diff --check
git add app/page.tsx app/api/board/route.ts macos/runtime/server.mjs tests/local-server.test.mjs tests/rendered-html.test.mjs README.md
git commit -m "feat: ship complete automatic month templates"
```

Expected: all tests PASS and the commit succeeds.

### Task 5: Completion audit, build, package, and push

**Files:**
- Verify all changed source and test files.
- Build output: `macos/dist/PlanWeave-Apple-Silicon.zip`

- [x] **Step 1: Run the full verification matrix**

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run build
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
```

Expected: lint/build exit 0 and every test suite reports zero failures.

- [x] **Step 2: Audit every design requirement against source and tests**

Check the written spec line by line. Confirm explicit metadata, legacy migration, twelve-month completion, cross-year append, permanent historical data, default hiding, whole-year toggle, virtual summary placement/content, source labels, managed-column restrictions, custom-column compatibility, filtering, editing/completion, and drag-out behavior all have direct source plus test evidence.

- [x] **Step 3: Build and verify the Apple Silicon package**

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH \
PLANWEAVE_NODE_BINARY=/Users/jack/.local/node-v24.16.0/bin/node \
./macos/scripts/build-apple-silicon.sh
unzip -t macos/dist/PlanWeave-Apple-Silicon.zip
file macos/build/PlanWeave.app/Contents/MacOS/RhythmBoard
lipo -archs macos/build/PlanWeave.app/Contents/Resources/Runtime/node
codesign --verify --deep --strict macos/build/PlanWeave.app
```

Expected: ZIP integrity passes, app and bundled Node are `arm64`, and signature verification succeeds. If only the DMG step fails with `hdiutil: device not configured`, retain and report the already verified ZIP.

- [x] **Step 4: Final Git review and commit plan tracking**

```bash
git diff --check
git status --short
git log --oneline -8
```

Mark completed plan checkboxes, commit the plan update if needed, and confirm no unstaged source changes remain.

- [x] **Step 5: Push the verified commits to remote main**

```bash
git -c core.sshCommand='ssh -i /Users/jack/.ssh/id_rsa_personal -o IdentitiesOnly=yes' fetch origin main
git merge-base --is-ancestor origin/main HEAD
git -c core.sshCommand='ssh -i /Users/jack/.ssh/id_rsa_personal -o IdentitiesOnly=yes' push origin HEAD:main
git ls-remote origin refs/heads/main
```

Expected: remote `main` resolves to the same commit as local `HEAD`.
