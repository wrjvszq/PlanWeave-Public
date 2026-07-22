import assert from "node:assert/strict";
import test from "node:test";
import {
  findMonthPeriodForDate,
  formatScheduledDate,
  getWeeksForMonth,
  parseScheduledDate,
  startOfWeek,
} from "../app/schedule-management.ts";

test("parses only canonical real local calendar dates", () => {
  assert.deepEqual(parseScheduledDate("2026-07-22"), { year: 2026, month: 7, day: 22 });
  assert.equal(parseScheduledDate("2026-7-22"), null);
  assert.equal(parseScheduledDate("2026-02-29"), null);
  assert.deepEqual(parseScheduledDate("2028-02-29"), { year: 2028, month: 2, day: 29 });
  assert.equal(parseScheduledDate(""), null);
});

test("formats scheduled dates without timezone shifts", () => {
  assert.equal(formatScheduledDate({ year: 2026, month: 1, day: 3 }), "2026-01-03");
});

test("finds the Monday that starts a local calendar week", () => {
  assert.equal(formatScheduledDate(startOfWeek({ year: 2026, month: 7, day: 22 })), "2026-07-20");
  assert.equal(formatScheduledDate(startOfWeek({ year: 2026, month: 7, day: 26 })), "2026-07-20");
  assert.equal(formatScheduledDate(startOfWeek({ year: 2026, month: 7, day: 27 })), "2026-07-27");
});

test("returns every Monday-Sunday week overlapping a month", () => {
  assert.deepEqual(
    getWeeksForMonth(2026, 7).map((week) => [week.id, week.start, week.end]),
    [
      ["2026-06-29", "2026-06-29", "2026-07-05"],
      ["2026-07-06", "2026-07-06", "2026-07-12"],
      ["2026-07-13", "2026-07-13", "2026-07-19"],
      ["2026-07-20", "2026-07-20", "2026-07-26"],
      ["2026-07-27", "2026-07-27", "2026-08-02"],
    ],
  );
});

test("finds a managed month using a scheduled date", () => {
  const periods = [
    { id: "month-2026-07", name: "07", subtitle: "七月", kind: "month", year: 2026, month: 7 },
    { id: "month-2026-08", name: "08", subtitle: "八月", kind: "month", year: 2026, month: 8 },
    { id: "unscheduled", name: "待规划", subtitle: "日期未定" },
  ];
  assert.equal(findMonthPeriodForDate(periods, "2026-08-03")?.id, "month-2026-08");
  assert.equal(findMonthPeriodForDate(periods, "2027-08-03"), undefined);
  assert.equal(findMonthPeriodForDate(periods, "bad"), undefined);
});
