import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { SkillForge } from "../server.js";
import { watchRegistry } from "../core/watcher.js";
import { log } from "../utils/logger.js";

/**
 * stdio transport — the default for desktop MCP clients (Claude Desktop,
 * Cursor, VS Code, Zed).
 *
 * Contract: stdout carries JSON-RPC frames only. All diagnostics go to stderr.
 */
export async function startStdio(forge: SkillForge): Promise<void> {
  const transport = new StdioServerTransport();

  if (forge.config.watch) {
    watchRegistry(forge.registry);
  }

  await forge.server.connect(transport);
  log.info("skillforge-mcp ready on stdio", {
    skills: forge.registry.list().map((skill) => skill.name),
  });

  const shutdown = async () => {
    log.info("shutting down (stdio)");
    await forge.server.close().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
