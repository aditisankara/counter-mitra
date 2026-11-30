// Tiny, correct CSV encoder + browser download. RFC-4180 quoting.

export function toCsv(
  rows: Array<Record<string, unknown>>,
  columns: string[],
): string {
  const esc = (v: unknown): string => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map(esc).join(",");
  const body = rows
    .map((row) => columns.map((c) => esc(row[c])).join(","))
    .join("\r\n");
  return body ? `${header}\r\n${body}` : header;
}

export function downloadCsv(filename: string, csv: string): void {
  // Prepend a BOM so Excel reads UTF-8 (Devanagari/Tamil) correctly.
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
