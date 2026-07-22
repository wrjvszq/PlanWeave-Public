# Default Five-Column Window Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make PlanWeave default to `历史未完成｜当前月｜下个月｜下下个月｜待规划`, while preserving complete month data, cross-year continuity, historical expansion, and existing task references.

**Architecture:** Keep all real periods persisted and derive the five-column viewport in `app/period-management.ts`. Extend normalization with a one-time layout migration, a stable `unscheduled` planning column, and the two cross-year window months; keep “历史未完成” virtual and render it from task IDs belonging to hidden past months.

**Tech Stack:** TypeScript, React 19, Next.js/vinext, Node.js built-in test runner, CSS, local Node HTTP runtime, Objective-C macOS wrapper.

---

## File structure

- Modify `app/period-management.ts`: layout migration, cross-year month creation, rolling visibility, past-unfinished derivation, and drag eligibility.
- Modify `tests/period-management.test.mjs`: fixed-date unit coverage for every pure layout rule.
- Modify `app/page.tsx`: pass system month through normalization, render the fixed summary/planning columns, protect `unscheduled`, and use the new visibility helpers.
- Modify `app/api/board/route.ts`: persist and validate `layoutVersion`; update the default planning column.
- Modify `macos/runtime/server.mjs`: ship the same default layout metadata and planning label.
- Modify `tests/rendered-html.test.mjs`: source-level regression assertions for schema, templates, rendering order, and interaction guards.
- Modify `tests/local-server.test.mjs`: prove `layoutVersion`, hidden custom columns, and `unscheduled` survive restart.
- Modify `README.md`: document the fixed five-column default and temporary expanded states.
- Rebuild `macos/dist/PlanWeave-Apple-Silicon.zip`: local usable package after verification.

### Task 1: Normalize the five-column data prerequisites

**Files:**
- Modify: `tests/period-management.test.mjs`
- Modify: `app/period-management.ts`

- [x] **Step 1: Write failing tests for cross-year months and the one-time layout migration**

Add tests that normalize with an explicit current month and assert stable data migration:

```js
test("creates only the cross-year months needed by the rolling window", () => {
  const board = normalizeBoardPeriods({ periods: [], tasks: [] }, 2026, 12);

  assert.equal(board.periods.filter((period) => period.kind === "month" && period.year === 2026).length, 12);
  assert.deepEqual(
    board.periods
      .filter((period) => period.kind === "month" && period.year === 2027)
      .map((period) => period.month),
    [1, 2],
  );
});

test("migrates the planning column and hides other custom columns once", () => {
  const source = {
    periods: [
      { id: "unscheduled", name: "待排期", subtitle: "旧说明" },
      { id: "custom-visible", name: "专项", subtitle: "保留数据" },
    ],
    tasks: [{ id: "plan-task", periodId: "unscheduled", done: false }],
  };

  const migrated = normalizeBoardPeriods(source, 2026, 7);
  assert.equal(migrated.layoutVersion, 1);
  assert.deepEqual(migrated.periods.find((period) => period.id === "unscheduled"), {
    id: "unscheduled",
    name: "待规划",
    subtitle: "日期未定",
  });
  assert.equal(migrated.tasks[0].periodId, "unscheduled");
  assert.deepEqual(migrated.hiddenPeriodIds, ["custom-visible"]);

  const restored = { ...migrated, hiddenPeriodIds: [] };
  assert.deepEqual(normalizeBoardPeriods(restored, 2026, 7).hiddenPeriodIds, []);
});

test("creates a missing planning column without duplicating it", () => {
  const migrated = normalizeBoardPeriods({ periods: [], tasks: [] }, 2026, 7);
  assert.equal(migrated.periods.filter((period) => period.id === "unscheduled").length, 1);
  assert.equal(normalizeBoardPeriods(migrated, 2026, 7).periods.filter((period) => period.id === "unscheduled").length, 1);
});
```

- [x] **Step 2: Run the unit test and verify RED**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
```

Expected: FAIL because `normalizeBoardPeriods` does not accept/use `currentMonth`, does not emit `layoutVersion`, and still leaves “待排期” unchanged.

- [x] **Step 3: Extend the board model and month-window helpers**

Add the layout version and an exact month-window helper in `app/period-management.ts`:

```ts
export const DEFAULT_LAYOUT_VERSION = 1;
export const PLANNING_PERIOD_ID = "unscheduled";

export type PeriodBoard<TTask = { periodId: string; done: boolean }> = {
  periods: ManagedPeriod[];
  tasks: TTask[];
  hiddenPeriodIds?: string[];
  visibleHistoryYears?: number[];
  layoutVersion?: number;
};

export function getMonthWindow(currentYear: number, currentMonth: number) {
  return Array.from({ length: 3 }, (_, offset) => {
    const zeroBased = currentYear * 12 + currentMonth - 1 + offset;
    return {
      year: Math.floor(zeroBased / 12),
      month: zeroBased % 12 + 1,
    };
  });
}
```

Change normalization to `normalizeBoardPeriods(board, currentYear, currentMonth = 1)`. After filling the current year, loop over `getMonthWindow(currentYear, currentMonth)` and create any missing future window month with the existing stable-ID collision logic. Do not fill the rest of a future year.

Normalize custom columns with this exact policy:

```ts
let planning = custom.find((period) => period.id === PLANNING_PERIOD_ID);
if (planning) {
  planning = { ...planning, name: "待规划", subtitle: "日期未定" };
  custom.splice(custom.findIndex((period) => period.id === PLANNING_PERIOD_ID), 1);
} else {
  planning = { id: PLANNING_PERIOD_ID, name: "待规划", subtitle: "日期未定" };
}

const previousLayoutVersion = Number.isInteger(board.layoutVersion) ? Number(board.layoutVersion) : 0;
const existingHidden = new Set(board.hiddenPeriodIds ?? []);
if (previousLayoutVersion < DEFAULT_LAYOUT_VERSION) {
  custom.forEach((period) => existingHidden.add(period.id));
}
existingHidden.delete(PLANNING_PERIOD_ID);
```

Return periods as `[...managed, ...custom, planning]`, sanitize hidden IDs against `custom`, and return `layoutVersion: Math.max(previousLayoutVersion, DEFAULT_LAYOUT_VERSION)` so the one-time migration never hides a user-restored column again.

- [x] **Step 4: Run normalization tests and verify GREEN**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
```

Expected: all existing migration/idempotency tests and the new layout tests PASS.

- [x] **Step 5: Commit Task 1**

```bash
git add app/period-management.ts tests/period-management.test.mjs
git commit -m "feat: normalize five-column layout data"
```

### Task 2: Derive the rolling viewport and historical summary

**Files:**
- Modify: `tests/period-management.test.mjs`
- Modify: `app/period-management.ts`

- [x] **Step 1: Replace old visibility expectations with failing rolling-window tests**

Add fixed-date assertions for normal, cross-year, expanded-history, empty-summary, and drag behavior:

```js
test("shows history, three rolling months, visible custom columns, and planning in order", () => {
  const board = normalizeBoardPeriods({
    periods: [
      { id: "old-dec", name: "12", subtitle: "十二月", kind: "month", year: 2025, month: 12 },
      { id: "custom", name: "专项", subtitle: "" },
    ],
    tasks: [],
    layoutVersion: 1,
    hiddenPeriodIds: [],
    visibleHistoryYears: [2025],
  }, 2026, 7);

  assert.deepEqual(getVisiblePeriods(board, 2026, 7).map((period) => period.id), [
    ...board.periods.filter((period) => period.kind === "month" && period.year === 2025).map((period) => period.id),
    "month-2026-07",
    "month-2026-08",
    "month-2026-09",
    "custom",
    "unscheduled",
  ]);
});

test("rolls across December into the next year", () => {
  const board = normalizeBoardPeriods({ periods: [], tasks: [] }, 2026, 12);
  assert.deepEqual(
    getVisiblePeriods(board, 2026, 12).filter((period) => period.kind === "month").map(({ year, month }) => [year, month]),
    [[2026, 12], [2027, 1], [2027, 2]],
  );
});

test("summarizes unfinished tasks before the current month and keeps the empty column", () => {
  const board = normalizeBoardPeriods({
    periods: [{ id: "old-dec", name: "12", subtitle: "十二月", kind: "month", year: 2025, month: 12 }],
    tasks: [
      { id: "old", periodId: "old-dec", done: false },
      { id: "past-this-year", periodId: "month-2026-06", done: false },
      { id: "current", periodId: "month-2026-07", done: false },
      { id: "done", periodId: "month-2026-05", done: true },
    ],
  }, 2026, 7);

  assert.deepEqual(getHiddenHistoryTaskIds(board, 2026, 7), ["old", "past-this-year"]);
  assert.deepEqual(getHiddenHistoryTaskIds({ ...board, visibleHistoryYears: [2025] }, 2026, 7), ["past-this-year"]);

  const display = insertIncompleteSummaryPeriod(getVisiblePeriods(board, 2026, 7), 0);
  assert.equal(display[0].id, "virtual-incomplete-history");
  assert.equal(display[0].name, "历史未完成");
  assert.equal(display[0].summaryCount, 0);
});

test("moves summary tasks only into current or future real months", () => {
  assert.equal(canMoveHistoricalTaskToPeriod(month(2026, 6), 2026, 7), false);
  assert.equal(canMoveHistoricalTaskToPeriod(month(2026, 7), 2026, 7), true);
  assert.equal(canMoveHistoricalTaskToPeriod(month(2027, 1), 2026, 7), true);
  assert.equal(canMoveHistoricalTaskToPeriod({ id: "unscheduled", name: "待规划", subtitle: "日期未定" }, 2026, 7), false);
});
```

Define the local `month(year, month)` test helper with valid `id/name/subtitle/kind/year/month` values.

- [x] **Step 2: Run the unit test and verify RED**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
```

Expected: FAIL because the current helper exposes twelve current-year months, ignores current-year past tasks, omits an empty summary, and rejects future-year drop targets.

- [x] **Step 3: Implement the rolling real-period order**

Replace `getVisiblePeriods` with:

```ts
export function getVisiblePeriods(board: PeriodBoard, currentYear: number, currentMonth: number) {
  const visibleHistoryYears = new Set(board.visibleHistoryYears ?? []);
  const hiddenCustomIds = new Set(board.hiddenPeriodIds ?? []);
  const history = board.periods.filter(
    (period) => isMonthPeriod(period) && period.year < currentYear && visibleHistoryYears.has(period.year),
  );
  const window = getMonthWindow(currentYear, currentMonth)
    .map(({ year, month }) => board.periods.find(
      (period) => isMonthPeriod(period) && period.year === year && period.month === month,
    ))
    .filter((period): period is ManagedPeriod => Boolean(period));
  const custom = board.periods.filter(
    (period) => !isMonthPeriod(period)
      && period.id !== PLANNING_PERIOD_ID
      && !hiddenCustomIds.has(period.id),
  );
  const planning = board.periods.find((period) => period.id === PLANNING_PERIOD_ID);
  return [...history, ...window, ...custom, ...(planning ? [planning] : [])];
}
```

`history` already inherits normalized year/month order. The planning column is always appended last and cannot be removed through hidden IDs.

- [x] **Step 4: Implement past-task, virtual-column, and drag helpers**

Use a month ordinal for all comparisons:

```ts
function monthOrdinal(year: number, month: number) {
  return year * 12 + month - 1;
}

export function getHiddenHistoryTaskIds<T extends { id: string; periodId: string; done: boolean }>(
  board: PeriodBoard<T>,
  currentYear: number,
  currentMonth: number,
) {
  const visibleHistoryYears = new Set(board.visibleHistoryYears ?? []);
  const current = monthOrdinal(currentYear, currentMonth);
  const summarizedPeriodIds = new Set(
    board.periods
      .filter((period) => isMonthPeriod(period)
        && monthOrdinal(period.year, period.month) < current
        && !(period.year < currentYear && visibleHistoryYears.has(period.year)))
      .map((period) => period.id),
  );
  return board.tasks
    .filter((task) => !task.done && summarizedPeriodIds.has(task.periodId))
    .map((task) => task.id);
}

export function canMoveHistoricalTaskToPeriod(
  period: ManagedPeriod | undefined,
  currentYear: number,
  currentMonth: number,
) {
  return Boolean(period && isMonthPeriod(period)
    && monthOrdinal(period.year, period.month) >= monthOrdinal(currentYear, currentMonth));
}

export function insertIncompleteSummaryPeriod(periods: ManagedPeriod[], summaryCount: number): DisplayManagedPeriod[] {
  return [{
    id: "virtual-incomplete-history",
    name: "历史未完成",
    subtitle: "过去月份",
    virtual: "incomplete",
    summaryCount,
  }, ...periods];
}
```

- [x] **Step 5: Run all period tests and commit Task 2**

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
git diff --check
git add app/period-management.ts tests/period-management.test.mjs
git commit -m "feat: derive rolling five-column window"
```

Expected: all period tests PASS and the commit succeeds.

### Task 3: Persist layout metadata and update bundled templates

**Files:**
- Modify: `tests/rendered-html.test.mjs`
- Modify: `tests/local-server.test.mjs`
- Modify: `app/page.tsx`
- Modify: `app/api/board/route.ts`
- Modify: `macos/runtime/server.mjs`

- [x] **Step 1: Write failing schema, template, and restart assertions**

In `tests/rendered-html.test.mjs`, add these source requirements:

```js
assert.match(page, /layoutVersion\?: number/);
assert.match(route, /layoutVersion\?: number/);
assert.match(page, /layoutVersion: 1/);
assert.match(route, /layoutVersion: 1/);
assert.match(macosServer, /layoutVersion: 1/);
assert.match(route, /Number\.isInteger\(board\.layoutVersion\)/);
assert.match(page, /id: "unscheduled", name: "待规划", subtitle: "日期未定"/);
assert.match(route, /id: "unscheduled", name: "待规划", subtitle: "日期未定"/);
assert.match(macosServer, /id: "unscheduled", name: "待规划", subtitle: "日期未定"/);
```

Extend `emptyBoard` in `tests/local-server.test.mjs`:

```js
layoutVersion: 1,
periods: [
  { id: "p1", name: "01", subtitle: "一月", kind: "month", year: 2026, month: 1 },
  { id: "custom-hidden", name: "专项", subtitle: "" },
  { id: "unscheduled", name: "待规划", subtitle: "日期未定" },
],
hiddenPeriodIds: ["custom-hidden"],
```

After restart assert `layoutVersion === 1`, `hiddenPeriodIds` remains `['custom-hidden']`, and the `unscheduled` object and its task reference are unchanged.

- [x] **Step 2: Run source and local persistence tests and verify RED**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
```

Expected: source assertions FAIL before the schema/template edits. The local-server suite may need sandbox escalation to bind its loopback test port.

- [x] **Step 3: Update client preparation and templates**

Add `layoutVersion?: number` to `BoardData` in `app/page.tsx`, and set `layoutVersion: 1` in `BOARD_TEMPLATE` and `EMPTY_BOARD`. Rename their `unscheduled` period to “待规划”.

Pass the actual system month through preparation:

```ts
function prepareBoard(board: BoardData, currentDate = new Date()) {
  return normalizeBoardPeriods(
    fillMissingDirectionDescriptions(board),
    currentDate.getFullYear(),
    currentDate.getMonth() + 1,
  );
}
```

Change the running normalization effect to depend on both `currentYear` and `currentMonth`, and call `prepareBoard(current, now)` so crossing a month boundary persists the new rolling-window prerequisites.

- [x] **Step 4: Update API validation and both server defaults**

Add `layoutVersion?: number` to API `BoardData`, and validate it only when supplied:

```ts
if (board.layoutVersion !== undefined && (
  !Number.isInteger(board.layoutVersion)
  || board.layoutVersion < 1
  || board.layoutVersion > 1000
)) return false;
```

Set `layoutVersion: 1` and rename `unscheduled` to “待规划” in `app/api/board/route.ts` and `macos/runtime/server.mjs`. Keep the same ID and full 2026 month templates.

- [x] **Step 5: Verify persistence integration and commit Task 3**

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
git diff --check
git add app/page.tsx app/api/board/route.ts macos/runtime/server.mjs tests/rendered-html.test.mjs tests/local-server.test.mjs
git commit -m "feat: persist five-column layout migration"
```

Expected: both tests and lint PASS; the commit preserves the `unscheduled` ID everywhere.

### Task 4: Render and protect the default five-column interface

**Files:**
- Modify: `tests/rendered-html.test.mjs`
- Modify: `app/page.tsx`
- Modify: `app/globals.css`

- [x] **Step 1: Write failing source assertions for ordering and interaction guards**

Add exact source markers to `tests/rendered-html.test.mjs`:

```js
assert.match(page, /getVisiblePeriods\(board, currentYear, currentMonth\)/);
assert.match(page, /getHiddenHistoryTaskIds\(board, currentYear, currentMonth\)/);
assert.match(page, /insertIncompleteSummaryPeriod\(visibleRealPeriods, historicalIncompleteTasks\.length\)/);
assert.match(page, /period\.id === "unscheduled"/);
assert.match(page, /历史未完成事项只能移到当前月或未来月份/);
assert.match(page, /!isPlanningPeriod && !isIncompleteSummary && !isMonthPeriod\(period\)/);
assert.doesNotMatch(page, /name: "待排期"/);
```

Also retain existing assertions for `task-source-period`, no add target on the virtual column, and no dropzone on the virtual column.

- [x] **Step 2: Run rendered-source tests and verify RED**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
```

Expected: FAIL because the page still passes only `currentYear`, inserts the summary conditionally before the current month, and exposes planning-column actions.

- [x] **Step 3: Wire current month into all viewport derivations**

In `app/page.tsx`, derive once:

```ts
const currentYear = now.getFullYear();
const currentMonth = now.getMonth() + 1;
```

Update the memos:

```ts
const visibleRealPeriods = useMemo(
  () => getVisiblePeriods(board, currentYear, currentMonth),
  [board, currentMonth, currentYear],
);
const hiddenHistoryTaskIds = useMemo(
  () => new Set(getHiddenHistoryTaskIds(board, currentYear, currentMonth)),
  [board, currentMonth, currentYear],
);
const visiblePeriods = useMemo<DisplayPeriod[]>(
  () => insertIncompleteSummaryPeriod(visibleRealPeriods, historicalIncompleteTasks.length),
  [historicalIncompleteTasks.length, visibleRealPeriods],
);
```

The resulting default real-period order is three months plus `unscheduled`; prepending the virtual summary makes exactly five columns. Expanded history or user-restored custom columns remain between summary and planning according to the pure helper.

- [x] **Step 4: Update drag rules and user feedback**

Pass `currentMonth` to every `canMoveHistoricalTaskToPeriod` call in `moveTask`, `data-accepts-historical`, and drag-over guards. Change the rejection message to:

```ts
showToast("历史未完成事项只能移到当前月或未来月份");
```

Keep ordinary tasks movable to custom columns and “待规划”; restrict only cards currently coming from the virtual summary.

- [x] **Step 5: Make “待规划” a fixed final column**

For each rendered period derive:

```ts
const isPlanningPeriod = period.id === "unscheduled";
```

Only show the custom-column action menu when all three guards pass:

```tsx
{!isPlanningPeriod && !isIncompleteSummary && !isMonthPeriod(period) && canEdit ? (
  <button className="period-menu" /* existing props */>•••</button>
) : null}
```

Apply the same `!isPlanningPeriod` guard to the menu body. Add defensive early returns in hide, edit, and delete handlers for `unscheduled`, preventing keyboard or stale-menu paths from removing the fixed last column or deleting its tasks.

Keep add-target and normal drop behavior enabled for “待规划”, because users still need to create and move ordinary unscheduled tasks there.

- [x] **Step 6: Adjust summary/planning labels and focused styles**

Render the pure helper’s “历史未完成 / 过去月份” text and existing count badge even when the count is zero. Reuse `.is-incomplete-summary` styling and add only the minimum CSS needed for an empty summary cell to retain the same visual column height. Do not change board grid sizing or introduce a second horizontal container.

- [x] **Step 7: Verify interface integration and commit Task 4**

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs tests/time-status.test.mjs tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
git diff --check
git add app/page.tsx app/globals.css tests/rendered-html.test.mjs
git commit -m "feat: render default five-column board"
```

Expected: targeted suites and lint PASS; source evidence proves summary first, rolling months, fixed planning last, expanded history support, and protected planning data.

### Task 5: Documentation, full verification, package, and delivery

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-20-default-five-column-window.md` (checkbox tracking only)
- Build: `macos/dist/PlanWeave-Apple-Silicon.zip`

- [x] **Step 1: Document the final behavior**

Add a concise README section stating:

```md
## 默认月份窗口

看板默认显示“历史未完成、当前月、未来两个月、待规划”五列，并按设备系统月份自动向前滚动。历史未完成汇总所有早于当前月且尚未完成的事项；展开历史年份或恢复自定义列时，界面会临时超过五列，收起后恢复默认布局。完整月份和事项数据始终保留。
```

- [x] **Step 2: Run the complete verification matrix**

Run sequentially and read every result:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run build
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/period-management.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
git diff --check
```

Expected: lint/build exit 0; all four test suites report zero failures; no whitespace errors. If the loopback test is sandbox-blocked, rerun only that command with the required escalation.

- [x] **Step 3: Audit the approved design against source and tests**

Confirm direct evidence for each invariant: summary always first and present when empty; current month second; two consecutive future months including cross-year; planning last; exactly five default columns; past current-year tasks included; expanded historical years excluded from the summary and temporarily visible; restored custom columns remain restored; `unscheduled` ID/tasks retained; planning cannot be hidden/renamed/deleted; syncing and filters unchanged.

- [x] **Step 4: Build and verify the Apple Silicon ZIP**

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

Expected: ZIP integrity passes; app executable and bundled Node report `arm64`; code signature verifies. The existing environment may still fail only at DMG creation with `hdiutil: 设备未配置`; because ZIP creation precedes that step, retain and report the freshly verified ZIP rather than treating the usable local package as missing.

- [x] **Step 5: Commit documentation and completed plan tracking**

```bash
git add README.md docs/superpowers/plans/2026-07-20-default-five-column-window.md
git commit -m "docs: record five-column layout delivery"
git status --short --branch
git log --oneline -8
```

Expected: final tracked worktree is clean and recent commits show each independently verified implementation slice.

- [x] **Step 6: Push the verified commits to the repository main branch**

```bash
git -c core.sshCommand='ssh -i /Users/jack/.ssh/id_rsa_personal -o IdentitiesOnly=yes' push origin HEAD:main
```

Expected: push succeeds and reports the new remote `main` tip. Do not create or move a release tag unless the user separately requests a release.
