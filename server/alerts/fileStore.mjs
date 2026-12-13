// Keeps alert settings in one file, for the Node server. The live site uses
// Cloudflare KV instead. Holds phone numbers, so it must stay out of Git.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function fileStore(path) {
  let data = {};
  try { data = JSON.parse(readFileSync(path, "utf8")); } catch { /* first run */ }
  const save = () => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.new`, JSON.stringify(data), { mode: 0o600 });
    renameSync(`${path}.new`, path);
  };
  return {
    get: async (k) => structuredClone(data[k] ?? null),
    put: async (k, v) => { data[k] = structuredClone(v); save(); },
    delete: async (k) => { delete data[k]; save(); },
    list: async (prefix) => Object.keys(data).filter((k) => k.startsWith(prefix)),
  };
}
