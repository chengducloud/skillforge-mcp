import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { SkillRegistry } from "../core/registry.js";
import type { SkillForgeConfig } from "../core/types.js";
import { validateSkillDirs } from "../core/validator.js";
import { truncate } from "../utils/text.js";
import { log } from "../utils/logger.js";

export interface ToolContext {
  registry: SkillRegistry;
  config: SkillForgeConfig;
}

type Args = Record<string, unknown>;

function asArgs(input: unknown): Args {
  return input && typeof input === "object" ? (input as Args) : {};
}

function asString(args: Args, key: string): string | undefined {
  const value = args[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asNumber(args: Args, key: string, fallback: number): number {
  const value = args[key];
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return Math.floor(value);
  if (typeof value === "string" && Number.isFinite(Number(value))) return Math.floor(Number(value));
  return fallback;
}

function asBoolean(args: Args, key: string): boolean {
  const value = args[key];
  return value === true || value === "true";
}

/** MCP tool results are text-first; JSON keeps them unambiguous for the model. */
function json(payload: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
  };
}

function failure(message: string, detail?: unknown): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify({ error: message, detail: detail === undefined ? undefined : String(detail) }, null, 2),
      },
    ],
  };
}

export async function handleToolCall(
  name: string,
  rawArgs: unknown,
  ctx: ToolContext,
): Promise<CallToolResult> {
  const args = asArgs(rawArgs);
  const { registry, config } = ctx;

  try {
    switch (name) {
      case "skills_list": {
        const tag = asString(args, "tag")?.toLowerCase();
        const limit = asNumber(args, "limit", 100);
        const includeFiles = asBoolean(args, "includeFiles");
        let skills = registry.list();
        if (tag) {
          skills = skills.filter((skill) => skill.tags.some((item) => item.toLowerCase() === tag));
        }
        const total = skills.length;
        skills = skills.slice(0, limit);
        return json({
          total,
          returned: skills.length,
          roots: registry.rootPaths,
          skills: skills.map((skill) => {
            const base = {
              name: skill.name,
              description: skill.description,
              version: skill.version,
              tags: skill.tags,
              allowedTools: skill.allowedTools,
              files: skill.files,
              tokens: skill.tokens,
            };
            if (!includeFiles) return { ...base, path: skill.path };
            const full = registry.get(skill.name);
            return { ...base, path: skill.path, manifest: full?.files ?? [] };
          }),
          hint:
            "Bodies are intentionally omitted. Call skills_get with one of these names to load the full instructions.",
        });
      }

      case "skills_search": {
        const query = asString(args, "query");
        if (!query) return failure("`query` is required and must be a non-empty string.");
        const limit = asNumber(args, "limit", 5);
        const hits = registry.search(query, limit);
        return json({
          query,
          count: hits.length,
          hits: hits.map((hit) => ({
            name: hit.skill.name,
            description: hit.skill.description,
            tags: hit.skill.tags,
            score: hit.score,
            matchedOn: hit.matchedOn,
            snippet: hit.snippet,
            tokens: hit.skill.tokens,
          })),
          hint: hits.length
            ? `Call skills_get with name="${hits[0]!.skill.name}" to load the top match.`
            : "No skill matched. Try broader keywords, or call skills_list to see everything available.",
        });
      }

      case "skills_get": {
        const target = asString(args, "name");
        if (!target) return failure("`name` is required. Call skills_list or skills_search first.");
        const skill = registry.require(target);
        const maxChars = asNumber(args, "maxChars", config.maxBodyChars);
        const truncated = skill.body.length > maxChars;
        return json({
          name: skill.name,
          description: skill.description,
          version: skill.version,
          license: skill.license,
          tags: skill.tags,
          allowedTools: skill.allowedTools,
          source: skill.entryFile,
          tokens: skill.estimatedTokens,
          truncated,
          body: truncate(skill.body, maxChars),
          manifest: skill.files,
          hint: truncated
            ? `Body was truncated at ${maxChars} chars. Read specific files with skills_read_resource, or raise SKILLFORGE_MAX_BODY_CHARS.`
            : skill.files.length
              ? "Bundled files are listed in `manifest`; load only the ones the instructions reference, via skills_read_resource."
              : "This skill is self-contained; no bundled files.",
        });
      }

      case "skills_read_resource": {
        const target = asString(args, "name");
        const relative = asString(args, "path");
        if (!target || !relative) return failure("Both `name` and `path` are required.");
        const resource = await registry.readResource(target, relative);
        const maxChars = asNumber(args, "maxChars", 60_000);
        return json({
          skill: resource.skill.name,
          path: resource.file.path,
          kind: resource.file.kind,
          mimeType: resource.mimeType,
          bytes: resource.file.bytes,
          truncated: resource.truncated || resource.content.length > maxChars,
          content: truncate(resource.content, maxChars),
        });
      }

      case "skills_validate": {
        const target = asString(args, "name");
        if (target) {
          const skill = registry.require(target);
          const report = await validateSkillDirs([skill.dir]);
          return json(report);
        }
        const dirs = registry.list().map((skill) => skill.path);
        if (!dirs.length) return failure("Registry is empty — nothing to validate.");
        return json(await validateSkillDirs(dirs));
      }

      case "skills_stats": {
        return json({
          ...registry.stats(),
          config: {
            maxBodyChars: config.maxBodyChars,
            maxDepth: config.maxDepth,
            ignore: config.ignore,
          },
        });
      }

      case "skills_reload": {
        const result = await registry.scan();
        log.info("registry reloaded via tool call", result);
        return json({
          ...result,
          skills: registry.list().map((skill) => skill.name),
        });
      }

      default:
        return failure(`Unknown tool "${name}".`, { available: "skills_list, skills_search, skills_get, skills_read_resource, skills_validate, skills_stats, skills_reload" });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.warn(`tool "${name}" failed`, { message });
    return failure(message, error instanceof Error ? error.stack : undefined);
  }
}
