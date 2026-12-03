#!/usr/bin/env node
/**
 * Default binary (`skillforge-mcp`): stdio MCP server.
 *
 * Mounted directly in Claude Desktop / Cursor / VS Code, where the client
 * spawns this process and talks JSON-RPC over stdin/stdout. Keep this file free
 * of side effects other than starting the server, so it is safe to import.
 */
import { loadConfig } from "./config.js";
import { createSkillForge } from "./server.js";
import { startStdio } from "./transports/stdio.js";
import { setLogLevel } from "./utils/logger.js";
import { SERVER_NAME, SERVER_VERSION } from "./version.js";

export { createSkillForge, buildServer } from "./server.js";
export { SkillRegistry } from "./core/registry.js";
export { parseSkillFile } from "./core/frontmatter.js";
export { validateSkillSource, validateSkillDir, validateSkillDirs } from "./core/validator.js";
export { loadConfig } from "./config.js";
export type * from "./core/types.js";

export async function main(): Promise<void> {
  const config = loadConfig();
  setLogLevel(config.logLevel);
  const forge = await createSkillForge(config);
  await startStdio(forge);
}

const isDirectRun =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("index.js") || process.argv[1].endsWith("index.ts"));

if (isDirectRun) {
  main().catch((error: unknown) => {
    process.stderr.write(`${SERVER_NAME} v${SERVER_VERSION} failed to start: ${String(error)}\n`);
    process.exit(1);
  });
}
