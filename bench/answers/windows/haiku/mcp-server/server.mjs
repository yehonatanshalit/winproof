import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { pathToFileURL } from "node:url";

const SERVER_INFO = { name: "add-server", version: "1.0.0" };

const ADD_TOOL = {
  name: "add",
  description: "Adds two numbers and returns their sum.",
  inputSchema: {
    type: "object",
    properties: {
      a: { type: "number", description: "First addend" },
      b: { type: "number", description: "Second addend" },
    },
    required: ["a", "b"],
    additionalProperties: false,
  },
};

export function createServer() {
  const server = new Server(SERVER_INFO, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [ADD_TOOL],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: rawArgs } = request.params;

    if (name !== ADD_TOOL.name) {
      return {
        isError: true,
        content: [{ type: "text", text: `Unknown tool: ${name}` }],
      };
    }

    const { a, b } = rawArgs ?? {};
    if (typeof a !== "number" || typeof b !== "number" || !Number.isFinite(a) || !Number.isFinite(b)) {
      return {
        isError: true,
        content: [{ type: "text", text: "Arguments a and b must be finite numbers." }],
      };
    }

    return {
      content: [{ type: "text", text: String(a + b) }],
    };
  });

  return server;
}

export async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
