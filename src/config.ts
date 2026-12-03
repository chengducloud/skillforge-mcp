import { readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CONFIG, type LogLevel, type SkillForgeConfig } from "./core/types.js";
import { expandHome } from "./core/registry.js";
import { log } from "./utils/logger.js";

const CONFIG_FILE = "skillforge.config.json";

function readConfigFile(cwd: string): Partial<SkillForgeConfig> {
  const candidate = path.join(cwd, CONFIG_FILE);
  try {
    const raw = readFileSync(candidate, "utf8");
    return JSON.parse(raw) as Partial<SkillForgeConfig>;
  } catch {
    return {};
  }
}

function fromEnv(env: NodeJS.ProcessEnv): Partial<SkillForgeConfig> {
  const partial: Partial<SkillForgeConfig> = {};

  const roots = env["SKILLFORGE_ROOTS"] ?? env["SKILLFORGE_ROOT"];
  if (roots) {
    partial.roots = roots.split(path.delimiter).map((entry) => entry.trim()).filter(Boolean);
  }
  if (env["SKILLFORGE_MAX_BODY_CHARS"]) {
    const value = Number(env["SKILLFORGE_MAX_BODY_CHARS"]);
    if (Number.isFinite(value) && value > 0) partial.maxBodyChars = value;
  }
  if (env["SKILLFORGE_HTTP_PORT"]) {
    const port = Number(env["SKILLFORGE_HTTP_PORT"]);
    if (Number.isInteger(port) && port > 0 && port < 65536) {
      partial.http = { ...DEFAULT_CONFIG.http, ...partial.http, port };
    }
  }
  if (env["SKILLFORGE_HTTP_HOST"]) {
    partial.http = { ...DEFAULT_CONFIG.http, ...partial.http, host: env["SKILLFORGE_HTTP_HOST"] };
  }
  const level = env["SKILLFORGE_LOG_LEVEL"];
  if (level && ["silent", "error", "warn", "info", "debug"].includes(level)) {
    partial.logLevel = level as LogLevel;
  }
  if (env["SKILLFORGE_WATCH"]) {
    partial.watch = /^(1|true|yes)$/i.test(env["SKILLFORGE_WATCH"]);
  }
  return partial;
}

/**
 * Precedence: CLI overrides > environment > skillforge.config.json > defaults.
 * Relative roots are resolved against the current working directory so the MCP
 * client's cwd (often a project root) behaves as users expect.
 */
export function loadConfig(
  overrides: Partial<SkillForgeConfig> = {},
  cwd = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): SkillForgeConfig {
  const fileConfig = readConfigFile(cwd);
  const envConfig = fromEnv(env);

  const merged: SkillForgeConfig = {
    ...DEFAULT_CONFIG,
    ...fileConfig,
    ...envConfig,
    ...overrides,
    http: {
      ...DEFAULT_CONFIG.http,
      ...fileConfig.http,
      ...envConfig.http,
      ...overrides.http,
    },
  };

  const roots = (overrides.roots ?? envConfig.roots ?? fileConfig.roots ?? DEFAULT_CONFIG.roots)
    .map((root) => path.resolve(cwd, expandHome(root)))
    // Dedupe while preserving order.
    .filter((root, index, all) => all.indexOf(root) === index);

  const config: SkillForgeConfig = { ...merged, roots };
  log.debug("config: resolved roots", roots);
  return config;
}

/** Human readable config dump for `skillforge config`. */
export function describeConfig(config: SkillForgeConfig): string {
  return JSON.stringify(
    {
      roots: config.roots,
      maxBodyChars: config.maxBodyChars,
      maxDepth: config.maxDepth,
      ignore: config.ignore,
      http: config.http,
      watch: config.watch,
      logLevel: config.logLevel,
    },
    null,
    2,
  );
}
