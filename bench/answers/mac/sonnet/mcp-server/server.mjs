import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

export function createServer() {
  const server = new McpServer({
    name: "add-server",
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

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (isMainModule()) {
  main().catch((error) => {
    // stdout is reserved for the MCP protocol; log to stderr only.
    console.error("Failed to start server:", error);
    process.exit(1);
  });
}
