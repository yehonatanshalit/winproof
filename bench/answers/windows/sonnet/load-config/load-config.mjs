import { existsSync, statSync, readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const CONFIG_NAMES = ["app.config.js", "app.config.mjs", "app.config.json"];

function isFile(p) {
  try {
    return existsSync(p) && statSync(p).isFile();
  } catch {
    return false;
  }
}

/**
 * Finds the nearest app.config.{js,mjs,json} starting at `cwd` and walking
 * up through parent directories, then loads and returns its configuration.
 * Returns undefined if no config file is found.
 */
export async function loadConfig(cwd = process.cwd()) {
  let dir = resolve(cwd);

  while (true) {
    for (const name of CONFIG_NAMES) {
      const file = join(dir, name);
      if (!isFile(file)) continue;

      if (name.endsWith(".json")) {
        try {
          return JSON.parse(readFileSync(file, "utf8"));
        } catch (err) {
          throw new Error(`Failed to parse config file ${file}: ${err.message}`, { cause: err });
        }
      }

      const mod = await import(pathToFileURL(file).href);
      const config = mod.default ?? mod;
      return typeof config === "function" ? await config() : config;
    }

    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}
