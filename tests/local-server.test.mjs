import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createBoardStore } from "../macos/runtime/board-store.mjs";

const emptyBoard = {
  layoutVersion: 1,
  directions: [{ id: "d1", name: "原方向", description: "", color: "#635BFF" }],
  periods: [
    { id: "p1", name: "01", subtitle: "一月", kind: "month", year: 2026, month: 1 },
    { id: "custom-hidden", name: "停靠区", subtitle: "临时隐藏" },
    { id: "unscheduled", name: "待规划", subtitle: "日期未定" },
  ],
  tasks: [
    {
      id: "t-unscheduled",
      directionId: "d1",
      periodId: "unscheduled",
      label: "计划",
      labels: ["计划"],
      title: "日期未定事项",
      done: false,
    },
  ],
  hiddenPeriodIds: ["custom-hidden"],
  visibleHistoryYears: [2025],
};

test("persists board edits across store restarts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planweave-store-"));
  const dataFile = join(directory, "board.json");
  const firstStore = createBoardStore(dataFile, emptyBoard);

  const initial = await firstStore.read();
  assert.equal(initial.revision, 1);
  assert.equal(initial.board.directions[0].name, "原方向");

  const editedBoard = {
    ...initial.board,
    directions: [{ ...initial.board.directions[0], name: "新方向" }],
  };
  const saved = await firstStore.write(editedBoard, initial.revision);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.revision, 2);

  const restartedStore = createBoardStore(dataFile, emptyBoard);
  const reloaded = await restartedStore.read();
  assert.equal(reloaded.revision, 2);
  assert.equal(reloaded.board.directions[0].name, "新方向");
  assert.equal(reloaded.board.periods[0].kind, "month");
  assert.equal(reloaded.board.periods[0].year, 2026);
  assert.equal(reloaded.board.layoutVersion, 1);
  assert.deepEqual(reloaded.board.hiddenPeriodIds, ["custom-hidden"]);
  assert.deepEqual(reloaded.board.periods.find((period) => period.id === "unscheduled"), {
    id: "unscheduled",
    name: "待规划",
    subtitle: "日期未定",
  });
  assert.equal(reloaded.board.tasks.find((task) => task.id === "t-unscheduled")?.periodId, "unscheduled");
  assert.deepEqual(reloaded.board.visibleHistoryYears, [2025]);

  const stored = JSON.parse(await readFile(dataFile, "utf8"));
  assert.equal(stored.board.directions[0].name, "新方向");
});

test("rejects stale revisions without overwriting saved data", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planweave-conflict-"));
  const store = createBoardStore(join(directory, "board.json"), emptyBoard);
  const current = await store.read();
  const firstEdit = { ...current.board, directions: [{ ...current.board.directions[0], name: "第一次" }] };
  const secondEdit = { ...current.board, directions: [{ ...current.board.directions[0], name: "过期修改" }] };

  await store.write(firstEdit, current.revision);
  const conflict = await store.write(secondEdit, current.revision);

  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.board.directions[0].name, "第一次");
  assert.equal((await store.read()).board.directions[0].name, "第一次");
});

async function waitForServer(url, processErrors) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The child process is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`local server did not start. stderr: ${processErrors.join("").trim() || "<empty>"}`);
}

async function getAvailablePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.equal(typeof address, "object");
  assert.notEqual(address, null);
  const { port } = address;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.close(resolve);
  });
  return port;
}

test("local API reloads edits after the server restarts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planweave-server-"));
  const dataFile = join(directory, "board.json");
  const port = await getAvailablePort();
  const url = `http://127.0.0.1:${port}`;
  const processErrors = [];
  const start = () => spawn(process.execPath, [new URL("../macos/runtime/server.mjs", import.meta.url).pathname], {
    cwd: new URL("..", import.meta.url).pathname,
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PLANWEAVE_DATA_FILE: dataFile },
    stdio: ["ignore", "ignore", "pipe"],
  });

  let server = start();
  server.stderr.on("data", (chunk) => processErrors.push(chunk.toString("utf8")));
  try {
    await waitForServer(url, processErrors);
    const initial = await (await fetch(`${url}/api/board`)).json();
    const edited = {
      ...initial.board,
      directions: [{ ...initial.board.directions[0], name: "重启后仍保留" }, ...initial.board.directions.slice(1)],
      periods: [
        ...initial.board.periods.filter((period) => period.id !== "unscheduled"),
        { id: "custom-hidden", name: "停靠区", subtitle: "临时隐藏" },
        { id: "unscheduled", name: "待规划", subtitle: "日期未定" },
      ],
      tasks: [
        {
          id: "t-unscheduled",
          directionId: initial.board.directions[0].id,
          periodId: "unscheduled",
          label: "计划",
          labels: ["计划"],
          title: "日期未定事项",
          done: false,
        },
      ],
      hiddenPeriodIds: ["custom-hidden"],
    };
    const saveResponse = await fetch(`${url}/api/board`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board: edited, baseRevision: initial.revision }),
    });
    assert.equal(saveResponse.status, 200);
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));

    server = start();
    server.stderr.on("data", (chunk) => processErrors.push(chunk.toString("utf8")));
    await waitForServer(url, processErrors);
    const reloaded = await (await fetch(`${url}/api/board`)).json();
    assert.equal(reloaded.board.directions[0].name, "重启后仍保留");
    assert.equal(reloaded.board.layoutVersion, 1);
    assert.deepEqual(reloaded.board.hiddenPeriodIds, ["custom-hidden"]);
    assert.deepEqual(reloaded.board.periods.find((period) => period.id === "unscheduled"), {
      id: "unscheduled",
      name: "待规划",
      subtitle: "日期未定",
    });
    assert.equal(reloaded.board.tasks.find((task) => task.id === "t-unscheduled")?.periodId, "unscheduled");
    assert.equal(reloaded.revision, initial.revision + 1);
  } finally {
    server.kill("SIGTERM");
  }
});
