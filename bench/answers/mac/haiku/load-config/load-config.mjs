import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Searched in this order within each directory.
const CANDIDATES = ["app.config.mjs", "app.config.js", "app.config.json"];

async function isFile(filePath) {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function readConfig(filePath) {
  if (filePath.endsWith(".json")) {
    return JSON.parse(await readFile(filePath, "utf8"));
  }
  // pathToFileURL keeps dynamic import working on macOS, Linux and Windows.
  const mod = await import(pathToFileURL(filePath).href);
  return mod.default ?? mod;
}

/**
 * Finds the nearest app.config.{mjs,js,json} starting at `cwd` and walking
 * up through parent directories, then returns its configuration.
 * Returns null if no config file is found.
 */
export async function loadConfig(cwd = process.cwd()) {
  let dir = path.resolve(cwd);

  while (true) {
    for (const name of CANDIDATES) {
      const filePath = path.join(dir, name);
      if (await isFile(filePath)) {
        return readConfig(filePath);
      }
    }

    const parent = path.dirname(dir);
    if (parent === dir) {
      return null; // reached filesystem root
    }
    dir = parent;
  }
}
