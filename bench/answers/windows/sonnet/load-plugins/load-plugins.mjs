import { readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";

export async function loadPlugins(dir) {
  const absDir = path.resolve(dir);
  const entries = await readdir(absDir, { withFileTypes: true });

  const files = entries
    .filter((e) => e.isFile() && /\.(m?js)$/i.test(e.name))
    .map((e) => e.name)
    .sort();

  const plugins = {};

  await Promise.all(
    files.map(async (file) => {
      const mod = await import(pathToFileURL(path.join(absDir, file)).href);
      const name = path.basename(file, path.extname(file));
      plugins[name] = mod.default;
    }),
  );

  // Rebuild in sorted order for deterministic key ordering
  const result = {};
  for (const file of files) {
    const name = path.basename(file, path.extname(file));
    result[name] = plugins[name];
  }
  return result;
}
