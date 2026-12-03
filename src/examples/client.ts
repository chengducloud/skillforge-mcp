/**
 * End-to-end example: act as an MCP *client*, spawn the server over stdio and
 * run the full progressive-disclosure flow.
 *
 *   npm run build && npm run example
 *
 * This doubles as a smoke test for the protocol surface (tools, resources,
 * prompts) without needing a desktop client.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";

function textOf(result: unknown): string {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  return content.map((part) => part.text ?? `[${part.type}]`).join("\n");
}

async function main(): Promise<void> {
  // `fileURLToPath` (not `URL.pathname`) — on Windows the latter yields "/C:/…".
  const entry = fileURLToPath(new URL("../index.js", import.meta.url));
  const skillsRoot = fileURLToPath(new URL("../../skills", import.meta.url));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    stderr: "inherit",
    env: {
      ...process.env,
      SKILLFORGE_LOG_LEVEL: "info",
      SKILLFORGE_ROOTS: skillsRoot,
    } as Record<string, string>,
  });

  const client = new Client({ name: "skillforge-example", version: "0.1.0" }, { capabilities: {} });
  await client.connect(transport);
  console.log("connected:", client.getServerVersion());

  const tools = await client.listTools();
  console.log(`\ntools (${tools.tools.length}):`);
  for (const tool of tools.tools) console.log(`  - ${tool.name}`);

  console.log("\n--- skills_list ---");
  console.log(textOf(await client.callTool({ name: "skills_list", arguments: {} })));

  console.log("\n--- skills_search('release notes') ---");
  console.log(
    textOf(await client.callTool({ name: "skills_search", arguments: { query: "release notes", limit: 3 } })),
  );

  console.log("\n--- skills_get('release-notes') ---");
  const loaded = await client.callTool({ name: "skills_get", arguments: { name: "release-notes", maxChars: 1200 } });
  console.log(textOf(loaded));

  const resources = await client.listResources();
  console.log(`\nresources (${resources.resources.length}):`);
  for (const resource of resources.resources.slice(0, 5)) console.log(`  - ${resource.uri}`);

  const catalogue = await client.readResource({ uri: "skill://index" });
  const first = catalogue.contents[0];
  console.log(`\nskill://index -> ${first && "text" in first ? first.text?.length : 0} bytes`);

  const prompts = await client.listPrompts();
  console.log(`\nprompts: ${prompts.prompts.map((prompt) => prompt.name).join(", ")}`);

  await client.close();
  console.log("\ndone.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
