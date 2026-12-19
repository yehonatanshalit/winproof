import { stat, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const filenames = ["app.config.js", "app.config.mjs", "app.config.json"];

export async function loadConfig(cwd) {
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

      if (filename.endsWith(".json")) {
        const source = await readFile(filepath, "utf8");
        return JSON.parse(source.replace(/^\uFEFF/, ""));
      }

      // JavaScript configs must provide a default export or module.exports.
      // Node determines .js module format using the applicable package scope.
      const module = await import(pathToFileURL(filepath).href);
      if (!Object.hasOwn(module, "default")) {
        throw new TypeError(`Configuration must have a default export: ${filepath}`);
      }
      return module.default;
    }

    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }

  const error = new Error(`No app configuration found in or above ${start}`);
  error.code = "CONFIG_NOT_FOUND";
  throw error;
}
