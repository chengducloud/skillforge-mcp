import express, { type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildServer, createSkillForge, type SkillForge } from "../server.js";
import { watchRegistry } from "../core/watcher.js";
import { SERVER_NAME, SERVER_VERSION } from "../version.js";
import { log } from "../utils/logger.js";

export interface HttpHandle {
  url: string;
  close: () => Promise<void>;
}

/**
 * Streamable HTTP transport in *stateless* mode.
 *
 * Stateless is the right default for a read-only catalogue server: no sticky
 * sessions, no reconnection bugs, trivial horizontal scaling. The registry is
 * shared and warm; each request gets a fresh protocol object.
 */
export async function startHttp(config: SkillForge["config"]): Promise<HttpHandle> {
  const forge = await createSkillForge(config);
  const app = express();
  app.use(express.json({ limit: "4mb" }));
  app.disable("x-powered-by");

  // Permissive CORS: local dev clients (browser-based MCP inspectors) live on
  // other origins. Lock this down if you expose the server beyond localhost.
  app.use((_req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Mcp-Session-Id, Last-Event-ID");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
    next();
  });

  app.options("*", (_req, res) => res.sendStatus(204));

  app.get("/health", async (_req, res) => {
    const result = await forge.registry.scan();
    res.json({
      status: "ok",
      server: SERVER_NAME,
      version: SERVER_VERSION,
      transport: "streamable-http",
      stateless: true,
      skills: result.total,
      roots: forge.registry.rootPaths,
    });
  });

  app.get("/", (_req, res) => {
    res.json({
      name: SERVER_NAME,
      version: SERVER_VERSION,
      description: "Agent Skills registry over MCP. POST JSON-RPC to this host + " + config.http.path,
      endpoints: { mcp: config.http.path, health: "/health" },
      skills: forge.registry.list().map((skill) => skill.name),
    });
  });

  app.post(config.http.path, async (req: Request, res: Response) => {
    const server = buildServer(forge.registry, config);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless
      enableJsonResponse: true,
    });

    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      log.error("http request failed", error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        });
      }
    }
  });

  // Stateless servers must not offer a server-initiated SSE stream.
  const methodNotAllowed = (_req: Request, res: Response) =>
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed (stateless transport: no SSE stream, no sessions)" },
      id: null,
    });
  app.get(config.http.path, methodNotAllowed);
  app.delete(config.http.path, methodNotAllowed);

  const watcher = config.watch ? watchRegistry(forge.registry) : undefined;

  const httpServer = app.listen(config.http.port, config.http.host, () => {
    const url = `http://${config.http.host}:${config.http.port}`;
    log.info("skillforge-mcp ready on http", { url, endpoint: `${url}${config.http.path}` });
  });

  return {
    url: `http://${config.http.host}:${config.http.port}${config.http.path}`,
    close: async () => {
      await watcher?.close();
      await forge.server.close().catch(() => undefined);
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}
