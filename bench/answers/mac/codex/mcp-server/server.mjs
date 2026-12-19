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

  server.tool(
    "add",
    "Add two numbers.",
    {
      a: z.number().finite().describe("First number"),
      b: z.number().finite().describe("Second number"),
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

const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  try {
    await createServer().connect(new StdioServerTransport());
  } catch (error) {
    console.error("Failed to start MCP server:", error);
    process.exitCode = 1;
  }
}
