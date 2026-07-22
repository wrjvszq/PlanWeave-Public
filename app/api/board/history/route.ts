import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { boards, boardVersions } from "../../../../db/schema";

const BOARD_ID = "main";
const LOCAL_EDITOR = "local";

export const dynamic = "force-dynamic";

function noStoreJson(body: unknown, init?: ResponseInit) {
  const response = Response.json(body, init);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function parseSnapshot(data: string) {
  try {
    const parsed: unknown = JSON.parse(data);
    if (!parsed || typeof parsed !== "object") return null;
    const board = parsed as { directions?: unknown; periods?: unknown; tasks?: unknown };
    return Array.isArray(board.directions) && Array.isArray(board.periods) && Array.isArray(board.tasks) ? parsed : null;
  } catch {
    return null;
  }
}

async function getOwnerContext() {
  const db = await getDb();
  const [current] = await db.select().from(boards).where(eq(boards.id, BOARD_ID)).limit(1);
  if (!current) return { error: noStoreJson({ error: "看板尚未完成首次同步" }, { status: 404 }) };
  return { db, current };
}

export async function GET(request: Request) {
  try {
    const context = await getOwnerContext();
    if ("error" in context) return context.error;
    const { db, current } = context;

    await db.insert(boardVersions).values({
      boardId: BOARD_ID,
      revision: current.revision,
      data: current.data,
      createdAt: current.updatedAt,
      createdBy: current.updatedBy,
    }).onConflictDoNothing();

    const revisionParam = new URL(request.url).searchParams.get("revision");
    if (revisionParam !== null) {
      if (!/^\d+$/.test(revisionParam) || Number(revisionParam) < 1) {
        return noStoreJson({ error: "版本号无效" }, { status: 400 });
      }
      const requestedRevision = Number(revisionParam);
      const [snapshot] = await db
        .select({
          revision: boardVersions.revision,
          data: boardVersions.data,
          createdAt: boardVersions.createdAt,
        })
        .from(boardVersions)
        .where(and(eq(boardVersions.boardId, BOARD_ID), eq(boardVersions.revision, requestedRevision)))
        .limit(1);
      if (!snapshot) return noStoreJson({ error: "找不到这个历史版本" }, { status: 404 });
      const board = parseSnapshot(snapshot.data);
      if (!board) return noStoreJson({ error: "历史版本内容异常" }, { status: 500 });
      return noStoreJson({
        version: { revision: snapshot.revision, createdAt: snapshot.createdAt },
        board,
        currentRevision: current.revision,
      });
    }

    const versions = await db
      .select({ revision: boardVersions.revision, createdAt: boardVersions.createdAt })
      .from(boardVersions)
      .where(eq(boardVersions.boardId, BOARD_ID))
      .orderBy(desc(boardVersions.revision))
      .limit(30);

    return noStoreJson({ versions, currentRevision: current.revision });
  } catch {
    return noStoreJson({ error: "暂时无法读取版本记录" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  let payload: { revision?: unknown; baseRevision?: unknown };
  try {
    payload = (await request.json()) as { revision?: unknown; baseRevision?: unknown };
  } catch {
    return noStoreJson({ error: "请求内容不是有效 JSON" }, { status: 400 });
  }
  if (!Number.isInteger(payload.revision) || !Number.isInteger(payload.baseRevision)) {
    return noStoreJson({ error: "版本号无效" }, { status: 400 });
  }

  try {
    const context = await getOwnerContext();
    if ("error" in context) return context.error;
    const { db, current } = context;
    const requestedRevision = Number(payload.revision);
    if (Number(payload.baseRevision) !== current.revision) {
      return noStoreJson({ error: "看板已在其他设备更新", revision: current.revision }, { status: 409 });
    }

    const [snapshot] = await db
      .select()
      .from(boardVersions)
      .where(and(eq(boardVersions.boardId, BOARD_ID), eq(boardVersions.revision, requestedRevision)))
      .limit(1);
    if (!snapshot) return noStoreJson({ error: "找不到这个历史版本" }, { status: 404 });
    const board = parseSnapshot(snapshot.data);
    if (!board) return noStoreJson({ error: "历史版本内容异常" }, { status: 500 });

    const updatedAt = new Date().toISOString();
    const [updated] = await db
      .update(boards)
      .set({
        data: snapshot.data,
        revision: current.revision + 1,
        updatedAt,
        updatedBy: LOCAL_EDITOR,
      })
      .where(and(eq(boards.id, BOARD_ID), eq(boards.revision, current.revision)))
      .returning();
    if (!updated) return noStoreJson({ error: "看板已在其他设备更新" }, { status: 409 });

    await db.insert(boardVersions).values({
      boardId: BOARD_ID,
      revision: updated.revision,
      data: updated.data,
      createdAt: updated.updatedAt,
      createdBy: updated.updatedBy,
    }).onConflictDoNothing();

    return noStoreJson({ board, revision: updated.revision, role: "owner", updatedAt: updated.updatedAt });
  } catch {
    return noStoreJson({ error: "暂时无法恢复这个版本" }, { status: 503 });
  }
}
