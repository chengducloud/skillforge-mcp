import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { Prompt } from "@modelcontextprotocol/sdk/types.js";
import type { SkillRegistry } from "../core/registry.js";

export const PROMPT_DEFINITIONS: Prompt[] = [
  {
    name: "use-skill",
    title: "Follow an installed skill",
    description:
      "Inject a skill's SKILL.md into the conversation and follow it for the given task. Useful when the client does not auto-select skills.",
    arguments: [
      { name: "name", description: "Skill name, e.g. 'release-notes'.", required: true },
      { name: "task", description: "What you want the skill to do.", required: false },
    ],
  },
  {
    name: "author-skill",
    title: "Author a new skill",
    description:
      "Guided template for writing a new SKILL.md that passes skillforge validation: kebab-case name, trigger-rich description, router-style body.",
    arguments: [
      { name: "topic", description: "What the new skill should cover.", required: true },
      { name: "tools", description: "Comma separated tools the skill is allowed to use.", required: false },
    ],
  },
];

function text(value: string) {
  return { type: "text" as const, text: value };
}

export function buildPrompt(
  name: string,
  args: Record<string, string | undefined>,
  registry: SkillRegistry,
) {
  if (name === "use-skill") {
    const target = args["name"];
    if (!target) throw new Error('Prompt "use-skill" requires the `name` argument.');
    const skill = registry.require(target);
    const task = args["task"]?.trim();
    const message = [
      `You are about to follow the Agent Skill **${skill.name}** (v${skill.version}).`,
      "",
      "## Task",
      task || "Apply this skill to the user's current request.",
      "",
      "## Skill instructions",
      skill.body,
      "",
      "## Available bundled files",
      skill.files.length
        ? skill.files.map((file) => `- ${file.path} (${file.bytes} bytes, ${file.kind})`).join("\n")
        : "(none)",
      "",
      "Read a bundled file only if the instructions above tell you to.",
    ].join("\n");
    return { description: `Run skill ${skill.name}`, messages: [{ role: "user" as const, content: text(message) }] };
  }

  if (name === "author-skill") {
    const topic = args["topic"];
    if (!topic) throw new Error('Prompt "author-skill" requires the `topic` argument.');
    const tools = args["tools"]?.trim();
    const message = [
      `Write a new Agent Skill about: ${topic}`,
      "",
      "Produce exactly this layout:",
      "",
      "```",
      "<skill-name>/",
      "  SKILL.md",
      "  references/   (optional, deep material)",
      "  scripts/      (optional, deterministic helpers)",
      "```",
      "",
      "Rules for SKILL.md:",
      "- Frontmatter: `name` (kebab-case, <= 64 chars), `description` (<= 1024 chars, states *what* and *when*), `version`, `tags`.",
      tools ? `- allowed-tools: ${tools}` : "- allowed-tools: omit unless the skill truly needs a specific tool.",
      "- Body starts with a single `#` heading, then a short workflow of numbered steps.",
      "- Keep the body under ~1500 tokens; push tables, long references and examples into references/.",
      "- Every relative link must resolve to a real file inside the skill directory.",
      "",
      "Finish by calling `skills_validate` with the new skill name and fix every error.",
    ].join("\n");
    return { description: `Author a skill about ${topic}`, messages: [{ role: "user" as const, content: text(message) }] };
  }

  throw new Error(`Unknown prompt "${name}". Available: ${PROMPT_DEFINITIONS.map((p) => p.name).join(", ")}`);
}

export function registerPrompts(server: Server, registry: SkillRegistry): void {
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: PROMPT_DEFINITIONS,
  }));

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    return buildPrompt(name, (args ?? {}) as Record<string, string | undefined>, registry);
  });
}
