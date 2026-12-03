import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { SkillRegistry } from "./core/registry.js";
import type { SkillForgeConfig } from "./core/types.js";
import { registerTools } from "./tools/index.js";
import { registerResources } from "./resources/index.js";
import { registerPrompts } from "./prompts/index.js";
import { SERVER_INSTRUCTIONS, SERVER_NAME, SERVER_VERSION } from "./version.js";
import { log } from "./utils/logger.js";

export interface SkillForge {
  server: Server;
  registry: SkillRegistry;
  config: SkillForgeConfig;
}

/**
 * Attach tools/resources/prompts to a fresh MCP `Server` for a registry.
 *
 * Kept separate from `createSkillForge` so the stateless HTTP transport can
 * reuse a warm registry while still giving every request its own protocol
 * session object.
 */
export function buildServer(registry: SkillRegistry, config: SkillForgeConfig): Server {
  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
        prompts: { listChanged: false },
      },
      instructions: SERVER_INSTRUCTIONS,
    },
  );

  registerTools(server, { registry, config });
  registerResources(server, registry);
  registerPrompts(server, registry);
  return server;
}

/**
 * Build a fully wired MCP server: scan the roots once, then attach tools,
 * resources and prompts. The returned `Server` is transport agnostic, which is
 * why the HTTP path can spin up a fresh instance per stateless request.
 */
export async function createSkillForge(config: SkillForgeConfig): Promise<SkillForge> {
  const registry = new SkillRegistry({
    roots: config.roots,
    maxBodyChars: config.maxBodyChars,
    maxDepth: config.maxDepth,
    ignore: config.ignore,
  });

  const scan = await registry.scan();
  log.info(`indexed ${scan.total} skill(s)`, {
    roots: registry.rootPaths,
    durationMs: scan.durationMs,
  });

  return { server: buildServer(registry, config), registry, config };
}
