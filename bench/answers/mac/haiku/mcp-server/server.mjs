#!/usr/bin/env node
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
      title: "Add two numbers",
      description: "Returns the sum of two numbers, a + b.",
      inputSchema: {
        a: z.number().describe("First addend"),
        b: z.number().describe("Second addend"),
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
  // stdout carries the MCP protocol, so log only to stderr.
  console.error("add-server running on stdio");
}

// Start only when this file is executed directly, not when imported.
// realpathSync normalizes symlinks and Windows/POSIX path forms so the comparison works on both platforms.
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main().catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}
