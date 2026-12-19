import { readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PLUGIN_EXTENSIONS = new Set([".js", ".mjs"]);

export async function loadPlugins(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const plugins = {};

  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    if (!entry.isFile()) continue;

    const ext = path.extname(entry.name);
    if (!PLUGIN_EXTENSIONS.has(ext)) continue;

    const name = path.basename(entry.name, ext);
    const fileUrl = pathToFileURL(path.join(dir, entry.name)).href;
    const mod = await import(fileUrl);

    plugins[name] = mod.default;
  }

  return plugins;
}
