import type { LogLevel } from "../core/types.js";

/**
 * Logging on stdio transports is a trap: stdout is the JSON-RPC channel, so a
 * single stray `console.log` corrupts the stream. Every log line therefore goes
 * to stderr, and `silent` disables output entirely.
 */

const LEVELS: Record<LogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

let currentLevel: LogLevel = "info";

export function setLogLevel(level: LogLevel): void {
  currentLevel = level;
}

export function getLogLevel(): LogLevel {
  return currentLevel;
}

function write(level: Exclude<LogLevel, "silent">, message: string, extra?: unknown): void {
  if (LEVELS[currentLevel] < LEVELS[level]) return;
  const stamp = new Date().toISOString().slice(11, 19);
  const suffix = extra === undefined ? "" : ` ${safeStringify(extra)}`;
  process.stderr.write(`[${stamp}] ${level.toUpperCase().padEnd(5)} ${message}${suffix}\n`);
}

function safeStringify(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export const log = {
  error: (message: string, extra?: unknown) => write("error", message, extra),
  warn: (message: string, extra?: unknown) => write("warn", message, extra),
  info: (message: string, extra?: unknown) => write("info", message, extra),
  debug: (message: string, extra?: unknown) => write("debug", message, extra),
};
