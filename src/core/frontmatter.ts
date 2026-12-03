import matter from "gray-matter";
import type { RawFrontmatter, SkillMetadata } from "./types.js";
import { slugify } from "../utils/text.js";

export interface ParsedSkillFile {
  metadata: SkillMetadata;
  raw: RawFrontmatter;
  /** Markdown body with the frontmatter block removed. */
  body: string;
}

/**
 * Coerce frontmatter values into the shapes the registry expects.
 * Frontmatter is authored by humans (and by other agents), so every field is
 * treated as untrusted: wrong types degrade instead of throwing.
 */
function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => asString(item)).filter((item): item is string => Boolean(item));
  }
  const single = asString(value);
  if (!single) return [];
  return single
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** First real prose paragraph of the body, used when no description is set. */
function deriveDescription(body: string): string {
  const blocks = body
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  // Skip heading-only and list-only blocks: they make poor descriptions.
  const prose = blocks
    .filter((block) => !/^#{1,6}\s/.test(block) && !/^[-*+]\s/.test(block))
    .map((block) => block.replace(/^#{1,6}\s+/gm, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const chosen = prose[0] ?? blocks[0]?.replace(/^#{1,6}\s+/, "").trim() ?? "";
  return chosen.length > 300 ? `${chosen.slice(0, 297)}...` : chosen;
}

/**
 * Parse a SKILL.md payload.
 *
 * @param source  Raw file contents.
 * @param fallbackName Directory name, used when `name` is missing.
 */
export function parseSkillFile(source: string, fallbackName: string): ParsedSkillFile {
  let raw: RawFrontmatter = {};
  let body = source;

  try {
    const parsed = matter(source);
    raw = asRecord(parsed.data);
    body = parsed.content;
  } catch {
    // Broken YAML: keep the whole file as body so the skill is still usable.
    body = source;
  }

  const nested = asRecord(raw["metadata"]);
  const name = asString(raw["name"]) ?? asString(raw["title"]) ?? slugify(fallbackName);
  const description =
    asString(raw["description"]) ?? asString(raw["summary"]) ?? deriveDescription(body);
  const version =
    asString(raw["version"]) ?? asString(nested["version"]) ?? "0.0.0";

  return {
    metadata: {
      name,
      description,
      version,
      license: asString(raw["license"]) ?? asString(nested["license"]),
      tags: asStringArray(raw["tags"] ?? raw["keywords"]),
      allowedTools: asStringArray(raw["allowed-tools"] ?? raw["allowedTools"]),
      metadata: nested,
    },
    raw,
    body: body.replace(/^\s*\n/, "").replace(/\s+$/, ""),
  };
}

/** Serialise metadata back into a frontmatter block (used by `skillforge init`). */
export function buildFrontmatter(metadata: Pick<SkillMetadata, "name" | "description" | "version" | "tags">): string {
  const tags = metadata.tags.length ? `\n  - ${metadata.tags.join("\n  - ")}` : " []";
  return [
    "---",
    `name: ${metadata.name}`,
    `description: ${JSON.stringify(metadata.description)}`,
    `version: ${metadata.version}`,
    `tags:${tags.startsWith(" []") ? " []" : tags}`,
    "---",
    "",
  ].join("\n");
}
