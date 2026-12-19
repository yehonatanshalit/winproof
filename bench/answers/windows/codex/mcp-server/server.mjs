import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

export function createServer() {
  const server = new McpServer({
    name: "addition-server",
    version: "1.0.0",
  });

  server.registerTool(
    "add",
    {
      description: "Add two finite numbers.",
      inputSchema: {
        a: z.number().finite(),
        b: z.number().finite(),
      },
    },
    async ({ a, b }) => {
      const sum = a + b;

      if (!Number.isFinite(sum)) {
        return {
          isError: true,
          content: [{ type: "text", text: "The sum exceeds the finite number range." }],
        };
      }

      return {
        content: [{ type: "text", text: String(sum) }],
      };
    },
  );

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await createServer().connect(new StdioServerTransport());
  } catch (error) {
    console.error("Failed to start MCP server:", error);
    process.exitCode = 1;
  }
}
