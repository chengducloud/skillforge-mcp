/** Single source of truth for identity strings. */
export const SERVER_NAME = "skillforge-mcp";
export const SERVER_VERSION = "0.1.0";

export const SERVER_INSTRUCTIONS = `skillforge-mcp exposes the user's local Agent Skills library over MCP.

Workflow to follow:
1. Call \`skills_list\` (cheap: names + descriptions only) or \`skills_search\` when the request is specific.
2. Call \`skills_get\` on the one skill that fits, and follow its instructions.
3. Only call \`skills_read_resource\` for files the SKILL.md explicitly references.
4. If a skill looks broken, call \`skills_validate\` and report the exact issue codes.

Never load every skill body at once — that is the problem this server exists to avoid.`;
