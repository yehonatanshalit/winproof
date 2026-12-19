import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CONFIG_FILE_NAMES = ["app.config.js", "app.config.mjs", "app.config.json"];

/**
 * Returns true if the given path exists and is a regular file.
 * @param {string} filePath
 * @returns {Promise<boolean>}
 */
async function isFile(filePath) {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

/**
 * Reads a config file. JSON files are parsed; JS/MJS files are imported
 * and their default export (or the module namespace) is returned.
 * @param {string} filePath
 * @returns {Promise<unknown>}
 */
async function readConfigFile(filePath) {
  if (filePath.endsWith(".json")) {
    return JSON.parse(await readFile(filePath, "utf8"));
  }
  const mod = await import(pathToFileURL(filePath).href);
  return mod.default ?? mod;
}

/**
 * Searches for app.config.js, app.config.mjs or app.config.json starting in
 * `cwd` and moving up through parent directories until the filesystem root.
 * Within each directory, the names are checked in the order listed above.
 *
 * @param {string} [cwd=process.cwd()] Directory to start searching from.
 * @returns {Promise<unknown | null>} The loaded configuration, or null if no config file was found.
 */
export async function loadConfig(cwd = process.cwd()) {
  let dir = path.resolve(cwd);

  while (true) {
    for (const name of CONFIG_FILE_NAMES) {
      const filePath = path.join(dir, name);
      if (await isFile(filePath)) {
        return readConfigFile(filePath);
      }
    }

    const parent = path.dirname(dir);
    if (parent === dir) {
      return null;
    }
    dir = parent;
  }
}
