import { readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function loadPlugins(dir) {
  const root = path.resolve(dir);
  const entries = await readdir(root, { withFileTypes: true });

  const files = entries.filter((entry) => entry.isFile() && /\.(m?js)$/.test(entry.name)).map((entry) => entry.name);

  const plugins = {};

  await Promise.all(
    files.map(async (file) => {
      const name = path.basename(file, path.extname(file));
      const mod = await import(pathToFileURL(path.join(root, file)).href);
      plugins[name] = mod.default;
    }),
  );

  return plugins;
}
