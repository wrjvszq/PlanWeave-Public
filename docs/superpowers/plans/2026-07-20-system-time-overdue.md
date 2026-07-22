# System Time and Overdue Indicators Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the device's current date and time, identify month columns for the current natural year, and mark unfinished tasks in past months as overdue.

**Architecture:** Put deterministic month parsing, time-state derivation, overdue rules, and display formatting in a small framework-independent module. Keep `app/page.tsx` responsible for refreshing `Date` state and applying derived classes/badges, while CSS owns the visual treatment; no board data or persistence schema changes are required.

**Tech Stack:** TypeScript, React 19, Next.js/vinext, Node.js built-in test runner, CSS.

---

## File structure

- Create `app/time-status.ts`: pure date/month parsing, period state, overdue, and system-clock formatting helpers.
- Create `tests/time-status.test.mjs`: fixed-date unit coverage for helper behavior.
- Modify `app/page.tsx`: minute-aligned clock lifecycle and current/overdue rendering.
- Modify `app/globals.css`: clock, current-month, and overdue visual states, including responsive behavior.
- Modify `tests/rendered-html.test.mjs`: source-level regression checks for lifecycle, markup, and styles.
- Modify `README.md`: document the new time-aware behavior.

### Task 1: Pure time-status rules

**Files:**
- Create: `tests/time-status.test.mjs`
- Create: `app/time-status.ts`

- [x] **Step 1: Write failing month-parser tests**

Create `tests/time-status.test.mjs` with Node tests that load the TypeScript helper source through the project's TypeScript dependency and assert:

```js
assert.equal(parsePeriodMonth({ name: "01", subtitle: "一月" }), 1);
assert.equal(parsePeriodMonth({ name: "1月", subtitle: "" }), 1);
assert.equal(parsePeriodMonth({ name: "十一月", subtitle: "" }), 11);
assert.equal(parsePeriodMonth({ name: "计划", subtitle: "十二月" }), 12);
assert.equal(parsePeriodMonth({ name: "待排期", subtitle: "临时事项" }), null);
assert.equal(parsePeriodMonth({ name: "13", subtitle: "" }), null);
assert.equal(parsePeriodMonth({ name: "Q1", subtitle: "" }), null);
```

- [x] **Step 2: Run the parser tests and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs`

Expected: FAIL because `app/time-status.ts` or `parsePeriodMonth` does not exist.

- [x] **Step 3: Implement strict month parsing**

Create `app/time-status.ts` with exported structural types and a `parsePeriodMonth(period)` implementation that:

```ts
export type TimePeriod = { name: string; subtitle: string };
export type TimeTask = { done: boolean };
export type PeriodTimeState = "past" | "current" | "future" | "unscheduled";

const CHINESE_MONTHS = new Map([
  ["一月", 1], ["二月", 2], ["三月", 3], ["四月", 4],
  ["五月", 5], ["六月", 6], ["七月", 7], ["八月", 8],
  ["九月", 9], ["十月", 10], ["十一月", 11], ["十二月", 12],
]);
```

Parse `period.name` first and then `period.subtitle`. Trim whitespace, require a complete match, accept only `1` through `12`, and return `null` for unrelated labels.

- [x] **Step 4: Run the parser tests and verify GREEN**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs`

Expected: all month-parser tests PASS.

- [x] **Step 5: Write failing period-state, overdue, and formatting tests**

Extend `tests/time-status.test.mjs` with a fixed local date such as `new Date(2026, 6, 20, 9, 5)` and assert:

```js
assert.equal(getPeriodTimeState({ name: "06", subtitle: "六月" }, now), "past");
assert.equal(getPeriodTimeState({ name: "07", subtitle: "七月" }, now), "current");
assert.equal(getPeriodTimeState({ name: "08", subtitle: "八月" }, now), "future");
assert.equal(getPeriodTimeState({ name: "待排期", subtitle: "" }, now), "unscheduled");
assert.equal(isTaskOverdue({ done: false }, pastPeriod, now), true);
assert.equal(isTaskOverdue({ done: true }, pastPeriod, now), false);
assert.equal(isTaskOverdue({ done: false, inProgress: true }, pastPeriod, now), true);
assert.equal(formatSystemTime(now), "2026年7月20日 09:05");
```

- [x] **Step 6: Run the extended tests and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs`

Expected: FAIL because period-state, overdue, or formatting exports are missing.

- [x] **Step 7: Implement the remaining pure helpers**

Add:

```ts
export function getPeriodTimeState(period: TimePeriod, now: Date): PeriodTimeState;
export function isTaskOverdue(task: TimeTask, period: TimePeriod, now: Date): boolean;
export function formatSystemTime(now: Date): string;
```

`getPeriodTimeState` compares the parsed month with `now.getMonth() + 1`; `isTaskOverdue` returns true only for unfinished tasks in a past period; `formatSystemTime` uses local date fields and zero-pads hour/minute.

- [x] **Step 8: Run the full helper suite and verify GREEN**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs`

Expected: all helper tests PASS with zero failures.

- [x] **Step 9: Commit the helper slice**

```bash
git add app/time-status.ts tests/time-status.test.mjs
git commit -m "feat: add month time status rules"
```

### Task 2: Clock lifecycle and semantic rendering

**Files:**
- Modify: `tests/rendered-html.test.mjs`
- Modify: `app/page.tsx`

- [x] **Step 1: Write failing source-level rendering tests**

Add assertions to `tests/rendered-html.test.mjs` that require:

```js
assert.match(page, /formatSystemTime/);
assert.match(page, /getPeriodTimeState/);
assert.match(page, /isTaskOverdue/);
assert.match(page, /className="system-clock"/);
assert.match(page, /visibilitychange/);
assert.match(page, /60_000 - Date\.now\(\) % 60_000/);
assert.match(page, /period-current-badge/);
assert.match(page, /task-overdue-badge/);
assert.match(page, /is-current-month/);
assert.match(page, /is-overdue/);
```

- [x] **Step 2: Run the rendered-source test and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs`

Expected: FAIL on the new system-clock/current-month/overdue assertions.

- [x] **Step 3: Add system-time state and refresh lifecycle**

In `app/page.tsx`, import the four helpers, initialize `const [now, setNow] = useState(() => new Date())`, and add one effect that:

```ts
const refreshNow = () => setNow(new Date());
const startMinuteInterval = () => {
  refreshNow();
  minuteInterval = window.setInterval(refreshNow, 60_000);
};
minuteTimeout = window.setTimeout(startMinuteInterval, 60_000 - Date.now() % 60_000);
```

Register `focus` and `visibilitychange` listeners so a focused or newly visible window calls `refreshNow`, and clean up both timers and listeners.

- [x] **Step 4: Render the system clock and derived column/task states**

In the topbar actions render:

```tsx
<time className="system-clock" dateTime={now.toISOString()} aria-label="系统当前时间">
  {formatSystemTime(now)}
</time>
```

For each period header, compute `periodTimeState` and append `is-current-month` only for `"current"`; render `<span className="period-current-badge">本月</span>` in the title.

For each period cell, reuse its state, compute `const overdue = isTaskOverdue(task, period, now)`, append `is-overdue` to unfinished past-month cards, render `<span className="task-overdue-badge">逾期</span>`, and include `，逾期` in the card accessibility label.

- [x] **Step 5: Run helper and rendered-source tests and verify GREEN**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
```

Expected: both suites PASS with zero failures.

- [x] **Step 6: Commit the rendering slice**

```bash
git add app/page.tsx tests/rendered-html.test.mjs
git commit -m "feat: render current month and overdue tasks"
```

### Task 3: Visual treatment and documentation

**Files:**
- Modify: `tests/rendered-html.test.mjs`
- Modify: `app/globals.css`
- Modify: `README.md`

- [x] **Step 1: Write failing CSS regression assertions**

Require selectors for `.system-clock`, `.period-header.is-current-month`, `.period-current-badge`, `.task-card.is-overdue`, and `.task-overdue-badge`, including a mobile rule that keeps the topbar usable when horizontal space is limited.

- [x] **Step 2: Run the rendered-source test and verify RED**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs`

Expected: FAIL because the new CSS selectors do not exist.

- [x] **Step 3: Add lightweight current/overdue styles**

In `app/globals.css`:

- Keep `.system-clock` compact, tabular, and secondary to search/save status.
- Give `.period-header.is-current-month` a subtle violet-tinted background and inset accent.
- Style `.period-current-badge` as a small violet pill.
- Give `.task-card.is-overdue` a restrained danger border/background while preserving existing done, hover, drag, and menu layout.
- Style `.task-overdue-badge` as a fixed-width-safe red status pill.
- Hide or compact the clock in existing narrow responsive breakpoints rather than allowing it to crowd editing controls.

- [x] **Step 4: Update the README feature list**

Add a bullet stating that PlanWeave follows device system time, marks the current month, and flags unfinished tasks in past-month columns as overdue. Keep the persistence wording consistent with the actual local macOS behavior.

- [x] **Step 5: Run rendered-source tests and verify GREEN**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs`

Expected: PASS with zero failures.

- [x] **Step 6: Commit the presentation slice**

```bash
git add app/globals.css tests/rendered-html.test.mjs README.md
git commit -m "style: highlight current and overdue periods"
```

### Task 4: Full verification and local macOS package

**Files:**
- Verify: `app/time-status.ts`
- Verify: `app/page.tsx`
- Verify: `app/globals.css`
- Verify: `tests/time-status.test.mjs`
- Verify: `tests/rendered-html.test.mjs`
- Verify: `tests/local-server.test.mjs`
- Build output: `macos/dist/PlanWeave-Apple-Silicon.zip`

- [x] **Step 1: Run lint**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run lint`

Expected: exit 0 with no ESLint errors.

- [x] **Step 2: Run the production build**

Run: `PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH npm run build`

Expected: exit 0 and an updated `dist/` production bundle.

- [x] **Step 3: Run all targeted regression suites**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/time-status.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/rendered-html.test.mjs
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH node --test tests/local-server.test.mjs
```

Expected: every suite exits 0 with zero failed tests.

- [x] **Step 4: Build the Apple Silicon ZIP**

Run:

```bash
PATH=/Users/jack/.local/node-v24.16.0/bin:$PATH \
PLANWEAVE_NODE_BINARY=/Users/jack/.local/node-v24.16.0/bin/node \
./macos/scripts/build-apple-silicon.sh
```

Expected: `macos/dist/PlanWeave-Apple-Silicon.zip` is regenerated. The optional DMG step may fail in restricted environments if `hdiutil` reports `device not configured`; in that case, verify the ZIP independently rather than claiming a DMG was built.

- [x] **Step 5: Verify the ZIP payload**

Run:

```bash
unzip -t macos/dist/PlanWeave-Apple-Silicon.zip
file macos/build/apple-silicon/PlanWeave.app/Contents/MacOS/PlanWeave
codesign --verify --deep --strict macos/build/apple-silicon/PlanWeave.app
```

Expected: ZIP integrity passes, the executable reports `arm64`, and ad-hoc signature verification exits 0.

- [x] **Step 6: Review the final diff and preserve existing user edits**

Run:

```bash
git diff --check
git status --short
git diff -- app/page.tsx app/globals.css app/time-status.ts tests/time-status.test.mjs tests/rendered-html.test.mjs README.md
```

Expected: no whitespace errors; the existing removal of `Direction XX` and `.direction-index` remains present and is not reverted.

- [ ] **Step 7: Commit the integrated feature**

Because the current worktree already contains the user's closely related `Direction XX` cleanup, stage the complete reviewed UI change together after verification:

```bash
git add app/page.tsx app/globals.css app/time-status.ts tests/time-status.test.mjs tests/rendered-html.test.mjs README.md docs/superpowers/plans/2026-07-20-system-time-overdue.md
git commit -m "feat: show current month and overdue tasks"
```

Expected: commit succeeds and `git status --short` is clean.
