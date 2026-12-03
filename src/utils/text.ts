/**
 * Small text helpers. Deliberately dependency free so the registry stays
 * cheap to import from tests and from the CLI.
 */

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "for",
  "of",
  "to",
  "in",
  "on",
  "with",
  "is",
  "are",
  "be",
  "this",
  "that",
  "it",
  "as",
  "at",
  "by",
  "from",
  "我",
  "的",
  "了",
  "和",
  "是",
  "在",
  "用",
  "把",
]);

/** Rough token estimate. English ~4 chars/token, CJK ~1.6 chars/token. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const cjk = (text.match(/[\u3400-\u9fff\u3040-\u30ff]/g) ?? []).length;
  const rest = text.length - cjk;
  return Math.ceil(cjk / 1.6 + rest / 4);
}

/** Lowercase, strip punctuation, split on whitespace. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[`*_#>\[\](){}|:;,.!?"'“”‘’/\\@#$%^&+=~<>-]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

/** `PDF Report Builder` -> `pdf-report-builder` */
export function slugify(input: string): string {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u3400-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  return slug || "unnamed-skill";
}

export function truncate(text: string, max: number, marker = "\n\n…[truncated]"): string {
  if (max <= 0 || text.length <= max) return text;
  return text.slice(0, Math.max(0, max - marker.length)) + marker;
}

/** Excerpt of `text` around the first occurrence of any query token. */
export function snippetAround(text: string, tokens: string[], radius = 90): string | undefined {
  const lower = text.toLowerCase();
  let best = -1;
  for (const token of tokens) {
    const at = lower.indexOf(token);
    if (at >= 0 && (best === -1 || at < best)) best = at;
  }
  if (best === -1) return undefined;
  const start = Math.max(0, best - radius);
  const end = Math.min(text.length, best + radius);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return `${prefix}${text.slice(start, end).replace(/\s+/g, " ").trim()}${suffix}`;
}

/** Collapse whitespace and shorten — used for table-ish CLI output. */
export function oneLine(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Deterministic multi-line table renderer (no deps, aligned columns). */
export function renderTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => (row[index] ?? "").length)),
  );
  const line = (cells: string[]) =>
    cells.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join("  ").trimEnd();
  return [line(headers), line(widths.map((width) => "-".repeat(width))), ...rows.map(line)].join("\n");
}
