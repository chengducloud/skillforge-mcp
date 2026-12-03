/**
 * Shared domain types for skillforge-mcp.
 *
 * A "skill" here follows the Agent Skills convention:
 *   <root>/<skill-name>/SKILL.md      <- YAML frontmatter + markdown body
 *   <root>/<skill-name>/references/*  <- optional deep material
 *   <root>/<skill-name>/scripts/*     <- optional helper scripts
 *   <root>/<skill-name>/assets/*      <- optional templates / fixtures
 */

/** Frontmatter as it appears on disk (loose, user-authored). */
export type RawFrontmatter = Record<string, unknown>;

export type SkillFileKind = "reference" | "script" | "asset" | "other";

export interface SkillFile {
  /** Path relative to the skill directory, always POSIX separated. */
  path: string;
  bytes: number;
  kind: SkillFileKind;
}

/** Normalised metadata, produced by `parseFrontmatter`. */
export interface SkillMetadata {
  name: string;
  description: string;
  version: string;
  license?: string;
  tags: string[];
  allowedTools: string[];
  metadata: Record<string, unknown>;
}

/** A fully loaded skill, ready to be served. */
export interface Skill extends SkillMetadata {
  /** Absolute path to the skill directory. */
  dir: string;
  /** Absolute path to SKILL.md. */
  entryFile: string;
  /** Markdown body with frontmatter stripped. */
  body: string;
  rawFrontmatter: RawFrontmatter;
  files: SkillFile[];
  /** Size in bytes of SKILL.md. */
  bytes: number;
  /** Rough token estimate for the full body (chars / 4). */
  estimatedTokens: number;
  /** Last modified time of SKILL.md, used for cache invalidation. */
  mtimeMs: number;
}

/** Compact projection used by `skills_list` / `skills_search`. */
export interface SkillSummary {
  name: string;
  description: string;
  version: string;
  tags: string[];
  allowedTools: string[];
  path: string;
  files: number;
  tokens: number;
}

export type IssueLevel = "error" | "warning" | "info";

export interface ValidationIssue {
  level: IssueLevel;
  /** Stable machine readable code, e.g. `name/invalid-format`. */
  code: string;
  message: string;
  /** File the issue refers to, relative to the checked root when possible. */
  file?: string;
}

export interface ValidationReport {
  target: string;
  ok: boolean;
  errors: number;
  warnings: number;
  infos: number;
  issues: ValidationIssue[];
}

export interface SearchHit {
  skill: SkillSummary;
  score: number;
  /** Short excerpt around the first body match, if any. */
  snippet?: string;
  /** Field the best hit came from. */
  matchedOn: "name" | "description" | "tag" | "body";
}

export interface RegistryOptions {
  /** Directories scanned for skills. Later roots win on name collisions. */
  roots: string[];
  /** Body characters returned by `skills_get` before truncation. */
  maxBodyChars?: number;
  /** Max directory depth to walk under each root. */
  maxDepth?: number;
  /** Extra directories to ignore while walking. */
  ignore?: string[];
}

export type LogLevel = "silent" | "error" | "warn" | "info" | "debug";

export interface SkillForgeConfig {
  roots: string[];
  maxBodyChars: number;
  maxDepth: number;
  ignore: string[];
  http: {
    port: number;
    host: string;
    path: string;
  };
  watch: boolean;
  logLevel: LogLevel;
}

export const DEFAULT_CONFIG: SkillForgeConfig = {
  roots: ["skills", "~/.agent-skills"],
  maxBodyChars: 24_000,
  maxDepth: 3,
  ignore: ["node_modules", ".git", "dist", "__pycache__", ".venv"],
  http: {
    port: 7331,
    host: "127.0.0.1",
    path: "/mcp",
  },
  watch: false,
  logLevel: "info",
};
