// load-config.mjs
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CONFIG_NAMES = ["app.config.js", "app.config.mjs", "app.config.json"];

/**
 * Looks for app.config.js, app.config.mjs or app.config.json in `cwd`, then in
 * each parent folder up to the filesystem root. The first match wins; within a
 * folder the order is .js, .mjs, .json.
 *
 * Returns the configuration (the default export for JS files, the parsed
 * content for JSON), or null if no config file is found.
 */
export async function loadConfig(cwd = process.cwd()) {
  let dir = path.resolve(cwd);

  while (true) {
    const file = await findConfigFile(dir);
    if (file) return readConfig(file);

    const parent = path.dirname(dir);
    if (parent === dir) return null; // reached the filesystem root
    dir = parent;
  }
}

async function findConfigFile(dir) {
  let entries;
  try {
    entries = new Set(await readdir(dir));
  } catch {
    return null; // unreadable or missing directory: keep walking up
  }

  for (const name of CONFIG_NAMES) {
    // Match the exact name from the directory listing so behavior is the same
    // on case-insensitive macOS and case-sensitive Linux.
    if (!entries.has(name)) continue;

    const fullPath = path.join(dir, name);
    try {
      if ((await stat(fullPath)).isFile()) return fullPath;
    } catch {
      // broken symlink or similar: try the next candidate
    }
  }
  return null;
}

async function readConfig(file) {
  if (path.extname(file) === ".json") {
    const text = await readFile(file, "utf8");
    try {
      return JSON.parse(text);
    } catch (err) {
      throw new Error(`Failed to parse ${file}: ${err.message}`, { cause: err });
    }
  }

  const mod = await import(pathToFileURL(file).href);
  return "default" in mod ? mod.default : { ...mod };
}
