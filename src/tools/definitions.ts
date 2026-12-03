import type { Tool } from "@modelcontextprotocol/sdk/types.js";

/**
 * Tool contracts.
 *
 * Design notes that matter more than the schema itself:
 *  - Every tool is read-only except `skills_reload`, which only rebuilds an
 *    in-memory index. Nothing here can delete or mutate a skill on disk.
 *  - Descriptions tell the model *when* to call the tool, not just what it does,
 *    because tool selection is a retrieval problem too.
 *  - `skills_list` never returns bodies. That is the whole point of progressive
 *    disclosure: the catalogue must stay cheap enough to keep in context.
 */
export const TOOL_DEFINITIONS: Tool[] = [
  {
    name: "skills_list",
    description:
      "List every installed Agent Skill with its name, one-line description, tags and token cost — without loading any skill body. Call this first when you are unsure which skills exist, or when the user asks 'what can you do / what skills are available'.",
    inputSchema: {
      type: "object",
      properties: {
        tag: {
          type: "string",
          description: "Only return skills carrying this tag (case-insensitive exact match).",
        },
        limit: {
          type: "number",
          description: "Maximum number of skills to return. Defaults to 100.",
        },
        includeFiles: {
          type: "boolean",
          description: "Include the per-skill file manifest (references/, scripts/, assets/). Defaults to false.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "skills_search",
    description:
      "Semantically-ish search across skill names, descriptions, tags and bodies, returning ranked matches with a short snippet. Use this when the user's request is concrete ('write release notes', 'review this PR') and you need to find the right skill before loading it.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Natural language query or keywords, e.g. 'generate changelog from commits'.",
        },
        limit: {
          type: "number",
          description: "Maximum number of hits. Defaults to 5.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "skills_get",
    description:
      "Load the full SKILL.md instructions for one skill (progressive disclosure level 2). Returns the markdown body plus a manifest of bundled files so you know what else you can read. Call this once you have picked a skill and are about to follow its workflow.",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Skill name or directory name, e.g. 'release-notes'.",
        },
        maxChars: {
          type: "number",
          description: "Truncate the body beyond this many characters. Defaults to the server setting (24000).",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
  {
    name: "skills_read_resource",
    description:
      "Read a single bundled file inside a skill — a reference document, a helper script, or a template (progressive disclosure level 3). Only call this when the loaded SKILL.md explicitly points at the file; never dump whole reference trees into context.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Skill name." },
        path: {
          type: "string",
          description: "Path relative to the skill directory, e.g. 'references/style-guide.md'.",
        },
        maxChars: {
          type: "number",
          description: "Truncate the file beyond this many characters. Defaults to 60000.",
        },
      },
      required: ["name", "path"],
      additionalProperties: false,
    },
  },
  {
    name: "skills_validate",
    description:
      "Lint one skill (or the whole registry) against the Agent Skills authoring rules: kebab-case name, description that states when to use it, body size, broken relative links, TODO markers. Use this after writing or editing a SKILL.md, or when a skill refuses to load correctly.",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Validate a single skill. Omit to validate every skill in the registry.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "skills_stats",
    description:
      "Registry overview: how many skills/files are indexed, total bytes and estimated tokens, where the roots point, and when the index was last scanned. Useful for context-budget planning and for confirming the server sees the right directories.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "skills_reload",
    description:
      "Re-scan the configured roots and rebuild the in-memory index. Call this after the user adds, edits or removes a skill directory while the server is running.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

export const TOOL_NAMES = TOOL_DEFINITIONS.map((tool) => tool.name);
