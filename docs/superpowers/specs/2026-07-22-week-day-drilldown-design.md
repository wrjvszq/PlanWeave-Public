# PlanWeave Week and Day Drilldown Design

## Goal

Keep the existing direction-by-month board as the planning overview, while allowing each managed month to drill down into weekly planning and each week into a daily execution board.

## Navigation and hierarchy

- The existing board remains the default **month overview**.
- Each managed month header is actionable. Opening it enters that month’s **week view**.
- Week view keeps directions as rows. Columns are **month backlog** followed by the calendar weeks that overlap the selected month.
- Weeks use Monday through Sunday. A week label shows its date range and highlights the week containing the device’s current date.
- Opening a week enters its **day view**.
- Day view keeps directions as rows and uses Monday through Sunday as columns.
- A compact breadcrumb and `月度总览 / 周计划 / 每日清单` controls make the current level clear and allow returning without losing filters.

## Task scheduling model

- Add optional `scheduledDate` to a task, stored as a local calendar date in `YYYY-MM-DD` form.
- Existing tasks remain valid and have no date. Inside a managed month they appear in that month’s backlog column.
- The task editor adds one optional **执行日期** field.
- Setting a date automatically moves the task to the managed month containing that date. Missing future years/months are created through existing month normalization.
- Clearing a date keeps the task in its current managed month backlog.
- A task assigned to the global `待规划` column has no scheduled date.
- Moving a dated task between month columns clears its date, because the destination is a month-level backlog rather than a specific day.
- Moving a task into a week backlog clears its date but keeps it in the selected month. Moving it to a day assigns that date.

## Week view

- The first column remains the sticky direction column.
- The first time column is `月内待排期` and contains tasks in the month with no `scheduledDate`.
- Remaining columns are every Monday–Sunday week overlapping the month.
- A dated task appears in the week containing its date.
- Dropping a task onto a week column assigns the first date in that week that belongs to the selected month. This keeps it in the month being planned; the user can refine it in day view or the editor.
- Clicking a week header opens its day view.

## Day view

- The first column remains the sticky direction column.
- The next seven columns are Monday through Sunday for the selected week.
- Tasks are grouped by their exact `scheduledDate`.
- Dropping a task onto a date updates `scheduledDate` and moves its month ownership when needed.
- No hourly timeline is introduced; the view is an execution checklist.

## Compatibility and validation

- Client and API validators accept either an absent date or a valid real `YYYY-MM-DD` date.
- Invalid dates, impossible dates, and dates whose managed month cannot be resolved are rejected.
- Month overview behavior, historical summaries, filters, statuses, notes, version history, and synchronization remain unchanged.
- Source/unit tests cover date parsing, Monday-based week derivation, month synchronization, legacy undated tasks, and the new navigation/rendering contracts.
- Runtime verification covers month → week → day navigation, backlog behavior, date editing, drag targets, responsive overflow, and read-only viewing.

## macOS icon delivery

The already approved icon refresh remains part of the same delivery: replace the brown-framed asset with the standalone rounded PlanWeave board, rebuild the ICNS, and rebuild the Apple Silicon ZIP.
