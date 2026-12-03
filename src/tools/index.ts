import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { TOOL_DEFINITIONS } from "./definitions.js";
import { handleToolCall, type ToolContext } from "./handlers.js";

/** Wire the skill tools onto a low-level MCP `Server`. */
export function registerTools(server: Server, ctx: ToolContext): void {
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOL_DEFINITIONS }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    return handleToolCall(name, args, ctx);
  });
}

export { TOOL_DEFINITIONS, TOOL_NAMES } from "./definitions.js";
export type { ToolContext } from "./handlers.js";
