import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  ListResourceTemplatesRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { Resource, ResourceTemplate } from "@modelcontextprotocol/sdk/types.js";
import type { SkillRegistry } from "../core/registry.js";
import { oneLine } from "../utils/text.js";

export const INDEX_URI = "skill://index";
export const RESOURCE_TEMPLATES: ResourceTemplate[] = [
  {
    uriTemplate: "skill://{name}/SKILL.md",
    name: "Skill instructions",
    description: "The SKILL.md body for one skill (frontmatter stripped).",
    mimeType: "text/markdown",
  },
  {
    uriTemplate: "skill://{name}/files/{path}",
    name: "Skill bundled file",
    description:
      "A reference document, script or asset bundled inside a skill directory, e.g. skill://release-notes/files/references/template.md",
    mimeType: "text/markdown",
  },
];

/** Catalogue resource + one resource per skill entry file. */
export function listResources(registry: SkillRegistry): Resource[] {
  const skills = registry.list();
  return [
    {
      uri: INDEX_URI,
      name: "Skill catalogue",
      title: "Installed Agent Skills",
      description: `${skills.length} skill(s) indexed. Names, descriptions and token costs only.`,
      mimeType: "application/json",
    },
    ...skills.map((skill) => ({
      uri: `skill://${skill.name}/SKILL.md`,
      name: skill.name,
      title: skill.name,
      description: oneLine(skill.description, 200),
      mimeType: "text/markdown" as const,
    })),
  ];
}

/** Parse `skill://<name>/...` into a lookup target. */
export function parseSkillUri(uri: string): { name: string; path: string } {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error(`Invalid resource URI: ${uri}`);
  }
  if (parsed.protocol !== "skill:") {
    throw new Error(`Unsupported URI scheme "${parsed.protocol}" — expected skill://`);
  }
  const name = decodeURIComponent(parsed.hostname || parsed.pathname.split("/")[1] || "");
  if (!name) throw new Error(`Resource URI is missing a skill name: ${uri}`);

  const pathname = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
  if (!pathname || pathname === "SKILL.md") return { name, path: "SKILL.md" };
  const withoutPrefix = pathname.startsWith("files/") ? pathname.slice("files/".length) : pathname;
  return { name, path: withoutPrefix };
}

export async function readResource(registry: SkillRegistry, uri: string) {
  if (uri === INDEX_URI) {
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify({ skills: registry.list(), stats: registry.stats() }, null, 2),
        },
      ],
    };
  }

  const { name, path } = parseSkillUri(uri);
  const payload = await registry.readResource(name, path);
  return {
    contents: [
      {
        uri,
        mimeType: payload.mimeType,
        text: payload.content,
      },
    ],
  };
}

export function registerResources(server: Server, registry: SkillRegistry): void {
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: listResources(registry),
  }));

  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({
    resourceTemplates: RESOURCE_TEMPLATES,
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (request) =>
    readResource(registry, request.params.uri),
  );
}
