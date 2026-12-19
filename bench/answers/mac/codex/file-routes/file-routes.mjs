// file-routes.mjs
import { readdir } from "node:fs/promises";
import { join } from "node:path";

/**
 * Recursively finds .js pages and returns sorted URL routes.
 * @param {string} pagesDir
 * @returns {Promise<string[]>}
 */
export async function getRoutes(pagesDir) {
  const routes = new Set();

  async function walk(directory, segments = []) {
    const entries = await readdir(directory, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isDirectory()) {
        await walk(join(directory, entry.name), [...segments, entry.name]);
      } else if (entry.isFile() && entry.name.endsWith(".js")) {
        const name = entry.name.slice(0, -3);
        const parts = name === "index" ? segments : [...segments, name];

        routes.add(
          "/" +
            parts
              .map((part) => {
                const match = /^\[([^\[\]]+)\]$/.exec(part);
                return match ? `:${match[1]}` : part;
              })
              .join("/"),
        );
      }
    }
  }

  await walk(pagesDir);
  return [...routes].sort();
}
