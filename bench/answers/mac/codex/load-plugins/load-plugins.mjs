import { readdir } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function loadPlugins(dir) {
  const directory = resolve(dir);
  const entries = await readdir(directory, { withFileTypes: true });
  const plugins = Object.create(null);

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const extension = extname(entry.name);
    if (!entry.isFile() || ![".js", ".mjs"].includes(extension)) continue;

    const name = basename(entry.name, extension);
    if (Object.hasOwn(plugins, name)) {
      throw new Error(`Duplicate plugin name: ${name}`);
    }

    // .js plugins must use ESM syntax and an ESM-compatible package scope
    // (prefer "type": "module" in the containing package.json).
    const url = pathToFileURL(resolve(directory, entry.name));
    const module = await import(url.href);
    plugins[name] = module.default;
  }

  return plugins;
}
