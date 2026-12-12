// Records the spoken replies that ship with the app, so prices are read aloud
// with no internet and no API key. Run again after changing the list or phrases:
//
//   npx esbuild scripts/voice-lines.ts --bundle --format=esm --platform=node --outfile=/tmp/voice-lines.mjs
//   node scripts/record-voice.mjs /tmp/voice-lines.mjs http://localhost:3000
//
// The second argument is a running server that has SARVAM_API_KEY. Lines already
// recorded are kept, so only new ones are requested. Needs a Mac: its afconvert
// makes the recordings about four times smaller.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const [, , linesFile, server, workDir = "node_modules/.cache/voice"] = process.argv;
const { voiceLines, sayAs } = await import(resolve(linesFile));
mkdirSync(workDir, { recursive: true });
const say = (lang, text) => sayAs[lang]?.[text] ?? text;
const fileFor = (lang, line) => `${workDir}/${lang}-${createHash("sha1").update(say(lang, line)).digest("hex").slice(0, 16)}.mp3`;

const todo = Object.entries(voiceLines).flatMap(([lang, texts]) => texts.filter((t) => !existsSync(fileFor(lang, t))).map((t) => [lang, t]));
console.log(`${todo.length} to record`);
let failed = 0, done = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job; failed < 20 && (job = todo.shift()); ) {
    const [lang, text] = job;
    try {
      const res = await fetch(`${server}/api/tts`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: say(lang, text), language: `${lang}-IN` }), signal: AbortSignal.timeout(40_000),
      });
      const data = await res.json();
      if (!res.ok || data.format !== "mp3") throw new Error(`${res.status} ${JSON.stringify(data).slice(0, 120)}`);
      writeFileSync(fileFor(lang, text), Buffer.from(data.audio, "base64"));
      if (++done % 50 === 0) console.log(done);
    } catch (e) {
      failed++;
      console.log("failed:", lang, text, String(e).slice(0, 160));
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}));

// One file of sound per language, and an index of where each line is in it.
mkdirSync("public/offline/v1", { recursive: true });
for (const [lang, texts] of Object.entries(voiceLines)) {
  const index = {}, parts = [];
  let at = 0, missing = 0;
  for (const t of texts) {
    if (!existsSync(fileFor(lang, t))) { missing++; continue; }
    const mp3 = fileFor(lang, t), aac = mp3.replace(".mp3", ".aac");
    if (!existsSync(aac)) execFileSync("afconvert", ["-f", "adts", "-d", "aac", "-b", "32000", "-c", "1", mp3, aac]);
    const b = readFileSync(aac);
    index[t] = [at, b.length];
    parts.push(b);
    at += b.length;
  }
  writeFileSync(`public/offline/v1/voice-${lang}.bin`, Buffer.concat(parts));
  writeFileSync(`public/offline/v1/voice-${lang}.json`, JSON.stringify(index));
  console.log(lang, texts.length, "lines,", missing, "missing,", (at / 1e6).toFixed(1), "MB");
}
