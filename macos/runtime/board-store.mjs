import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isStoredBoard(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    Number.isInteger(value.revision) &&
    value.revision >= 1 &&
    value.board &&
    Array.isArray(value.board.directions) &&
    Array.isArray(value.board.periods) &&
    Array.isArray(value.board.tasks),
  );
}

export function createBoardStore(dataFile, defaultBoard) {
  let pending = Promise.resolve();

  async function readFromDisk() {
    try {
      const parsed = JSON.parse(await readFile(dataFile, "utf8"));
      if (isStoredBoard(parsed)) return parsed;
    } catch {
      // A missing or invalid data file is initialized from the bundled template.
    }
    return { board: clone(defaultBoard), revision: 1, updatedAt: null };
  }

  async function persist(state) {
    await mkdir(dirname(dataFile), { recursive: true });
    const temporaryFile = `${dataFile}.tmp`;
    await writeFile(temporaryFile, `${JSON.stringify(state)}\n`, { mode: 0o600 });
    await rename(temporaryFile, dataFile);
  }

  return {
    async read() {
      await pending;
      return readFromDisk();
    },

    async write(board, baseRevision) {
      let result;
      pending = pending.then(async () => {
        const current = await readFromDisk();
        if (baseRevision !== current.revision) {
          result = {
            status: 409,
            body: {
              error: "看板已在其他窗口更新",
              board: current.board,
              revision: current.revision,
              role: "owner",
              updatedAt: current.updatedAt,
            },
          };
          return;
        }

        const next = {
          board: clone(board),
          revision: current.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        await persist(next);
        result = {
          status: 200,
          body: { ...next, role: "owner" },
        };
      });
      await pending;
      return result;
    },
  };
}
