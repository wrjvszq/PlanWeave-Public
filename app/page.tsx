"use client";

import type { ClipboardEvent as ReactClipboardEvent, CSSProperties, DragEvent as ReactDragEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Children, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Circle } from "@phosphor-icons/react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { formatSystemTime, getPeriodTimeState, isTaskOverdue } from "./time-status";
import {
  canMoveHistoricalTaskToPeriod,
  formatPeriodSource,
  getHiddenHistoryTaskIds,
  getHistoricalYears,
  getVisiblePeriods,
  insertIncompleteSummaryPeriod,
  isMonthPeriod,
  normalizeBoardPeriods,
  PLANNING_PERIOD_ID,
} from "./period-management";
import {
  findMonthPeriodForDate,
  formatScheduledDate,
  getWeeksForMonth,
  parseScheduledDate,
  type CalendarWeek,
} from "./schedule-management";

type Direction = {
  id: string;
  name: string;
  description: string;
  color: string;
};

type Period = {
  id: string;
  name: string;
  subtitle: string;
  kind?: "month";
  year?: number;
  month?: number;
};

type Task = {
  id: string;
  directionId: string;
  periodId: string;
  label: string;
  labels?: string[];
  title: string;
  link?: string;
  note?: string;
  scheduledDate?: string;
  inProgress?: boolean;
  done: boolean;
};

type BoardData = {
  layoutVersion?: number;
  directions: Direction[];
  periods: Period[];
  tasks: Task[];
  hiddenPeriodIds?: string[];
  visibleHistoryYears?: number[];
};

type BoardRole = "loading" | "owner" | "viewer";
type SyncState = "loading" | "setup" | "saving" | "saved" | "readonly" | "error";
type TaskStatus = "todo" | "in-progress" | "done";
type BoardViewMode = "month" | "week" | "day";

type BoardApiResponse = {
  board: BoardData | null;
  revision: number;
  role: "owner" | "viewer";
  updatedAt: string | null;
  error?: string;
};

type BoardVersion = { revision: number; createdAt: string };
type HistoryState = "idle" | "loading" | "ready" | "error" | "restoring";
type VersionPreviewState = "idle" | "loading" | "ready" | "error";
type VersionChangeKind = "restore" | "update" | "remove";
type VersionChange = { kind: VersionChangeKind; title: string; detail: string };
type VersionChangeGroup = { id: "directions" | "periods" | "tasks" | "layout"; label: string; changes: VersionChange[] };
type VersionDiff = {
  groups: VersionChangeGroup[];
  counts: Record<VersionChangeKind, number>;
  total: number;
  metrics: Array<{ label: string; current: number; target: number }>;
};
type HistoryApiResponse = {
  versions?: BoardVersion[];
  version?: BoardVersion;
  currentRevision?: number;
  board?: BoardData;
  revision?: number;
  updatedAt?: string;
  error?: string;
};

type TaskDraft = Omit<Task, "id"> & { id?: string };
type DirectionDraft = Omit<Direction, "id"> & { id?: string };
type PeriodDraft = Omit<Period, "id"> & { id?: string; insertBeforeId?: string; insertAfterId?: string };

type TouchDrag = {
  taskId: string;
  x: number;
  y: number;
  label: string;
  title: string;
  targetDirectionId?: string;
  targetPeriodId?: string;
};

type DropPosition = "before" | "after";
type DropInsertion = { taskId: string; position: DropPosition };
type TouchTarget = { directionId: string; periodId: string; anchorTaskId?: string; position?: DropPosition };
type QuickEdit = { taskId: string; field: "title" | "label"; labelIndex?: number; value: string };
type NoteFormat = "paragraph" | "bold" | "bullet" | "link" | "code" | "highlight";
type IndexedTask = { task: Task; index: number };
type UndoSnapshot =
  | { kind: "task"; tasks: IndexedTask[]; message: string }
  | { kind: "direction"; direction: Direction; index: number; tasks: IndexedTask[]; message: string }
  | { kind: "period"; period: Period; index: number; tasks: IndexedTask[]; wasHidden: boolean; message: string };

type DisplayPeriod = Period & { virtual?: "incomplete" };

const STORAGE_KEY = "rhythm-board-v2";
const INCOMPLETE_COLUMN_ID = "virtual-incomplete-history";
const DIRECTION_COLORS = [
  "#635BFF",
  "#169B83",
  "#D88B20",
  "#DF665D",
  "#3677D6",
  "#8B5AA8",
  "#C55284",
  "#4B8A3E",
  "#C05A2A",
  "#2B7C8C",
  "#7A6F2B",
  "#A14E3F",
];
const LABEL_COLORS = [
  "#5B55D6",
  "#0E7F70",
  "#B66A10",
  "#C84F59",
  "#2F6FC2",
  "#7D4E9E",
  "#A3477A",
  "#3D7A4A",
  "#9A5D36",
  "#256D7B",
  "#6A63A8",
  "#7A6A22",
  "#B04D2E",
  "#426B9B",
  "#775D93",
  "#28785F",
  "#A85B75",
  "#596B2B",
  "#8A5A3B",
  "#3E6B73",
];
const STATUS_OPTIONS: Array<{ id: TaskStatus; label: string }> = [
  { id: "todo", label: "待开始" },
  { id: "in-progress", label: "进行中" },
  { id: "done", label: "已完成" },
];
const VERSION_CHANGE_LABELS: Record<VersionChangeKind, string> = {
  restore: "将恢复",
  update: "将还原",
  remove: "将移除",
};
const COLOR_NAMES: Record<string, string> = {
  "#635BFF": "紫色",
  "#169B83": "青绿色",
  "#D88B20": "琥珀色",
  "#DF665D": "珊瑚色",
  "#3677D6": "蓝色",
  "#8B5AA8": "梅紫色",
  "#C55284": "玫红色",
  "#4B8A3E": "叶绿色",
  "#C05A2A": "赤陶色",
  "#2B7C8C": "湖蓝色",
  "#7A6F2B": "橄榄色",
  "#A14E3F": "砖红色",
};

const BOARD_TEMPLATE: BoardData = {
  layoutVersion: 1,
  directions: [
    {
      id: "product-experience",
      name: "产品体验",
      description: "持续优化核心流程与关键使用体验",
      color: "#635BFF",
    },
    {
      id: "user-growth",
      name: "用户增长",
      description: "围绕获客、活跃与留存推进增长实验",
      color: "#169B83",
    },
    {
      id: "business-operations",
      name: "业务运营",
      description: "沉淀可复用的运营机制与执行节奏",
      color: "#D88B20",
    },
    {
      id: "platform-capability",
      name: "平台能力",
      description: "完善基础设施、权限与通用平台能力",
      color: "#DF665D",
    },
  ],
  periods: [
    { id: "month-2026-01", name: "01", subtitle: "一月", kind: "month", year: 2026, month: 1 },
    { id: "month-2026-02", name: "02", subtitle: "二月", kind: "month", year: 2026, month: 2 },
    { id: "month-2026-03", name: "03", subtitle: "三月", kind: "month", year: 2026, month: 3 },
    { id: "month-2026-04", name: "04", subtitle: "四月", kind: "month", year: 2026, month: 4 },
    { id: "month-2026-05", name: "05", subtitle: "五月", kind: "month", year: 2026, month: 5 },
    { id: "month-2026-06", name: "06", subtitle: "六月", kind: "month", year: 2026, month: 6 },
    { id: "month-2026-07", name: "07", subtitle: "七月", kind: "month", year: 2026, month: 7 },
    { id: "month-2026-08", name: "08", subtitle: "八月", kind: "month", year: 2026, month: 8 },
    { id: "month-2026-09", name: "09", subtitle: "九月", kind: "month", year: 2026, month: 9 },
    { id: "month-2026-10", name: "10", subtitle: "十月", kind: "month", year: 2026, month: 10 },
    { id: "month-2026-11", name: "11", subtitle: "十一月", kind: "month", year: 2026, month: 11 },
    { id: "month-2026-12", name: "12", subtitle: "十二月", kind: "month", year: 2026, month: 12 },
    { id: PLANNING_PERIOD_ID, name: "待规划", subtitle: "日期未定" },
  ],
  tasks: [],
  hiddenPeriodIds: [],
  visibleHistoryYears: [],
};

const EMPTY_BOARD: BoardData = {
  layoutVersion: 1,
  directions: [],
  periods: [],
  tasks: [],
  hiddenPeriodIds: [],
  visibleHistoryYears: [],
};

function fillMissingDirectionDescriptions(board: BoardData) {
  let changed = false;
  const directions = board.directions.map((direction) => {
    if (direction.description.trim()) return direction;
    const template = BOARD_TEMPLATE.directions.find(
      (item) => item.id === direction.id || item.name === direction.name,
    );
    if (!template?.description) return direction;
    changed = true;
    return { ...direction, description: template.description };
  });
  return changed ? { ...board, directions } : board;
}

function prepareBoard(board: BoardData, currentDate = new Date()) {
  return normalizeBoardPeriods(
    fillMissingDirectionDescriptions(board),
    currentDate.getFullYear(),
    currentDate.getMonth() + 1,
  );
}

function createId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function hashLabel(label: string) {
  let hash = 2166136261;
  for (let index = 0; index < label.length; index += 1) {
    hash ^= label.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildLabelColorMap(labels: string[]) {
  const colors = new Map<string, string>();
  const usedIndexes = new Set<number>();

  labels.forEach((label) => {
    const preferredIndex = hashLabel(label) % LABEL_COLORS.length;
    let colorIndex = preferredIndex;

    for (let offset = 0; offset < LABEL_COLORS.length; offset += 1) {
      const candidateIndex = (preferredIndex + offset) % LABEL_COLORS.length;
      if (!usedIndexes.has(candidateIndex)) {
        colorIndex = candidateIndex;
        usedIndexes.add(candidateIndex);
        break;
      }
    }

    colors.set(label, LABEL_COLORS[colorIndex]);
  });

  return colors;
}

function getTaskLabels(task: Pick<Task, "label" | "labels">) {
  const source = task.labels?.length ? task.labels : [task.label];
  return Array.from(new Set(source.map((label) => label.trim()).filter(Boolean))).slice(0, 2);
}

function getTaskStatus(task: Pick<Task, "done" | "inProgress">): TaskStatus {
  if (task.done) return "done";
  if (task.inProgress) return "in-progress";
  return "todo";
}

function normalizeTaskLink(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function formatVersionTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatScheduleLabel(value: string) {
  const parsed = parseScheduledDate(value);
  return parsed ? `${parsed.month}月${parsed.day}日` : value;
}

function formatWeekLabel(week: CalendarWeek) {
  const start = parseScheduledDate(week.start);
  const end = parseScheduledDate(week.end);
  return start && end ? `${start.month}/${start.day}–${end.month}/${end.day}` : week.start;
}

function formatChangeValue(value: string, maxLength = 56) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return "空";
  const shortened = normalized.length > maxLength ? `${normalized.slice(0, maxLength)}…` : normalized;
  return `“${shortened}”`;
}

function sameIdOrder(left: Array<{ id: string }>, right: Array<{ id: string }>) {
  return left.length === right.length && left.every((item, index) => item.id === right[index]?.id);
}

function sameIdSet(left: Array<{ id: string }>, right: Array<{ id: string }>) {
  if (left.length !== right.length) return false;
  const ids = new Set(left.map((item) => item.id));
  return right.every((item) => ids.has(item.id));
}

function buildVersionDiff(current: BoardData, target: BoardData): VersionDiff {
  const directionChanges: VersionChange[] = [];
  const periodChanges: VersionChange[] = [];
  const taskChanges: VersionChange[] = [];
  const layoutChanges: VersionChange[] = [];
  const currentDirections = new Map(current.directions.map((item) => [item.id, item]));
  const targetDirections = new Map(target.directions.map((item) => [item.id, item]));
  const currentPeriods = new Map(current.periods.map((item) => [item.id, item]));
  const targetPeriods = new Map(target.periods.map((item) => [item.id, item]));
  const currentTasks = new Map(current.tasks.map((item) => [item.id, item]));
  const targetTasks = new Map(target.tasks.map((item) => [item.id, item]));

  target.directions.forEach((direction) => {
    const existing = currentDirections.get(direction.id);
    if (!existing) {
      directionChanges.push({ kind: "restore", title: `恢复方向「${direction.name}」`, detail: direction.description || "无目标说明" });
      return;
    }
    const details: string[] = [];
    if (existing.name !== direction.name) details.push(`名称：${formatChangeValue(existing.name)} → ${formatChangeValue(direction.name)}`);
    if (existing.description !== direction.description) details.push(`目标说明：${formatChangeValue(existing.description)} → ${formatChangeValue(direction.description)}`);
    if (existing.color !== direction.color) details.push("方向颜色将还原");
    if (details.length) directionChanges.push({ kind: "update", title: `还原方向「${direction.name}」`, detail: details.join("；") });
  });
  current.directions.forEach((direction) => {
    if (!targetDirections.has(direction.id)) directionChanges.push({ kind: "remove", title: `移除方向「${direction.name}」`, detail: "该方向及其历史版本中不存在的关联事项将不再显示" });
  });

  target.periods.forEach((period) => {
    const existing = currentPeriods.get(period.id);
    if (!existing) {
      periodChanges.push({ kind: "restore", title: `恢复列「${period.name}」`, detail: period.subtitle || "无副标题" });
      return;
    }
    const details: string[] = [];
    if (existing.name !== period.name) details.push(`名称：${formatChangeValue(existing.name)} → ${formatChangeValue(period.name)}`);
    if (existing.subtitle !== period.subtitle) details.push(`副标题：${formatChangeValue(existing.subtitle)} → ${formatChangeValue(period.subtitle)}`);
    if (details.length) periodChanges.push({ kind: "update", title: `还原列「${period.name}」`, detail: details.join("；") });
  });
  current.periods.forEach((period) => {
    if (!targetPeriods.has(period.id)) periodChanges.push({ kind: "remove", title: `移除列「${period.name}」`, detail: "该列及其历史版本中不存在的关联事项将不再显示" });
  });

  const currentDirectionName = (id: string) => currentDirections.get(id)?.name ?? "未知方向";
  const targetDirectionName = (id: string) => targetDirections.get(id)?.name ?? "未知方向";
  const currentPeriodName = (id: string) => currentPeriods.get(id)?.name ?? "未知列";
  const targetPeriodName = (id: string) => targetPeriods.get(id)?.name ?? "未知列";

  target.tasks.forEach((task) => {
    const existing = currentTasks.get(task.id);
    const targetPosition = `${targetDirectionName(task.directionId)} / ${targetPeriodName(task.periodId)}`;
    if (!existing) {
      taskChanges.push({ kind: "restore", title: `恢复事项「${task.title}」`, detail: `${getTaskLabels(task).join("、")} · ${targetPosition}` });
      return;
    }
    const details: string[] = [];
    const currentLabels = getTaskLabels(existing).join("、");
    const targetLabels = getTaskLabels(task).join("、");
    if (currentLabels !== targetLabels) details.push(`标签：${formatChangeValue(currentLabels)} → ${formatChangeValue(targetLabels)}`);
    if (existing.title !== task.title) details.push(`标题：${formatChangeValue(existing.title)} → ${formatChangeValue(task.title)}`);
    if (getTaskStatus(existing) !== getTaskStatus(task)) {
      const currentStatus = STATUS_OPTIONS.find((item) => item.id === getTaskStatus(existing))?.label ?? "待开始";
      const targetStatus = STATUS_OPTIONS.find((item) => item.id === getTaskStatus(task))?.label ?? "待开始";
      details.push(`状态：${currentStatus} → ${targetStatus}`);
    }
    if (existing.directionId !== task.directionId || existing.periodId !== task.periodId) {
      details.push(`位置：${currentDirectionName(existing.directionId)} / ${currentPeriodName(existing.periodId)} → ${targetPosition}`);
    }
    if ((existing.link ?? "") !== (task.link ?? "")) details.push(`链接：${formatChangeValue(existing.link ?? "")} → ${formatChangeValue(task.link ?? "")}`);
    if ((existing.note ?? "") !== (task.note ?? "")) details.push(`备注：${formatChangeValue(existing.note ?? "")} → ${formatChangeValue(task.note ?? "")}`);
    if (details.length) taskChanges.push({ kind: "update", title: `还原事项「${task.title}」`, detail: details.join("；") });
  });
  current.tasks.forEach((task) => {
    if (!targetTasks.has(task.id)) {
      taskChanges.push({
        kind: "remove",
        title: `移除事项「${task.title}」`,
        detail: `${getTaskLabels(task).join("、")} · ${currentDirectionName(task.directionId)} / ${currentPeriodName(task.periodId)}`,
      });
    }
  });

  if (sameIdSet(current.directions, target.directions) && !sameIdOrder(current.directions, target.directions)) {
    layoutChanges.push({ kind: "update", title: "还原方向顺序", detail: target.directions.map((item) => item.name).join(" → ") });
  }
  if (sameIdSet(current.periods, target.periods) && !sameIdOrder(current.periods, target.periods)) {
    layoutChanges.push({ kind: "update", title: "还原列顺序", detail: target.periods.map((item) => item.name).join(" → ") });
  }
  if (sameIdSet(current.tasks, target.tasks) && !sameIdOrder(current.tasks, target.tasks)) {
    layoutChanges.push({ kind: "update", title: "还原事项排序", detail: "同一单元格内及跨单元格的事项顺序将回到该版本" });
  }
  const currentHidden = new Set(current.hiddenPeriodIds ?? []);
  const targetHidden = new Set(target.hiddenPeriodIds ?? []);
  if (currentHidden.size !== targetHidden.size || [...currentHidden].some((id) => !targetHidden.has(id))) {
    const names = [...targetHidden].map((id) => targetPeriods.get(id)?.name ?? id);
    layoutChanges.push({ kind: "update", title: "还原隐藏列设置", detail: names.length ? `恢复后隐藏：${names.join("、")}` : "恢复后不隐藏任何列" });
  }

  const groups: VersionChangeGroup[] = [
    { id: "directions", label: "方向", changes: directionChanges },
    { id: "periods", label: "列", changes: periodChanges },
    { id: "tasks", label: "事项", changes: taskChanges },
    { id: "layout", label: "排序与显示", changes: layoutChanges },
  ].filter((group) => group.changes.length > 0) as VersionChangeGroup[];
  const counts: Record<VersionChangeKind, number> = { restore: 0, update: 0, remove: 0 };
  groups.forEach((group) => group.changes.forEach((change) => { counts[change.kind] += 1; }));

  return {
    groups,
    counts,
    total: counts.restore + counts.update + counts.remove,
    metrics: [
      { label: "方向", current: current.directions.length, target: target.directions.length },
      { label: "列", current: current.periods.length, target: target.periods.length },
      { label: "事项", current: current.tasks.length, target: target.tasks.length },
    ],
  };
}

function getActiveNoteFormats(note: string, start: number, end: number) {
  const active = new Set<NoteFormat>();
  const lineStart = note.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const nextBreak = note.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? note.length : nextBreak;
  const line = note.slice(lineStart, lineEnd);
  const before = note.slice(lineStart, start);
  const after = note.slice(end, lineEnd);
  const selected = note.slice(start, end);

  if (/^\s*(?:[-+*]|\d+[.)])\s+/.test(line)) active.add("bullet");
  if (!/^\s*(?:[-+*]|\d+[.)]|>)\s+/.test(line)) active.add("paragraph");
  if ((before.lastIndexOf("**") >= 0 && after.indexOf("**") >= 0) || /^\*\*[\s\S]+\*\*$/.test(selected)) active.add("bold");
  if ((before.lastIndexOf("[") >= 0 && after.includes("](") && after.includes(")")) || /^\[[\s\S]+\]\([^\n]+\)$/.test(selected)) active.add("link");
  if ((before.lastIndexOf("`") >= 0 && after.indexOf("`") >= 0) || /^`[\s\S]+`$/.test(selected)) active.add("code");
  if ((before.lastIndexOf("==") >= 0 && after.indexOf("==") >= 0) || /^==[\s\S]+==$/.test(selected)) active.add("highlight");
  return active;
}

function restoreDeletedTasks(currentTasks: Task[], deletedTasks: IndexedTask[]) {
  const restored = [...currentTasks];
  deletedTasks
    .slice()
    .sort((left, right) => left.index - right.index)
    .forEach(({ task, index }) => {
      if (!restored.some((item) => item.id === task.id)) restored.splice(Math.min(index, restored.length), 0, task);
    });
  return restored;
}

function highlightMarkdownChildren(children: ReactNode) {
  return Children.map(children, (child) => {
    if (typeof child !== "string") return child;
    return child.split(/(==[^=\n]+==)/g).filter(Boolean).map((part, index) =>
      part.startsWith("==") && part.endsWith("==")
        ? <mark key={`${part}-${index}`}>{part.slice(2, -2)}</mark>
        : part,
    );
  });
}

const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => <p>{highlightMarkdownChildren(children)}</p>,
  h1: ({ children }) => <h1>{highlightMarkdownChildren(children)}</h1>,
  h2: ({ children }) => <h2>{highlightMarkdownChildren(children)}</h2>,
  h3: ({ children }) => <h3>{highlightMarkdownChildren(children)}</h3>,
  h4: ({ children }) => <h4>{highlightMarkdownChildren(children)}</h4>,
  h5: ({ children }) => <h5>{highlightMarkdownChildren(children)}</h5>,
  h6: ({ children }) => <h6>{highlightMarkdownChildren(children)}</h6>,
  strong: ({ children }) => <strong>{highlightMarkdownChildren(children)}</strong>,
  em: ({ children }) => <em>{highlightMarkdownChildren(children)}</em>,
  del: ({ children }) => <del>{highlightMarkdownChildren(children)}</del>,
  li: ({ children }) => <li>{highlightMarkdownChildren(children)}</li>,
  blockquote: ({ children }) => <blockquote>{highlightMarkdownChildren(children)}</blockquote>,
  td: ({ children }) => <td>{highlightMarkdownChildren(children)}</td>,
  th: ({ children }) => <th>{highlightMarkdownChildren(children)}</th>,
  a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{highlightMarkdownChildren(children)}</a>,
};

function MarkdownNote({ note }: { note: string }) {
  return (
    <div className="formatted-note markdown-note">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>{note}</ReactMarkdown>
    </div>
  );
}

function ScheduleCell({
  direction,
  tasks,
  canEdit,
  onAdd,
  onDropTask,
  onEdit,
  onView,
}: {
  direction: Direction;
  tasks: Task[];
  canEdit: boolean;
  onAdd: () => void;
  onDropTask: (taskId: string) => void;
  onEdit: (task: Task) => void;
  onView: (task: Task) => void;
}) {
  return <div
    className="period-cell schedule-cell"
    data-schedule-dropzone="true"
    onDragOver={(event) => { if (canEdit) event.preventDefault(); }}
    onDrop={(event) => {
      if (!canEdit) return;
      event.preventDefault();
      const taskId = event.dataTransfer.getData("text/plain");
      if (taskId) onDropTask(taskId);
    }}
  >
    {canEdit ? <button className="cell-add-target" type="button" aria-label={`在 ${direction.name}添加事项`} onClick={onAdd} /> : null}
    <div className="task-stack">
      {tasks.map((task) => <article
        className={`task-card ${task.done ? "is-done" : ""} ${task.inProgress && !task.done ? "is-in-progress" : ""}`}
        draggable={canEdit}
        onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", task.id); }}
        key={task.id}
      >
        <div className="task-body" role={canEdit ? undefined : "button"} tabIndex={canEdit ? undefined : 0} onClick={() => { if (!canEdit) onView(task); }}>
          {task.scheduledDate ? <span className="schedule-date-badge">{formatScheduleLabel(task.scheduledDate)}</span> : null}
          {getTaskLabels(task).map((label) => <span className="task-label" key={label}>{label}</span>)}
          <span className="task-title">{task.title}</span>
        </div>
        {canEdit ? <div className="task-actions"><button className="task-menu" type="button" aria-label={`编辑 ${task.title}`} onClick={() => onEdit(task)}>•••</button></div> : null}
      </article>)}
    </div>
  </div>;
}

function isBoardData(value: unknown): value is BoardData {
  if (!value || typeof value !== "object") return false;
  const board = value as BoardData;
  if (!Array.isArray(board.directions) || !Array.isArray(board.periods) || !Array.isArray(board.tasks)) return false;
  if (!board.directions.length || !board.periods.length) return false;
  if (board.layoutVersion !== undefined && (!Number.isInteger(board.layoutVersion) || board.layoutVersion < 1 || board.layoutVersion > 1000)) return false;
  const directionsValid = board.directions.every(
    (item) => item && typeof item.id === "string" && item.id && typeof item.name === "string" && item.name && typeof item.description === "string" && typeof item.color === "string" && item.color,
  );
  const periodsValid = board.periods.every(
    (item) => {
      if (!item || typeof item.id !== "string" || !item.id || typeof item.name !== "string" || !item.name || typeof item.subtitle !== "string") return false;
      const hasMonthMetadata = item.kind !== undefined || item.year !== undefined || item.month !== undefined;
      return !hasMonthMetadata || (
        item.kind === "month"
        && Number.isInteger(item.year)
        && Number(item.year) >= 1970
        && Number(item.year) <= 9999
        && Number.isInteger(item.month)
        && Number(item.month) >= 1
        && Number(item.month) <= 12
      );
    },
  );
  if (!directionsValid || !periodsValid) return false;
  const directionIds = new Set(board.directions.map((item) => item.id));
  const periodIds = new Set(board.periods.map((item) => item.id));
  if (directionIds.size !== board.directions.length || periodIds.size !== board.periods.length) return false;
  if (board.hiddenPeriodIds !== undefined) {
    if (!Array.isArray(board.hiddenPeriodIds)) return false;
    const hiddenPeriodIds = new Set(board.hiddenPeriodIds);
    if (hiddenPeriodIds.size >= board.periods.length || hiddenPeriodIds.size !== board.hiddenPeriodIds.length || board.hiddenPeriodIds.some((id) => typeof id !== "string" || !periodIds.has(id))) return false;
  }
  if (board.visibleHistoryYears !== undefined) {
    if (!Array.isArray(board.visibleHistoryYears)) return false;
    const visibleHistoryYears = new Set(board.visibleHistoryYears);
    if (visibleHistoryYears.size !== board.visibleHistoryYears.length || board.visibleHistoryYears.some((year) => !Number.isInteger(year) || year < 1970 || year > 9999)) return false;
  }
  const taskIds = new Set<string>();
  const tasksValid = board.tasks.every((item) => {
    const valid =
      item &&
      typeof item.id === "string" &&
      item.id &&
      !taskIds.has(item.id) &&
      typeof item.label === "string" &&
      item.label &&
      (item.labels === undefined || (
        Array.isArray(item.labels) &&
        item.labels.length >= 1 &&
        item.labels.length <= 2 &&
        item.labels[0] === item.label &&
        new Set(item.labels).size === item.labels.length &&
        item.labels.every((label) => typeof label === "string" && label.trim() && label.length <= 40)
      )) &&
      typeof item.title === "string" &&
      item.title &&
      (item.link === undefined || (typeof item.link === "string" && item.link.length <= 500)) &&
      (item.note === undefined || (typeof item.note === "string" && item.note.length <= 5000)) &&
      (item.scheduledDate === undefined || parseScheduledDate(item.scheduledDate) !== null) &&
      (item.inProgress === undefined || typeof item.inProgress === "boolean") &&
      typeof item.done === "boolean" &&
      !(item.done && item.inProgress === true) &&
      directionIds.has(item.directionId) &&
      periodIds.has(item.periodId);
    if (valid) taskIds.add(item.id);
    return Boolean(valid);
  });
  return tasksValid;
}

export default function Home() {
  const [board, setBoard] = useState<BoardData>(EMPTY_BOARD);
  const [now, setNow] = useState(() => new Date());
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const [hydrated, setHydrated] = useState(false);
  const [role, setRole] = useState<BoardRole>("loading");
  const [syncState, setSyncState] = useState<SyncState>("loading");
  const [setupPending, setSetupPending] = useState(false);
  const [hasLocalSeed, setHasLocalSeed] = useState(false);
  const [query, setQuery] = useState("");
  const [directionFilters, setDirectionFilters] = useState<string[]>([]);
  const [labelFilters, setLabelFilters] = useState<string[]>([]);
  const [statusFilters, setStatusFilters] = useState<TaskStatus[]>([]);
  const [boardViewMode, setBoardViewMode] = useState<BoardViewMode>("month");
  const [selectedMonthId, setSelectedMonthId] = useState<string | null>(null);
  const [selectedWeekId, setSelectedWeekId] = useState<string | null>(null);
  const [openFilterMenu, setOpenFilterMenu] = useState<"direction" | "label" | "status" | "history-year" | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dropInsertion, setDropInsertion] = useState<DropInsertion | null>(null);
  const [touchDrag, setTouchDrag] = useState<TouchDrag | null>(null);
  const [taskDraft, setTaskDraft] = useState<TaskDraft | null>(null);
  const [directionDraft, setDirectionDraft] = useState<DirectionDraft | null>(null);
  const [periodDraft, setPeriodDraft] = useState<PeriodDraft | null>(null);
  const [openPeriodMenuId, setOpenPeriodMenuId] = useState<string | null>(null);
  const [openTaskMenuId, setOpenTaskMenuId] = useState<string | null>(null);
  const [viewingTask, setViewingTask] = useState<Task | null>(null);
  const [quickEdit, setQuickEdit] = useState<QuickEdit | null>(null);
  const [noteSelection, setNoteSelection] = useState({ start: 0, end: 0 });
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [ownerPanelOpen, setOwnerPanelOpen] = useState(false);
  const [versions, setVersions] = useState<BoardVersion[]>([]);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [historyState, setHistoryState] = useState<HistoryState>("idle");
  const [selectedVersion, setSelectedVersion] = useState<BoardVersion | null>(null);
  const [versionPreviewBoard, setVersionPreviewBoard] = useState<BoardData | null>(null);
  const [versionPreviewState, setVersionPreviewState] = useState<VersionPreviewState>("idle");
  const [pendingRestoreRevision, setPendingRestoreRevision] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const noteEditorRef = useRef<HTMLTextAreaElement>(null);
  const touchTargetRef = useRef<TouchTarget | null>(null);
  const revisionRef = useRef(0);
  const lastSyncedBoardRef = useRef("");
  const saveQueueRef = useRef<BoardData | null>(null);
  const saveLoopRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const historyPreviewRequestRef = useRef(0);
  const versionDiff = useMemo(
    () => versionPreviewBoard ? buildVersionDiff(board, versionPreviewBoard) : null,
    [board, versionPreviewBoard],
  );

  const flushServerQueue = useCallback(async () => {
    if (saveLoopRef.current) return;
    saveLoopRef.current = true;
    let activeSave: BoardData | null = null;

    try {
      while (saveQueueRef.current) {
        activeSave = saveQueueRef.current;
        saveQueueRef.current = null;
        const serialized = JSON.stringify(activeSave);
        const response = await fetch("/api/board", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ board: activeSave, baseRevision: revisionRef.current }),
        });
        const payload = (await response.json()) as BoardApiResponse;

        if (response.status === 409 && payload.board && isBoardData(payload.board)) {
          const nextBoard = prepareBoard(payload.board);
          saveQueueRef.current = null;
          revisionRef.current = payload.revision;
          lastSyncedBoardRef.current = JSON.stringify(payload.board);
          setBoard(nextBoard);
          setSyncState("saved");
          setToast("其他窗口已更新，已载入最新版本");
          return;
        }

        if (response.status === 403) {
          saveQueueRef.current = null;
          setRole("viewer");
          setSyncState("readonly");
          if (payload.board && isBoardData(payload.board)) {
            revisionRef.current = payload.revision;
            lastSyncedBoardRef.current = JSON.stringify(payload.board);
            setBoard(prepareBoard(payload.board));
          }
          setToast("当前看板为只读");
          return;
        }

        if (!response.ok) throw new Error(payload.error ?? "同步失败");

        revisionRef.current = payload.revision;
        lastSyncedBoardRef.current = serialized;
        try {
          window.localStorage.setItem(STORAGE_KEY, serialized);
        } catch {
          // Server state is authoritative; a local recovery copy is optional.
        }
        activeSave = null;
        setSyncState(saveQueueRef.current ? "saving" : "saved");
      }
    } catch {
      if (activeSave) saveQueueRef.current = activeSave;
      setSyncState("error");
      setToast("本地保存暂时中断，保留当前修改并等待重试");
    } finally {
      saveLoopRef.current = false;
    }
  }, []);

  const loadHistory = useCallback(async () => {
    historyPreviewRequestRef.current += 1;
    setHistoryState("loading");
    setSelectedVersion(null);
    setVersionPreviewBoard(null);
    setVersionPreviewState("idle");
    setPendingRestoreRevision(null);
    try {
      const response = await fetch("/api/board/history", { cache: "no-store" });
      const payload = (await response.json()) as HistoryApiResponse;
      if (!response.ok) throw new Error(payload.error ?? "无法读取版本记录");
      setVersions(payload.versions ?? []);
      setHistoryRevision(payload.currentRevision ?? revisionRef.current);
      setHistoryState("ready");
    } catch {
      setHistoryState("error");
    }
  }, []);

  const openOwnerPanel = () => {
    setOwnerPanelOpen(true);
    void loadHistory();
  };

  const closeOwnerPanel = () => {
    historyPreviewRequestRef.current += 1;
    setOwnerPanelOpen(false);
    setSelectedVersion(null);
    setVersionPreviewBoard(null);
    setVersionPreviewState("idle");
    setPendingRestoreRevision(null);
  };

  const previewVersion = async (version: BoardVersion) => {
    const requestId = historyPreviewRequestRef.current + 1;
    historyPreviewRequestRef.current = requestId;
    setSelectedVersion(version);
    setVersionPreviewBoard(null);
    setVersionPreviewState("loading");
    setPendingRestoreRevision(null);
    if (version.revision === historyRevision) {
      setVersionPreviewBoard(board);
      setVersionPreviewState("ready");
      return;
    }
    try {
      const response = await fetch(`/api/board/history?revision=${version.revision}`, { cache: "no-store" });
      const payload = (await response.json()) as HistoryApiResponse;
      if (!response.ok || !payload.board || !isBoardData(payload.board)) throw new Error(payload.error ?? "无法读取版本内容");
      if (historyPreviewRequestRef.current !== requestId) return;
      setVersionPreviewBoard(prepareBoard(payload.board));
      setVersionPreviewState("ready");
    } catch {
      if (historyPreviewRequestRef.current !== requestId) return;
      setVersionPreviewState("error");
    }
  };

  const restoreVersion = async (revision: number) => {
    if (selectedVersion?.revision !== revision || versionPreviewState !== "ready" || !versionPreviewBoard) return;
    setHistoryState("restoring");
    setPendingRestoreRevision(null);
    try {
      const response = await fetch("/api/board/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, baseRevision: revisionRef.current }),
      });
      const payload = (await response.json()) as HistoryApiResponse;
      if (response.status === 409) {
        await loadHistory();
        setToast("其他设备刚刚更新了看板，请重新选择版本");
        return;
      }
      if (!response.ok || !payload.board || !isBoardData(payload.board) || !payload.revision) {
        throw new Error(payload.error ?? "恢复失败");
      }
      const restoredBoard = prepareBoard(payload.board);
      revisionRef.current = payload.revision;
      lastSyncedBoardRef.current = JSON.stringify(payload.board);
      saveQueueRef.current = null;
      setBoard(restoredBoard);
      setHistoryRevision(payload.revision);
      setSyncState("saved");
      setToast(`已恢复到版本 ${revision}，并保存为新版本`);
      await loadHistory();
    } catch {
      setHistoryState("error");
      setToast("暂时无法恢复这个版本");
    }
  };

  useEffect(() => {
    let active = true;

    const connect = async () => {
      let localBoard: BoardData | null = null;
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (isBoardData(parsed)) localBoard = prepareBoard(parsed);
        }
      } catch {
        // A missing local recovery copy does not block cloud loading.
      }

      try {
        const response = await fetch("/api/board", { cache: "no-store" });
        const payload = (await response.json()) as BoardApiResponse;
        if (!response.ok) throw new Error(payload.error ?? "无法连接本地服务");
        if (!active) return;

        setRole(payload.role);
        revisionRef.current = payload.revision;
        if (payload.board && isBoardData(payload.board)) {
          const serialized = JSON.stringify(payload.board);
          setBoard(prepareBoard(payload.board));
          lastSyncedBoardRef.current = serialized;
          setSyncState(payload.role === "owner" ? "saved" : "readonly");
        } else {
          const seed = prepareBoard(localBoard ?? BOARD_TEMPLATE);
          setBoard(seed);
          setHasLocalSeed(Boolean(localBoard));
          setSetupPending(payload.role === "owner");
          setSyncState(payload.role === "owner" ? "setup" : "readonly");
        }
      } catch {
        if (!active) return;
        setBoard(prepareBoard(localBoard ?? BOARD_TEMPLATE));
        setRole("viewer");
        setSyncState("error");
        setToast("暂时无法连接本地服务，当前仅供查看");
      } finally {
        if (active) setHydrated(true);
      }
    };

    void connect();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hydrated || role !== "owner" || setupPending) return;
    const serialized = JSON.stringify(board);
    if (serialized === lastSyncedBoardRef.current) return;

    saveQueueRef.current = board;
    setSyncState("saving");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => { void flushServerQueue(); }, 500);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [board, flushServerQueue, hydrated, role, setupPending]);

  useEffect(() => {
    if (!hydrated || setupPending) return;
    let active = true;

    const refresh = async () => {
      if (saveLoopRef.current) return;
      if (saveQueueRef.current) {
        void flushServerQueue();
        return;
      }
      try {
        const response = await fetch("/api/board", { cache: "no-store" });
        const payload = (await response.json()) as BoardApiResponse;
        if (!response.ok || !active) return;
        setRole(payload.role);
        if (!payload.board && payload.role === "owner") {
          setSetupPending(true);
          setSyncState("setup");
          return;
        }
        if (payload.board && isBoardData(payload.board) && payload.revision > revisionRef.current) {
          revisionRef.current = payload.revision;
          lastSyncedBoardRef.current = JSON.stringify(payload.board);
          setBoard(prepareBoard(payload.board));
          setSyncState(payload.role === "owner" ? "saved" : "readonly");
          setToast("已载入其他窗口的最新修改");
        }
      } catch {
        // Keep the last synchronized board and retry on the next interval.
      }
    };

    const interval = window.setInterval(() => { void refresh(); }, 12000);
    const handleFocus = () => { void refresh(); };
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [flushServerQueue, hydrated, setupPending]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let minuteTimeout: number | null = null;
    let minuteInterval: number | null = null;
    const refreshNow = () => setNow(new Date());
    const startMinuteInterval = () => {
      refreshNow();
      minuteInterval = window.setInterval(refreshNow, 60_000);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshNow();
    };

    minuteTimeout = window.setTimeout(startMinuteInterval, 60_000 - Date.now() % 60_000);
    window.addEventListener("focus", refreshNow);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      if (minuteTimeout !== null) window.clearTimeout(minuteTimeout);
      if (minuteInterval !== null) window.clearInterval(minuteInterval);
      window.removeEventListener("focus", refreshNow);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      setBoard((current) => prepareBoard(current, now));
    }, 0);
    return () => window.clearTimeout(timer);
    // Re-normalize only when the calendar period changes; minute ticks should not rewrite board state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMonth, currentYear, hydrated]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTaskDraft(null);
        setDirectionDraft(null);
        setPeriodDraft(null);
        setTouchDrag(null);
        setOpenFilterMenu(null);
        setOpenPeriodMenuId(null);
        setOpenTaskMenuId(null);
        setViewingTask(null);
        setQuickEdit(null);
        setOwnerPanelOpen(false);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => () => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  }, []);

  useEffect(() => {
    if (!openFilterMenu && !openPeriodMenuId && !openTaskMenuId) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (openFilterMenu && !target.closest("[data-filter-menu]")) setOpenFilterMenu(null);
      const periodActions = target.closest<HTMLElement>("[data-period-actions]");
      if (openPeriodMenuId && periodActions?.dataset.periodActions !== openPeriodMenuId) setOpenPeriodMenuId(null);
      const taskActions = target.closest<HTMLElement>("[data-task-actions]");
      if (openTaskMenuId && taskActions?.dataset.taskActions !== openTaskMenuId) setOpenTaskMenuId(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [openFilterMenu, openPeriodMenuId, openTaskMenuId]);

  const labels = useMemo(
    () => Array.from(new Set(board.tasks.flatMap((task) => getTaskLabels(task)))).sort((a, b) => a.localeCompare(b, "zh-CN")),
    [board.tasks],
  );
  const labelColors = useMemo(() => buildLabelColorMap(labels), [labels]);
  const hiddenPeriodIds = useMemo(
    () => new Set((board.hiddenPeriodIds ?? []).filter((id) => board.periods.some((period) => period.id === id && !isMonthPeriod(period)))),
    [board.hiddenPeriodIds, board.periods],
  );
  const visibleRealPeriods = useMemo(
    () => getVisiblePeriods(board, currentYear, currentMonth),
    [board, currentMonth, currentYear],
  );
  const hiddenPeriods = useMemo(
    () => board.periods.filter((period) => !isMonthPeriod(period) && hiddenPeriodIds.has(period.id)),
    [board.periods, hiddenPeriodIds],
  );
  const historicalYears = useMemo(() => getHistoricalYears(board.periods, currentYear), [board.periods, currentYear]);
  const hiddenHistoryTaskIds = useMemo(() => new Set(getHiddenHistoryTaskIds(board, currentYear, currentMonth)), [board, currentMonth, currentYear]);
  const activeDirectionFilters = useMemo(
    () => directionFilters.filter((id) => board.directions.some((direction) => direction.id === id)),
    [board.directions, directionFilters],
  );
  const activeLabelFilters = useMemo(
    () => labelFilters.filter((label) => labels.includes(label)),
    [labelFilters, labels],
  );
  const activeStatusFilters = useMemo(
    () => statusFilters.filter((status) => STATUS_OPTIONS.some((option) => option.id === status)),
    [statusFilters],
  );
  const activeFilterCount = activeDirectionFilters.length + activeLabelFilters.length + activeStatusFilters.length;
  const directionFilterSummary = activeDirectionFilters.length === 0
    ? "全部"
    : activeDirectionFilters.length === 1
      ? board.directions.find((direction) => direction.id === activeDirectionFilters[0])?.name ?? "已选 1 项"
      : `已选 ${activeDirectionFilters.length} 项`;
  const labelFilterSummary = activeLabelFilters.length === 0
    ? "全部"
    : activeLabelFilters.length === 1
      ? activeLabelFilters[0]
      : `已选 ${activeLabelFilters.length} 项`;
  const statusFilterSummary = activeStatusFilters.length === 0
    ? "全部"
    : activeStatusFilters.length === 1
      ? STATUS_OPTIONS.find((option) => option.id === activeStatusFilters[0])?.label ?? "已选 1 项"
      : `已选 ${activeStatusFilters.length} 项`;
  const visibleDirections = useMemo(
    () =>
      activeDirectionFilters.length === 0
        ? board.directions
        : board.directions.filter((direction) => activeDirectionFilters.includes(direction.id)),
    [activeDirectionFilters, board.directions],
  );

  const visibleTasks = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("zh-CN");
    return board.tasks.filter((task) => {
      const taskLabels = getTaskLabels(task);
      const matchesDirection = activeDirectionFilters.length === 0 || activeDirectionFilters.includes(task.directionId);
      const matchesLabel = activeLabelFilters.length === 0 || taskLabels.some((label) => activeLabelFilters.includes(label));
      const matchesStatus = activeStatusFilters.length === 0 || activeStatusFilters.includes(getTaskStatus(task));
      const matchesQuery =
        !normalizedQuery || [...taskLabels, task.title, task.note ?? "", task.link ?? ""].join(" ").toLocaleLowerCase("zh-CN").includes(normalizedQuery);
      return matchesDirection && matchesLabel && matchesStatus && matchesQuery;
    });
  }, [activeDirectionFilters, activeLabelFilters, activeStatusFilters, board.tasks, query]);
  const historicalIncompleteTasks = useMemo(
    () => visibleTasks.filter((task) => hiddenHistoryTaskIds.has(task.id)),
    [hiddenHistoryTaskIds, visibleTasks],
  );
  const visiblePeriods = useMemo<DisplayPeriod[]>(() => {
    return insertIncompleteSummaryPeriod(visibleRealPeriods, historicalIncompleteTasks.length);
  }, [historicalIncompleteTasks.length, visibleRealPeriods]);
  const selectedMonth = useMemo(
    () => board.periods.find((period) => period.id === selectedMonthId && isMonthPeriod(period)),
    [board.periods, selectedMonthId],
  );
  const selectedMonthWeeks = useMemo(
    () => selectedMonth && isMonthPeriod(selectedMonth) ? getWeeksForMonth(selectedMonth.year, selectedMonth.month) : [],
    [selectedMonth],
  );
  const selectedWeek = useMemo(
    () => selectedMonthWeeks.find((week) => week.id === selectedWeekId) ?? selectedMonthWeeks[0],
    [selectedMonthWeeks, selectedWeekId],
  );

  const canEdit = hydrated && role === "owner" && !setupPending;
  const activeNoteFormats = useMemo(
    () => getActiveNoteFormats(taskDraft?.note ?? "", noteSelection.start, noteSelection.end),
    [noteSelection.end, noteSelection.start, taskDraft?.note],
  );
  const syncLabel = !hydrated
    ? "正在连接"
    : setupPending
      ? "等待同步"
      : role === "viewer"
        ? "只读访问"
        : syncState === "saving"
          ? "正在同步"
          : syncState === "error"
            ? "等待重试"
            : "已保存到本机";

  const boardGridStyle = {
    "--period-count": visiblePeriods.length,
    gridTemplateColumns: `clamp(154px, 15vw, 248px) repeat(${visiblePeriods.length}, minmax(250px, 1fr))`,
  } as CSSProperties;
  const boardBodyStyle = {
    "--direction-count": visibleDirections.length,
  } as CSSProperties;
  const scheduleColumns = boardViewMode === "week" ? selectedMonthWeeks.length + 1 : 7;
  const scheduleGridStyle = {
    "--period-count": scheduleColumns,
    gridTemplateColumns: `clamp(154px, 15vw, 248px) repeat(${scheduleColumns}, minmax(190px, 1fr))`,
  } as CSSProperties;

  const showToast = (message: string) => setToast(message);
  const openMonthSchedule = (period: Period) => {
    if (!isMonthPeriod(period)) return;
    const weeks = getWeeksForMonth(period.year, period.month);
    setSelectedMonthId(period.id);
    setSelectedWeekId(weeks.find((week) => week.dates.includes(formatScheduledDate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() })))?.id ?? weeks[0]?.id ?? null);
    setBoardViewMode("week");
  };
  const openWeekSchedule = (week: CalendarWeek) => {
    setSelectedWeekId(week.id);
    setBoardViewMode("day");
  };
  const showMonthOverview = () => setBoardViewMode("month");
  const showWeekPlan = () => {
    if (selectedMonth) setBoardViewMode("week");
  };
  const offerUndo = (snapshot: UndoSnapshot) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoSnapshot(snapshot);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoSnapshot(null);
      undoTimerRef.current = null;
    }, 6000);
  };

  const undoLastDeletion = () => {
    if (!undoSnapshot || !canEdit) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setBoard((current) => {
      if (undoSnapshot.kind === "task") {
        return { ...current, tasks: restoreDeletedTasks(current.tasks, undoSnapshot.tasks) };
      }
      if (undoSnapshot.kind === "direction") {
        if (current.directions.some((direction) => direction.id === undoSnapshot.direction.id)) return current;
        const directions = [...current.directions];
        directions.splice(Math.min(undoSnapshot.index, directions.length), 0, undoSnapshot.direction);
        return { ...current, directions, tasks: restoreDeletedTasks(current.tasks, undoSnapshot.tasks) };
      }
      if (current.periods.some((period) => period.id === undoSnapshot.period.id)) return current;
      const periods = [...current.periods];
      periods.splice(Math.min(undoSnapshot.index, periods.length), 0, undoSnapshot.period);
      const hiddenPeriodIds = undoSnapshot.wasHidden
        ? Array.from(new Set([...(current.hiddenPeriodIds ?? []), undoSnapshot.period.id]))
        : current.hiddenPeriodIds;
      return { ...current, periods, tasks: restoreDeletedTasks(current.tasks, undoSnapshot.tasks), hiddenPeriodIds };
    });
    setUndoSnapshot(null);
    undoTimerRef.current = null;
    showToast("已撤销删除");
  };
  const taskDraftLabels = taskDraft
    ? [taskDraft.labels?.[0] ?? taskDraft.label, taskDraft.labels?.[1] ?? ""]
    : ["", ""];

  const updateTaskDraftLabel = (index: number, value: string) => {
    if (!taskDraft) return;
    const nextLabels = [...taskDraftLabels];
    nextLabels[index] = value;
    setTaskDraft({ ...taskDraft, label: nextLabels[0], labels: nextLabels });
  };

  const applyNoteFormat = (format: NoteFormat) => {
    if (!taskDraft) return;
    const textarea = noteEditorRef.current;
    const note = taskDraft.note ?? "";
    const start = textarea?.selectionStart ?? note.length;
    const end = textarea?.selectionEnd ?? start;
    const selected = note.slice(start, end);
    let insertion = selected;
    let selectionOffset = 0;
    let selectionLength = selected.length;

    if (format === "paragraph") {
      const prefix = start > 0 && !note.slice(0, start).endsWith("\n\n") ? "\n\n" : "";
      const content = selected || "新段落";
      insertion = `${prefix}${content}`;
      selectionOffset = prefix.length;
      selectionLength = content.length;
    } else if (format === "bold") {
      const content = selected || "加粗文字";
      insertion = `**${content}**`;
      selectionOffset = 2;
      selectionLength = content.length;
    } else if (format === "bullet") {
      const content = selected || "列表项";
      insertion = content.split("\n").map((line) => `- ${line}`).join("\n");
      selectionOffset = 2;
      selectionLength = selected ? insertion.length : content.length;
    } else if (format === "link") {
      const content = selected || "链接文字";
      insertion = `[${content}](https://)`;
      selectionOffset = content.length + 3;
      selectionLength = "https://".length;
    } else if (format === "code") {
      const content = selected || "代码";
      const multiline = content.includes("\n");
      insertion = multiline ? `\`\`\`\n${content}\n\`\`\`` : `\`${content}\``;
      selectionOffset = multiline ? 4 : 1;
      selectionLength = content.length;
    } else {
      const content = selected || "高亮内容";
      insertion = `==${content}==`;
      selectionOffset = 2;
      selectionLength = content.length;
    }

    const nextNote = `${note.slice(0, start)}${insertion}${note.slice(end)}`;
    setTaskDraft({ ...taskDraft, note: nextNote });
    window.requestAnimationFrame(() => {
      textarea?.focus();
      const selectionStart = start + selectionOffset;
      const selectionEnd = selectionStart + selectionLength;
      textarea?.setSelectionRange(selectionStart, selectionEnd);
      setNoteSelection({ start: selectionStart, end: selectionEnd });
    });
  };

  const updateNoteSelection = (textarea: HTMLTextAreaElement) => {
    setNoteSelection({ start: textarea.selectionStart, end: textarea.selectionEnd });
  };

  const indentNoteSelection = (textarea: HTMLTextAreaElement, outdent: boolean) => {
    if (!taskDraft) return;
    const note = taskDraft.note ?? "";
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const blockStart = note.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const nextBreak = note.indexOf("\n", end);
    const blockEnd = nextBreak === -1 ? note.length : nextBreak;
    const lines = note.slice(blockStart, blockEnd).split("\n");
    const removals = lines.map((line) => outdent ? (line.match(/^(?: {1,2}|\t)/)?.[0].length ?? 0) : 0);
    const replacement = lines.map((line, index) => outdent ? line.slice(removals[index]) : `  ${line}`).join("\n");
    const nextNote = `${note.slice(0, blockStart)}${replacement}${note.slice(blockEnd)}`;
    if (nextNote.length > 5000) return;

    const firstLineRemoval = removals[0] ?? 0;
    const totalRemoval = removals.reduce((sum, value) => sum + value, 0);
    const nextStart = outdent ? Math.max(blockStart, start - firstLineRemoval) : start + 2;
    const nextEnd = outdent ? Math.max(nextStart, end - totalRemoval) : end + (2 * lines.length);
    setTaskDraft({ ...taskDraft, note: nextNote });
    window.requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextStart, nextEnd);
      setNoteSelection({ start: nextStart, end: nextEnd });
    });
  };

  const handleNotePaste = (event: ReactClipboardEvent<HTMLTextAreaElement>) => {
    if (!taskDraft) return;
    const pasted = event.clipboardData.getData("text/plain").trim();
    if (!/^https?:\/\/\S+$/i.test(pasted)) return;
    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start === end) return;
    event.preventDefault();
    const note = taskDraft.note ?? "";
    const label = note.slice(start, end);
    const insertion = `[${label}](${pasted})`;
    const nextNote = `${note.slice(0, start)}${insertion}${note.slice(end)}`;
    if (nextNote.length > 5000) return;
    setTaskDraft({ ...taskDraft, note: nextNote });
    window.requestAnimationFrame(() => {
      const nextCursor = start + insertion.length;
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
      setNoteSelection({ start: nextCursor, end: nextCursor });
    });
  };

  const continueMarkdownLine = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || !taskDraft) return;
    const commandKey = event.metaKey || event.ctrlKey;
    if (commandKey && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
      return;
    }
    if (commandKey && event.key.toLowerCase() === "b") {
      event.preventDefault();
      applyNoteFormat("bold");
      return;
    }
    if (commandKey && event.key.toLowerCase() === "k") {
      event.preventDefault();
      applyNoteFormat("link");
      return;
    }
    if (event.key === "Tab" && !event.altKey && !commandKey) {
      event.preventDefault();
      indentNoteSelection(event.currentTarget, event.shiftKey);
      return;
    }
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing
    ) return;

    const textarea = event.currentTarget;
    const note = taskDraft.note ?? "";
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start !== end) return;

    const lineStart = note.lastIndexOf("\n", start - 1) + 1;
    const nextLineBreak = note.indexOf("\n", start);
    const lineEnd = nextLineBreak === -1 ? note.length : nextLineBreak;
    const lineBeforeCursor = note.slice(lineStart, start);
    const lineAfterCursor = note.slice(start, lineEnd);
    const taskItem = lineBeforeCursor.match(/^(\s*)([-+*])\s+\[([ xX])\]\s*(.*)$/);
    const orderedItem = lineBeforeCursor.match(/^(\s*)(\d+)([.)])\s+(.*)$/);
    const unorderedItem = lineBeforeCursor.match(/^(\s*)([-+*])\s+(.*)$/);
    const quote = lineBeforeCursor.match(/^(\s*(?:>\s*)+)(.*)$/);

    let continuation = "";
    let indentation = "";
    let contentBeforeCursor = "";

    if (taskItem) {
      indentation = taskItem[1];
      continuation = `${indentation}${taskItem[2]} [ ] `;
      contentBeforeCursor = taskItem[4];
    } else if (orderedItem) {
      indentation = orderedItem[1];
      continuation = `${indentation}${Number(orderedItem[2]) + 1}${orderedItem[3]} `;
      contentBeforeCursor = orderedItem[4];
    } else if (unorderedItem) {
      indentation = unorderedItem[1];
      continuation = `${indentation}${unorderedItem[2]} `;
      contentBeforeCursor = unorderedItem[3];
    } else if (quote) {
      indentation = quote[1].match(/^\s*/)?.[0] ?? "";
      continuation = quote[1];
      contentBeforeCursor = quote[2];
    } else {
      return;
    }

    event.preventDefault();
    const shouldExitBlock = !contentBeforeCursor.trim() && !lineAfterCursor.trim();
    const nextNote = shouldExitBlock
      ? `${note.slice(0, lineStart)}${indentation}${note.slice(start)}`
      : `${note.slice(0, start)}\n${continuation}${note.slice(start)}`;
    if (nextNote.length > 5000) return;

    const nextCursor = shouldExitBlock
      ? lineStart + indentation.length
      : start + continuation.length + 1;
    setTaskDraft({ ...taskDraft, note: nextNote });
    window.requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
      setNoteSelection({ start: nextCursor, end: nextCursor });
    });
  };

  const startQuickEdit = (event: React.MouseEvent, task: Task, field: QuickEdit["field"], labelIndex?: number) => {
    if (!canEdit) return;
    event.preventDefault();
    event.stopPropagation();
    const value = field === "title" ? task.title : getTaskLabels(task)[labelIndex ?? 0] ?? "";
    setOpenTaskMenuId(null);
    setQuickEdit({ taskId: task.id, field, labelIndex, value });
  };

  const commitQuickEdit = () => {
    if (!quickEdit || !canEdit) return;
    const editing = quickEdit;
    const value = editing.value.trim();
    setQuickEdit(null);
    if (!value) {
      showToast(editing.field === "title" ? "标题不能为空" : "标签不能为空");
      return;
    }
    if (editing.field === "title" && value.length > 80) {
      showToast("标题不能超过 80 个字");
      return;
    }
    if (editing.field === "label" && value.length > 18) {
      showToast("标签不能超过 18 个字");
      return;
    }

    const currentTask = board.tasks.find((task) => task.id === editing.taskId);
    if (editing.field === "label" && currentTask) {
      const labels = getTaskLabels(currentTask);
      const index = editing.labelIndex ?? 0;
      if (labels.some((label, labelIndex) => labelIndex !== index && label === value)) {
        showToast("两个标签不能重复");
        return;
      }
    }
    setBoard((current) => ({
      ...current,
      tasks: current.tasks.map((task) => {
        if (task.id !== editing.taskId) return task;
        if (editing.field === "title") return { ...task, title: value };
        const labels = getTaskLabels(task);
        const index = editing.labelIndex ?? 0;
        labels[index] = value;
        return { ...task, label: labels[0], labels };
      }),
    }));
    showToast(editing.field === "title" ? "标题已更新" : "标签已更新");
  };

  const handleQuickEditKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.dataset.skipBlurCommit = "true";
      commitQuickEdit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.currentTarget.dataset.skipBlurCommit = "true";
      setQuickEdit(null);
    }
  };

  const openTaskLink = (task: Pick<Task, "link">) => {
    const link = normalizeTaskLink(task.link ?? "");
    if (!link) {
      showToast("这个事项还没有可打开的链接");
      return;
    }
    window.open(link, "_blank", "noopener,noreferrer");
  };

  const initializeSync = async () => {
    if (role !== "owner" || !setupPending) return;
    setSyncState("saving");
    try {
      const response = await fetch("/api/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ board, baseRevision: 0 }),
      });
      const payload = (await response.json()) as BoardApiResponse;

      if ((response.status === 409 || response.status === 403) && payload.board && isBoardData(payload.board)) {
        revisionRef.current = payload.revision;
        lastSyncedBoardRef.current = JSON.stringify(payload.board);
        setBoard(prepareBoard(payload.board));
        setRole(payload.role);
        setSetupPending(false);
        setSyncState(payload.role === "owner" ? "saved" : "readonly");
        showToast(payload.role === "owner" ? "已载入本机最新看板" : "当前看板为只读");
        return;
      }

      if (!response.ok) throw new Error(payload.error ?? "同步初始化失败");
      revisionRef.current = payload.revision;
      lastSyncedBoardRef.current = JSON.stringify(board);
      setSetupPending(false);
      setHasLocalSeed(false);
      setRole("owner");
      setSyncState("saved");
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(board));
      } catch {
        // The server copy is already stored successfully.
      }
      showToast("已保存到本机");
    } catch {
      setSyncState("setup");
      showToast("暂时无法保存到本机，请稍后重试");
    }
  };

  const resetBoardFilters = () => {
    setDirectionFilters([]);
    setLabelFilters([]);
    setStatusFilters([]);
  };

  const hidePeriod = (periodId: string) => {
    if (!canEdit) return;
    const period = board.periods.find((item) => item.id === periodId);
    if (!period) return;
    if (periodId === PLANNING_PERIOD_ID) {
      showToast("待规划列固定显示，不能隐藏");
      return;
    }
    if (isMonthPeriod(period)) return;
    setBoard((current) => ({
      ...current,
      hiddenPeriodIds: Array.from(new Set([...(current.hiddenPeriodIds ?? []), periodId])),
    }));
    setOpenPeriodMenuId(null);
    showToast(`已隐藏 ${period.subtitle || period.name}`);
  };

  const restorePeriod = (periodId: string) => {
    if (!canEdit) return;
    setBoard((current) => ({
      ...current,
      hiddenPeriodIds: (current.hiddenPeriodIds ?? []).filter((id) => id !== periodId),
    }));
    if (hiddenPeriods.length <= 1) setOpenFilterMenu(null);
    showToast("列已恢复显示");
  };

  const restoreAllPeriods = () => {
    if (!canEdit) return;
    setBoard((current) => ({ ...current, hiddenPeriodIds: [] }));
    setOpenFilterMenu(null);
    showToast("已恢复全部列");
  };

  const toggleHistoryYear = (year: number) => {
    if (!canEdit) return;
    const isVisible = (board.visibleHistoryYears ?? []).includes(year);
    setBoard((current) => ({
      ...current,
      visibleHistoryYears: isVisible
        ? (current.visibleHistoryYears ?? []).filter((item) => item !== year)
        : [...(current.visibleHistoryYears ?? []), year].sort((left, right) => left - right),
    }));
    showToast(isVisible ? `已隐藏 ${year} 年` : `已展开 ${year} 年`);
  };

  const acceptsHistoricalDrop = (taskId: string | null | undefined, period: Period | undefined) => {
    if (!taskId || !hiddenHistoryTaskIds.has(taskId)) return true;
    return canMoveHistoricalTaskToPeriod(period, currentYear, currentMonth);
  };

  const moveTask = (taskId: string, directionId: string, periodId: string, anchorTaskId?: string, position: DropPosition = "after") => {
    if (!canEdit) return;
    const task = board.tasks.find((item) => item.id === taskId);
    if (!task) return;
    const period = board.periods.find((item) => item.id === periodId);
    if (!acceptsHistoricalDrop(taskId, period)) {
      showToast("历史未完成事项只能移到当前月或未来月份");
      return;
    }
    if (anchorTaskId === taskId) return;
    const staysInCell = task.directionId === directionId && task.periodId === periodId;
    const direction = board.directions.find((item) => item.id === directionId);
    setBoard((current) => {
      const movingTask = current.tasks.find((item) => item.id === taskId);
      if (!movingTask) return current;
      const tasks = current.tasks.filter((item) => item.id !== taskId);
      const movedTask = { ...movingTask, directionId, periodId, scheduledDate: undefined };
      if (anchorTaskId) {
        const anchorIndex = tasks.findIndex((item) => item.id === anchorTaskId);
        if (anchorIndex >= 0) {
          tasks.splice(anchorIndex + (position === "after" ? 1 : 0), 0, movedTask);
          return { ...current, tasks };
        }
      }
      const targetIndexes = tasks.reduce<number[]>((indexes, item, index) => {
        if (item.directionId === directionId && item.periodId === periodId) indexes.push(index);
        return indexes;
      }, []);
      tasks.splice(targetIndexes.length ? targetIndexes[targetIndexes.length - 1] + 1 : tasks.length, 0, movedTask);
      return { ...current, tasks };
    });
    showToast(staysInCell ? "已调整事项顺序" : `已移至 ${direction?.name ?? "新方向"} · ${period?.subtitle ?? period?.name ?? "新周期"}`);
  };

  const handleDrop = (directionId: string, periodId: string, anchorTaskId?: string, position?: DropPosition) => {
    if (draggedTaskId) moveTask(draggedTaskId, directionId, periodId, anchorTaskId, position);
    setDraggedTaskId(null);
    setDropTarget(null);
    setDropInsertion(null);
  };

  const handleTouchStart = (event: ReactPointerEvent<HTMLElement>, task: Task) => {
    if (!canEdit || event.pointerType === "mouse" || (event.target as Element).closest("[data-task-menu-control], [data-inline-editor]")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setTouchDrag({
      taskId: task.id,
      x: event.clientX,
      y: event.clientY,
      label: getTaskLabels(task).join(" · "),
      title: task.title,
    });
  };

  const handleTouchMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (!touchDrag) return;
    event.preventDefault();
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const zone = element?.closest<HTMLElement>("[data-dropzone='true']");
    const targetDirectionId = zone?.dataset.directionId;
    const targetPeriodId = zone?.dataset.periodId;
    const targetPeriod = targetPeriodId ? board.periods.find((period) => period.id === targetPeriodId) : undefined;
    const acceptsDrop = Boolean(targetDirectionId && targetPeriodId && acceptsHistoricalDrop(touchDrag.taskId, targetPeriod));
    const card = element?.closest<HTMLElement>("[data-task-id]");
    const anchorTaskId = card?.dataset.taskId;
    const position: DropPosition | undefined = card
      ? event.clientY < card.getBoundingClientRect().top + card.getBoundingClientRect().height / 2 ? "before" : "after"
      : undefined;
    if (acceptsDrop && targetDirectionId && targetPeriodId && anchorTaskId !== touchDrag.taskId) {
      touchTargetRef.current = { directionId: targetDirectionId, periodId: targetPeriodId, anchorTaskId, position };
    } else {
      touchTargetRef.current = null;
    }
    const touchDropTarget = acceptsDrop && targetDirectionId && targetPeriodId ? `${targetDirectionId}:${targetPeriodId}` : null;
    const scrollContainer = event.currentTarget.closest<HTMLElement>(".board-scroll");
    if (scrollContainer) {
      const bounds = scrollContainer.getBoundingClientRect();
      if (event.clientX < bounds.left + 56) scrollContainer.scrollBy({ left: -18 });
      if (event.clientX > bounds.right - 56) scrollContainer.scrollBy({ left: 18 });
    }
    setTouchDrag((current) =>
      current
        ? { ...current, x: event.clientX, y: event.clientY, targetDirectionId: acceptsDrop ? targetDirectionId : undefined, targetPeriodId: acceptsDrop ? targetPeriodId : undefined }
        : null,
    );
    setDropTarget(touchDropTarget);
    setDropInsertion(acceptsDrop && anchorTaskId && anchorTaskId !== touchDrag.taskId && position ? { taskId: anchorTaskId, position } : null);
  };

  const handleTouchEnd = () => {
    const target = touchTargetRef.current;
    if (touchDrag && target) {
      moveTask(touchDrag.taskId, target.directionId, target.periodId, target.anchorTaskId, target.position);
    }
    touchTargetRef.current = null;
    setTouchDrag(null);
    setDropTarget(null);
    setDropInsertion(null);
  };

  const cancelTouchDrag = () => {
    touchTargetRef.current = null;
    setTouchDrag(null);
    setDropTarget(null);
    setDropInsertion(null);
  };

  const openNewTask = (directionId?: string, periodId?: string) => {
    if (!canEdit) return;
    const firstDirection =
      directionId ?? activeDirectionFilters[0] ?? board.directions[0]?.id;
    const firstPeriod = periodId ?? board.periods[0]?.id;
    if (!firstDirection || !firstPeriod) return;
    setTaskDraft({
      label: "",
      labels: ["", ""],
      title: "",
      link: "",
      note: "",
      scheduledDate: undefined,
      directionId: firstDirection,
      periodId: firstPeriod,
      inProgress: false,
      done: false,
    });
  };

  const openScheduledTask = (directionId: string, periodId: string, scheduledDate: string) => {
    if (!canEdit) return;
    setTaskDraft({
      label: "",
      labels: ["", ""],
      title: "",
      link: "",
      note: "",
      scheduledDate,
      directionId,
      periodId,
      inProgress: false,
      done: false,
    });
  };

  const saveTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !taskDraft) return;
    const title = taskDraft.title.trim();
    const rawLabels = taskDraftLabels.map((label) => label.trim()).filter(Boolean);
    const labels = Array.from(new Set(rawLabels));
    if (!title || !labels.length) {
      showToast("请填写非空的标签和标题");
      return;
    }
    if (labels.length !== rawLabels.length) {
      showToast("两个标签不能重复");
      return;
    }
    const link = normalizeTaskLink(taskDraft.link ?? "");
    if (link === null) {
      showToast("链接格式不正确");
      return;
    }
    const note = (taskDraft.note ?? "").trim();
    const scheduledDate = taskDraft.scheduledDate?.trim() || undefined;
    const parsedScheduledDate = scheduledDate ? parseScheduledDate(scheduledDate) : null;
    if (scheduledDate && !parsedScheduledDate) {
      showToast("执行日期格式不正确");
      return;
    }
    let periods = board.periods;
    let periodId = taskDraft.periodId;
    if (parsedScheduledDate && scheduledDate) {
      let matchedPeriod = findMonthPeriodForDate(periods, scheduledDate);
      if (!matchedPeriod) {
        periods = normalizeBoardPeriods(
          { ...board, periods },
          parsedScheduledDate.year,
          parsedScheduledDate.month,
        ).periods;
        matchedPeriod = findMonthPeriodForDate(periods, scheduledDate);
      }
      if (!matchedPeriod) {
        showToast("无法定位执行日期所在月份");
        return;
      }
      periodId = matchedPeriod.id;
    }
    const savedTask = {
      ...taskDraft,
      title,
      label: labels[0],
      labels,
      link,
      note,
      scheduledDate,
      periodId,
      inProgress: taskDraft.done ? false : Boolean(taskDraft.inProgress),
    };
    setBoard((current) => {
      if (taskDraft.id) {
        return {
          ...current,
          periods,
          tasks: current.tasks.map((task) =>
            task.id === taskDraft.id ? { ...savedTask, id: taskDraft.id! } : task,
          ),
        };
      }
      return {
        ...current,
        periods,
        tasks: [...current.tasks, { ...savedTask, id: createId("task") }],
      };
    });
    setTaskDraft(null);
    showToast(taskDraft.id ? "事项已更新" : "事项已添加");
  };

  const scheduleTask = (taskId: string, directionId: string, scheduledDate?: string) => {
    if (!canEdit) return;
    const parsed = scheduledDate ? parseScheduledDate(scheduledDate) : null;
    let periods = board.periods;
    let targetPeriod = selectedMonth;
    if (parsed && scheduledDate) {
      targetPeriod = findMonthPeriodForDate(periods, scheduledDate);
      if (!targetPeriod) {
        periods = normalizeBoardPeriods(
          { ...board, periods },
          parsed.year,
          parsed.month,
        ).periods;
        targetPeriod = findMonthPeriodForDate(periods, scheduledDate);
      }
    }
    if (!targetPeriod) return;
    setBoard((current) => ({
      ...current,
      periods,
      tasks: current.tasks.map((task) => task.id === taskId ? {
        ...task,
        directionId,
        periodId: targetPeriod!.id,
        scheduledDate,
      } : task),
    }));
  };

  const scheduledDateForWeekDrop = (week: CalendarWeek) => {
    if (!selectedMonth || !isMonthPeriod(selectedMonth)) return week.start;
    return week.dates.find((date) => {
      const parsed = parseScheduledDate(date);
      return parsed?.year === selectedMonth.year && parsed.month === selectedMonth.month;
    }) ?? week.start;
  };

  const deleteTask = (taskId: string) => {
    if (!canEdit) return;
    const task = board.tasks.find((item) => item.id === taskId);
    if (!task) return;
    offerUndo({ kind: "task", tasks: [{ task, index: board.tasks.findIndex((item) => item.id === taskId) }], message: `已删除“${task.title}”` });
    setBoard((current) => ({ ...current, tasks: current.tasks.filter((task) => task.id !== taskId) }));
    setTaskDraft(null);
    setOpenTaskMenuId(null);
  };

  const toggleTask = (taskId: string) => {
    if (!canEdit) return;
    const task = board.tasks.find((item) => item.id === taskId);
    if (!task) return;
    setBoard((current) => ({
      ...current,
      tasks: current.tasks.map((task) => (
        task.id === taskId ? { ...task, done: !task.done, inProgress: false } : task
      )),
    }));
    setOpenTaskMenuId(null);
    showToast(task.done ? "事项已标记为未完成" : "事项已标记为完成");
  };

  const toggleTaskInProgress = (taskId: string) => {
    if (!canEdit) return;
    const task = board.tasks.find((item) => item.id === taskId);
    if (!task) return;
    const nextInProgress = !task.inProgress;
    setBoard((current) => ({
      ...current,
      tasks: current.tasks.map((item) => (
        item.id === taskId
          ? { ...item, inProgress: nextInProgress, done: nextInProgress ? false : item.done }
          : item
      )),
    }));
    setOpenTaskMenuId(null);
    showToast(nextInProgress ? "事项已标记为进行中" : "事项已取消进行中");
  };

  const saveDirection = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !directionDraft || !directionDraft.name.trim()) {
      showToast("请填写方向名称");
      return;
    }
    const nextDirection = { ...directionDraft, name: directionDraft.name.trim(), description: directionDraft.description.trim() };
    setBoard((current) => {
      if (nextDirection.id) {
        return {
          ...current,
          directions: current.directions.map((direction) =>
            direction.id === nextDirection.id ? { ...nextDirection, id: nextDirection.id! } : direction,
          ),
        };
      }
      return {
        ...current,
        directions: [...current.directions, { ...nextDirection, id: createId("direction") }],
      };
    });
    setDirectionDraft(null);
    showToast(directionDraft.id ? "方向已更新" : "方向已添加");
  };

  const deleteDirection = (directionId: string) => {
    if (!canEdit) return;
    if (board.directions.length <= 1) {
      showToast("至少保留一个方向");
      return;
    }
    const direction = board.directions.find((item) => item.id === directionId);
    if (!direction) return;
    const deletedTasks = board.tasks.flatMap((task, index) => task.directionId === directionId ? [{ task, index }] : []);
    offerUndo({
      kind: "direction",
      direction,
      index: board.directions.findIndex((item) => item.id === directionId),
      tasks: deletedTasks,
      message: `已删除“${direction.name}”${deletedTasks.length ? `及 ${deletedTasks.length} 个事项` : ""}`,
    });
    setBoard((current) => ({
      ...current,
      directions: current.directions.filter((direction) => direction.id !== directionId),
      tasks: current.tasks.filter((task) => task.directionId !== directionId),
    }));
    setDirectionDraft(null);
  };

  const moveDirection = (directionId: string, offset: -1 | 1) => {
    if (!canEdit) return;
    setBoard((current) => {
      const currentIndex = current.directions.findIndex((direction) => direction.id === directionId);
      const nextIndex = currentIndex + offset;
      if (currentIndex < 0 || nextIndex < 0 || nextIndex >= current.directions.length) return current;
      const directions = [...current.directions];
      [directions[currentIndex], directions[nextIndex]] = [directions[nextIndex], directions[currentIndex]];
      return { ...current, directions };
    });
    showToast(offset < 0 ? "方向已上移" : "方向已下移");
  };

  const savePeriod = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !periodDraft || !periodDraft.name.trim()) {
      showToast("请填写列名");
      return;
    }
    const { insertBeforeId, insertAfterId, ...draftFields } = periodDraft;
    const protectedPeriod = periodDraft.id ? board.periods.find((period) => period.id === periodDraft.id) : undefined;
    const adjacentPeriodId = insertBeforeId ?? insertAfterId;
    const adjacentPeriod = adjacentPeriodId ? board.periods.find((period) => period.id === adjacentPeriodId) : undefined;
    if (protectedPeriod?.id === PLANNING_PERIOD_ID) {
      showToast("不能修改待规划列");
      return;
    }
    if (protectedPeriod && isMonthPeriod(protectedPeriod)) {
      showToast("不能修改系统月份列");
      return;
    }
    if (adjacentPeriod?.id === PLANNING_PERIOD_ID) {
      showToast("不能在待规划列旁插入自定义列");
      return;
    }
    if (adjacentPeriod && isMonthPeriod(adjacentPeriod)) {
      showToast("不能在系统月份列旁插入自定义列");
      return;
    }
    const nextPeriod = { ...draftFields, name: periodDraft.name.trim(), subtitle: periodDraft.subtitle.trim() };
    setBoard((current) => {
      if (nextPeriod.id) {
        return {
          ...current,
          periods: current.periods.map((period) =>
            period.id === nextPeriod.id ? { ...nextPeriod, id: nextPeriod.id! } : period,
          ),
        };
      }
      const newPeriod = { ...nextPeriod, id: createId("period") };
      const relativePeriodId = insertBeforeId ?? insertAfterId;
      if (!relativePeriodId) return { ...current, periods: [...current.periods, newPeriod] };
      const targetIndex = current.periods.findIndex((period) => period.id === relativePeriodId);
      if (targetIndex < 0) return { ...current, periods: [...current.periods, newPeriod] };
      const periods = [...current.periods];
      periods.splice(targetIndex + (insertAfterId ? 1 : 0), 0, newPeriod);
      return { ...current, periods };
    });
    setPeriodDraft(null);
    showToast(periodDraft.id ? "列已更新" : "列已添加");
  };

  const deletePeriod = (periodId: string) => {
    if (!canEdit) return;
    if (board.periods.length <= 1) {
      showToast("至少保留一列");
      return;
    }
    const period = board.periods.find((item) => item.id === periodId);
    if (!period) return;
    if (periodId === PLANNING_PERIOD_ID) {
      showToast("不能删除待规划列");
      return;
    }
    if (isMonthPeriod(period)) {
      showToast("不能删除系统月份列");
      return;
    }
    const deletedTasks = board.tasks.flatMap((task, index) => task.periodId === periodId ? [{ task, index }] : []);
    offerUndo({
      kind: "period",
      period,
      index: board.periods.findIndex((item) => item.id === periodId),
      tasks: deletedTasks,
      wasHidden: (board.hiddenPeriodIds ?? []).includes(periodId),
      message: `已删除“${period.subtitle || period.name}”${deletedTasks.length ? `及 ${deletedTasks.length} 个事项` : ""}`,
    });
    setBoard((current) => ({
      ...current,
      periods: current.periods.filter((period) => period.id !== periodId),
      tasks: current.tasks.filter((task) => task.periodId !== periodId),
      hiddenPeriodIds: (current.hiddenPeriodIds ?? []).filter((id) => id !== periodId),
    }));
    setPeriodDraft(null);
  };

  if (!hydrated) {
    return (
      <main className="app-shell app-loading" aria-busy="true">
        <header className="topbar">
          <div className="brand-block" aria-label="PlanWeave">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
            <span className="brand-name">PlanWeave</span>
          </div>
          <span className="save-state is-saving" aria-hidden="true"><i />正在连接</span>
        </header>
        <section className="board-loading" role="status" aria-live="polite">
          <span className="board-loading-indicator" aria-hidden="true" />
          <div><strong>正在载入本机看板</strong><p>读取完成后显示你的事项</p></div>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-block" aria-label="PlanWeave">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
          <span className="brand-name">PlanWeave</span>
        </div>
        <div className="topbar-filters" aria-label="看板筛选">
          <div className={`topbar-filter ${openFilterMenu === "direction" ? "is-open" : ""}`} data-filter-menu="direction">
            <span>方向</span>
            <button className="topbar-filter-trigger" type="button" aria-label="按方向筛选" aria-haspopup="true" aria-expanded={openFilterMenu === "direction"} onClick={() => setOpenFilterMenu((current) => current === "direction" ? null : "direction")}>
              {directionFilterSummary}
            </button>
            {openFilterMenu === "direction" ? <div className="filter-options" role="group" aria-label="选择方向">
              <button className="filter-all" type="button" onClick={() => setDirectionFilters([])}>全部方向</button>
              {board.directions.map((direction) => <label className="filter-option" key={direction.id}>
                <input type="checkbox" checked={activeDirectionFilters.includes(direction.id)} onChange={() => setDirectionFilters((current) => current.includes(direction.id) ? current.filter((id) => id !== direction.id) : [...current, direction.id])} />
                <span>{direction.name}</span>
              </label>)}
            </div> : null}
          </div>
          <div className={`topbar-filter ${openFilterMenu === "label" ? "is-open" : ""}`} data-filter-menu="label">
            <span>标签</span>
            <button className="topbar-filter-trigger" type="button" aria-label="按标签筛选" aria-haspopup="true" aria-expanded={openFilterMenu === "label"} onClick={() => setOpenFilterMenu((current) => current === "label" ? null : "label")}>
              {labelFilterSummary}
            </button>
            {openFilterMenu === "label" ? <div className="filter-options" role="group" aria-label="选择标签">
              <button className="filter-all" type="button" onClick={() => setLabelFilters([])}>全部标签</button>
              {labels.map((label) => <label className="filter-option" key={label}>
                <input type="checkbox" checked={activeLabelFilters.includes(label)} onChange={() => setLabelFilters((current) => current.includes(label) ? current.filter((item) => item !== label) : [...current, label])} />
                <span>{label}</span>
              </label>)}
            </div> : null}
          </div>
          <div className={`topbar-filter status-filter ${openFilterMenu === "status" ? "is-open" : ""}`} data-filter-menu="status">
            <span>状态</span>
            <button className="topbar-filter-trigger" type="button" aria-label="按状态筛选" aria-haspopup="true" aria-expanded={openFilterMenu === "status"} onClick={() => setOpenFilterMenu((current) => current === "status" ? null : "status")}>
              {statusFilterSummary}
            </button>
            {openFilterMenu === "status" ? <div className="filter-options status-filter-options" role="group" aria-label="选择状态">
              <button className="filter-all" type="button" onClick={() => setStatusFilters([])}>全部状态</button>
              {STATUS_OPTIONS.map((option) => <label className="filter-option" key={option.id}>
                <input type="checkbox" checked={activeStatusFilters.includes(option.id)} onChange={() => setStatusFilters((current) => current.includes(option.id) ? current.filter((status) => status !== option.id) : [...current, option.id])} />
                <span>{option.label}</span>
              </label>)}
            </div> : null}
          </div>
          {canEdit && (historicalYears.length > 0 || hiddenPeriods.length > 0) ? <div className={`topbar-filter hidden-period-filter ${openFilterMenu === "history-year" ? "is-open" : ""}`} data-filter-menu="history-year">
            <span>历史年份</span>
            <button className="topbar-filter-trigger" type="button" aria-label="管理历史年份" aria-haspopup="true" aria-expanded={openFilterMenu === "history-year"} onClick={() => setOpenFilterMenu((current) => current === "history-year" ? null : "history-year")}>
              {historicalYears.length} 年
            </button>
            {openFilterMenu === "history-year" ? <div className="filter-options hidden-period-options history-year-options" role="group" aria-label="管理历史年份">
              {historicalYears.map((year) => {
                const isVisible = (board.visibleHistoryYears ?? []).includes(year);
                return <button className="filter-option history-year-option" type="button" onClick={() => toggleHistoryYear(year)} key={year}>
                  <span>{year} 年</span><small>{isVisible ? "隐藏" : "展开"}</small>
                </button>;
              })}
              {hiddenPeriods.map((period) => <button className="filter-option hidden-period-option" type="button" onClick={() => restorePeriod(period.id)} key={period.id}>
                <span>{period.name}{period.subtitle ? ` ${period.subtitle}` : ""}</span><small>恢复</small>
              </button>)}
              {hiddenPeriods.length > 0 ? <button className="filter-all" type="button" onClick={restoreAllPeriods}>恢复全部自定义列</button> : null}
            </div> : null}
          </div> : null}
          {canEdit ? <button className="filter-clear add-custom-period" type="button" onClick={() => setPeriodDraft({ name: "", subtitle: "" })}>添加列</button> : null}
          <button className="filter-clear" type="button" onClick={resetBoardFilters} disabled={!activeFilterCount}>清除</button>
        </div>
        <div className="topbar-actions">
          <time className="system-clock" dateTime={now.toISOString()} aria-label="系统当前时间">
            {formatSystemTime(now)}
          </time>
          <label className="search-box">
            <span aria-hidden="true">⌕</span>
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索事项"
              aria-label="搜索事项"
            />
            <kbd>⌘ F</kbd>
          </label>
          <span className={`save-state is-${syncState}`} aria-live="polite"><i />{syncLabel}</span>
          <button className="avatar avatar-owner" type="button" aria-label="打开版本记录" onClick={openOwnerPanel}>PM</button>
        </div>
      </header>

      <nav className="board-view-switcher" aria-label="计划粒度">
        <button className={boardViewMode === "month" ? "is-active" : ""} type="button" onClick={showMonthOverview}>月度总览</button>
        <button className={boardViewMode === "week" ? "is-active" : ""} type="button" onClick={showWeekPlan} disabled={!selectedMonth}>周计划</button>
        <button className={boardViewMode === "day" ? "is-active" : ""} type="button" onClick={() => { if (selectedWeek) setBoardViewMode("day"); }} disabled={!selectedWeek}>每日清单</button>
        {selectedMonth && isMonthPeriod(selectedMonth) ? <span className="board-view-context">{selectedMonth.year}年{selectedMonth.month}月{boardViewMode === "day" && selectedWeek ? ` · ${formatWeekLabel(selectedWeek)}` : ""}</span> : null}
      </nav>

      {boardViewMode === "month" ? <section className="board-frame" aria-label="方向月度待办看板">
        <div className="board-scroll">
          <div className="board-grid board-header" style={boardGridStyle}>
            <div className="direction-header">
              <strong>方向</strong>
              <div className="direction-header-actions">
                <span>{visibleDirections.length.toString().padStart(2, "0")}</span>
                {canEdit ? <button
                  className="direction-add"
                  type="button"
                  title="添加方向"
                  aria-label="添加方向"
                  onClick={() => setDirectionDraft({ name: "", description: "", color: DIRECTION_COLORS[board.directions.length % DIRECTION_COLORS.length] })}
                >•••</button> : null}
              </div>
            </div>
            {visiblePeriods.map((period) => {
              const isIncompleteSummary = period.id === INCOMPLETE_COLUMN_ID && period.virtual === "incomplete";
              const isPlanningPeriod = period.id === PLANNING_PERIOD_ID;
              const periodTimeState = getPeriodTimeState(period, now);
              return (
              <div className={`period-header ${isIncompleteSummary ? "is-incomplete-summary" : ""} ${periodTimeState === "current" ? "is-current-month" : ""} ${openPeriodMenuId === period.id ? "is-menu-open" : ""}`} data-period-actions={period.id} key={period.id}>
                {!isPlanningPeriod && !isIncompleteSummary && !isMonthPeriod(period) && canEdit ? <button
                  className="period-menu"
                  type="button"
                  aria-label={`${period.subtitle || period.name}列操作`}
                  aria-haspopup="menu"
                  aria-expanded={openPeriodMenuId === period.id}
                  onClick={() => setOpenPeriodMenuId((current) => current === period.id ? null : period.id)}
                >•••</button> : null}
                {!isPlanningPeriod && !isIncompleteSummary && !isMonthPeriod(period) && canEdit && openPeriodMenuId === period.id ? <div className="period-action-menu" role="menu" aria-label={`${period.subtitle || period.name}列操作`}>
                  <button type="button" role="menuitem" onClick={() => { setOpenPeriodMenuId(null); setPeriodDraft(period); }}>编辑列</button>
                  <button type="button" role="menuitem" onClick={() => { setOpenPeriodMenuId(null); setPeriodDraft({ name: "", subtitle: "", insertBeforeId: period.id }); }}>添加左列</button>
                  <button type="button" role="menuitem" onClick={() => { setOpenPeriodMenuId(null); setPeriodDraft({ name: "", subtitle: "", insertAfterId: period.id }); }}>添加右列</button>
                  <button type="button" role="menuitem" onClick={() => hidePeriod(period.id)}>隐藏列</button>
                </div> : null}
                <button className="period-title" type="button" disabled={!isMonthPeriod(period)} onClick={() => openMonthSchedule(period)}>
                  <strong>{period.name}</strong>
                  <span>{isMonthPeriod(period) ? `${period.year}年 · ${period.subtitle}` : period.subtitle}</span>
                  {isIncompleteSummary ? <span className="period-summary-count">{historicalIncompleteTasks.length}</span> : null}
                  {periodTimeState === "current" ? <span className="period-current-badge">本月</span> : null}
                </button>
              </div>
              );
            })}
          </div>

          <div className="board-body" style={boardBodyStyle}>
            {visibleDirections.map((direction) => {
              const directionStyle = { "--direction-color": direction.color } as CSSProperties;
              return (
                <div className="board-grid board-row" style={{ ...boardGridStyle, ...directionStyle }} key={direction.id}>
                  <div className="direction-cell">
                    {canEdit ? <button className="direction-edit" type="button" aria-label={`编辑方向 ${direction.name}`} onClick={() => setDirectionDraft(direction)}>•••</button> : null}
                    <h2>{direction.name}</h2>
                    {direction.description ? <p className="direction-description">{direction.description}</p> : null}
                  </div>

                  {visiblePeriods.map((period) => {
                    const isIncompleteSummary = period.id === INCOMPLETE_COLUMN_ID && period.virtual === "incomplete";
                    const cellId = `${direction.id}:${period.id}`;
                    const cellTasks = isIncompleteSummary
                      ? historicalIncompleteTasks.filter((task) => task.directionId === direction.id)
                      : visibleTasks.filter((task) => task.directionId === direction.id && task.periodId === period.id);
                    const cellInteractionProps = isIncompleteSummary ? {} : {
                      "data-dropzone": "true",
                      "data-accepts-historical": canMoveHistoricalTaskToPeriod(period, currentYear, currentMonth) ? "true" : "false",
                      "data-direction-id": direction.id,
                      "data-period-id": period.id,
                      onDragOver: (event: ReactDragEvent<HTMLDivElement>) => {
                        if (!canEdit || !acceptsHistoricalDrop(draggedTaskId, period)) return;
                        event.preventDefault();
                        setDropTarget(cellId);
                        setDropInsertion(null);
                      },
                      onDrop: (event: ReactDragEvent<HTMLDivElement>) => { if (canEdit) { event.preventDefault(); handleDrop(direction.id, period.id); } },
                    };
                    return (
                      <div
                        className={`period-cell ${isIncompleteSummary ? "is-incomplete-summary" : ""} ${dropTarget === cellId ? "is-drop-target" : ""}`}
                        key={period.id}
                        {...cellInteractionProps}
                      >
                        {!isIncompleteSummary && canEdit ? <button
                          className="cell-add-target"
                          type="button"
                          aria-label={`在 ${direction.name} · ${period.subtitle || period.name}添加事项`}
                          onClick={() => openNewTask(direction.id, period.id)}
                        /> : null}
                        <div className="task-stack">
                          {cellTasks.map((task) => {
                            const taskLabels = getTaskLabels(task);
                            const originalPeriod = isIncompleteSummary ? board.periods.find((item) => item.id === task.periodId) : period;
                            const overdue = !isIncompleteSummary && isTaskOverdue(task, period, now);
                            return (
                              <article
                                className={`task-card ${task.done ? "is-done" : ""} ${task.inProgress && !task.done ? "is-in-progress" : ""} ${overdue ? "is-overdue" : ""} ${openTaskMenuId === task.id ? "is-menu-open" : ""} ${draggedTaskId === task.id ? "is-dragging" : ""} ${dropInsertion?.taskId === task.id ? `is-drop-${dropInsertion.position}` : ""}`}
                                key={task.id}
                                data-task-id={task.id}
                                data-task-actions={task.id}
                                draggable={canEdit && quickEdit?.taskId !== task.id}
                                aria-label={`${taskLabels.join("，")}，${task.title}${task.done ? "，已完成" : task.inProgress ? "，进行中" : "，待开始"}${overdue ? "，逾期" : ""}`}
                                onPointerDown={(event) => handleTouchStart(event, task)}
                                onPointerMove={handleTouchMove}
                                onPointerUp={handleTouchEnd}
                                onPointerCancel={cancelTouchDrag}
                                onDragStart={(event) => {
                                  if (!canEdit || quickEdit?.taskId === task.id) {
                                    event.preventDefault();
                                    return;
                                  }
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/plain", task.id);
                                  setDraggedTaskId(task.id);
                                }}
                                onDragOver={isIncompleteSummary ? undefined : (event) => {
                                  if (!canEdit || draggedTaskId === task.id || !acceptsHistoricalDrop(draggedTaskId, period)) return;
                                  event.preventDefault();
                                  event.stopPropagation();
                                  const bounds = event.currentTarget.getBoundingClientRect();
                                  const position: DropPosition = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
                                  setDropTarget(cellId);
                                  setDropInsertion({ taskId: task.id, position });
                                }}
                                onDrop={isIncompleteSummary ? undefined : (event) => {
                                  if (!canEdit || draggedTaskId === task.id || !acceptsHistoricalDrop(draggedTaskId, period)) return;
                                  event.preventDefault();
                                  event.stopPropagation();
                                  const bounds = event.currentTarget.getBoundingClientRect();
                                  const position: DropPosition = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
                                  handleDrop(direction.id, period.id, task.id, position);
                                }}
                                onDragEnd={() => { setDraggedTaskId(null); setDropTarget(null); setDropInsertion(null); }}
                              >
                                <div
                                  className="task-body"
                                  role={canEdit ? undefined : "button"}
                                  tabIndex={canEdit ? undefined : 0}
                                  onClick={() => { if (!canEdit) setViewingTask(task); }}
                                  onKeyDown={(event) => {
                                    if (!canEdit && (event.key === "Enter" || event.key === " ")) {
                                      event.preventDefault();
                                      setViewingTask(task);
                                    }
                                  }}
                                  aria-label={canEdit ? undefined : `查看 ${direction.name} · ${period.subtitle || period.name}的事项：${task.title}`}
                                >
                                  {task.inProgress && !task.done ? <Circle className="task-progress-dot" size={7} weight="fill" aria-hidden="true" /> : null}
                                  {overdue ? <span className="task-overdue-badge">逾期</span> : null}
                                  {isIncompleteSummary ? <span className="task-source-period">{formatPeriodSource(originalPeriod)}</span> : null}
                                  {task.scheduledDate ? <span className="schedule-date-badge">{formatScheduleLabel(task.scheduledDate)}</span> : null}
                                  {taskLabels.map((label, labelIndex) => (
                                    quickEdit?.taskId === task.id && quickEdit.field === "label" && quickEdit.labelIndex === labelIndex
                                      ? <input
                                        className="inline-label-input"
                                        data-inline-editor
                                        autoFocus
                                        maxLength={18}
                                        value={quickEdit.value}
                                        onChange={(event) => setQuickEdit({ ...quickEdit, value: event.target.value })}
                                        onKeyDown={handleQuickEditKeyDown}
                                        onBlur={(event) => { if (event.currentTarget.dataset.skipBlurCommit !== "true") commitQuickEdit(); }}
                                        onPointerDown={(event) => event.stopPropagation()}
                                        onFocus={(event) => event.currentTarget.select()}
                                        aria-label="编辑标签"
                                        key={`${task.id}-label-${labelIndex}`}
                                      />
                                      : canEdit
                                        ? <button
                                          className="task-label inline-label-trigger"
                                          style={{ "--label-color": labelColors.get(label) ?? LABEL_COLORS[0] } as CSSProperties}
                                          type="button"
                                          title="点击编辑标签"
                                          onClick={(event) => startQuickEdit(event, task, "label", labelIndex)}
                                          key={`${task.id}-label-${labelIndex}`}
                                        >{label}</button>
                                        : <span className="task-label" style={{ "--label-color": labelColors.get(label) ?? LABEL_COLORS[0] } as CSSProperties} key={`${task.id}-label-${labelIndex}`}>{label}</span>
                                  ))}
                                  {quickEdit?.taskId === task.id && quickEdit.field === "title"
                                    ? <input
                                      className="inline-title-input"
                                      data-inline-editor
                                      autoFocus
                                      maxLength={80}
                                      value={quickEdit.value}
                                      onChange={(event) => setQuickEdit({ ...quickEdit, value: event.target.value })}
                                      onKeyDown={handleQuickEditKeyDown}
                                      onBlur={(event) => { if (event.currentTarget.dataset.skipBlurCommit !== "true") commitQuickEdit(); }}
                                      onPointerDown={(event) => event.stopPropagation()}
                                      onFocus={(event) => event.currentTarget.select()}
                                      aria-label="编辑标题"
                                    />
                                    : <span className="task-title" title={canEdit ? "双击编辑标题" : undefined} onDoubleClick={(event) => startQuickEdit(event, task, "title")}>{task.title}</span>}
                                </div>
                                {canEdit ? <div className="task-actions" data-task-menu-control>
                                  <button
                                    className="task-menu"
                                    type="button"
                                    draggable={false}
                                    aria-label={`${task.title}事项操作`}
                                    aria-haspopup="menu"
                                    aria-expanded={openTaskMenuId === task.id}
                                    onClick={() => setOpenTaskMenuId((current) => current === task.id ? null : task.id)}
                                  >•••</button>
                                  {openTaskMenuId === task.id ? <div className="task-action-menu" role="menu" aria-label={`${task.title}事项操作`}>
                                    <button type="button" role="menuitem" onClick={() => { setOpenTaskMenuId(null); setTaskDraft(task); }}>编辑</button>
                                    {task.link ? <button type="button" role="menuitem" onClick={() => { setOpenTaskMenuId(null); openTaskLink(task); }}>打开链接</button> : null}
                                    <button type="button" role="menuitem" onClick={() => toggleTaskInProgress(task.id)}>{task.inProgress && !task.done ? "取消进行中" : "标记为进行中"}</button>
                                    <button type="button" role="menuitem" onClick={() => toggleTask(task.id)}>{task.done ? "标记为未完成" : "标记为完成"}</button>
                                    <button className="is-danger" type="button" role="menuitem" onClick={() => deleteTask(task.id)}>删除</button>
                                  </div> : null}
                                </div> : task.done ? <span className="done-button is-static" aria-label="已完成">✓</span> : null}
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </section> : null}

      {boardViewMode === "week" && selectedMonth && isMonthPeriod(selectedMonth) ? <section className="board-frame schedule-board-frame" aria-label="方向周计划看板">
        <div className="board-scroll">
          <div className="board-grid board-header schedule-grid" style={scheduleGridStyle}>
            <div className="direction-header"><strong>方向</strong><span>{visibleDirections.length.toString().padStart(2, "0")}</span></div>
            <div className="period-header schedule-period-header"><div className="period-title"><strong>月内待排期</strong><span>{selectedMonth.year}年{selectedMonth.month}月</span></div></div>
            {selectedMonthWeeks.map((week, index) => <button className={`period-header schedule-period-header ${week.dates.includes(formatScheduledDate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() })) ? "is-current-month" : ""}`} type="button" onClick={() => openWeekSchedule(week)} key={week.id}>
              <div className="period-title"><strong>第 {index + 1} 周</strong><span>{formatWeekLabel(week)}</span></div>
            </button>)}
          </div>
          <div className="board-body" style={boardBodyStyle}>
            {visibleDirections.map((direction) => <div className="board-grid board-row schedule-grid" style={{ ...scheduleGridStyle, "--direction-color": direction.color } as CSSProperties} key={direction.id}>
              <div className="direction-cell"><h2>{direction.name}</h2>{direction.description ? <p className="direction-description">{direction.description}</p> : null}</div>
              <ScheduleCell direction={direction} tasks={visibleTasks.filter((task) => task.directionId === direction.id && task.periodId === selectedMonth.id && !task.scheduledDate)} canEdit={canEdit} onAdd={() => openNewTask(direction.id, selectedMonth.id)} onDropTask={(taskId) => scheduleTask(taskId, direction.id)} onEdit={setTaskDraft} onView={setViewingTask} />
              {selectedMonthWeeks.map((week) => <ScheduleCell direction={direction} tasks={visibleTasks.filter((task) => task.directionId === direction.id && Boolean(task.scheduledDate && week.dates.includes(task.scheduledDate)))} canEdit={canEdit} onAdd={() => openScheduledTask(direction.id, selectedMonth.id, scheduledDateForWeekDrop(week))} onDropTask={(taskId) => scheduleTask(taskId, direction.id, scheduledDateForWeekDrop(week))} onEdit={setTaskDraft} onView={setViewingTask} key={week.id} />)}
            </div>)}
          </div>
        </div>
      </section> : null}

      {boardViewMode === "day" && selectedWeek ? <section className="board-frame schedule-board-frame" aria-label="方向每日清单看板">
        <div className="board-scroll">
          <div className="board-grid board-header schedule-grid" style={scheduleGridStyle}>
            <div className="direction-header"><strong>方向</strong><span>{visibleDirections.length.toString().padStart(2, "0")}</span></div>
            {selectedWeek.dates.map((date, index) => { const parsed = parseScheduledDate(date)!; const isToday = date === formatScheduledDate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }); return <div className={`period-header schedule-period-header ${isToday ? "is-current-month" : ""}`} key={date}><div className="period-title"><strong>{["周一", "周二", "周三", "周四", "周五", "周六", "周日"][index]}</strong><span>{parsed.month}月{parsed.day}日</span>{isToday ? <span className="period-current-badge">今天</span> : null}</div></div>; })}
          </div>
          <div className="board-body" style={boardBodyStyle}>
            {visibleDirections.map((direction) => <div className="board-grid board-row schedule-grid" style={{ ...scheduleGridStyle, "--direction-color": direction.color } as CSSProperties} key={direction.id}>
              <div className="direction-cell"><h2>{direction.name}</h2>{direction.description ? <p className="direction-description">{direction.description}</p> : null}</div>
              {selectedWeek.dates.map((date) => { const targetPeriod = findMonthPeriodForDate(board.periods, date); return <ScheduleCell direction={direction} tasks={visibleTasks.filter((task) => task.directionId === direction.id && task.scheduledDate === date)} canEdit={canEdit} onAdd={() => { if (targetPeriod) openScheduledTask(direction.id, targetPeriod.id, date); }} onDropTask={(taskId) => scheduleTask(taskId, direction.id, date)} onEdit={setTaskDraft} onView={setViewingTask} key={date} />; })}
            </div>)}
          </div>
        </div>
      </section> : null}

      {setupPending ? (
        <Modal title="初始化本机看板" eyebrow="Local" onClose={() => {}} dismissible={false}>
          <div className="sync-setup">
            <p>本机看板还是空的，请选择当前内容作为初始版本。</p>
            <div className="sync-setup-note">
              {hasLocalSeed ? "已检测到这台电脑保存的看板，将继续使用它。" : "这台电脑没有本地修改，将使用当前展示的计划看板。"}
            </div>
            <button className="button button-primary" type="button" onClick={() => { void initializeSync(); }} disabled={syncState === "saving"}>
              {syncState === "saving" ? "正在保存" : "保存当前看板"}
            </button>
          </div>
        </Modal>
      ) : null}

      {ownerPanelOpen ? (
        <Modal title="看板设置" panelClassName="owner-panel-modal" onClose={closeOwnerPanel}>
          <div className="owner-panel">
            <section className="owner-panel-section" aria-labelledby="history-title">
              <div className="owner-section-heading">
                <div><h3 id="history-title">版本记录</h3><p>先选择版本查看相对当前看板的完整变化，确认后再恢复。</p></div>
                <button className="text-button" type="button" onClick={() => { void loadHistory(); }} disabled={historyState === "loading" || historyState === "restoring"}>刷新</button>
              </div>
              {historyState === "loading" ? <p className="owner-panel-status">正在读取版本记录…</p> : null}
              {historyState === "error" ? <p className="owner-panel-status is-error">版本记录暂时不可用，请稍后重试。</p> : null}
              {(historyState === "ready" || historyState === "restoring") && versions.length === 0 ? <p className="owner-panel-status">保存下一次修改后，这里会出现版本记录。</p> : null}
              {versions.length > 0 ? <div className="version-workspace">
                <div className="version-list" role="list" aria-label="选择要查看的版本">
                  {versions.map((version) => {
                    const isCurrent = version.revision === historyRevision;
                    const isSelected = selectedVersion?.revision === version.revision;
                    return <button
                      className={`version-row ${isSelected ? "is-selected" : ""}`}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => { void previewVersion(version); }}
                      disabled={historyState === "restoring"}
                      key={version.revision}
                    >
                      <span className="version-row-copy"><strong>版本 {version.revision}</strong><small>{formatVersionTime(version.createdAt)}</small></span>
                      <span className={isCurrent ? "current-version" : "version-view-label"}>{isCurrent ? "当前" : isSelected ? "查看中" : "查看变更"}</span>
                    </button>;
                  })}
                </div>
                <div className="version-preview" aria-live="polite">
                  {versionPreviewState === "idle" ? <div className="version-preview-empty"><strong>选择一个版本</strong><p>这里会列出恢复后将新增、还原或移除的内容。</p></div> : null}
                  {versionPreviewState === "loading" ? <div className="version-preview-empty"><strong>正在整理版本差异…</strong><p>当前看板不会发生变化。</p></div> : null}
                  {versionPreviewState === "error" ? <div className="version-preview-empty is-error"><strong>暂时无法读取这个版本</strong><p>请刷新版本记录后重试。</p></div> : null}
                  {versionPreviewState === "ready" && selectedVersion && versionDiff ? <div className="version-preview-content">
                    <div className="version-compare-heading">
                      <div><span>版本 {selectedVersion.revision}</span><strong>{formatVersionTime(selectedVersion.createdAt)}</strong></div>
                      <small>{selectedVersion.revision === historyRevision ? "当前版本" : `对比当前版本 ${historyRevision}`}</small>
                    </div>
                    <div className="version-metrics" aria-label="版本内容数量对比">
                      {versionDiff.metrics.map((metric) => <div key={metric.label}><span>{metric.label}</span><strong>{metric.current}{metric.current !== metric.target ? ` → ${metric.target}` : ""}</strong></div>)}
                    </div>
                    {versionDiff.total > 0 ? <>
                      <div className="version-change-summary">
                        <span className="is-restore">恢复 {versionDiff.counts.restore}</span>
                        <span className="is-update">还原 {versionDiff.counts.update}</span>
                        <span className="is-remove">移除 {versionDiff.counts.remove}</span>
                      </div>
                      <div className="version-change-groups">
                        {versionDiff.groups.map((group) => <section className="version-change-group" aria-labelledby={`change-group-${group.id}`} key={group.id}>
                          <h4 id={`change-group-${group.id}`}>{group.label}<span>{group.changes.length}</span></h4>
                          <div>
                            {group.changes.map((change, index) => <article className={`version-change is-${change.kind}`} key={`${change.title}-${index}`}>
                              <span>{VERSION_CHANGE_LABELS[change.kind]}</span>
                              <div><strong>{change.title}</strong><p>{change.detail}</p></div>
                            </article>)}
                          </div>
                        </section>)}
                      </div>
                    </> : <div className="version-no-changes"><strong>内容一致</strong><p>这个快照与当前看板没有可见差异，不需要恢复。</p></div>}
                    {selectedVersion.revision !== historyRevision && versionDiff.total > 0 ? <div className="version-restore-area">
                      {pendingRestoreRevision === selectedVersion.revision ? <div className="restore-confirmation">
                        <div><strong>确认恢复到版本 {selectedVersion.revision}？</strong><p>当前看板会先保留在版本记录中，恢复结果将保存为一个新版本。</p></div>
                        <div><button className="button button-quiet" type="button" onClick={() => setPendingRestoreRevision(null)} disabled={historyState === "restoring"}>取消</button><button className="button button-danger" type="button" onClick={() => { void restoreVersion(selectedVersion.revision); }} disabled={historyState === "restoring"}>{historyState === "restoring" ? "正在恢复" : "确认恢复"}</button></div>
                      </div> : <div className="restore-entry"><p>{syncState === "saving" ? "请等待当前修改保存后再恢复。" : "请先核对上方变更；恢复操作不会删除当前版本记录。"}</p><button className="button button-primary" type="button" onClick={() => setPendingRestoreRevision(selectedVersion.revision)} disabled={syncState === "saving" || historyState === "restoring"}>恢复到此版本</button></div>}
                    </div> : null}
                  </div> : null}
                </div>
              </div> : null}
            </section>
          </div>
        </Modal>
      ) : null}

      {taskDraft ? (
        <Modal title={taskDraft.id ? "编辑事项" : "添加事项"} onClose={() => setTaskDraft(null)}>
          <form className="editor-form task-editor-form" onSubmit={saveTask}>
            <div className="task-editor-fields">
              <div className="form-grid label-grid">
                <label><span>标签 1</span><input autoFocus maxLength={18} value={taskDraftLabels[0]} onChange={(event) => updateTaskDraftLabel(0, event.target.value)} placeholder="例如：核心体验" required /></label>
                <label><span>标签 2（可选）</span><input maxLength={18} value={taskDraftLabels[1]} onChange={(event) => updateTaskDraftLabel(1, event.target.value)} placeholder="例如：增长" /></label>
              </div>
              <label><span>标题</span><input maxLength={80} value={taskDraft.title} onChange={(event) => setTaskDraft({ ...taskDraft, title: event.target.value })} placeholder="这件事要做什么？" required /></label>
              <label><span>执行日期（可选）</span><input type="date" value={taskDraft.scheduledDate ?? ""} onChange={(event) => setTaskDraft({ ...taskDraft, scheduledDate: event.target.value || undefined })} /></label>
              <label><span>链接（可选）</span><input inputMode="url" maxLength={500} value={taskDraft.link ?? ""} onChange={(event) => setTaskDraft({ ...taskDraft, link: event.target.value })} placeholder="https://example.com 或直接粘贴网址" /></label>
              <div className="note-field">
                <div className="note-field-heading">
                  <span>备注（支持 Markdown）</span>
                  <div className="note-toolbar" aria-label="备注格式">
                    <button className={activeNoteFormats.has("paragraph") ? "is-active" : ""} aria-pressed={activeNoteFormats.has("paragraph")} type="button" onClick={() => applyNoteFormat("paragraph")}>新段落</button>
                    <button className={activeNoteFormats.has("bold") ? "is-active" : ""} aria-pressed={activeNoteFormats.has("bold")} type="button" title="⌘ B" onClick={() => applyNoteFormat("bold")}>加粗</button>
                    <button className={activeNoteFormats.has("bullet") ? "is-active" : ""} aria-pressed={activeNoteFormats.has("bullet")} type="button" title="Tab / ⇧ Tab 调整层级" onClick={() => applyNoteFormat("bullet")}>列表</button>
                    <button className={activeNoteFormats.has("link") ? "is-active" : ""} aria-pressed={activeNoteFormats.has("link")} type="button" title="⌘ K" onClick={() => applyNoteFormat("link")}>链接</button>
                    <button className={activeNoteFormats.has("code") ? "is-active" : ""} aria-pressed={activeNoteFormats.has("code")} type="button" onClick={() => applyNoteFormat("code")}>代码</button>
                    <button className={activeNoteFormats.has("highlight") ? "is-active" : ""} aria-pressed={activeNoteFormats.has("highlight")} type="button" onClick={() => applyNoteFormat("highlight")}>高亮选中</button>
                  </div>
                </div>
                <textarea
                  ref={noteEditorRef}
                  maxLength={5000}
                  value={taskDraft.note ?? ""}
                  onChange={(event) => { setTaskDraft({ ...taskDraft, note: event.target.value }); updateNoteSelection(event.currentTarget); }}
                  onSelect={(event) => updateNoteSelection(event.currentTarget)}
                  onKeyUp={(event) => updateNoteSelection(event.currentTarget)}
                  onClick={(event) => updateNoteSelection(event.currentTarget)}
                  onKeyDown={continueMarkdownLine}
                  onPaste={handleNotePaste}
                  placeholder="支持 Markdown；Enter 续写列表，Tab 调整层级，⌘ Enter 保存。"
                  rows={8}
                />
              </div>
            </div>
            <div className="modal-actions task-editor-actions">
              <div><button className="button button-quiet" type="button" onClick={() => setTaskDraft(null)}>取消</button><button className="button button-primary" type="submit">保存</button></div>
            </div>
          </form>
        </Modal>
      ) : null}

      {viewingTask ? (
        <Modal title="事项详情" eyebrow="Card" onClose={() => setViewingTask(null)}>
          <div className="task-detail">
            {viewingTask.scheduledDate ? <p className="task-detail-schedule">执行日期：{formatScheduleLabel(viewingTask.scheduledDate)}</p> : null}
            <div className="task-detail-labels">
              {getTaskLabels(viewingTask).map((label) => (
                <span className="task-label" style={{ "--label-color": labelColors.get(label) ?? LABEL_COLORS[0] } as CSSProperties} key={label}>{label}</span>
              ))}
            </div>
            <h3>{viewingTask.title}</h3>
            {viewingTask.note?.trim() ? <MarkdownNote note={viewingTask.note} /> : <p className="task-detail-empty">暂无备注</p>}
            {normalizeTaskLink(viewingTask.link ?? "") ? <a className="task-detail-link" href={normalizeTaskLink(viewingTask.link ?? "") || undefined} target="_blank" rel="noopener noreferrer">打开链接</a> : null}
          </div>
        </Modal>
      ) : null}

      {directionDraft ? (
        <Modal title={directionDraft.id ? "编辑方向" : "添加方向"} eyebrow="Direction" onClose={() => setDirectionDraft(null)}>
          <form className="editor-form" onSubmit={saveDirection}>
            <label><span>方向名称</span><input autoFocus maxLength={20} value={directionDraft.name} onChange={(event) => setDirectionDraft({ ...directionDraft, name: event.target.value })} placeholder="例如：用户触达" required /></label>
            <label><span>目标说明</span><textarea maxLength={80} value={directionDraft.description} onChange={(event) => setDirectionDraft({ ...directionDraft, description: event.target.value })} placeholder="这个方向想解决什么问题？" rows={3} /></label>
            <fieldset className="color-field"><legend>方向颜色</legend><div>{DIRECTION_COLORS.map((color) => <button className={directionDraft.color === color ? "is-selected" : ""} style={{ background: color }} type="button" aria-label={`选择${COLOR_NAMES[color]}`} aria-pressed={directionDraft.color === color} onClick={() => setDirectionDraft({ ...directionDraft, color })} key={color} />)}</div></fieldset>
            <div className="modal-actions">
              {directionDraft.id ? <div className="direction-order-actions">
                <button className="button button-quiet" type="button" disabled={board.directions[0]?.id === directionDraft.id} onClick={() => moveDirection(directionDraft.id!, -1)}>上移</button>
                <button className="button button-quiet" type="button" disabled={board.directions[board.directions.length - 1]?.id === directionDraft.id} onClick={() => moveDirection(directionDraft.id!, 1)}>下移</button>
                <button className="button button-danger" type="button" onClick={() => deleteDirection(directionDraft.id!)}>删除方向</button>
              </div> : <span />}
              <div><button className="button button-quiet" type="button" onClick={() => setDirectionDraft(null)}>取消</button><button className="button button-primary" type="submit">保存方向</button></div>
            </div>
          </form>
        </Modal>
      ) : null}

      {periodDraft ? (
        <Modal title={periodDraft.id ? "编辑列" : periodDraft.insertBeforeId ? "在左侧添加列" : periodDraft.insertAfterId ? "在右侧添加列" : "添加列"} eyebrow="Column" onClose={() => setPeriodDraft(null)}>
          <form className="editor-form" onSubmit={savePeriod}>
            <div className="form-grid">
              <label><span>列名</span><input autoFocus maxLength={12} value={periodDraft.name} onChange={(event) => setPeriodDraft({ ...periodDraft, name: event.target.value })} placeholder="例如：11" required /></label>
              <label><span>补充说明</span><input maxLength={20} value={periodDraft.subtitle} onChange={(event) => setPeriodDraft({ ...periodDraft, subtitle: event.target.value })} placeholder="例如：十一月" /></label>
            </div>
            <p className="form-hint">列不限于月份，也可以命名为季度、阶段或自定义周期。</p>
            <div className="modal-actions">
              {periodDraft.id ? <button className="button button-danger" type="button" onClick={() => deletePeriod(periodDraft.id!)}>删除列</button> : <span />}
              <div><button className="button button-quiet" type="button" onClick={() => setPeriodDraft(null)}>取消</button><button className="button button-primary" type="submit">保存列</button></div>
            </div>
          </form>
        </Modal>
      ) : null}

      {touchDrag ? (
        <div className="touch-drag-preview" style={{ transform: `translate3d(${touchDrag.x + 14}px, ${touchDrag.y + 14}px, 0)` }} aria-hidden="true">
          <span>{touchDrag.label}</span>{touchDrag.title}
        </div>
      ) : null}

      {undoSnapshot ? <div className="undo-toast" role="status" aria-live="polite"><span>{undoSnapshot.message}</span><button type="button" onClick={undoLastDeletion}>撤销</button></div> : null}
      <div className={`toast ${toast ? "is-visible" : ""} ${undoSnapshot ? "has-undo" : ""}`} role="status" aria-live="polite">{toast}</div>
    </main>
  );
}

function Modal({ title, eyebrow, onClose, children, dismissible = true, panelClassName = "" }: { title: string; eyebrow?: string; onClose: () => void; children: React.ReactNode; dismissible?: boolean; panelClassName?: string }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const firstField = panelRef.current?.querySelector<HTMLElement>("input:not([type='hidden']), textarea, select, button:not([disabled])");
    firstField?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  const keepFocusInside = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && dismissible) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;
    const focusable = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])",
      ),
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (dismissible && event.target === event.currentTarget) onClose(); }}>
      <div className={`modal-panel ${panelClassName}`.trim()} role="dialog" aria-modal="true" aria-labelledby="modal-title" tabIndex={-1} ref={panelRef} onKeyDown={keepFocusInside}>
        <header><div>{eyebrow ? <p>{eyebrow}</p> : null}<h2 id="modal-title">{title}</h2></div>{dismissible ? <button type="button" onClick={onClose} aria-label="关闭">×</button> : null}</header>
        {children}
      </div>
    </div>
  );
}
