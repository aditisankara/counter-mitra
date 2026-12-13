// The diary in one file, for the Node server: a line for each batch.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function diaryFile(path) {
  let seen = null;
  const load = () => (seen ??= !existsSync(path) ? [] : readFileSync(path, "utf8").split("\n").filter(Boolean).flatMap((l) => {
    try { const { at, device } = JSON.parse(l); return [{ at, device }]; } catch { return []; }
  }));
  return {
    add: async (r) => { load().push({ at: r.at, device: r.device }); mkdirSync(dirname(path), { recursive: true }); appendFileSync(path, `${JSON.stringify(r)}\n`, { mode: 0o600 }); },
    count: async (since, device) => load().filter((r) => r.at > since && (!device || r.device === device)).length,
    prune: async (before) => {
      if (!existsSync(path)) return;
      writeFileSync(path, readFileSync(path, "utf8").split("\n").filter((l) => { try { return JSON.parse(l).at >= before; } catch { return false; } }).map((l) => `${l}\n`).join(""), { mode: 0o600 });
      seen = null;
    },
  };
}
