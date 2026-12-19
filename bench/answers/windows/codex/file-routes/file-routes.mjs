import { readdirSync } from "node:fs";
import { join } from "node:path";

export function getRoutes(pagesDir) {
  const routes = new Set();

  function walk(directory, segments) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        walk(join(directory, entry.name), [...segments, entry.name]);
      } else if (entry.isFile() && entry.name.endsWith(".js")) {
        const name = entry.name.slice(0, -3);
        const parts = name === "index" ? segments : [...segments, name];

        routes.add("/" + parts.map((part) => part.replace(/^\[([^\[\]]+)\]$/, ":$1")).join("/"));
      }
    }
  }

  walk(pagesDir, []);
  return [...routes].sort();
}
