import { promises as fs } from "node:fs";
import path from "node:path";
import { parseSkillFile } from "./frontmatter.js";
import { estimateTokens, slugify } from "../utils/text.js";
import type { ValidationIssue, ValidationReport } from "./types.js";

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const MIN_DESCRIPTION = 20;
const WARN_BODY_TOKENS = 5_000;

/**
 * Lint a single SKILL.md payload.
 *
 * The rules mirror what makes a skill *work* for an agent rather than what makes
 * it look tidy: a searchable name, a description that states when to use it,
 * a body that is cheap enough to load, and no dangling references.
 */
export function validateSkillSource(
  source: string,
  options: { dirName: string; file?: string; siblingFiles?: string[] } = { dirName: "skill" },
): ValidationReport {
  const issues: ValidationIssue[] = [];
  const file = options.file;
  const parsed = parseSkillFile(source, options.dirName);
  const { name, description, version } = parsed.metadata;

  const push = (level: ValidationIssue["level"], code: string, message: string, at?: string) =>
    issues.push({ level, code, message, file: at ?? file });

  if (!source.startsWith("---")) {
    push("error", "frontmatter/missing", "SKILL.md must start with a YAML frontmatter block delimited by `---`.");
  }

  if (parsed.raw["name"] === undefined) {
    push(
      "warning",
      "name/missing",
      `No \`name\` in frontmatter; falling back to the directory name "${name}".`,
    );
  } else if (!NAME_PATTERN.test(name)) {
    push(
      "error",
      "name/invalid-format",
      `Skill name "${name}" must be kebab-case: lowercase letters, digits and single hyphens.`,
    );
  }
  if (name.length > MAX_NAME) {
    push("error", "name/too-long", `Skill name is ${name.length} chars, the limit is ${MAX_NAME}.`);
  }
  if (name !== slugify(options.dirName)) {
    push(
      "warning",
      "name/dir-mismatch",
      `Frontmatter name "${name}" differs from directory "${options.dirName}" (expected "${slugify(options.dirName)}"). Tools that resolve skills by path may get confused.`,
    );
  }
  if (!NAME_PATTERN.test(slugify(name)) || name !== name.toLowerCase()) {
    push("warning", "name/case", "Skill names should be lowercase so lookups stay predictable.");
  }

  if (!description) {
    push("error", "description/missing", "`description` is required — it is the only thing an agent sees before loading the skill.");
  } else if (description.length < MIN_DESCRIPTION) {
    push(
      "warning",
      "description/too-short",
      `Description is ${description.length} chars; describe both what the skill does and when to use it (>= ${MIN_DESCRIPTION}).`,
    );
  } else if (description.length > MAX_DESCRIPTION) {
    push("error", "description/too-long", `Description is ${description.length} chars, the limit is ${MAX_DESCRIPTION}.`);
  }
  if (description && !/\b(use|when|for|trigger|适用|用于|当)\b/i.test(description)) {
    push(
      "info",
      "description/no-trigger",
      "Description does not mention when to use the skill. Adding a trigger phrase improves skill selection.",
    );
  }

  if (!/^\d+\.\d+\.\d+(?:[-+].+)?$/.test(version) && version !== "0.0.0") {
    push("warning", "version/invalid", `Version "${version}" is not semver.`);
  }

  const bodyTokens = estimateTokens(parsed.body);
  if (!parsed.body.trim()) {
    push("error", "body/empty", "The markdown body is empty — there is nothing to load once the skill is selected.");
  } else if (bodyTokens > WARN_BODY_TOKENS) {
    push(
      "warning",
      "body/too-large",
      `Body is ~${bodyTokens} tokens. Move deep material into references/ and keep SKILL.md as a router.`,
    );
  }

  if (!/^#\s+/m.test(parsed.body)) {
    push("info", "body/no-title", "Body has no top-level `#` heading.");
  }

  const metadata = parsed.metadata.metadata;
  if (!metadata["version"] && !parsed.raw["version"]) {
    push("info", "metadata/no-version", "No version declared; defaults to 0.0.0.");
  }

  // Dangling relative links: cheap check, high signal.
  const siblings = new Set(options.siblingFiles ?? []);
  for (const match of source.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = match[1];
    if (!target || /^(https?:|mailto:|#|data:)/.test(target)) continue;
    const clean = target.split("#")[0];
    if (!clean) continue;
    if (siblings.size && !siblings.has(clean.replace(/^\.\//, ""))) {
      push("warning", "link/broken", `Relative link "${target}" does not resolve to a file inside the skill.`);
    }
  }

  if (/\[TODO|FIXME|待补充\]/i.test(source)) {
    push("info", "content/todo", "Skill still contains TODO/FIXME markers.");
  }

  return toReport(options.file ?? options.dirName, issues);
}

/** Validate one skill directory on disk (also checks its references/links). */
export async function validateSkillDir(dir: string): Promise<ValidationReport> {
  const entry = path.join(dir, "SKILL.md");
  const source = await fs.readFile(entry, "utf8").catch(() => null);
  if (source === null) {
    return toReport(entry, [
      { level: "error", code: "file/missing", message: "SKILL.md not found in this directory.", file: entry },
    ]);
  }
  const files = await listFiles(dir);
  return validateSkillSource(source, { dirName: path.basename(dir), file: entry, siblingFiles: files });
}

/** Validate many directories and merge the reports. */
export async function validateSkillDirs(dirs: string[]): Promise<ValidationReport> {
  const issues: ValidationIssue[] = [];
  for (const dir of dirs) {
    const report = await validateSkillDir(dir);
    issues.push(...report.issues);
  }
  return toReport(dirs.length === 1 ? dirs[0] ?? "" : `${dirs.length} skills`, issues);
}

function toReport(target: string, issues: ValidationIssue[]): ValidationReport {
  const errors = issues.filter((issue) => issue.level === "error").length;
  const warnings = issues.filter((issue) => issue.level === "warning").length;
  const infos = issues.filter((issue) => issue.level === "info").length;
  return { target, ok: errors === 0, errors, warnings, infos, issues };
}

async function listFiles(root: string, prefix = "", out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(path.join(root, prefix), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await listFiles(root, relative, out);
    else out.push(relative);
  }
  return out;
}

export function formatReport(report: ValidationReport): string {
  const header = `${report.ok ? "PASS" : "FAIL"} ${report.target} — ${report.errors} error(s), ${report.warnings} warning(s), ${report.infos} info`;
  const lines = report.issues.map((issue) => {
    const where = issue.file ? ` ${issue.file}` : "";
    return `  [${issue.level}] ${issue.code}${where}\n    ${issue.message}`;
  });
  return [header, ...lines].join("\n");
}
