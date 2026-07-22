# Week and Day Drilldown and macOS Icon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add month-to-week-to-day task planning without weakening the existing monthly direction board, and ship the approved standalone-board macOS icon.

**Architecture:** Introduce a focused `schedule-management.ts` module for strict local-date and week calculations. Extend the task schema with an optional scheduled date, then render month, week, and day boards from the same persisted tasks and reuse existing card editing/state behavior. Generate the deterministic icon master from SVG, convert it to the existing ICNS input, and rebuild the Apple Silicon package.

**Tech Stack:** React 19, TypeScript, CSS Grid, Node.js test runner, SVG/PNG, macOS `sips` and `iconutil`, Objective-C AppKit wrapper.

---

## File structure

- Create `app/schedule-management.ts`: strict dates, Monday-based weeks, date ranges, and month ownership helpers.
- Create `tests/schedule-management.test.mjs`: unit tests for scheduling behavior and boundary cases.
- Modify `app/page.tsx`: task schema, editor date field, drilldown navigation, week/day board rendering and scheduling actions.
- Modify `app/api/board/route.ts`: server validation for optional scheduled dates.
- Modify `app/globals.css`: drilldown navigation, week/day track sizing, date headers and date badges.
- Modify `tests/rendered-html.test.mjs`: source-level rendering and persistence contracts.
- Create `macos/Resources/AppIcon.svg`: editable standalone-board icon master.
- Replace `macos/Resources/AppIcon-1024.png` and `macos/Resources/AppIcon.icns`.
- Modify `README.md`: document drilldown planning and the execution-date rule.

### Task 1: Scheduling domain and schema

- [x] Add failing tests for strict `YYYY-MM-DD` parsing, real calendar-date validation, Monday week bounds, overlapping month weeks, and mapping a date to a managed month.
- [x] Run `node --test tests/schedule-management.test.mjs` and confirm RED.
- [x] Implement `parseScheduledDate`, `formatScheduledDate`, `startOfWeek`, `getWeeksForMonth`, and `findMonthPeriodForDate` in `app/schedule-management.ts` without external dependencies.
- [x] Add `scheduledDate?: string` to client and API task types and both validators; accept only canonical real dates.
- [x] Run the new tests, API/local-server tests, and targeted TypeScript until green.
- [x] Commit the scheduling domain and schema.

### Task 2: Task editor and month ownership

- [x] Add source assertions for the execution-date input and save behavior.
- [x] Add an optional date field to the task editor and task details/card metadata.
- [x] On save, move dated tasks to their matching managed month; create/normalize future month data if required. Reject invalid or unresolved dates with a clear toast.
- [x] Clear `scheduledDate` when moving a task onto a month backlog or global planning column.
- [x] Run scheduling, rendered-source, period-management, local-server tests and TypeScript.
- [x] Commit execution-date editing and ownership rules.

### Task 3: Month → week → day drilldown

- [x] Add failing rendered-source assertions for `BoardViewMode`, selected month/week state, breadcrumb controls, month backlog, week columns, and seven day columns.
- [x] Add actionable managed-month headers and navigation controls.
- [x] Render week view with direction rows, `月内待排期`, and every overlapping Monday–Sunday week.
- [x] Render day view with direction rows and seven exact dates; reuse the task card presentation and edit menus.
- [x] Implement drop targets so week drops assign the first in-month date and day drops assign the exact date, synchronizing month ownership.
- [x] Add responsive CSS with readable minimum tracks and whole-board scrolling.
- [x] Run all web tests, lint, build and targeted TypeScript.
- [x] Commit the drilldown interface.

### Task 4: Standalone macOS icon

- [x] Add asset validation that the master PNG is exactly 1024 × 1024 RGBA with transparent corners.
- [x] Create an SVG master matching the approved standalone rounded board: light dimensional board, dark direction rail, top status dots, subtle grid and colored task cards, with no backing tile or text.
- [x] Render the SVG to `AppIcon-1024.png`, generate all required `.iconset` sizes, and build `AppIcon.icns` with `iconutil`.
- [x] Inspect full-size and 32/64/128 px previews on light and dark checkerboards.
- [x] Commit the icon sources and generated ICNS.

### Task 5: Verification, packaging and delivery

- [x] Update README with month/week/day navigation and scheduling rules.
- [x] Run lint, build, all unit/source/local-server tests, targeted TypeScript, and `git diff --check`.
- [x] Start the production server and inspect month, week, and day views at wide, narrow, and mobile viewports; check console errors and reset the browser viewport.
- [x] Build the Apple Silicon package with the bundled arm64 Node runtime. Retain ZIP if DMG creation alone fails with `hdiutil: 设备未配置`.
- [x] Verify ZIP integrity, arm64 executable/runtime, app signature, embedded icon, and SHA-256; copy the ZIP to the main project `macos/dist` path.
- [x] Commit documentation and plan completion, push `HEAD:main` using `/Users/jack/.ssh/id_rsa_personal`, and verify remote `main` equals local HEAD.
