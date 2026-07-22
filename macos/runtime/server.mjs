import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { createBoardStore } from "./board-store.mjs";

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 43113);
const clientDirectory = join(process.cwd(), "dist", "client");
const { default: handler } = await import(pathToFileURL(join(process.cwd(), "dist", "server", "index.js")).href);
const dataFile = process.env.PLANWEAVE_DATA_FILE || join(process.cwd(), "data", "board.json");
const defaultBoard = {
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
const boardStore = createBoardStore(dataFile, defaultBoard);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

function toWebRequest(request) {
  const url = `http://${request.headers.host || `${host}:${port}`}${request.url || "/"}`;
  const init = { method: request.method, headers: request.headers };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request;
    init.duplex = "half";
  }
  return new Request(url, init);
}

async function sendWebResponse(response, reply) {
  reply.statusCode = response.status;
  response.headers.forEach((value, name) => reply.setHeader(name, value));
  if (!response.body) return reply.end();
  for await (const chunk of response.body) reply.write(Buffer.from(chunk));
  reply.end();
}

async function serveAsset(pathname, reply) {
  const decoded = decodeURIComponent(pathname);
  const relativePath = normalize(decoded).replace(/^[/\\]+/, "");
  if (!relativePath || relativePath.startsWith("..")) return false;
  try {
    const body = await readFile(join(clientDirectory, relativePath));
    reply.statusCode = 200;
    reply.setHeader("Content-Type", contentTypes[extname(relativePath)] || "application/octet-stream");
    reply.end(body);
    return true;
  } catch {
    return false;
  }
}

createServer(async (request, reply) => {
  try {
    const pathname = new URL(request.url || "/", `http://${host}:${port}`).pathname;
    if (pathname === "/api/board" && request.method === "GET") {
      const state = await boardStore.read();
      await sendWebResponse(Response.json({ ...state, role: "owner" }), reply);
      return;
    }
    if (pathname === "/api/board" && request.method === "POST") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      let payload;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        await sendWebResponse(Response.json({ error: "请求内容不是有效 JSON" }, { status: 400 }), reply);
        return;
      }
      if (!payload?.board || !Number.isInteger(payload.baseRevision)) {
        await sendWebResponse(Response.json({ error: "看板内容或版本号无效" }, { status: 400 }), reply);
        return;
      }
      const result = await boardStore.write(payload.board, payload.baseRevision);
      await sendWebResponse(Response.json(result.body, { status: result.status }), reply);
      return;
    }
    if (pathname !== "/" && !pathname.startsWith("/api/") && await serveAsset(pathname, reply)) return;
    const response = await handler.fetch(toWebRequest(request), {
      ASSETS: { fetch: async (assetRequest) => {
        const assetUrl = new URL(assetRequest.url);
        try {
          const body = await readFile(join(clientDirectory, normalize(assetUrl.pathname).replace(/^[/\\]+/, "")));
          return new Response(body, { status: 200 });
        } catch {
          return new Response("Not found", { status: 404 });
        }
      } },
    }, { waitUntil() {}, passThroughOnException() {} });
    await sendWebResponse(response, reply);
  } catch (error) {
    reply.statusCode = 500;
    reply.setHeader("Content-Type", "text/plain; charset=utf-8");
    reply.end(error instanceof Error ? error.message : "PlanWeave local server error");
  }
}).listen(port, host);
