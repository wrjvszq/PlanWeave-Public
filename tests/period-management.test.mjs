import assert from "node:assert/strict";
import test from "node:test";

const {
  DEFAULT_LAYOUT_VERSION,
  PLANNING_PERIOD_ID,
  canMoveHistoricalTaskToPeriod,
  formatPeriodSource,
  getMonthWindow,
  getHiddenHistoryTaskIds,
  getHistoricalYears,
  getVisiblePeriods,
  insertIncompleteSummaryPeriod,
  normalizeBoardPeriods,
} = await import("../app/period-management.ts");

test("exposes explicit rolling viewport helper arity", () => {
  assert.equal(getVisiblePeriods.length, 3);
  assert.equal(getHiddenHistoryTaskIds.length, 3);
  assert.equal(canMoveHistoricalTaskToPeriod.length, 3);
  assert.equal(insertIncompleteSummaryPeriod.length, 2);
});

test("migrates legacy months, preserves ids and tasks, and fills the current year", () => {
  const legacyBoard = {
    periods: [
      { id: "legacy-jan", name: "01", subtitle: "一月" },
      { id: "legacy-apr", name: "四月", subtitle: "" },
      { id: "unscheduled", name: "待排期", subtitle: "日期未定" },
    ],
    tasks: [{ id: "task-1", periodId: "legacy-jan", done: false }],
    hiddenPeriodIds: ["legacy-apr"],
  };

  const migrated = normalizeBoardPeriods(legacyBoard, 2026);

  assert.equal(migrated.periods.length, 13);
  assert.deepEqual(
    migrated.periods.slice(0, 12).map(({ year, month }) => [year, month]),
    Array.from({ length: 12 }, (_, index) => [2026, index + 1]),
  );
  assert.equal(migrated.periods.find((period) => period.month === 1).id, "legacy-jan");
  assert.equal(migrated.periods.find((period) => period.month === 4).id, "legacy-apr");
  assert.equal(migrated.tasks[0].periodId, "legacy-jan");
  assert.deepEqual(migrated.hiddenPeriodIds, []);
  assert.equal(migrated.periods.at(-1).id, PLANNING_PERIOD_ID);
});

test("gets a three-month rolling window across year boundaries", () => {
  assert.deepEqual(getMonthWindow(2026, 11), [
    { year: 2026, month: 11 },
    { year: 2026, month: 12 },
    { year: 2027, month: 1 },
  ]);
  assert.deepEqual(getMonthWindow(2026, 12), [
    { year: 2026, month: 12 },
    { year: 2027, month: 1 },
    { year: 2027, month: 2 },
  ]);
});

test("normalizes December with only future window months and a stable planning column", () => {
  const normalized = normalizeBoardPeriods({ periods: [], tasks: [] }, 2026, 12);

  assert.equal(normalized.layoutVersion, DEFAULT_LAYOUT_VERSION);
  assert.deepEqual(
    normalized.periods.filter((period) => period.kind === "month").map(({ year, month }) => [year, month]),
    [
      ...Array.from({ length: 12 }, (_, index) => [2026, index + 1]),
      [2027, 1],
      [2027, 2],
    ],
  );
  assert.equal(normalized.periods.at(-1).id, PLANNING_PERIOD_ID);
  assert.deepEqual(normalized.hiddenPeriodIds, []);
});

test("migrates the legacy planning column and hides first-layout custom columns once", () => {
  const migrated = normalizeBoardPeriods({
    periods: [
      { id: "custom-a", name: "复盘", subtitle: "旧版" },
      { id: PLANNING_PERIOD_ID, name: "待排期", subtitle: "任意副标题" },
      { id: "custom-b", name: "暂存", subtitle: "" },
    ],
    tasks: [{ id: "task-1", periodId: PLANNING_PERIOD_ID, done: false }],
    hiddenPeriodIds: ["month-2026-01", PLANNING_PERIOD_ID, "missing"],
  }, 2026, 12);

  assert.equal(migrated.layoutVersion, DEFAULT_LAYOUT_VERSION);
  assert.deepEqual(migrated.tasks.map((task) => task.periodId), [PLANNING_PERIOD_ID]);
  assert.deepEqual(
    migrated.periods.slice(-3).map((period) => ({ id: period.id, name: period.name, subtitle: period.subtitle })),
    [
      { id: "custom-a", name: "复盘", subtitle: "旧版" },
      { id: "custom-b", name: "暂存", subtitle: "" },
      { id: PLANNING_PERIOD_ID, name: "待规划", subtitle: "日期未定" },
    ],
  );
  assert.deepEqual(migrated.hiddenPeriodIds, ["custom-a", "custom-b"]);

  const userRestored = { ...migrated, hiddenPeriodIds: [] };
  assert.deepEqual(normalizeBoardPeriods(userRestored, 2026, 12).hiddenPeriodIds, []);
});

test("creates a missing planning column once", () => {
  const normalized = normalizeBoardPeriods({
    periods: [{ id: "custom-a", name: "复盘", subtitle: "" }],
    tasks: [],
  }, 2026);
  const repeated = normalizeBoardPeriods(normalized, 2026);

  assert.equal(normalized.periods.filter((period) => period.id === PLANNING_PERIOD_ID).length, 1);
  assert.equal(repeated.periods.filter((period) => period.id === PLANNING_PERIOD_ID).length, 1);
  assert.deepEqual(repeated, normalized);
});

test("treats the planning id as reserved before month classification", () => {
  const normalized = normalizeBoardPeriods({
    periods: [
      { id: PLANNING_PERIOD_ID, name: "01", subtitle: "一月", kind: "month", year: 2026, month: 1 },
      { id: "custom-a", name: "复盘", subtitle: "" },
    ],
    tasks: [{ id: "task-1", periodId: PLANNING_PERIOD_ID, done: false }],
  }, 2026);

  assert.equal(normalized.periods.filter((period) => period.id === PLANNING_PERIOD_ID).length, 1);
  assert.deepEqual(
    normalized.periods.at(-1),
    { id: PLANNING_PERIOD_ID, name: "待规划", subtitle: "日期未定" },
  );
  assert.notEqual(normalized.periods.find((period) => period.kind === "month" && period.year === 2026 && period.month === 1).id, PLANNING_PERIOD_ID);
  assert.deepEqual(normalized.tasks.map((task) => task.periodId), [PLANNING_PERIOD_ID]);
});

test("sanitizes non-integer layout versions and preserves newer versions", () => {
  const fractionalVersion = normalizeBoardPeriods({
    periods: [{ id: "custom-a", name: "复盘", subtitle: "" }],
    tasks: [],
    layoutVersion: 0.5,
  }, 2026);
  const nanVersion = normalizeBoardPeriods({
    periods: [{ id: "custom-a", name: "复盘", subtitle: "" }],
    tasks: [],
    layoutVersion: Number.NaN,
  }, 2026);
  const newerVersion = normalizeBoardPeriods({
    periods: [{ id: "custom-a", name: "复盘", subtitle: "" }],
    tasks: [],
    layoutVersion: 2,
  }, 2026);

  assert.equal(fractionalVersion.layoutVersion, DEFAULT_LAYOUT_VERSION);
  assert.deepEqual(fractionalVersion.hiddenPeriodIds, ["custom-a"]);
  assert.equal(nanVersion.layoutVersion, DEFAULT_LAYOUT_VERSION);
  assert.deepEqual(nanVersion.hiddenPeriodIds, ["custom-a"]);
  assert.equal(newerVersion.layoutVersion, 2);
  assert.deepEqual(newerVersion.hiddenPeriodIds, []);
});

test("keeps duplicate legacy months as custom columns", () => {
  const normalized = normalizeBoardPeriods({
    periods: [
      { id: "jan-primary", name: "01", subtitle: "一月" },
      { id: "jan-secondary", name: "1月", subtitle: "补充计划" },
    ],
    tasks: [],
  }, 2026);

  assert.equal(normalized.periods.find((period) => period.id === "jan-primary").kind, "month");
  assert.equal(normalized.periods.find((period) => period.id === "jan-secondary").kind, undefined);
  assert.equal(normalized.periods.at(-2).id, "jan-secondary");
  assert.equal(normalized.periods.at(-1).id, PLANNING_PERIOD_ID);
});

test("creates stable generated ids and resolves occupied-id collisions", () => {
  const normalized = normalizeBoardPeriods({
    periods: [{ id: "month-2026-05", name: "专项", subtitle: "不是月份" }],
    tasks: [],
  }, 2026);

  assert.equal(normalized.periods.find((period) => period.month === 5).id, "month-2026-05-2");
  assert.equal(normalized.periods.find((period) => period.month === 6).id, "month-2026-06");
});

test("appends a new full year, keeps history, sorts months, and is idempotent", () => {
  const board = normalizeBoardPeriods({
    periods: [
      { id: "custom-b", name: "复盘", subtitle: "" },
      { id: "month-2025-12", name: "12", subtitle: "十二月", kind: "month", year: 2025, month: 12 },
      { id: "custom-a", name: "待排期", subtitle: "" },
    ],
    tasks: [],
    visibleHistoryYears: [2025, 2025, 2040],
  }, 2026);

  assert.equal(board.periods.filter((period) => period.kind === "month" && period.year === 2025).length, 12);
  assert.equal(board.periods.filter((period) => period.kind === "month" && period.year === 2026).length, 12);
  assert.deepEqual(board.periods.slice(-3).map((period) => period.id), ["custom-b", "custom-a", PLANNING_PERIOD_ID]);
  assert.deepEqual(board.visibleHistoryYears, [2025]);
  assert.deepEqual(normalizeBoardPeriods(board, 2026), board);
});

test("preserves future months without automatically filling their year", () => {
  const board = normalizeBoardPeriods({
    periods: [
      { id: "future-jan", name: "01", subtitle: "一月", kind: "month", year: 2028, month: 1 },
    ],
    tasks: [],
  }, 2026);

  assert.equal(board.periods.filter((period) => period.kind === "month" && period.year === 2026).length, 12);
  assert.equal(board.periods.filter((period) => period.kind === "month" && period.year === 2028).length, 1);
  assert.equal(board.periods.find((period) => period.id === "future-jan").month, 1);
});

test("hides history by default and expands whole years", () => {
  const board = normalizeBoardPeriods({
    periods: [
      { id: "old-dec", name: "12", subtitle: "十二月", kind: "month", year: 2026, month: 12 },
    ],
    tasks: [],
  }, 2027);

  assert.deepEqual(getHistoricalYears(board.periods, 2027), [2026]);
  assert.deepEqual(
    getVisiblePeriods(board, 2027, 1).filter((period) => period.kind === "month").map(({ year, month }) => [year, month]),
    [[2027, 1], [2027, 2], [2027, 3]],
  );
  assert.equal(getVisiblePeriods({ ...board, visibleHistoryYears: [2026] }, 2027, 1).filter((period) => period.kind === "month").length, 15);
});

test("derives visible periods from expanded history, rolling window, custom columns, and planning", () => {
  const board = normalizeBoardPeriods({
    periods: [
      { id: "old-dec", name: "12", subtitle: "十二月", kind: "month", year: 2025, month: 12 },
      { id: "visible-custom", name: "专项", subtitle: "持续" },
      { id: "hidden-custom", name: "归档", subtitle: "" },
    ],
    tasks: [],
    hiddenPeriodIds: ["hidden-custom"],
    visibleHistoryYears: [2025],
    layoutVersion: DEFAULT_LAYOUT_VERSION,
  }, 2026, 7);
  const visible = getVisiblePeriods(board, 2026, 7);

  assert.deepEqual(
    visible.filter((period) => period.kind === "month").map(({ year, month }) => [year, month]),
    [
      ...Array.from({ length: 12 }, (_, index) => [2025, index + 1]),
      [2026, 7],
      [2026, 8],
      [2026, 9],
    ],
  );
  assert.deepEqual(visible.slice(-2).map((period) => period.id), ["visible-custom", PLANNING_PERIOD_ID]);
  assert.equal(visible.some((period) => period.id === "hidden-custom"), false);
  assert.equal(visible.some((period) => period.kind === "month" && period.year === 2026 && period.month === 6), false);
});

test("derives the rolling window across December year boundaries", () => {
  const board = normalizeBoardPeriods({ periods: [], tasks: [] }, 2026, 12);

  assert.deepEqual(
    getVisiblePeriods(board, 2026, 12).filter((period) => period.kind === "month").map(({ year, month }) => [year, month]),
    [[2026, 12], [2027, 1], [2027, 2]],
  );
});

test("derives unfinished tasks from hidden historical months before the current month", () => {
  const board = normalizeBoardPeriods({
    periods: [
      { id: "old-nov", name: "11", subtitle: "十一月", kind: "month", year: 2025, month: 11 },
    ],
    tasks: [
      { id: "old-todo", periodId: "old-nov", done: false },
      { id: "old-progress", periodId: "old-nov", done: false, inProgress: true },
      { id: "old-done", periodId: "old-nov", done: true },
      { id: "past-current-year", periodId: "month-2026-06", done: false },
      { id: "past-current-year-done", periodId: "month-2026-05", done: true },
      { id: "current-todo", periodId: "month-2026-07", done: false },
      { id: "future-todo", periodId: "month-2026-09", done: false },
    ],
  }, 2026, 7);

  assert.deepEqual(getHiddenHistoryTaskIds(board, 2026, 7), ["old-todo", "old-progress", "past-current-year"]);
  assert.deepEqual(getHiddenHistoryTaskIds({ ...board, visibleHistoryYears: [2025] }, 2026, 7), ["past-current-year"]);
  assert.equal(formatPeriodSource(board.periods.find((period) => period.id === "old-nov")), "2025年11月");
});

test("inserts the virtual unfinished summary as the first column", () => {
  const periods = normalizeBoardPeriods({ periods: [], tasks: [] }, 2026).periods;
  const displayPeriods = insertIncompleteSummaryPeriod(periods, 3);
  const emptySummaryPeriods = insertIncompleteSummaryPeriod(periods, 0);

  assert.deepEqual(
    displayPeriods[0],
    {
      id: "virtual-incomplete-history",
      name: "历史未完成",
      subtitle: "过去月份",
      virtual: "incomplete",
      summaryCount: 3,
    },
  );
  assert.equal(displayPeriods[1], periods[0]);
  assert.equal(emptySummaryPeriods[0].id, "virtual-incomplete-history");
  assert.equal(emptySummaryPeriods[0].summaryCount, 0);
});

test("allows historical summary tasks to move only to current and future real months", () => {
  assert.equal(canMoveHistoricalTaskToPeriod({ id: "past", name: "06", subtitle: "六月", kind: "month", year: 2026, month: 6 }, 2026, 7), false);
  assert.equal(canMoveHistoricalTaskToPeriod({ id: "current", name: "07", subtitle: "七月", kind: "month", year: 2026, month: 7 }, 2026, 7), true);
  assert.equal(canMoveHistoricalTaskToPeriod({ id: "future", name: "08", subtitle: "八月", kind: "month", year: 2026, month: 8 }, 2026, 7), true);
  assert.equal(canMoveHistoricalTaskToPeriod({ id: "future-year", name: "01", subtitle: "一月", kind: "month", year: 2027, month: 1 }, 2026, 7), true);
  assert.equal(canMoveHistoricalTaskToPeriod({ id: "history", name: "12", subtitle: "十二月", kind: "month", year: 2025, month: 12 }, 2026, 7), false);
  assert.equal(canMoveHistoricalTaskToPeriod({ id: "custom", name: "待排期", subtitle: "" }, 2026, 7), false);
  assert.equal(canMoveHistoricalTaskToPeriod({ id: PLANNING_PERIOD_ID, name: "待规划", subtitle: "日期未定" }, 2026, 7), false);
});
