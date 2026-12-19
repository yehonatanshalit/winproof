import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const filenames = ["app.config.js", "app.config.mjs", "app.config.json"];

// Searches the nearest directory first, using filename order above.
// JavaScript configs follow Node's module rules and module caching.
export async function loadConfig(cwd = process.cwd()) {
  const start = resolve(cwd);
  let directory = start;

  while (true) {
    for (const filename of filenames) {
      const filepath = join(directory, filename);

      try {
        if (!(await stat(filepath)).isFile()) continue;
      } catch (error) {
        if (error.code === "ENOENT" || error.code === "ENOTDIR") continue;
        throw error;
      }

      // A config that exists but fails to load must not be silently skipped.
      if (filename.endsWith(".json")) {
        const source = await readFile(filepath, "utf8");
        return JSON.parse(source.replace(/^\uFEFF/, ""));
      }

      const namespace = await import(pathToFileURL(filepath).href);
      return Object.hasOwn(namespace, "default") ? namespace.default : namespace;
    }

    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }

  const error = new Error(`No app configuration found from ${start}`);
  error.code = "CONFIG_NOT_FOUND";
  throw error;
}
