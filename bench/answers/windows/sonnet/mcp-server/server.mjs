import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";

export function createServer() {
  const server = new McpServer({
    name: "adder-server",
    version: "1.0.0",
  });

  server.registerTool(
    "add",
    {
      title: "Add",
      description: "Add two numbers and return their sum.",
      inputSchema: {
        a: z.number().describe("The first number"),
        b: z.number().describe("The second number"),
      },
    },
    async ({ a, b }) => ({
      content: [{ type: "text", text: String(a + b) }],
    }),
  );

  return server;
}

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

function isRunDirectly() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isRunDirectly()) {
  main().catch((err) => {
    console.error("Server error:", err);
    process.exit(1);
  });
}
