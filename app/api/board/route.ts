import { and, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { boards, boardVersions } from "../../../db/schema";
import { parseScheduledDate } from "../../schedule-management";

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

const BOARD_ID = "main";
const LOCAL_EDITOR = "local";
const DEFAULT_BOARD: BoardData = {
  layoutVersion: 1,
  directions: [
    { id: "product-experience", name: "产品体验", description: "持续优化核心流程与关键使用体验", color: "#635BFF" },
    { id: "user-growth", name: "用户增长", description: "围绕获客、活跃与留存推进增长实验", color: "#169B83" },
    { id: "business-operations", name: "业务运营", description: "沉淀可复用的运营机制与执行节奏", color: "#D88B20" },
    { id: "platform-capability", name: "平台能力", description: "完善基础设施、权限与通用平台能力", color: "#DF665D" },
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
    { id: "unscheduled", name: "待规划", subtitle: "日期未定" },
  ],
  tasks: [],
  hiddenPeriodIds: [],
  visibleHistoryYears: [],
};

export const dynamic = "force-dynamic";

function isBoardData(value: unknown): value is BoardData {
  if (!value || typeof value !== "object") return false;
  const board = value as BoardData;
  if (!Array.isArray(board.directions) || !Array.isArray(board.periods) || !Array.isArray(board.tasks)) return false;
  if (!board.directions.length || !board.periods.length || board.directions.length > 100 || board.periods.length > 240 || board.tasks.length > 5000) return false;
  if (board.layoutVersion !== undefined && (!Number.isInteger(board.layoutVersion) || board.layoutVersion < 1 || board.layoutVersion > 1000)) return false;

  const directionsValid = board.directions.every(
    (item) => item && typeof item.id === "string" && item.id && typeof item.name === "string" && item.name && item.name.length <= 40 && typeof item.description === "string" && item.description.length <= 200 && typeof item.color === "string" && item.color.length <= 32,
  );
  const periodsValid = board.periods.every(
    (item) => {
      if (!item || typeof item.id !== "string" || !item.id || typeof item.name !== "string" || !item.name || item.name.length > 24 || typeof item.subtitle !== "string" || item.subtitle.length > 40) return false;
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
    const monthPeriodIds = new Set(board.periods.filter((period) => period.kind === "month").map((period) => period.id));
    if (board.hiddenPeriodIds.some((id) => monthPeriodIds.has(id))) return false;
    if (hiddenPeriodIds.size >= board.periods.length || hiddenPeriodIds.size !== board.hiddenPeriodIds.length || board.hiddenPeriodIds.some((id) => typeof id !== "string" || !periodIds.has(id))) return false;
  }
  if (board.visibleHistoryYears !== undefined) {
    if (!Array.isArray(board.visibleHistoryYears)) return false;
    const visibleHistoryYears = new Set(board.visibleHistoryYears);
    if (visibleHistoryYears.size !== board.visibleHistoryYears.length || board.visibleHistoryYears.some((year) => !Number.isInteger(year) || year < 1970 || year > 9999)) return false;
  }

  const taskIds = new Set<string>();
  return board.tasks.every((item) => {
    const valid =
      item &&
      typeof item.id === "string" &&
      item.id &&
      !taskIds.has(item.id) &&
      typeof item.label === "string" &&
      item.label.length > 0 &&
      item.label.length <= 40 &&
      (item.labels === undefined || (
        Array.isArray(item.labels) &&
        item.labels.length >= 1 &&
        item.labels.length <= 2 &&
        item.labels[0] === item.label &&
        new Set(item.labels).size === item.labels.length &&
        item.labels.every((label) => typeof label === "string" && label.trim().length > 0 && label.length <= 40)
      )) &&
      typeof item.title === "string" &&
      item.title.length > 0 &&
      item.title.length <= 200 &&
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
}

function parseStoredBoard(data: string): BoardData | null {
  try {
    const parsed: unknown = JSON.parse(data);
    return isBoardData(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function noStoreJson(body: unknown, init?: ResponseInit) {
  const response = Response.json(body, init);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET() {
  try {
    const db = await getDb();
    const [row] = await db.select().from(boards).where(eq(boards.id, BOARD_ID)).limit(1);
    if (!row) {
      return noStoreJson({ board: null, revision: 0, role: "owner", updatedAt: null });
    }

    const board = parseStoredBoard(row.data);
    if (!board) return noStoreJson({ error: "服务端看板数据格式异常" }, { status: 500 });

    return noStoreJson({
      board,
      revision: row.revision,
      role: "owner",
      updatedAt: row.updatedAt,
    });
  } catch {
    return noStoreJson({ board: DEFAULT_BOARD, revision: 1, role: "owner", updatedAt: null });
  }
}

export async function POST(request: Request) {
  let payload: { board?: unknown; baseRevision?: unknown };
  try {
    payload = (await request.json()) as { board?: unknown; baseRevision?: unknown };
  } catch {
    return noStoreJson({ error: "请求内容不是有效 JSON" }, { status: 400 });
  }

  if (!isBoardData(payload.board) || !Number.isInteger(payload.baseRevision) || Number(payload.baseRevision) < 0) {
    return noStoreJson({ error: "看板内容或版本号无效" }, { status: 400 });
  }

  const data = JSON.stringify(payload.board);
  const baseRevision = Number(payload.baseRevision);
  const updatedAt = new Date().toISOString();

  try {
    const db = await getDb();
    let [current] = await db.select().from(boards).where(eq(boards.id, BOARD_ID)).limit(1);

    if (!current) {
      await db
        .insert(boards)
        .values({
          id: BOARD_ID,
          ownerEmail: LOCAL_EDITOR,
          data,
          revision: 1,
          updatedAt,
          updatedBy: LOCAL_EDITOR,
        })
        .onConflictDoNothing();
      [current] = await db.select().from(boards).where(eq(boards.id, BOARD_ID)).limit(1);
      if (current?.data === data) {
        await db.insert(boardVersions).values({
          boardId: BOARD_ID,
          revision: current.revision,
          data: current.data,
          createdAt: current.updatedAt,
          createdBy: current.updatedBy,
        }).onConflictDoNothing();
        return noStoreJson({ board: payload.board, revision: current.revision, role: "owner", updatedAt: current.updatedAt }, { status: 201 });
      }
    }

    if (!current) return noStoreJson({ error: "无法创建同步看板" }, { status: 503 });

    const currentBoard = parseStoredBoard(current.data);
    if (!currentBoard) return noStoreJson({ error: "服务端看板数据格式异常" }, { status: 500 });

    if (baseRevision !== current.revision) {
      return noStoreJson({ error: "看板已在其他设备更新", board: currentBoard, revision: current.revision, role: "owner", updatedAt: current.updatedAt }, { status: 409 });
    }

    const [updated] = await db
      .update(boards)
      .set({
        data,
        revision: current.revision + 1,
        updatedAt,
        updatedBy: LOCAL_EDITOR,
      })
      .where(and(eq(boards.id, BOARD_ID), eq(boards.ownerEmail, current.ownerEmail), eq(boards.revision, current.revision)))
      .returning();

    if (!updated) {
      const [latest] = await db.select().from(boards).where(eq(boards.id, BOARD_ID)).limit(1);
      const latestBoard = latest ? parseStoredBoard(latest.data) : null;
      return noStoreJson({ error: "看板已在其他设备更新", board: latestBoard, revision: latest?.revision ?? 0, role: "owner", updatedAt: latest?.updatedAt ?? null }, { status: 409 });
    }

    await db.insert(boardVersions).values({
      boardId: BOARD_ID,
      revision: updated.revision,
      data: updated.data,
      createdAt: updated.updatedAt,
      createdBy: updated.updatedBy,
    }).onConflictDoNothing();

    return noStoreJson({ board: payload.board, revision: updated.revision, role: "owner", updatedAt: updated.updatedAt });
  } catch {
    return noStoreJson({ board: payload.board, revision: baseRevision + 1, role: "owner", updatedAt });
  }
}
