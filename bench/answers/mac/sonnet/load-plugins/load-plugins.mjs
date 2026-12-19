// load-plugins.mjs
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const EXTENSIONS = new Set([".js", ".mjs"]);

/**
 * Loads every .js and .mjs file in `dir` as an ES module and returns an
 * object mapping plugin name (file name without extension) to its default export.
 *
 * @param {string} dir
 * @returns {Promise<Record<string, unknown>>}
 */
export async function loadPlugins(dir) {
  const absDir = path.resolve(String(dir));
  const names = (await readdir(absDir)).sort(); // readdir order differs across OS/filesystems

  const plugins = Object.create(null);

  for (const file of names) {
    const ext = path.extname(file);
    if (!EXTENSIONS.has(ext)) continue;

    const fullPath = path.join(absDir, file);
    if (!(await stat(fullPath)).isFile()) continue;

    const name = path.basename(file, ext);
    if (name in plugins) {
      throw new Error(`Duplicate plugin name "${name}" in ${absDir} (multiple files resolve to the same name)`);
    }

    // File URLs are required for dynamic import on Windows and are safe elsewhere.
    const mod = await import(pathToFileURL(fullPath).href);

    if (!("default" in mod)) {
      throw new Error(`Plugin "${file}" has no default export`);
    }
    plugins[name] = mod.default;
  }

  return { ...plugins };
}
