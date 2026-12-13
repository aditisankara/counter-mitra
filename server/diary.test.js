import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDiary } from "./diary.mjs";
import { diaryFile } from "./diaryFile.mjs";

const entry = { n: 1, t: 5, k: "ask", r: "abc", d: { screen: "counter", ms: 12.5 } };
const setup = (now = () => 1_000_000_000) => {
  const path = join(mkdtempSync(join(tmpdir(), "diary-")), "diary.jsonl");
  return { path, diary: createDiary({ store: diaryFile(path), now }), rows: () => readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) };
};

describe("the diary on the server", () => {
  it("keeps what the phone did", async () => {
    const { diary, rows } = setup();
    expect((await diary.handle({ device: "abcd2345", build: "b1", entries: [entry] })).status).toBe(200);
    expect(rows()[0]).toMatchObject({ device: "abcd2345", build: "b1" });
    expect(JSON.parse(rows()[0].entries)).toEqual([entry]);
  });

  it("refuses anything that is not a diary", async () => {
    const { diary } = setup();
    for (const body of [null, {}, { device: "../../etc", entries: [entry] }, { device: "abcd2345", entries: [] }, { device: "abcd2345", entries: [{ k: 1 }] }]) {
      expect((await diary.handle(body)).status).toBe(400);
    }
    expect((await diary.handle({ device: "abcd2345", entries: [entry] }, 9e6)).status).toBe(413);
  });

  it("cuts long text and drops nested things", async () => {
    const { diary, rows } = setup();
    await diary.handle({ device: "abcd2345", entries: [{ ...entry, d: { a: "x".repeat(5000), b: { c: 1 }, d: true } }] });
    const [e] = JSON.parse(rows()[0].entries);
    expect(e.d.a).toHaveLength(300);
    expect(e.d).not.toHaveProperty("b");
    expect(e.d.d).toBe(true);
  });

  it("stops one phone from filling it, but not the others", async () => {
    const { diary } = setup();
    for (let i = 0; i < 600; i++) await diary.handle({ device: "abcd2345", entries: [entry] });
    expect((await diary.handle({ device: "abcd2345", entries: [entry] })).status).toBe(429);
    expect((await diary.handle({ device: "wxyz2345", entries: [entry] })).status).toBe(200);
  });

  it("forgets after two weeks", async () => {
    let t = 1_000_000_000;
    const { diary, rows } = setup(() => t);
    await diary.handle({ device: "abcd2345", entries: [entry] });
    t += 15 * 86_400_000;
    await diary.handle({ device: "wxyz2345", entries: [entry] });
    await diary.prune();
    expect(rows().map((r) => r.device)).toEqual(["wxyz2345"]);
  });
});
