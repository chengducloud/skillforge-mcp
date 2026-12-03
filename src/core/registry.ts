import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { parseSkillFile } from "./frontmatter.js";
import type {
  RegistryOptions,
  SearchHit,
  Skill,
  SkillFile,
  SkillFileKind,
  SkillSummary,
} from "./types.js";
import { estimateTokens, oneLine, snippetAround, tokenize } from "../utils/text.js";
import { log } from "../utils/logger.js";

export interface ScanResult {
  total: number;
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
  durationMs: number;
}

export interface ResourcePayload {
  skill: Skill;
  file: SkillFile | { path: string; bytes: number; kind: SkillFileKind };
  content: string;
  mimeType: string;
  truncated: boolean;
}

const MIME_BY_EXT: Record<string, string> = {
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".txt": "text/plain",
  ".json": "application/json",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".toml": "application/toml",
  ".ts": "text/typescript",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".py": "text/x-python",
  ".sh": "text/x-shellscript",
  ".ps1": "text/x-powershell",
  ".sql": "application/sql",
  ".html": "text/html",
  ".css": "text/css",
  ".csv": "text/csv",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
};

const BINARY_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".pdf", ".zip", ".gz", ".ico"]);

function classify(relativePath: string): SkillFileKind {
  const top = relativePath.split("/")[0] ?? "";
  if (top === "references" || top === "reference" || top === "docs") return "reference";
  if (top === "scripts" || top === "script" || top === "bin") return "script";
  if (top === "assets" || top === "templates" || top === "fixtures") return "asset";
  return "other";
}

export function expandHome(input: string): string {
  if (input === "~") return os.homedir();
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return path.join(os.homedir(), input.slice(2));
  }
  return input;
}

export function mimeTypeFor(filePath: string): string {
  return MIME_BY_EXT[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

/** Skills are files on disk; this class is the in-memory index over them. */
export class SkillRegistry {
  private readonly roots: string[];
  private readonly maxDepth: number;
  private readonly ignore: Set<string>;
  private skills = new Map<string, Skill>();
  private lastScanAt: string | null = null;

  constructor(options: RegistryOptions) {
    this.roots = (options.roots.length ? options.roots : ["skills"]).map((root) =>
      path.resolve(expandHome(root)),
    );
    this.maxDepth = options.maxDepth ?? 3;
    this.ignore = new Set(options.ignore ?? ["node_modules", ".git", "dist"]);
  }

  get rootPaths(): string[] {
    return [...this.roots];
  }

  get scannedAt(): string | null {
    return this.lastScanAt;
  }

  /** Walk every root, (re)load skills whose SKILL.md changed, drop dead ones. */
  async scan(): Promise<ScanResult> {
    const started = Date.now();
    const found = new Map<string, Skill>();
    let filesystemUnchanged = 0;

    for (const root of this.roots) {
      if (!(await exists(root))) {
        log.debug("registry: root missing, skipped", { root });
        continue;
      }
      for (const dir of await this.findSkillDirs(root, 0)) {
        const entryFile = path.join(dir, "SKILL.md");
        try {
          const stat = await fs.stat(entryFile);
          const cached = this.skills.get(dir);
          if (cached && cached.mtimeMs === stat.mtimeMs) {
            found.set(dir, cached);
            filesystemUnchanged += 1;
            continue;
          }
          found.set(dir, await this.loadSkill(dir, entryFile, stat.mtimeMs));
        } catch (error) {
          log.warn("registry: failed to load skill", { dir, error });
        }
      }
    }

    // Later roots win: a skill name appearing in a later root shadows the earlier one.
    const byName = new Map<string, Skill>();
    for (const skill of found.values()) {
      const existing = byName.get(skill.name);
      if (existing) {
        log.debug("registry: duplicate skill name, later root wins", {
          name: skill.name,
          kept: skill.dir,
          dropped: existing.dir,
        });
      }
      byName.set(skill.name, skill);
    }

    const next = new Map<string, Skill>();
    let added = 0;
    let updated = 0;
    for (const skill of byName.values()) {
      const previous = this.skills.get(skill.dir);
      if (!previous) added += 1;
      else if (previous.mtimeMs !== skill.mtimeMs) updated += 1;
      next.set(skill.dir, skill);
    }
    let removed = 0;
    for (const dir of this.skills.keys()) {
      if (!next.has(dir)) removed += 1;
    }

    this.skills = next;
    this.lastScanAt = new Date().toISOString();
    const result: ScanResult = {
      total: byName.size,
      added,
      updated,
      removed,
      unchanged: filesystemUnchanged,
      durationMs: Date.now() - started,
    };
    log.debug("registry: scan complete", result);
    return result;
  }

  private async findSkillDirs(root: string, depth: number): Promise<string[]> {
    if (depth > this.maxDepth) return [];
    const dirs: string[] = [];
    let entries;
    try {
      entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
      return dirs;
    }
    const hasEntry = entries.some((entry) => entry.isFile() && entry.name === "SKILL.md");
    if (hasEntry) return [root];

    for (const entry of entries) {
      if (!entry.isDirectory() || this.ignore.has(entry.name) || entry.name.startsWith(".")) continue;
      const child = path.join(root, entry.name);
      const hasSkillEntry = await exists(path.join(child, "SKILL.md"));
      if (hasSkillEntry) dirs.push(child);
      else dirs.push(...(await this.findSkillDirs(child, depth + 1)));
    }
    return dirs;
  }

  private async loadSkill(dir: string, entryFile: string, mtimeMs: number): Promise<Skill> {
    const source = await fs.readFile(entryFile, "utf8");
    const parsed = parseSkillFile(source, path.basename(dir));
    const files = await this.collectFiles(dir);
    return {
      ...parsed.metadata,
      dir,
      entryFile,
      body: parsed.body,
      rawFrontmatter: parsed.raw,
      files,
      bytes: Buffer.byteLength(source, "utf8"),
      estimatedTokens: estimateTokens(parsed.body),
      mtimeMs,
    };
  }

  private async collectFiles(dir: string, prefix = "", out: SkillFile[] = []): Promise<SkillFile[]> {
    let entries;
    try {
      entries = await fs.readdir(path.join(dir, prefix), { withFileTypes: true });
    } catch {
      return out;
    }
    for (const entry of entries) {
      if (this.ignore.has(entry.name)) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (relative === "SKILL.md") continue;
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".")) continue;
        await this.collectFiles(dir, relative, out);
        continue;
      }
      if (!entry.isFile()) continue;
      const stat = await fs.stat(path.join(dir, relative));
      out.push({ path: relative, bytes: stat.size, kind: classify(relative) });
    }
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  list(): SkillSummary[] {
    return [...this.skills.values()]
      .map((skill) => this.summary(skill))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  get(name: string): Skill | undefined {
    const wanted = name.trim().toLowerCase();
    for (const skill of this.skills.values()) {
      if (skill.name.toLowerCase() === wanted) return skill;
    }
    // Fall back to matching the directory name, which is often nicer to type.
    for (const skill of this.skills.values()) {
      if (path.basename(skill.dir).toLowerCase() === wanted) return skill;
    }
    return undefined;
  }

  require(name: string): Skill {
    const skill = this.get(name);
    if (!skill) {
      const available = this.list().map((item) => item.name);
      throw new Error(
        `Unknown skill "${name}". Available: ${available.length ? available.join(", ") : "(none)"}`,
      );
    }
    return skill;
  }

  /**
   * Ranked search. Name and description dominate; body matches break ties.
   * Scoring is intentionally explainable — an agent deciding *which* skill to
   * load benefits from a transparent signal.
   */
  search(query: string, limit = 5): SearchHit[] {
    const tokens = tokenize(query);
    if (!tokens.length) return [];
    const lowerQuery = query.trim().toLowerCase();
    const hits: SearchHit[] = [];

    for (const skill of this.skills.values()) {
      const name = skill.name.toLowerCase();
      const description = skill.description.toLowerCase();
      const tags = skill.tags.map((tag) => tag.toLowerCase());
      const body = skill.body.toLowerCase();

      let score = 0;
      let matchedOn: SearchHit["matchedOn"] = "body";

      if (name === lowerQuery) {
        score += 120;
        matchedOn = "name";
      } else if (name.includes(lowerQuery.replace(/\s+/g, "-"))) {
        score += 80;
        matchedOn = "name";
      }

      for (const token of tokens) {
        if (name.includes(token)) {
          score += 40;
          if (score >= 40) matchedOn = "name";
        }
        if (tags.some((tag) => tag === token)) {
          score += 30;
          if (matchedOn === "body") matchedOn = "tag";
        } else if (tags.some((tag) => tag.includes(token))) {
          score += 15;
        }
        if (description.includes(token)) {
          score += 18;
          if (matchedOn === "body") matchedOn = "description";
        }
        // Substring counting, capped so one chatty body cannot dominate.
        const bodyHits = Math.min(countOccurrences(body, token), 5);
        score += bodyHits * 3;
      }

      if (score <= 0) continue;
      hits.push({
        skill: this.summary(skill),
        score,
        matchedOn,
        snippet: matchedOn === "body" || matchedOn === "description"
          ? snippetAround(matchedOn === "body" ? skill.body : skill.description, tokens)
          : undefined,
      });
    }

    return hits
      .sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name))
      .slice(0, Math.max(1, limit));
  }

  /** Read a file inside a skill, refusing anything that escapes the skill dir. */
  async readResource(name: string, relativePath: string): Promise<ResourcePayload> {
    const skill = this.require(name);
    const target = relativePath.replace(/^\.?\//, "").trim() || "SKILL.md";
    const absolute = path.resolve(skill.dir, target);
    const boundary = skill.dir.endsWith(path.sep) ? skill.dir : skill.dir + path.sep;
    if (absolute !== skill.dir && !absolute.startsWith(boundary)) {
      throw new Error(`Path traversal blocked: "${relativePath}" resolves outside the skill directory.`);
    }

    const stat = await fs.stat(absolute).catch(() => null);
    if (!stat || !stat.isFile()) throw new Error(`File not found in skill "${skill.name}": ${target}`);

    const mimeType = mimeTypeFor(absolute);
    if (BINARY_EXT.has(path.extname(absolute).toLowerCase())) {
      return {
        skill,
        file: { path: target, bytes: stat.size, kind: classify(target) },
        content: `[binary file: ${target}, ${stat.size} bytes, ${mimeType} — read it from disk at ${absolute}]`,
        mimeType,
        truncated: false,
      };
    }

    const raw = await fs.readFile(absolute, "utf8");
    const maxChars = 60_000;
    const truncated = raw.length > maxChars;
    return {
      skill,
      file: skill.files.find((file) => file.path === target) ?? {
        path: target,
        bytes: stat.size,
        kind: classify(target),
      },
      content: truncated ? `${raw.slice(0, maxChars)}\n\n…[truncated at ${maxChars} chars]` : raw,
      mimeType,
      truncated,
    };
  }

  summary(skill: Skill): SkillSummary {
    return {
      name: skill.name,
      description: oneLine(skill.description, 400),
      version: skill.version,
      tags: skill.tags,
      allowedTools: skill.allowedTools,
      path: skill.dir,
      files: skill.files.length,
      tokens: skill.estimatedTokens,
    };
  }

  stats() {
    const skills = [...this.skills.values()];
    return {
      roots: this.rootPaths,
      scannedAt: this.lastScanAt,
      skillCount: skills.length,
      fileCount: skills.reduce((total, skill) => total + skill.files.length, 0),
      totalBytes: skills.reduce(
        (total, skill) => total + skill.bytes + skill.files.reduce((sum, file) => sum + file.bytes, 0),
        0,
      ),
      totalTokens: skills.reduce((total, skill) => total + skill.estimatedTokens, 0),
      byKind: skills.reduce<Record<string, number>>((acc, skill) => {
        for (const file of skill.files) acc[file.kind] = (acc[file.kind] ?? 0) + 1;
        return acc;
      }, {}),
    };
  }

  /** Flattened machine readable index — `skillforge index` writes this to JSON. */
  toJSON() {
    return {
      generatedAt: new Date().toISOString(),
      stats: this.stats(),
      skills: [...this.skills.values()].map((skill) => ({
        ...this.summary(skill),
        dir: skill.dir,
        entry: skill.entryFile,
        bytes: skill.bytes,
        mtimeMs: skill.mtimeMs,
        files: skill.files,
        frontmatter: skill.rawFrontmatter,
      })),
    };
  }
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return count;
    count += 1;
    from = at + needle.length;
    if (count >= 20) return count;
  }
}

async function exists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}
