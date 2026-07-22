import assert from "node:assert/strict";
import test from "node:test";

const {
  formatSystemTime,
  getPeriodTimeState,
  isTaskOverdue,
  parsePeriodMonth,
} = await import("../app/time-status.ts");

test("parses only complete numeric and Chinese month labels", () => {
  assert.equal(parsePeriodMonth({ name: "01", subtitle: "一月" }), 1);
  assert.equal(parsePeriodMonth({ name: "1月", subtitle: "" }), 1);
  assert.equal(parsePeriodMonth({ name: "十一月", subtitle: "" }), 11);
  assert.equal(parsePeriodMonth({ name: "计划", subtitle: "十二月" }), 12);
  assert.equal(parsePeriodMonth({ name: "待排期", subtitle: "临时事项" }), null);
  assert.equal(parsePeriodMonth({ name: "13", subtitle: "" }), null);
  assert.equal(parsePeriodMonth({ name: "Q1", subtitle: "" }), null);
});

test("compares parsed months with the device's current month", () => {
  const now = new Date(2026, 6, 20, 9, 5);

  assert.equal(getPeriodTimeState({ name: "06", subtitle: "六月" }, now), "past");
  assert.equal(getPeriodTimeState({ name: "07", subtitle: "七月" }, now), "current");
  assert.equal(getPeriodTimeState({ name: "08", subtitle: "八月" }, now), "future");
  assert.equal(getPeriodTimeState({ name: "待排期", subtitle: "" }, now), "unscheduled");
});

test("marks every unfinished task in a past month as overdue", () => {
  const now = new Date(2026, 6, 20, 9, 5);
  const pastPeriod = { name: "06", subtitle: "六月" };

  assert.equal(isTaskOverdue({ done: false }, pastPeriod, now), true);
  assert.equal(isTaskOverdue({ done: true }, pastPeriod, now), false);
  assert.equal(isTaskOverdue({ done: false, inProgress: true }, pastPeriod, now), true);
  assert.equal(isTaskOverdue({ done: false }, { name: "07", subtitle: "七月" }, now), false);
  assert.equal(isTaskOverdue({ done: false }, { name: "待排期", subtitle: "" }, now), false);
});

test("formats device-local date and time to the minute", () => {
  assert.equal(formatSystemTime(new Date(2026, 6, 20, 9, 5)), "2026年7月20日 09:05");
});

test("compares explicit managed year and month across year boundaries", () => {
  const now = new Date(2026, 0, 15, 10, 0);

  assert.equal(getPeriodTimeState({ name: "12", subtitle: "十二月", kind: "month", year: 2025, month: 12 }, now), "past");
  assert.equal(getPeriodTimeState({ name: "99", subtitle: "错误标签", kind: "month", year: 2026, month: 1 }, now), "current");
  assert.equal(getPeriodTimeState({ name: "01", subtitle: "一月", kind: "month", year: 2026, month: 2 }, now), "future");
});
